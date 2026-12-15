#!/usr/bin/env bash
set -euo pipefail
umask 077

control_dir=/opt/nextreport/control
node_bin=/opt/nextreport/node/bin
vercel_scope=project-nre
vercel_project=nre

if [ "$(id -u)" -ne 0 ] || [ ! -x "$node_bin/node" ]; then
  echo 'STOP: use the Hostinger root console after completing preparation.'
  exit 1
fi
if [ ! -d "$control_dir/vercel-auth" ]; then
  echo 'STOP: the Vercel login folder is missing. Complete the login step first.'
  exit 1
fi
install -d -m 700 "$control_dir"
cd "$control_dir"
vercel_cli() {
  PATH="$node_bin:$PATH" VERCEL_TELEMETRY_DISABLED=1 "$node_bin/npm" exec --yes --package=vercel@69.1.0 -- vercel --global-config "$control_dir/vercel-auth" "$@"
}

# Confirm the existing project first. This does not create a project or deploy.
vercel_cli project inspect "$vercel_project" --scope "$vercel_scope" > "$control_dir/project-inspect.txt"
echo "Verified existing Vercel project: $vercel_scope/$vercel_project"

if [ -f "$control_dir/production.env" ]; then
  previous_env="$control_dir/production.env.before-$(date -u +%Y%m%dT%H%M%SZ)"
  cp -p "$control_dir/production.env" "$previous_env"
  chmod 600 "$previous_env"
fi
vercel_cli env pull "$control_dir/production.env" --project "$vercel_project" --environment production --scope "$vercel_scope" --yes
chmod 600 "$control_dir/production.env"

# Parse without loading values into a process environment or printing them.
"$node_bin/node" - "$control_dir/production.env" <<'JS'
const {readFileSync}=require('node:fs');
const {parseEnv}=require('node:util');
const env=parseEnv(readFileSync(process.argv[2] || '/opt/nextreport/control/production.env','utf8'));
const withheld = Object.keys(env).filter(name => /\[(?:SENSITIVE|REDACTED)\]/i.test(env[name]));
const has=name=>typeof env[name]==='string'&&env[name].trim().length>0&&!withheld.includes(name);
console.log('Production export variable count:',Object.keys(env).length);
console.log('Withheld placeholder count:', withheld.length);
for (const name of withheld.sort()) console.log('WITHHELD: ' + name);
for(const name of ['DATABASE_URL','DIRECT_URL','AUTH_SECRET','NEXTAUTH_SECRET','META_TOKEN_ENCRYPTION_KEY','BLOB_READ_WRITE_TOKEN','RESEND_API_KEY','AUTH_GOOGLE_ID','AUTH_GOOGLE_SECRET','META_APP_ID','META_APP_SECRET','CRON_SECRET','REPORT_SCHEDULER_CRON_SECRET']) {
  console.log(name+': '+(has(name)?'PRESENT':'NOT EXPORTED / NOT CONFIGURED'));
}
if(withheld.length || !has('DATABASE_URL')||(!has('AUTH_SECRET')&&!has('NEXTAUTH_SECRET'))||!has('BLOB_READ_WRITE_TOKEN')) {
  console.log('STOP: withheld placeholders or missing core settings require recovery before deployment. Report only this summary; do not print the environment file.');
  process.exitCode=1;
} else {
  console.log('CHECK PASSED: no withheld placeholders; core settings present. Connectivity and provider access still need verification.');
}
JS
