import importlib.util
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

SOURCE = Path(__file__).resolve().parent.parent / 'hostinger-release-retention.py'


def load():
    spec = importlib.util.spec_from_file_location('retention', SOURCE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class RetentionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.m = load()
        self.m.ROOT = Path(self.temp.name)
        self.m.RELEASES = self.m.ROOT / 'releases'
        self.m.CONTROL = self.m.ROOT / 'control'
        self.m.STATE = self.m.CONTROL / 'deployment-current.json'
        self.m.RELEASES.mkdir()
        self.m.CONTROL.mkdir()
        self.paths = []
        for index in range(12):
            path = self.m.RELEASES / f'{index:040x}'
            for directory in ['.git', '.next', 'node_modules/next/dist/bin', 'reports']:
                (path / directory).mkdir(parents=True)
            (path / '.git/HEAD').write_text(path.name)
            (path / '.next/BUILD_ID').write_text('built')
            (path / 'node_modules/next/dist/bin/next').write_text('runtime')
            (path / 'reports/preserved.pptx').write_text('customer report')
            (path / '.env').write_text('private settings')
            os.utime(path / '.next/BUILD_ID', (100000 + index, 100000 + index))
            self.paths.append(path)
        self.m.STATE.write_text(json.dumps({'activeOverride': f'WorkingDirectory={self.paths[0]}\n', 'previousOverride': f'WorkingDirectory={self.paths[1]}\n'}))

    def test_plan_keeps_live_rollback_jobs_and_five_newest(self):
        protected = self.m.protected_releases(str(self.paths[0]), {self.paths[2].name})
        keep, candidates = self.m.plan(protected)
        self.assertEqual(candidates, list(reversed(self.paths[3:7])))
        self.assertEqual(len(keep), 8)

    def test_young_incomplete_unknown_and_symlinked_releases_are_preserved(self):
        os.utime(self.paths[3] / '.next/BUILD_ID', None)
        (self.paths[4] / '.next/BUILD_ID').unlink()
        (self.paths[5] / '.git/HEAD').write_text('ref: refs/heads/main')
        foreign = self.m.ROOT / 'other-site'
        foreign.mkdir()
        (self.m.RELEASES / ('f' * 40)).symlink_to(foreign)
        _, candidates = self.m.plan({path.name for path in self.paths[:3]})
        self.assertNotIn(self.paths[3], candidates)
        self.assertNotIn(self.paths[4], candidates)
        self.assertNotIn(self.paths[5], candidates)
        self.assertTrue(foreign.is_dir())

    def test_missing_or_inconsistent_rollback_state_refuses_cleanup(self):
        self.m.STATE.write_text('{}')
        with self.assertRaises(self.m.MaintenanceError):
            self.m.protected_releases(str(self.paths[0]), set())
        self.m.STATE.unlink()
        with self.assertRaises(self.m.MaintenanceError):
            self.m.protected_releases(str(self.paths[0]), set())

    def test_unknown_live_directory_is_never_guessed(self):
        with self.assertRaises(self.m.MaintenanceError):
            self.m.protected_releases('/var/www/another-site', set())

    def test_retire_deletes_only_builds_and_keeps_customer_files_and_code(self):
        path = self.paths[3]
        (path / 'source.ts').write_text('source')
        self.m.retire(path, [])
        self.assertFalse((path / '.next').exists())
        self.assertFalse((path / 'node_modules').exists())
        for name in ['source.ts', 'reports/preserved.pptx', '.env', '.git/HEAD']:
            self.assertTrue((path / name).is_file())
        self.assertTrue((self.paths[0] / 'node_modules').is_dir())

    def test_external_symlink_and_nested_mount_are_not_deleted(self):
        import shutil
        path = self.paths[3]
        shutil.rmtree(path / 'node_modules')
        outside = self.m.ROOT / 'outside'
        outside.mkdir()
        (outside / 'keep').write_text('safe')
        (path / 'node_modules').symlink_to(outside)
        with self.assertRaises(self.m.MaintenanceError):
            self.m.retire(path, [])
        self.assertTrue((outside / 'keep').exists())
        with self.assertRaises(self.m.MaintenanceError):
            self.m.artifact_paths(self.paths[4], [self.paths[4] / '.next/mounted'])

    def test_nested_symlink_is_unlinked_without_following_it(self):
        outside = self.m.ROOT / 'external'
        outside.mkdir()
        (outside / 'keep').write_text('safe')
        (self.paths[3] / 'node_modules/link').symlink_to(outside)
        self.m.retire(self.paths[3], [])
        self.assertEqual((outside / 'keep').read_text(), 'safe')

    def test_running_job_is_found_from_cwd_or_command_path(self):
        proc = self.m.ROOT / 'proc'
        proc.mkdir()
        pid = proc / '100'
        pid.mkdir()
        (pid / 'cwd').symlink_to(self.paths[3])
        (pid / 'cmdline').write_bytes(f'node\0{self.paths[4]}/job.js\0'.encode())
        self.assertEqual(self.m.running_releases(proc), {self.paths[3].name, self.paths[4].name})

    def test_default_dry_run_never_deletes_or_installs(self):
        with patch('sys.argv', ['retention']), patch.object(self.m.os, 'geteuid', return_value=0), patch.object(self.m, 'running_releases', return_value=set()), patch.object(self.m.subprocess, 'check_output', return_value=str(self.paths[0])), patch.object(self.m, 'mount_points', return_value=[]), patch.object(self.m, 'artifact_bytes', return_value=1024), patch.object(self.m, 'health_check') as health, patch.object(self.m, 'retire') as retire, patch.object(self.m, 'install') as install:
            self.m.main()
            health.assert_not_called()
            retire.assert_not_called()
            install.assert_not_called()

    def test_apply_is_repeatable_and_leaves_protected_artifacts(self):
        with patch('sys.argv', ['retention', '--apply']), patch.object(self.m.os, 'geteuid', return_value=0), patch.object(self.m, 'running_releases', return_value={self.paths[2].name}), patch.object(self.m.subprocess, 'check_output', return_value=str(self.paths[0])), patch.object(self.m, 'mount_points', return_value=[]), patch.object(self.m, 'artifact_bytes', return_value=1024), patch.object(self.m, 'health_check') as health:
            self.m.main()
            self.m.main()
            self.assertEqual(health.call_count, 4)
            for index, path in enumerate(self.paths):
                self.assertEqual((path / '.next').exists(), index < 3 or index >= 7)
                self.assertTrue((path / 'reports/preserved.pptx').is_file())

    def test_active_deployment_skips_before_inventory(self):
        import fcntl
        with (self.m.CONTROL / 'github-deployment.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            with patch('sys.argv', ['retention', '--apply']), patch.object(self.m.os, 'geteuid', return_value=0), patch.object(self.m.subprocess, 'check_output') as inventory:
                self.m.main()
                inventory.assert_not_called()

    def test_install_writes_managed_timer_without_restarting_app(self):
        ops, units = self.m.ROOT / 'ops', self.m.ROOT / 'units'
        ops.mkdir(); units.mkdir()
        with patch.object(self.m, 'verify_install_directory'), patch.object(self.m.subprocess, 'run') as run:
            self.m.install(units=units)
            self.assertEqual((ops / 'release-retention.py').stat().st_mode & 0o777, 0o755)
            self.assertIn('OnUnitActiveSec=15min', (units / 'nextreport-release-retention.timer').read_text())
            self.assertEqual([call.args[0] for call in run.call_args_list], [['systemctl', 'daemon-reload'], ['systemctl', 'enable', '--now', 'nextreport-release-retention.timer']])
            self.assertTrue((units / 'nextreport-release-retention.service').read_text().startswith(self.m.MARKER))

    def test_install_refuses_unrecognized_existing_files(self):
        ops, units = self.m.ROOT / 'ops', self.m.ROOT / 'units'
        ops.mkdir(); units.mkdir()
        (ops / 'release-retention.py').write_text('unrelated existing tool')
        with patch.object(self.m, 'verify_install_directory'), patch.object(self.m.subprocess, 'run') as run:
            with self.assertRaises(self.m.MaintenanceError):
                self.m.install(units=units)
            self.assertEqual((ops / 'release-retention.py').read_text(), 'unrelated existing tool')
            run.assert_not_called()

    def test_no_app_restart_or_database_command_in_installer(self):
        self.assertIn('OnUnitActiveSec=15min', self.m.TIMER)
        self.assertIn('--apply', self.m.SERVICE)
        self.assertNotIn('restart', self.m.SERVICE)
        source = SOURCE.read_text()
        self.assertNotIn("'restart'", source)
        self.assertNotIn('migrate deploy', source)


if __name__ == '__main__':
    unittest.main()
