/** WHAT A NEW CHAT OFFERS TO BEGIN ON (founder, 2026-12-27: "이것도 항상
 * suggested convo starter 몇개 추천해줘").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real rows in a disposable
 * local database, read by `readConversationStarters`, the function the
 * route calls. No model provider is configured in this run and the module
 * imports none: the last test reads its source to hold that. */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {afterAll,beforeAll,expect,it} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {readConversationStarters,starterQuote,STARTERS_MAX} from './conversation-starters.js';

let t:TestDatabase;
beforeAll(async()=>{t=await createTestDatabase();});afterAll(async()=>{await t?.cleanup();});
const now=new Date('2026-12-27T12:00:00Z'),ago=(days:number)=>new Date(now.getTime()-days*86_400_000).toISOString();
async function person(label:string){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES (${`starters-${label}@example.test`}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human',${label}) RETURNING id`;
  return profile.id as string;
}
const save=async(profileId:string,text:string,days:number,excluded=false)=>(await t.sql`INSERT INTO inspirations(profile_id,text,created_at,memory_excluded_at) VALUES (${profileId},${text},${ago(days)},${excluded?ago(0):null}) RETURNING id`)[0]!.id as string;
async function line(profileId:string,body:string,options:{prompt?:string;pinned?:boolean;order?:number;dismissed?:boolean}={}){
  const [reading]=await t.sql`SELECT id FROM top_of_minds WHERE profile_id=${profileId} AND status='live'`;
  const artifact=reading??(await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${profileId},1,'live','initial') RETURNING id`)[0]!;
  /* locked: a line the person wrote themselves is readable with no evidence under it */
  return (await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,prompt,sort_order,locked_at,pinned_at,dismissed_at)
    VALUES (${artifact.id},'tension',${body},${options.prompt??null},${options.order??0},now(),${options.pinned?ago(0):null},${options.dismissed?ago(0):null}) RETURNING id`)[0]!.id as string;
}
const principle=async(profileId:string,statement:string,rank=0)=>(await t.sql`INSERT INTO principles(profile_id,statement,type,state,origin,rank) VALUES (${profileId},${statement},'maxim','held','declared',${rank}) RETURNING id`)[0]!.id as string;
const read=(profileId:string,locale:'en-US'|'ko-KR'='en-US')=>readConversationStarters(t.db as never,profileId,locale,now);

it('with a line, a principle, a new save and an old one: one of each, in that order, each quoting the person',async()=>{
  const p=await person('many');
  const first=await line(p,'You want the city and the quiet at once.',{order:0});
  const pinned=await line(p,'You keep circling the gap between finishing and releasing.',{order:1,pinned:true,prompt:'Which one is this month: finishing, or releasing?'});
  const held=await principle(p,'I only trust what I have built myself');
  const old=await save(p,'A cabin with no signal sounds perfect.',40),fresh=await save(p,'Ship before it feels ready.',1);
  await save(p,'Somewhere in between.',10);
  const got=await read(p);
  expect(got.map(row=>[row.from,row.id])).toEqual([['line',pinned],['principle',held],['newest',fresh],['earlier',old]]);
  expect(got[0],'the pinned line, said as the question its writer stored beside it').toMatchObject({kind:'top_of_mind_entry',say:'Which one is this month: finishing, or releasing?',text:'You keep circling the gap between finishing and releasing.'});
  expect(got[1]!.say).toBe('“I only trust what I have built myself” Still true lately?');
  expect(got[2]).toMatchObject({kind:'inspiration',text:'Ship before it feels ready.',say:'“Ship before it feels ready.” What made you save this?'});
  expect(got[3]!.say).toBe('“A cabin with no signal sounds perfect.” Do you still think so?');
  expect(got.some(row=>row.id===first),'a second line crowded the list').toBe(false);
  expect((await read(p,'ko-KR'))[2]!.say).toBe('“Ship before it feels ready.” 이건 왜 저장했어요?');
});
it('a line with no stored question is said as the line itself',async()=>{
  const p=await person('plain');await line(p,'You want the city and the quiet at once.');
  expect((await read(p))[0]).toMatchObject({from:'line',say:'You want the city and the quiet at once.'});
});
it('with saves and no top of mind: the newest saves, never fewer than the saves allow',async()=>{
  const p=await person('saves-only');
  const a=await save(p,'One.',3),b=await save(p,'Two.',2),c=await save(p,'Three.',1);
  expect((await read(p)).map(row=>row.id)).toEqual([c,b,a]);
});
it('with one save: that save; with nothing saved: nothing, because nothing true can be asked',async()=>{
  const one=await person('one'),id=await save(one,'Only this.',0);
  expect((await read(one)).map(row=>[row.from,row.id])).toEqual([['newest',id]]);
  expect(await read(await person('none'))).toEqual([]);
});
it('only the person’s own: never another profile’s line, principle or save, a save left out of memory, a wordless one, or a dismissed line',async()=>{
  const mine=await person('mine'),theirs=await person('theirs');
  await line(theirs,'THEIR line.');await principle(theirs,'THEIR principle');await save(theirs,'THEIR save.',1);await save(theirs,'THEIR old save.',60);
  const kept=await save(mine,'Mine, kept.',5);
  await save(mine,'Mine, LEFT OUT of memory.',1,true);await save(mine,'   ',0);
  await line(mine,'A line I DISMISSED.',{dismissed:true});
  const got=await read(mine);
  expect(got.map(row=>row.id)).toEqual([kept]);
  expect(JSON.stringify(got)).not.toMatch(/THEIR|LEFT OUT|DISMISSED/);
});
it('does not offer again what one of the three newest chats began on',async()=>{
  const p=await person('used');
  const entry=await line(p,'You want the city and the quiet at once.'),held=await principle(p,'I only trust what I have built myself');
  const fresh=await save(p,'Ship before it feels ready.',1),next=await save(p,'The next one.',2);
  const opening={version:1,locale:'en-US',kind:'source',source:{kind:'top_of_mind_entry',id:entry,hash:'h'},why:true,supports:[],hash:'a'.repeat(64)};
  await t.sql`INSERT INTO conversations(id,profile_id,opening) VALUES (gen_random_uuid(),${p},${JSON.stringify(opening)}::jsonb)`;
  await t.sql`INSERT INTO conversations(id,profile_id,initial_inspiration_id) VALUES (gen_random_uuid(),${p},${fresh})`;
  const got=await read(p);
  expect(got.map(row=>row.id)).toEqual([held,next]);
});
it('quotes the first line, cut at a word when long, and never more than four',async()=>{
  expect(starterQuote('Short one.\nSecond line.')).toBe('Short one.');
  const long=starterQuote('I think I want a job where nobody needs me after six, though lately I have noticed something else');
  expect(long.endsWith('…')).toBe(true);expect([...long].length).toBeLessThanOrEqual(57);expect(long).not.toMatch(/\s…$/);
  expect(STARTERS_MAX).toBe(4);
});
it('reads and phrases only: the module reaches no model, queue or job, and writes nothing',()=>{
  const source=readFileSync(fileURLToPath(new URL('./conversation-starters.ts',import.meta.url)),'utf8');
  const imports=[...source.matchAll(/from '([^']+)'/g)].map(match=>match[1]);
  expect(imports.sort()).toEqual(['../../../web/src/lib/i18n/messages/en-US.json','../../../web/src/lib/i18n/messages/ko-KR.json','../db/index.js','./db.js','./personal-output.js','./principle-generation.js','drizzle-orm'].sort());
  expect(source,'the reader writes or runs raw statements').not.toMatch(/\.insert\(|\.update\(|\.delete\(|\.execute\(/);
});
