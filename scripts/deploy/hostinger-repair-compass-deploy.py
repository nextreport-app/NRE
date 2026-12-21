#!/usr/bin/env python3
"""Repair the reviewed staging guard and preserve an incomplete target release. No database writes or app restart."""
import argparse
import datetime
import fcntl
import hashlib
import os
from pathlib import Path
import re
import subprocess
import urllib.request

ROOT=Path('/opt/nextreport')
OLD='48213061c9ba149ebe18249695e430a3450a3f370f557a5108855a2a8c02e2d8'
NEW='e9a9c2afa6f4b0906e16fcee1b0a81df75a2511d840dc29289a29070a583e83a'

def target_is_incomplete(release,commit,live,state,process_refs):
    if release.is_symlink():raise RuntimeError('Target release is a symlink; nothing moved.')
    if not release.exists():return False
    if release.resolve()==live.resolve() or commit in state or any(str(release) in ref for ref in process_refs):
        raise RuntimeError('Target is active, recorded for rollback or referenced by a process; nothing moved.')
    if (release/'.next/BUILD_ID').is_file():return False
    if not (release/'.git/HEAD').is_file() or (release/'.git/HEAD').read_text().strip()!=commit:
        raise RuntimeError('Incomplete release source is unrecognized; nothing moved.')
    return True

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--commit',required=True);args=p.parse_args()
    if os.geteuid()!=0 or not re.fullmatch('[a-f0-9]{40}',args.commit):raise SystemExit('STOP: use root and a full tested SHA.')
    os.umask(0o077)
    control=ROOT/'control';ops=ROOT/'ops';target=ops/'stage-release.py'
    for directory in [ROOT,control,ops]:
        if directory.is_symlink() or directory.stat().st_uid!=0 or directory.stat().st_mode & 0o022:raise SystemExit('STOP: installation directories must be root controlled.')
    locks=[]
    try:
        for name in ['github-deployment.lock','deployment.lock']:
            lock=(control/name).open('a');locks.append(lock);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if target.is_symlink() or target.stat().st_uid!=0 or target.stat().st_mode & 0o022:raise RuntimeError('Staging helper is not root controlled.')
        old=target.read_bytes()
        if hashlib.sha256(old).hexdigest() not in [OLD,NEW]:raise RuntimeError('Installed staging helper differs; no tooling replaced.')
        url=f'https://raw.githubusercontent.com/nextreport-app/NRE/{args.commit}/scripts/deploy/hostinger-stage-release.py'
        with urllib.request.urlopen(url,timeout=60) as response:raw=response.read(200000)
        if hashlib.sha256(raw).hexdigest()!=NEW:raise RuntimeError('Downloaded staging helper checksum differs.')
        live=Path(subprocess.check_output(['systemctl','show','nextreport','--property=WorkingDirectory','--value'],text=True).strip())
        if live.parent!=ROOT/'releases' or not live.is_dir():raise RuntimeError('Current live release could not be verified; nothing moved.')
        statefile=control/'deployment-current.json';state=statefile.read_text() if statefile.is_file() else ''
        refs=[]
        for proc in Path('/proc').iterdir():
            if not proc.name.isdigit():continue
            try:refs.extend([str((proc/'cwd').resolve(strict=True)),(proc/'cmdline').read_bytes().decode(errors='replace')])
            except (FileNotFoundError,ProcessLookupError):pass
        release=ROOT/'releases'/args.commit
        move=target_is_incomplete(release,args.commit,live,state,refs)
        stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        if old!=raw:
            (control/f'stage-helper-before-{stamp}.py').write_bytes(old)
            temporary=ops/f'.stage-release-{stamp}.tmp'
            with temporary.open('xb') as output:output.write(raw);output.flush();os.fsync(output.fileno())
            temporary.chmod(0o644);os.replace(temporary,target)
        if move:
            failed=ROOT/'failed-releases';failed.mkdir(mode=0o700,exist_ok=True)
            if failed.is_symlink() or failed.stat().st_uid!=0 or failed.stat().st_mode&0o077:raise RuntimeError('Failed-release archive must be root private.')
            release.rename(failed/f'{args.commit}-{stamp}')
            print('Incomplete target release preserved in the root-private failed-release archive.')
        log=control/f'stage-{args.commit[:12]}.log'
        if not release.exists() and log.exists():
            if log.is_symlink() or not log.is_file():raise RuntimeError('Unexpected stage log path; nothing overwritten.')
            log.rename(control/f'stage-{args.commit[:12]}-preserved-{stamp}.log')
        print('STAGING GUARD READY. Legacy history stays intact. No migrations, app restart, jobs or emails invoked. Run the restricted deployer next.')
    except Exception as error:
        reason=str(error) if isinstance(error,RuntimeError) else type(error).__name__
        raise SystemExit('STOP: '+reason)
    finally:
        for lock in reversed(locks):lock.close()

if __name__=='__main__':main()
