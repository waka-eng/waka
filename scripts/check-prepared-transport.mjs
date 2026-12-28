/** Before the API and worker are told to prepare their statements: does this
 * database's own endpoint keep them, even when a pooler hands a client another
 * connection? Constants only: no table is read, nothing is written, and no URL
 * is printed. WAKA_PRODUCTION_PREPARED_QUERIES=0 is the way past it, and the
 * same value keeps the servers on the plain transport. */
import assert from 'node:assert/strict';
import postgres from 'postgres';

if(process.env.WAKA_PRODUCTION_PREPARED_QUERIES==='0'){console.log('Prepared transport is switched off: nothing to check.');process.exit(0);}
assert.ok(process.env.DB_CONNECTION_URL,'DB_CONNECTION_URL is required');
const open=()=>postgres(process.env.DB_CONNECTION_URL,{max:1,connect_timeout:10,prepare:true});
const first=open(),second=open();
const ask=(db,n)=>db.unsafe('SELECT $1::integer AS n',[n],{prepare:true}).then(rows=>assert.equal(rows[0].n,n));
try{
  await ask(first,1);await ask(first,2);
  /* The second client holds a connection inside a transaction, so a pooler has
     to give the first one another for a statement it has already prepared. */
  await second.begin('read only',async held=>{await ask(held,3);await ask(first,4);await first.begin('read only',tx=>Promise.all([5,6,7].map(n=>ask(tx,n))));});
  await ask(second,8);
  console.log('Prepared transport verified on this database endpoint.');
}catch(error){
  console.error(`Prepared transport check failed (${error?.code??'unavailable'}). Set WAKA_PRODUCTION_PREPARED_QUERIES to 0 to release without it.`);
  process.exitCode=1;
}finally{await Promise.all([first.end({timeout:5}),second.end({timeout:5})]);}
