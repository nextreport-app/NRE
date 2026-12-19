#!/usr/bin/env node
/** Export a verified credential privately for copying into GitHub Actions. No token is printed. */
const fs=require('node:fs'),path=require('node:path'),{parseEnv}=require('node:util'),{execFileSync}=require('node:child_process');
class ExportFailure extends Error {}
async function exportQualityToken({worker=false,settingsPath='/opt/nextreport/control/production.hostinger.env',transferHome='/home/nextreport-transfer',owner,group,fetcher=fetch}) {
 const key=worker?'QUALITY_AGENT_WORKER_TOKEN':'QUALITY_AGENT_READ_TOKEN';
 const token=parseEnv(fs.readFileSync(settingsPath,'utf8'))[key];
 if(!token||token.length<32)throw new ExportFailure(`${key} is not configured in Hostinger; no credential was exported.`);
 const home=fs.lstatSync(transferHome);
 if(!home.isDirectory()||home.isSymbolicLink())throw new ExportFailure('Transfer home must be a real directory. No credential was exported.');
 const endpoint=worker?'quality-recovery':'quality-incidents';
 for(const origin of ['http://127.0.0.1:3001','https://nextreport.net']) {
  let response;
  try {response=await fetcher(`${origin}/api/internal/${endpoint}`,{method:'GET',headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(20000)});}catch{throw new ExportFailure('A read-only credential check could not connect. No credential was exported.');}
  const status=response.status;await response.body?.cancel();
  if(status!==200)throw new ExportFailure(`Read-only ${origin.startsWith('https:')?'public':'local'} credential check returned HTTP ${status}. No credential was exported.`);
 }
 const target=path.join(transferHome,worker?'nextreport-quality-worker-token.txt':'nextreport-quality-read-token.txt');
 let fd;
 try {fd=fs.openSync(target,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW,0o600);}catch{throw new ExportFailure('The private transfer file could not be created. Remove an old transfer copy before retrying.');}
 try {fs.fchmodSync(fd,0o600);fs.writeFileSync(fd,token);fs.fchownSync(fd,owner,group);}catch(error){fs.closeSync(fd);fs.unlinkSync(target);throw error;}
 fs.closeSync(fd);return target;
}
module.exports={exportQualityToken,ExportFailure};
if(require.main===module){
 (async()=>{
  if(process.argv.includes('--help')){console.log('Usage: node hostinger-export-quality-token.cjs [--worker]. Verifies local/public GET endpoints and creates a private transfer file; no tokens are printed.');return;}
  if(process.getuid?.()!==0)throw new ExportFailure('Run in the Hostinger root console.');
  if(process.argv.slice(2).some(arg=>arg!=='--worker'))throw new ExportFailure('Only --worker is accepted.');
  const owner=Number(execFileSync('/usr/bin/id',['-u','nextreport-transfer'],{encoding:'utf8'}).trim()),group=Number(execFileSync('/usr/bin/id',['-g','nextreport-transfer'],{encoding:'utf8'}).trim());
  if(!Number.isSafeInteger(owner)||owner<=0||!Number.isSafeInteger(group)||group<0)throw new ExportFailure('Transfer account could not be verified.');
  const target=await exportQualityToken({worker:process.argv.includes('--worker'),owner,group});
  console.log(`Both read-only authentication checks passed. Private transfer file: ${target}`);
  console.log('Credential value was not displayed. Copy this file privately into the matching GitHub Actions secret, then delete both transfer copies. No service was restarted.');
 })().catch(error=>{console.error(error instanceof ExportFailure?error.message:'Private export could not complete. No credential value was displayed.');process.exitCode=1;});
}
