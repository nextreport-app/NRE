#!/usr/bin/env bash
set -euo pipefail
umask 077

if [ "$(id -u)" -ne 0 ]; then
  echo 'STOP: run this in the Hostinger root web console.'
  exit 1
fi
if [ -e /opt/nextreport ]; then
  echo 'STOP: /opt/nextreport already exists. Send this message before continuing.'
  exit 1
fi
for tool in curl tar xz sha256sum grep; do
  command -v "$tool" >/dev/null || { echo "STOP: missing tool $tool"; exit 1; }
done
case "$(uname -m)" in
  x86_64) node_arch=x64 ;;
  aarch64) node_arch=arm64 ;;
  *) echo 'STOP: server architecture needs checking.'; exit 1 ;;
esac

backup_dir="/root/nextreport-migration-backups/$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 700 "$backup_dir"
tar -C / -czf "$backup_dir/server-config.tgz" etc/nginx etc/systemd/system
if [ -d /etc/letsencrypt ]; then
  tar -C / -czf "$backup_dir/tls-config.tgz" etc/letsencrypt
fi
crontab -l > "$backup_dir/root-crontab.txt" 2>/dev/null || true
systemctl list-timers --all --no-pager > "$backup_dir/system-timers.txt"
echo "Configuration backup: $backup_dir"

node_tmp=$(mktemp -d /tmp/nextreport-node.XXXXXX)
trap 'rm -rf -- "${node_tmp:?}"' EXIT
cd "$node_tmp"
node_origin=https://nodejs.org/dist/latest-v22.x
curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 --max-time 60 "$node_origin/SHASUMS256.txt" -o SHASUMS256.txt
grep -E "^[a-f0-9]{64}  node-v22\.[0-9]+\.[0-9]+-linux-${node_arch}\.tar\.xz$" SHASUMS256.txt > selected.sha256
[ "$(wc -l < selected.sha256)" -eq 1 ] || { echo 'STOP: unexpected Node download manifest.'; exit 1; }
node_archive=$(awk '{print $2}' selected.sha256)
curl --fail --silent --show-error --location --proto '=https' --tlsv1.2 --max-time 180 "$node_origin/$node_archive" -o "$node_archive"
sha256sum -c selected.sha256
install -d -m 755 /opt/nextreport /opt/nextreport/node
tar -xJf "$node_archive" -C /opt/nextreport/node --strip-components=1 --no-same-owner --same-permissions

echo 'NextReport isolated Node version:'
/opt/nextreport/node/bin/node --version
echo 'Existing default Node version (unchanged):'
node --version
echo 'PREPARATION COMPLETE. Existing sites, services and DNS were not changed.'
