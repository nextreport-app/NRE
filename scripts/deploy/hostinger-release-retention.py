#!/usr/bin/env python3
"""NextReport release maintenance: dry-run by default; --apply retires old build artifacts only."""
import argparse
from contextlib import ExitStack
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import time

ROOT = Path('/opt/nextreport')
CONTROL = ROOT / 'control'
RELEASES = ROOT / 'releases'
STATE = CONTROL / 'deployment-current.json'
KEEP_BUILT = 5
MIN_AGE = 3600
MARKER = '# Managed by NextReport release retention v1'
SERVICE = MARKER + '''
[Unit]
Description=Retire obsolete NextReport build artifacts
After=nextreport.service
[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/python3 /opt/nextreport/ops/release-retention.py --apply
Nice=15
IOSchedulingClass=idle
UMask=0077
'''
TIMER = MARKER + '''
[Unit]
Description=Check NextReport release retention every 15 minutes
[Timer]
OnBootSec=10min
OnUnitActiveSec=15min
RandomizedDelaySec=60
[Install]
WantedBy=timers.target
'''


class MaintenanceError(Exception):
    pass


def release_id(path):
    try:
        relative = Path(path).relative_to(RELEASES)
    except ValueError:
        return None
    name = relative.parts[0] if relative.parts else ''
    return name if re.fullmatch('[a-f0-9]{40}', name) else None


def referenced_releases(text):
    return set(re.findall(re.escape(str(RELEASES)) + r'/([a-f0-9]{40})(?=[/\s"\']|$)', text))


def running_releases(proc=Path('/proc')):
    protected = set()
    for entry in proc.iterdir():
        if not entry.name.isdigit():
            continue
        try:
            name = release_id(os.readlink(entry / 'cwd'))
            if name:
                protected.add(name)
            protected.update(referenced_releases((entry / 'cmdline').read_bytes().replace(b'\0', b' ').decode(errors='replace')))
        except (FileNotFoundError, ProcessLookupError):
            continue  # Process exited during inventory.
        except PermissionError as error:
            raise MaintenanceError('Cannot inspect running processes; no cleanup performed.') from error
    return protected


def protected_releases(live, process_ids):
    name = release_id(live)
    if not name or Path(live) != RELEASES / name:
        raise MaintenanceError('Live working directory is not a recognized release.')
    if not STATE.is_file() or STATE.is_symlink():
        raise MaintenanceError('Deployment rollback record is missing or unsafe.')
    try:
        state = json.loads(STATE.read_text())
        if not isinstance(state['activeOverride'], str) or not isinstance(state['previousOverride'], (str, type(None))):
            raise ValueError()
        # No guessing when the systemd working directory and recorded state disagree.
        if name not in referenced_releases(state['activeOverride']):
            raise ValueError()
        ids = {name} | process_ids | referenced_releases(state['previousOverride'] or '')
        for candidate in ids:
            path = RELEASES / candidate
            if path.is_symlink() or not path.is_dir() or not (path / '.next/BUILD_ID').is_file() or not (path / 'node_modules/next/dist/bin/next').is_file():
                raise ValueError()
        return ids
    except (KeyError, TypeError, ValueError, OSError) as error:
        raise MaintenanceError('Live/rollback/process release could not be verified; nothing removed.') from error


def completed_releases():
    result = []
    for path in RELEASES.iterdir():
        if not re.fullmatch('[a-f0-9]{40}', path.name) or path.is_symlink() or not path.is_dir():
            continue
        head = path / '.git/HEAD'
        build = path / '.next/BUILD_ID'
        if head.is_symlink() or build.is_symlink():
            continue
        if head.is_file() and build.is_file() and head.read_text().strip() == path.name:
            result.append(path)
    return sorted(result, key=lambda path: (path / '.next/BUILD_ID').stat().st_mtime, reverse=True)


def plan(protected, now=None):
    now = time.time() if now is None else now
    built = completed_releases()
    keep = protected | {path.name for path in built[:KEEP_BUILT]}
    candidates = [path for path in built if path.name not in keep and now - (path / '.next/BUILD_ID').stat().st_mtime >= MIN_AGE]
    return keep, candidates


def mount_points():
    def unescape(value):
        return re.sub(r'\\([0-7]{3})', lambda match: chr(int(match[1], 8)), value)
    return [Path(unescape(line.split()[4])) for line in Path('/proc/self/mountinfo').read_text().splitlines()]


def artifact_paths(release, mounts):
    result = []
    for name in ['node_modules', '.next']:
        target = release / name
        if target.is_symlink():
            raise MaintenanceError('Build directory is symlinked; cleanup stopped.')
        if not target.exists():
            continue  # Resume a previously interrupted artifact cleanup.
        if not target.is_dir():
            raise MaintenanceError('Build artifact root is not a directory.')
        if any(point == target or target in point.parents for point in mounts):
            raise MaintenanceError('A build directory contains a mount; cleanup stopped.')
        result.append(target)
    return result


def artifact_bytes(paths):
    output = subprocess.check_output(['/usr/bin/du', '-s', '-B1', '--', *map(str, paths)], text=True)
    return sum(int(line.split()[0]) for line in output.splitlines())


