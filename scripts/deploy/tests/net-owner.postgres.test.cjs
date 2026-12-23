/** Opt-in isolated localhost DB only. No external provider or real email calls. */
const {test,before,after,beforeEach}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const vm=require('node:vm');
const path=require('node:path');
const connection=process.env.NET_OWNER_TEST_DATABASE_URL;
let c,ownerCommand;
const expected={id:'net-rehearsal-owner',authVersion:4};
const oldEmail='nextreport.in@gmail.com',newEmail='nextreport.net@gmail.com';
if(connection){
 const url=new URL(connection);
 if(url.hostname!=='127.0.0.1'||url.port!=='55441'||!/^\/nre_net_cutover_\d+$/.test(url.pathname))throw Error('Use an isolated cutover rehearsal database only');
}
before(async()=>{
 if(!connection)return;
 const script=execFileSync('python3',['-c',`import importlib.util; s=importlib.util.spec_from_file_location('activation',${JSON.stringify(path.resolve(__dirname,'../hostinger-activate-net.py'))}); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.OWNER_SCRIPT)`],{encoding:'utf8',env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
 const evaluatedModule={exports:{}};vm.runInNewContext(script,{module:evaluatedModule,process:{env:{}}});ownerCommand=evaluatedModule.exports.ownerCommand;
 const {Client}=require('pg');c=new Client({connectionString:connection});await c.connect();
});
beforeEach(async()=>{
 if(!connection)return;
 await c.query('DELETE FROM "EmailDelivery" WHERE key LIKE $1',['net-rehearsal-%']);
 await c.query('DELETE FROM "User" WHERE id LIKE $1',['net-rehearsal-%']);
 await c.query('DELETE FROM "VerificationToken" WHERE identifier LIKE $1 OR identifier=$2 OR identifier=$3',['verify-email:net-rehearsal-%',oldEmail,newEmail]);
 await c.query('INSERT INTO "User" (id,email,"authVersion","passwordHash","planId","googleRefreshToken","updatedAt") VALUES ($1,$2,4,$3,$4,$5,CURRENT_TIMESTAMP)',[expected.id,oldEmail,'opaque-password-hash','professional','opaque-encrypted-drive-grant']);
 await c.query('INSERT INTO "Account" (id,"userId",type,provider,"providerAccountId",refresh_token) VALUES ($1,$2,$3,$4,$5,$6)',['net-rehearsal-google',expected.id,'oauth','google','unchanged-google-subject','opaque-oauth-grant']);
 await c.query('INSERT INTO "Client" (id,"userId","accountName","updatedAt") VALUES ($1,$2,$3,CURRENT_TIMESTAMP)',['net-rehearsal-client',expected.id,'Rehearsal business']);
 await c.query('INSERT INTO "Report" (id,"clientId",status,"updatedAt") VALUES ($1,$2,$3,CURRENT_TIMESTAMP)',['net-rehearsal-report','net-rehearsal-client','COMPLETE']);
});
after(async()=>{if(c)await c.end()});
const options={skip:!connection};
test('inspect is read-only and reports the original owner and relationships',options,async()=>{
 const r=await ownerCommand(c,'inspect',expected);assert.equal(r.id,expected.id);assert.equal(r.clients,1);assert.equal(r.reports,1);assert.equal(r.googleIdentities,1);assert.equal((await c.query('SELECT email FROM "User" WHERE id=$1',[expected.id])).rows[0].email,oldEmail);
});
test('apply preserves identity, grants and plan while revoking old sessions and reset tokens',options,async()=>{
 await c.query('INSERT INTO "PasswordResetToken" (id,"tokenHash","userId","expiresAt") VALUES ($1,$2,$3,CURRENT_TIMESTAMP+interval \'1 day\')',['net-rehearsal-reset','synthetic-hash',expected.id]);
 await c.query('INSERT INTO "VerificationToken" (identifier,token,expires) VALUES ($1,$2,CURRENT_TIMESTAMP+interval \'1 day\')',['verify-email:'+expected.id,'synthetic-verification-hash']);
 await c.query('INSERT INTO "Session" (id,"sessionToken","userId",expires) VALUES ($1,$2,$3,CURRENT_TIMESTAMP+interval \'1 day\')',['net-rehearsal-session','synthetic-session',expected.id]);
 await ownerCommand(c,'apply',expected);
 const row=(await c.query('SELECT * FROM "User" WHERE id=$1',[expected.id])).rows[0];
 assert.equal(row.email,newEmail);assert.equal(row.authVersion,5);assert.ok(row.emailVerified);assert.equal(row.passwordHash,'opaque-password-hash');assert.equal(row.googleRefreshToken,'opaque-encrypted-drive-grant');assert.equal(row.planId,'professional');
 const account=(await c.query('SELECT "providerAccountId",refresh_token FROM "Account" WHERE "userId"=$1',[expected.id])).rows[0];assert.equal(account.providerAccountId,'unchanged-google-subject');assert.equal(account.refresh_token,'opaque-oauth-grant');
 for(const table of ['Client','Account'])assert.equal((await c.query('SELECT count(*)::int AS n FROM "'+table+'" WHERE "userId"=$1',[expected.id])).rows[0].n,1);
 for(const table of ['PasswordResetToken','Session'])assert.equal((await c.query('SELECT count(*)::int AS n FROM "'+table+'" WHERE "userId"=$1',[expected.id])).rows[0].n,0);
 assert.equal((await c.query('SELECT count(*)::int AS n FROM "VerificationToken" WHERE identifier=$1',['verify-email:'+expected.id])).rows[0].n,0);
});
test('a registered destination email blocks any account merge',options,async()=>{
 await c.query('INSERT INTO "User" (id,email,"updatedAt") VALUES ($1,$2,CURRENT_TIMESTAMP)',['net-rehearsal-other',newEmail]);
 await assert.rejects(()=>ownerCommand(c,'apply',expected),/already registered/);
 assert.equal((await c.query('SELECT email FROM "User" WHERE id=$1',[expected.id])).rows[0].email,oldEmail);
});
test('stale auth version and changed owner email block activation',options,async()=>{
 await assert.rejects(()=>ownerCommand(c,'apply',{...expected,authVersion:3}),/changed since/);
 await c.query('UPDATE "User" SET email=$1 WHERE id=$2',['other@example.test',expected.id]);
 await assert.rejects(()=>ownerCommand(c,'apply',expected),/changed since/);
});
test('active deliveries and report generation block activation without touching queues',options,async()=>{
 await c.query('INSERT INTO "EmailDelivery" (key,kind,"payloadJson",status) VALUES ($1,$2,$3,$4)',['net-rehearsal-send','TEST','{}','SENDING']);
 await assert.rejects(()=>ownerCommand(c,'apply',expected),/Active reporting/);
 await c.query('DELETE FROM "EmailDelivery" WHERE key=$1',['net-rehearsal-send']);
 await c.query('UPDATE "Report" SET status=$1 WHERE id=$2',['GENERATING','net-rehearsal-report']);
 await assert.rejects(()=>ownerCommand(c,'apply',expected),/Active reporting/);
});
test('frozen mail to an old inbox is blocked, rather than silently retargeted',options,async()=>{
 const frozen=JSON.stringify({to:[oldEmail],subject:'Already reviewed',html:'Immutable original'});
 await c.query('INSERT INTO "EmailDelivery" (key,kind,"payloadJson",status) VALUES ($1,$2,$3,$4)',['net-rehearsal-pending','TEST',frozen,'PENDING']);
 await assert.rejects(()=>ownerCommand(c,'apply',expected),/Frozen undelivered/);
 assert.equal((await c.query('SELECT "payloadJson" FROM "EmailDelivery" WHERE key=$1',['net-rehearsal-pending'])).rows[0].payloadJson,frozen);
});
test('rollback handles both committed changes and a commit that never happened',options,async()=>{
 const snapshot=await ownerCommand(c,'inspect',expected);
 assert.equal((await ownerCommand(c,'undo',snapshot)).changed,false);
 await ownerCommand(c,'apply',snapshot);
 assert.equal((await ownerCommand(c,'undo',snapshot)).changed,true);
 const row=(await c.query('SELECT email,"authVersion","emailVerified" FROM "User" WHERE id=$1',[expected.id])).rows[0];
 assert.equal(row.email,oldEmail);assert.equal(row.authVersion,6);assert.equal(row.emailVerified,null);
 assert.equal((await ownerCommand(c,'undo',snapshot)).changed,false);
});
test('rollback refuses to overwrite a subsequent password or identity change',options,async()=>{
 const snapshot=await ownerCommand(c,'inspect',expected);await ownerCommand(c,'apply',snapshot);
 await c.query('UPDATE "User" SET "authVersion"="authVersion"+1 WHERE id=$1',[expected.id]);
 await assert.rejects(()=>ownerCommand(c,'undo',snapshot),/manual recovery/);
 assert.equal((await c.query('SELECT email FROM "User" WHERE id=$1',[expected.id])).rows[0].email,newEmail);
});
