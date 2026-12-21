const{test}=require('node:test'),assert=require('node:assert/strict');const{validate}=require('../hostinger-migration-status.cjs');
const legacy='20260808150000_add_report_emails_sent',guard='20261027131000_report_email_count_guard';
const row=(name,checksum='canonical')=>({migration_name:name,checksum,finished_at:'done',rolled_back_at:null});
const column={data_type:'integer',is_nullable:'NO',column_default:'0'};
test('accepts exactly the verified legacy alias while preserving all ledger records',()=>{const history=[row(legacy),row(guard),row('daily')],copy=JSON.stringify(history);assert.equal(validate(history,[guard,'daily'],column,'canonical').verifiedLegacy,true);assert.equal(JSON.stringify(history),copy);});
test('blocks unapplied, unknown, unfinished or unverifiable legacy migrations',()=>{
 assert.throws(()=>validate([row(guard)],[guard,'daily'],column,'canonical'),/Unapplied/);
 assert.throws(()=>validate([row(guard),row('unknown')],[guard],column,'canonical'),/absent/);
 assert.throws(()=>validate([{migration_name:'failed',finished_at:null,rolled_back_at:null}],[],column,'canonical'),/unfinished/);
 for(const col of[null,{...column,data_type:'bigint'},{...column,is_nullable:'YES'},{...column,column_default:'1'}])assert.throws(()=>validate([row(legacy),row(guard)],[guard],col,'canonical'),/Legacy/);
 assert.throws(()=>validate([row(legacy),row(guard)],[guard],column,'changed'),/Legacy/);
 assert.throws(()=>validate([row(legacy)],[],column,'canonical'),/Legacy/);
});
test('rolled-back rows do not satisfy an unapplied canonical migration',()=>{assert.throws(()=>validate([{...row('daily'),rolled_back_at:'done'}],['daily'],column,'canonical'),/Unapplied/);});