def retire(release, mounts):
    # rmtree with dir_fd avoids following a swapped release-directory symlink.
    if not shutil.rmtree.avoids_symlink_attacks:
        raise MaintenanceError('This Python does not provide safe directory removal.')
    paths = artifact_paths(release, mounts)
    fd = os.open(release, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        if os.fstat(fd).st_ino != release.lstat().st_ino:
            raise MaintenanceError('Release changed during cleanup.')
        for target in paths:
            # A symlink is never accepted as an artifact root, including between checks.
            if not stat.S_ISDIR(os.stat(target.name, dir_fd=fd, follow_symlinks=False).st_mode):
                raise MaintenanceError('Build directory changed during cleanup.')
            shutil.rmtree(target.name, dir_fd=fd)
    finally:
        os.close(fd)


def health_check():
    result = subprocess.run(['/usr/bin/python3', str(ROOT / 'ops/wait-ready.py')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)
    if result.returncode:
        raise MaintenanceError('Application health check did not pass; no service restart was attempted.')


def write_atomic(path, data, mode):
    temporary = path.with_name(path.name + '.' + str(os.getpid()) + '.tmp')
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    try:
        with os.fdopen(fd, 'wb') as handle:
            os.fchmod(handle.fileno(), mode)
            handle.write(data)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def verify_install_directory(directory):
    info = directory.stat()
    if directory.is_symlink() or info.st_uid != 0 or info.st_mode & 0o022:
        raise MaintenanceError('Maintenance installation directory is not root-controlled.')


def install(units=Path('/etc/systemd/system')):
    ops = ROOT / 'ops'
    for directory in [ops, units]:
        verify_install_directory(directory)
    helper = ops / 'release-retention.py'
    service = units / 'nextreport-release-retention.service'
    timer = units / 'nextreport-release-retention.timer'
    for path, marker in [(helper, b'NextReport release maintenance'), (service, MARKER.encode()), (timer, MARKER.encode())]:
        if path.is_symlink() or (path.exists() and (path.stat().st_uid != 0 or marker not in path.read_bytes()[:300])):
            raise MaintenanceError('An existing maintenance file is unrecognized; nothing replaced.')
    write_atomic(helper, Path(__file__).read_bytes(), 0o755)
    write_atomic(service, SERVICE.encode(), 0o644)
    write_atomic(timer, TIMER.encode(), 0o644)
    subprocess.run(['systemctl', 'daemon-reload'], check=True, timeout=30)
    subprocess.run(['systemctl', 'enable', '--now', timer.name], check=True, timeout=30)
    print('Automatic release retention enabled: every 15 minutes, without restarting the app.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Delete only approved old node_modules and .next directories.')
    parser.add_argument('--install', action='store_true', help='Install root-owned helper and recurring systemd maintenance timer.')
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise MaintenanceError('Use the Hostinger root console.')
    os.umask(0o077)
    for path in [ROOT, CONTROL, RELEASES]:
        if path.is_symlink() or not path.is_dir():
            raise MaintenanceError('Expected real NextReport directories are missing.')
    with ExitStack() as stack:
        for name in ['github-deployment.lock', 'deployment.lock', 'release-retention.lock']:
            lock = stack.enter_context((CONTROL / name).open('a'))
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print('SKIPPED: a deployment or maintenance run is active. Try again after it finishes.')
                return
        live = subprocess.check_output(['systemctl', 'show', 'nextreport', '--property=WorkingDirectory', '--value'], text=True).strip()
        protected = protected_releases(live, running_releases())
        keep, candidates = plan(protected)
        mounts = mount_points()
        approved = [(path, artifact_paths(path, mounts)) for path in candidates]
        estimate = sum(artifact_bytes(paths) for _, paths in approved)
        before = shutil.disk_usage(ROOT).free
        print('Protected: active app, recorded rollback, running jobs, newest five built releases and builds younger than one hour.')
        print(f'Old release builds eligible: {len(candidates)}; estimated reclaimable: {estimate / 2**30:.2f} GiB.')
        print(f'Free space before: {before / 2**30:.2f} GiB.')
        if args.apply:
            health_check()
            for path, _ in approved:
                retire(path, mounts)
                print('Retired build artifacts: ' + path.name[:12])
            health_check()
            after = shutil.disk_usage(ROOT).free
            write_atomic(CONTROL / 'release-retention-status.json', json.dumps({'checkedAt': time.time(), 'retiredBuilds': len(candidates), 'estimatedBytes': estimate, 'freeBytes': after, 'keptReleases': sorted(keep)}).encode(), 0o600)
            print(f'Free space after: {after / 2**30:.2f} GiB; net freed: {(after - before) / 2**30:.2f} GiB.')
            if after < 8 * 2**30:
                print('WARNING: less than 8 GiB remains; investigate other storage before another build.')
            print('Cleanup complete. Reports, databases, backups, configuration and release source code were not targeted. App health checks passed.')
        else:
            print('DRY RUN: nothing deleted. Use --apply to retire these build artifacts.')
        if args.install:
            install()


if __name__ == '__main__':
    try:
        main()
    except MaintenanceError as error:
        raise SystemExit('STOP: ' + str(error))
    except (OSError, ValueError, subprocess.SubprocessError):
        raise SystemExit('STOP: release maintenance could not finish safely. No app restart or database changes performed; inspect the read-only inventory before retrying.')
