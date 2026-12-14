// Read-only audit. Prints setting names and status, never values.
const {readFileSync}=require('node:fs');
const {parseEnv}=require('node:util');
const env=parseEnv(readFileSync(process.argv[2] || '/opt/nextreport/control/production.env','utf8'));
const withheld = Object.keys(env).filter(name => /\[(?:SENSITIVE|REDACTED)\]/i.test(env[name]));
const has=name=>typeof env[name]==='string'&&env[name].trim().length>0&&!withheld.includes(name);
console.log('Production export variable count:',Object.keys(env).length);
console.log('Withheld placeholder count:', withheld.length);
for (const name of withheld.sort()) console.log('WITHHELD: ' + name);
for(const name of ['DATABASE_URL','DIRECT_URL','AUTH_SECRET','NEXTAUTH_SECRET','META_TOKEN_ENCRYPTION_KEY','BLOB_READ_WRITE_TOKEN','RESEND_API_KEY','AUTH_GOOGLE_ID','AUTH_GOOGLE_SECRET','META_APP_ID','META_APP_SECRET','CRON_SECRET','REPORT_SCHEDULER_CRON_SECRET']) {
  console.log(name+': '+(has(name)?'PRESENT':'NOT EXPORTED / NOT CONFIGURED'));
}
if(withheld.length || !has('DATABASE_URL')||(!has('AUTH_SECRET')&&!has('NEXTAUTH_SECRET'))||!has('BLOB_READ_WRITE_TOKEN')) {
  console.log('STOP: withheld placeholders or missing core settings require recovery before deployment. Report only this summary; do not print the environment file.');
  process.exitCode=1;
} else {
  console.log('CHECK PASSED: no withheld placeholders; core settings present. Connectivity and provider access still need verification.');
}
