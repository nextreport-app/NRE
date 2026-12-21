import importlib.util
from pathlib import Path
import tempfile
import unittest
p=Path(__file__).resolve().parent.parent/'hostinger-repair-compass-deploy.py'
s=importlib.util.spec_from_file_location('repair',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class RepairTests(unittest.TestCase):
 def test_preserves_active_rollback_or_running_releases(self):
  with tempfile.TemporaryDirectory() as d:
   r=Path(d)/('a'*40);r.mkdir();(r/'.git').mkdir();(r/'.git/HEAD').write_text('a'*40)
   for live,state,refs in [(r,'',[]),(Path(d)/'live','a'*40,[]),(Path(d)/'live','',[str(r/'job.cjs')])]:
    with self.assertRaisesRegex(RuntimeError,'active'):m.target_is_incomplete(r,'a'*40,live,state,refs)
   self.assertTrue(m.target_is_incomplete(r,'a'*40,Path(d)/'live','',[]))
   (r/'.next').mkdir();(r/'.next/BUILD_ID').write_text('built')
   self.assertFalse(m.target_is_incomplete(r,'a'*40,Path(d)/'live','',[]))
   self.assertFalse(m.target_is_incomplete(r,'a'*40,r,'a'*40,[str(r)]))
 def test_refuses_unrecognized_or_symlink_target(self):
  with tempfile.TemporaryDirectory() as d:
   root=Path(d);r=root/'target';r.mkdir()
   with self.assertRaisesRegex(RuntimeError,'unrecognized'):m.target_is_incomplete(r,'a'*40,root/'live','',[])
   link=root/'link';link.symlink_to(r)
   with self.assertRaisesRegex(RuntimeError,'symlink'):m.target_is_incomplete(link,'a'*40,root/'live','',[])
 def test_installer_download_matches_staging_source(self):
  import hashlib
  self.assertEqual(hashlib.sha256((p.parent/'hostinger-stage-release.py').read_bytes()).hexdigest(),m.NEW)

 def test_staging_uses_the_read_only_gate_from_the_pinned_release(self):
  p=Path(__file__).resolve().parent.parent/'hostinger-stage-release.py'
  spec=importlib.util.spec_from_file_location('stage',p);stage=importlib.util.module_from_spec(spec);spec.loader.exec_module(stage)
  commands=stage.commands(Path('/release'),'a'*40)
  self.assertEqual(commands[3][1],[stage.NODE,'/release/scripts/deploy/hostinger-migration-status.cjs'])
  self.assertNotIn('deploy',commands[3][1])
