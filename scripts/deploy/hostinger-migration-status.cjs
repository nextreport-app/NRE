'use strict';
// Read-only deployment gate. Preserve the verified historical email-count ledger entry.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const LEGACY='20260808150000_add_report_emails_sent',GUARD='20261027131000_report_email_count_guard';
function validate(history,folders,emailColumn,guardChecksum){
 if(history.some(r=>!r.finished_at&&!r.rolled_back_at))throw Error('An unfinished migration requires operator review.');
 const applied=new Map(history.filter(r=>r.finished_at&&!r.rolled_back_at).map(r=>[r.migration_name,r]));
 const missing=[...applied.keys()].filter(name=>!folders.includes(name));
 if(missing.includes(LEGACY)){
  const guard=applied.get(GUARD),column=emailColumn??{};
  if(!folders.includes(GUARD)||!guard||guard.checksum!==guardChecksum||column.data_type!=='integer'||column.is_nullable!=='NO'||!/^\(?0\)?(?:::integer)?$/.test(column.column_default??''))throw Error('Legacy email-count schema and canonical guard must match.');
  missing.splice(missing.indexOf(LEGACY),1);
 }
 if(missing.length)throw Error('Database contains migration history absent from this release.');
 if(folders.some(name=>!applied.has(name)))throw Error('Unapplied migrations remain; use the reviewed migration helper before deployment.');
 return {verifiedLegacy:applied.has(LEGACY),count:folders.length};
}
async function main(){
 const {Client}=require('pg');const client=new Client({connectionString:process.env.DIRECT_URL||process.env.DATABASE_URL});
 const root=path.resolve(__dirname,'../../prisma/migrations');
 const folders=fs.readdirSync(root).filter(name=>fs.existsSync(path.join(root,name,'migration.sql')));
 const checksum=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,GUARD,'migration.sql'))).digest('hex');
 await client.connect();
 try{
  await client.query('BEGIN READ ONLY');
  const history=await client.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM "_prisma_migrations"');
  const column=await client.query('SELECT data_type,is_nullable,column_default FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1 AND column_name=$2',['Report','emailsSent']);
  const result=validate(history.rows,folders,column.rows[0],checksum);
  await client.query('COMMIT');
  console.log(`Read-only migration history verified: ${result.count} canonical migrations; legacy ledger preserved.`);
 }finally{await client.end();}
}
module.exports={validate};
if(require.main===module)main().catch(error=>{const safe=['An unfinished migration requires operator review.','Legacy email-count schema and canonical guard must match.','Database contains migration history absent from this release.','Unapplied migrations remain; use the reviewed migration helper before deployment.'];console.error(safe.includes(error.message)?error.message:'Read-only migration verification failed; inspect private database connectivity/configuration.');process.exitCode=1;});
