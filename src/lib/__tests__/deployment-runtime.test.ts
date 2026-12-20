import {afterEach,expect,it,vi} from 'vitest';
vi.mock('node:fs',()=>({readFileSync:vi.fn()}));
import {readFileSync} from 'node:fs';
import {currentDeployment} from '../deployment-runtime';
const sha='a'.repeat(40);
afterEach(()=>{vi.restoreAllMocks();vi.clearAllMocks();vi.unstubAllEnvs();});
function selfHosted(){vi.stubEnv('VERCEL_ENV',undefined);vi.stubEnv('VERCEL_GIT_COMMIT_SHA',undefined);vi.stubEnv('NEXTREPORT_DEPLOYMENT_SHA',undefined);vi.stubEnv('NODE_ENV','production');}
it('verifies the detached Hostinger checkout rather than guessing latest main',()=>{
 selfHosted();vi.spyOn(process,'cwd').mockReturnValue('/opt/nextreport/releases/'+sha);vi.mocked(readFileSync).mockReturnValue(sha+'\n');
 expect(currentDeployment()).toEqual({revision:sha,production:true});
 vi.mocked(readFileSync).mockReturnValue('b'.repeat(40));expect(currentDeployment()).toEqual({revision:null,production:false});
});
it('does not treat an ordinary checkout, missing HEAD or branch ref as verified production',()=>{
 selfHosted();vi.spyOn(process,'cwd').mockReturnValue('/workspace/NRE');expect(currentDeployment()).toEqual({revision:null,production:false});
 vi.mocked(process.cwd).mockReturnValue('/opt/nextreport/releases/'+sha);vi.mocked(readFileSync).mockReturnValue('ref: refs/heads/main');expect(currentDeployment().production).toBe(false);
 vi.mocked(readFileSync).mockImplementation(()=>{throw Error('missing');});expect(currentDeployment().production).toBe(false);
});
it('supports explicit operator identity while keeping development non-production',()=>{
 selfHosted();vi.stubEnv('NEXTREPORT_DEPLOYMENT_SHA',sha);expect(currentDeployment()).toEqual({revision:sha,production:true});
 vi.stubEnv('NODE_ENV','development');expect(currentDeployment().production).toBe(false);
 vi.stubEnv('NEXTREPORT_DEPLOYMENT_SHA','main');expect(currentDeployment().revision).toBeNull();
});
it('preserves Vercel preview rejection and production compatibility',()=>{
 selfHosted();vi.stubEnv('VERCEL_GIT_COMMIT_SHA',sha);vi.stubEnv('VERCEL_ENV','preview');expect(currentDeployment()).toEqual({revision:sha,production:false});
 vi.stubEnv('VERCEL_ENV','production');expect(currentDeployment()).toEqual({revision:sha,production:true});
});

it('ignores stale Vercel identity in a verified Hostinger release and rejects explicit conflicts',()=>{
 selfHosted();vi.spyOn(process,'cwd').mockReturnValue('/opt/nextreport/releases/'+sha);vi.mocked(readFileSync).mockReturnValue(sha);
 vi.stubEnv('VERCEL_ENV','preview');vi.stubEnv('VERCEL_GIT_COMMIT_SHA','b'.repeat(40));
 expect(currentDeployment()).toEqual({revision:sha,production:true});
 vi.stubEnv('NEXTREPORT_DEPLOYMENT_SHA','b'.repeat(40));expect(currentDeployment()).toEqual({revision:null,production:false});
});
