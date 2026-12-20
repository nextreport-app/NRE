"""Current installers must authenticate their actual sibling payloads.
Historical migration scripts retain their immutable cutover input hashes.
"""
import ast
import hashlib
from pathlib import Path
import unittest
ROOT = Path(__file__).resolve().parent.parent
class InstallerPinTests(unittest.TestCase):
    def test_current_payload_manifests(self):
        for name in ['hostinger-prepare-backups.py', 'hostinger-prepare-autodeploy.py']:
            tree = ast.parse((ROOT/name).read_text())
            assignment = next(n for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'HASHES' for t in n.targets))
            for filename, entry in ast.literal_eval(assignment.value).items():
                with self.subTest(installer=name, payload=filename):
                    self.assertEqual(entry['sha256'], hashlib.sha256((ROOT/filename).read_bytes()).hexdigest())
    def test_current_timer_payload(self):
        tree = ast.parse((ROOT/'hostinger-prepare-timers.py').read_text())
        assignment = next(n for n in tree.body if isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'RUNNER_SHA256' for t in n.targets))
        self.assertEqual(ast.literal_eval(assignment.value), hashlib.sha256((ROOT/'hostinger-cron-runner.mjs').read_bytes()).hexdigest())
