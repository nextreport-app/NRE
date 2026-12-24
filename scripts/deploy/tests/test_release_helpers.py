import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, MagicMock
ROOT=Path(__file__).resolve().parent.parent


def load(name):
    s=importlib.util.spec_from_file_location(name,ROOT/name)
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
    return m


class ReleaseTests(unittest.TestCase):
    def test_readiness_uses_local_listener_and_public_host_without_credentials(self):
        m=load('hostinger-wait-ready.py')
        response=MagicMock();response.__enter__.return_value.status=200
        with patch.object(m.urllib.request.OpenerDirector,'open',return_value=response) as request:
            self.assertTrue(m.wait_ready())
        self.assertEqual([x.args[0].full_url for x in request.call_args_list],['http://127.0.0.1:3001/','http://127.0.0.1:3001/login'])
        self.assertTrue(all(x.args[0].get_header('Host')=='nextreport.net' for x in request.call_args_list))

    def test_readiness_rejects_redirect_to_healthy_home(self):
        from io import BytesIO
        from urllib.response import addinfourl
        from email.message import Message
        m=load('hostinger-wait-ready.py')
        def reply(request):
            headers=Message()
            redirect=request.selector=='/login'
            if redirect:
                headers['Location']='/'
            response=addinfourl(BytesIO(b''),headers,request.full_url,302 if redirect else 200)
            response.msg='Found' if redirect else 'OK'
            return response
        with patch.object(m.urllib.request.HTTPHandler,'http_open',side_effect=reply) as http, \
             patch.object(m.time,'monotonic',side_effect=[0,0,2]), patch.object(m.time,'sleep'):
            self.assertFalse(m.wait_ready(timeout=1))
        self.assertEqual([call.args[0].selector for call in http.call_args_list],['/','/login'])

    def test_activation_config_keeps_runtime_unprivileged_service_and_loopback_port(self):
        m=load('hostinger-activate-release.py')
        config=m.release_configuration(Path('/opt/nextreport/releases')/('a'*40))
        self.assertIn('--hostname 127.0.0.1 --port 3001',config)
        self.assertIn('ExecStart=\nExecStart=',config)
        self.assertNotIn('migrate',config)
        with tempfile.TemporaryDirectory() as d:
            target=Path(d)/'state.json'
            m.atomic(target,'first',0o600);m.atomic(target,'second',0o600)
            self.assertEqual(target.read_text(),'second')
            self.assertEqual(target.stat().st_mode & 0o777,0o600)




class RestrictedDeploymentTests(unittest.TestCase):
    def test_ssh_command_cannot_be_used_as_a_shell(self):
        m=load('hostinger-github-deploy-request.py')
        self.assertEqual(m.requested_commit('deploy '+'a'*40),'a'*40)
        for command in ['sh','deploy main','deploy '+'a'*40+'; whoami','deploy '+'a'*40+'\n','scp -f /root/key','',None]:
            with self.assertRaises(ValueError): m.requested_commit(command)

    def test_superseded_main_revision_never_stages_or_activates(self):
        m=load('hostinger-github-deploy-root.py')
        with tempfile.TemporaryDirectory() as d, patch.object(m,'CONTROL',Path(d)), patch.object(m.os,'geteuid',return_value=0), patch.dict(m.os.environ,{'SUDO_USER':'nextreport-deploy'}), patch.object(m.sys,'argv',['deploy','b'*40]), patch.object(m,'main_revision',return_value='a'*40), patch.object(m.subprocess,'run') as run:
            m.main()
            run.assert_not_called()

    def test_newer_main_after_build_prevents_activation(self):
        m=load('hostinger-github-deploy-root.py')
        with tempfile.TemporaryDirectory() as d, patch.object(m,'CONTROL',Path(d)), patch.object(m.os,'geteuid',return_value=0), patch.dict(m.os.environ,{'SUDO_USER':'nextreport-deploy'}), patch.object(m.sys,'argv',['deploy','a'*40]), patch.object(m,'main_revision',side_effect=['a'*40,'b'*40]), patch.object(m.subprocess,'run') as run:
            m.main()
            self.assertEqual(run.call_count,1)
            self.assertIn('stage-release.py',' '.join(run.call_args.args[0]))
            self.assertNotIn('activate-release.py',' '.join(run.call_args.args[0]))


if __name__ == '__main__': unittest.main()
