import importlib.util
import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent


def module(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / name)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


class RetentionTests(unittest.TestCase):
    def setUp(self):
        private = tempfile.TemporaryDirectory()
        self.addCleanup(private.cleanup)
        self.base = Path(private.name)
        self.backup = module('hostinger-backup.py')
        self.restore = module('hostinger-backup-restore.py')
        self.restore.BACKUPS = self.base
        self.backup.configuration = lambda: {'BLOB_READ_WRITE_TOKEN': 'fixture'}
        self.good = [self.fixture(i) for i in range(1, 15)]

    def fixture(self, day, restored=True):
        path = self.base / f'nextreport-202612{day:02}T020000Z.tar.enc'
        path.write_bytes(f'snapshot {day}'.encode())
        path.chmod(0o600)
        latest = dict(file=str(path), encryptedBytes=path.stat().st_size,
                      encryptedSha256=self.backup.sha256(path), offServerVerified=True,
                      release='/opt/nextreport/releases/fixture',
                      blobPath='nextreport-backups/' + path.name, blobEtag=f'version-{day}')
        data = dict(latest)
        if restored:
            data['restoredSha256'] = latest['encryptedSha256']
        receipt = path.with_suffix('.json')
        receipt.write_text(json.dumps(data))
        receipt.chmod(0o600)
        return latest

    def retain(self, latest):
        self.restore.retain_restored(self.backup, latest, None)

    def test_only_paired_restored_receipts_count(self):
        # A legacy snapshot, two unconfirmed uploads and two missed restores.
        unknown = [self.fixture(i, False) for i in (0, 15, 16, 17, 18)]
        for item in unknown[1:3]:
            Path(item['file']).with_suffix('.json').unlink()
        latest = self.fixture(19, False)
        with patch.object(self.restore.subprocess, 'run') as run:
            run.return_value = SimpleNamespace(stdout=json.dumps({'pruned':[self.good[0]['blobPath']]}))
            self.retain(latest)
            run.assert_called_once()
            self.assertEqual(run.call_args.args[0][-1], '--prune-restored')
            payload = json.loads(run.call_args.kwargs['input'])
            self.assertEqual(len(payload), 15)
            self.assertTrue(all(set(row) == {'pathname', 'size', 'etag'} for row in payload))
        self.assertFalse(Path(self.good[0]['file']).exists())
        for item in [*self.good[1:], *unknown, latest]:
            self.assertTrue(Path(item['file']).exists())
        self.assertEqual(len(self.restore.retention_inventory(self.backup.sha256)), 14)
        self.assertEqual(Path(latest['file']).with_suffix('.json').stat().st_mode & 0o777, 0o600)

    def test_unknown_deletion_result_never_prunes_locally(self):
        latest = self.fixture(15, False)
        with patch.object(self.restore.subprocess, 'run') as run:
            run.side_effect = subprocess.TimeoutExpired('fixture', 1)
            with self.assertRaises(subprocess.TimeoutExpired):
                self.retain(latest)
            run.side_effect = None
            run.return_value = SimpleNamespace(stdout='{"pruned":["unexpected"]}')
            with self.assertRaises(RuntimeError):
                self.retain(latest)
        self.assertEqual(len(list(self.base.glob('*.enc'))), 15)

    def test_unsafe_or_corrupt_receipts_stop_retention(self):
        latest = self.fixture(15, False)
        path = Path(self.good[0]['file'])
        receipt = path.with_suffix('.json')
        with patch.object(self.restore.subprocess, 'run') as run:
            receipt.chmod(0o644)
            with self.assertRaises(RuntimeError):
                self.retain(latest)
            receipt.chmod(0o600)
            path.write_bytes(b'X' * path.stat().st_size)
            with self.assertRaises(RuntimeError):
                self.retain(latest)
            run.assert_not_called()
        self.assertEqual(len(list(self.base.glob('*.enc'))), 15)
