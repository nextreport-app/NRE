#!/usr/bin/env python3
"""Prepare a forced-command deployment account; no SSH daemon changes or live app deployment."""
import argparse
import hashlib
import os
from pathlib import Path
import pwd
import re
import shutil
import subprocess
import urllib.request

HASHES = {
  "hostinger-stage-release.py": {
    "sha256": "e9a9c2afa6f4b0906e16fcee1b0a81df75a2511d840dc29289a29070a583e83a",
    "target": "stage-release.py"
  },
  "hostinger-activate-release.py": {
    "sha256": "e7a233a7753158bc19e2f6505bdb47da4bf445a95ba17b0d09d157e6fb4c5863",
    "target": "activate-release.py"
  },
  "hostinger-wait-ready.py": {
    "sha256": "57be35a0c72d5716f83a7f024e8ac83a2533cfedb067b3d4f6db14adf3d4e240",
    "target": "wait-ready.py"
  },
  "hostinger-github-deploy-request.py": {
    "sha256": "236e65ea617531da0e6f4caad2223803aabdbf5b9d084e0c55a2e002c62a8ed7",
    "target": "github-deploy-request.py"
  },
  "hostinger-github-deploy-root.py": {
    "sha256": "0d8581a89160a46cd83466fb723325797459bc4300f1f4803c3b1ee41365fb69",
    "target": "github-deploy-root.py"
  }
}
EXPECTED_FINGERPRINT = 'SHA256:gjRw95MNPgwQF1At4A5oIKlF+KZcW+/wOivDgBOv46c'
USER = 'nextreport-deploy'
CONTROL = Path('/opt/nextreport/control')
OPS = Path('/opt/nextreport/ops')


def write(path, content, mode=0o644):
    fd = os.open(path,os.O_WRONLY | os.O_CREAT | os.O_EXCL,mode)
    os.fchmod(fd,mode)
    with os.fdopen(fd,'w') as handle:
        handle.write(content)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--commit',required=True)
    args = parser.parse_args()
    if os.geteuid() != 0 or not re.fullmatch('[a-f0-9]{40}',args.commit):
        raise SystemExit('STOP: use the root console and a full source SHA.')
    for binary in ['/usr/bin/sudo','/usr/bin/ssh-keygen','/usr/sbin/useradd','/usr/sbin/visudo']:
        if not Path(binary).is_file():
            raise SystemExit('STOP: a required system tool is missing: ' + binary)
    if not (CONTROL / 'production.hostinger.env').is_file():
        raise SystemExit('STOP: application setup is incomplete.')
    try:
        pwd.getpwnam(USER)
        raise SystemExit('STOP: deployment account already exists; nothing replaced.')
    except KeyError:
        pass
    transfer = pwd.getpwnam('nextreport-transfer')
    key = CONTROL / 'github-deploy-key'
    sudoers = Path('/etc/sudoers.d/nextreport-deploy')
    readiness = Path('/etc/systemd/system/nextreport.service.d/readiness.conf')
    export = Path(transfer.pw_dir) / 'github-deployment'
    for path in [key,key.with_suffix('.pub'),sudoers,readiness,export,*[OPS / item['target'] for item in HASHES.values()]]:
        if path.exists() or path.is_symlink():
            raise SystemExit('STOP: deployment setup files already exist; no secrets or tooling replaced.')
    host_public = Path('/etc/ssh/ssh_host_ed25519_key.pub')
    fingerprint = subprocess.check_output(['/usr/bin/ssh-keygen','-lf',str(host_public),'-E','sha256'],text=True)
    if EXPECTED_FINGERPRINT not in fingerprint:
        raise SystemExit('STOP: SSH host fingerprint differs from the verified migration fingerprint.')
    contents = {}
    for name,item in HASHES.items():
        try:
            with urllib.request.urlopen(f'https://raw.githubusercontent.com/nextreport-app/NRE/{args.commit}/scripts/deploy/{name}',timeout=60) as response:
                raw = response.read(200000)
        except Exception:
            raise SystemExit('STOP: deployment tool download failed.')
        if hashlib.sha256(raw).hexdigest() != item['sha256']:
            raise SystemExit('STOP: deployment tool checksum mismatch.')
        contents[item['target']] = raw.decode()
    os.umask(0o077)
    OPS.mkdir(mode=0o755,exist_ok=True)
    OPS.chmod(0o755)
    for name,text in contents.items():
        write(OPS / name,text,0o755 if name == 'github-deploy-root.py' else 0o644)
    readiness.parent.mkdir(mode=0o755,exist_ok=True)
    write(readiness,'[Service]\nExecStartPost=/usr/bin/python3 /opt/nextreport/ops/wait-ready.py\nTimeoutStartSec=90\n')
    subprocess.run(['/usr/bin/ssh-keygen','-q','-t','ed25519','-N','','-C','nextreport-github-deploy','-f',str(key)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    key.chmod(0o600)
    subprocess.run(['/usr/sbin/useradd','--system','--user-group','--create-home','--home-dir','/var/lib/nextreport-deploy','--shell','/bin/sh',USER],check=True)
    account = pwd.getpwnam(USER)
    home = Path(account.pw_dir)
    home.chmod(0o700)
    ssh = home / '.ssh'
    ssh.mkdir(mode=0o700)
    os.chown(ssh,account.pw_uid,account.pw_gid)
    auth = ssh / 'authorized_keys'
    public = key.with_suffix('.pub').read_text().strip()
    write(auth,'restrict,command="/usr/bin/python3 /opt/nextreport/ops/github-deploy-request.py" ' + public + '\n',0o600)
    os.chown(auth,account.pw_uid,account.pw_gid)
    write(sudoers,USER + ' ALL=(root) NOPASSWD: /opt/nextreport/ops/github-deploy-root.py *\n',0o440)
    subprocess.run(['/usr/sbin/visudo','-cf',str(sudoers)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    export.mkdir(mode=0o700)
    os.chown(export,transfer.pw_uid,transfer.pw_gid)
    private_export = export / 'nextreport-hostinger-deploy-key'
    shutil.copyfile(key,private_export)
    private_export.chmod(0o600)
    os.chown(private_export,transfer.pw_uid,transfer.pw_gid)
    known_export = export / 'nextreport-hostinger-known-hosts'
    fields = host_public.read_text().split()
    write(known_export,'82.25.105.109 ' + fields[0] + ' ' + fields[1] + '\n',0o600)
    os.chown(known_export,transfer.pw_uid,transfer.pw_gid)
    print('Restricted GitHub deployment account and health-checked deploy/rollback tools prepared.')
    print('Root SSH and existing SSH daemon configuration were not changed.')
    print('Two private transfer files are ready under /home/nextreport-transfer/github-deployment/.')
    print('No live app restart or deployment performed. Configure GitHub secrets before merging the deployment workflow.')


if __name__ == '__main__':
    main()
