import importlib.util
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('net_https', Path(__file__).resolve().parent.parent/'hostinger-prepare-net-https.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

@unittest.skipUnless(shutil.which('openssl'), 'OpenSSL required')
class CertificateTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.root = Path(cls.temp.name)
        cls.material = []
        for name, host in [('good', 'nextreport.net'), ('wrong', 'example.org')]:
            key, cert = cls.root/(name+'.key'), cls.root/(name+'.pem')
            subprocess.run(['openssl','req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-nodes','-keyout',str(key),'-out',str(cert),'-days','2','-subj','/CN='+host,'-addext','subjectAltName=DNS:'+host+',DNS:*.'+host], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            cls.material.append((cert.read_bytes(), key.read_bytes()))

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    def test_matching_certificate_and_key_cover_both_hosts(self):
        module.validate(*self.material[0])

    def test_wrong_domain_rejected(self):
        with self.assertRaises(module.PreparationError):
            module.validate(*self.material[1])

    def test_wrong_private_key_rejected(self):
        with self.assertRaisesRegex(module.PreparationError, 'do not match'):
            module.validate(self.material[0][0], self.material[1][1])

    def test_invalid_material_never_printed(self):
        with self.assertRaises(module.PreparationError) as error:
            module.validate(b'PRIVATE TEST CONTENT', b'PRIVATE TEST CONTENT')
        self.assertNotIn('PRIVATE TEST CONTENT', str(error.exception))

    def test_atomic_write_restricts_private_key(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder)/'key'
            module.atomic(target, b'test-only', 0o600)
            self.assertEqual(target.stat().st_mode & 0o777, 0o600)
            self.assertEqual(target.read_bytes(), b'test-only')

    def test_missing_uploads_do_not_change_nginx(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(module, 'TRANSFER', Path(folder)), patch.object(module.os, 'geteuid', return_value=0), patch('builtins.open') as opened, patch.object(module.fcntl, 'flock'), patch.object(module, 'command') as command:
            with self.assertRaisesRegex(module.PreparationError, 'Upload both'):
                module.main()
            command.assert_not_called()

    def test_staging_has_no_upstream_or_email_or_app_mutation(self):
        self.assertIn('return 503', module.CONFIG)
        self.assertIn('noindex, nofollow', module.CONFIG)
        self.assertIn('nextreport.net www.nextreport.net', module.CONFIG)
        self.assertNotIn('proxy_pass', module.CONFIG)
        self.assertNotIn('server_name nextreport.in', module.CONFIG)

if __name__ == '__main__':
    unittest.main()
