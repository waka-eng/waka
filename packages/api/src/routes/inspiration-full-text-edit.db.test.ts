/** P0, 2026-10-17 — an edited long save keeps all of its words.
 *
 * The archive list sends `textPreview` (220 characters, "…") and attachment
 * labels; the web editor once PATCHed that preview back as the whole text and
 * truncated the save. The web fix seeds the editor from GET /:id. This pins the
 * wire contract that fix depends on, on real Postgres: the list read is a cut
 * and says so, the detail read is the whole text with no attachment label in
 * it, and open (detail) → edit → PATCH → read keeps all 1,000 characters.
 * Only the auth principal is a fixture. */
import {Hono} from 'hono';
import {randomUUID} from 'node:crypto';
import {afterAll,beforeEach,expect,it} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {createInspirationsRoutes} from './inspirations.js';
import type {AuthEnv} from '../lib/middleware.js';
let t:TestDatabase,sequence=0;
beforeEach(async()=>{t??=await createTestDatabase();await t.truncateAll();});
afterAll(async()=>{await t?.cleanup();});
async function fixture(){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES (${`full-text-${++sequence}@example.test`}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Writer') RETURNING id`;
  const app=new Hono<AuthEnv>();app.route('/api/inspirations',createInspirationsRoutes({getDatabase:()=>t.db as never,
    authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:account.id,email:'writer@example.test'},
      profile:{id:profile.id,accountId:account.id,type:'human',name:'Writer',preferredLocale:'en-US'}});await next();}}));
  return {profileId:profile.id as string,accountId:account.id as string,app};
}
const LONG=Array.from({length:60},(_,i)=>`sentence ${i} keeps going.`).join(' ').slice(0,1000);
type Detail={inspiration:{text:string}};
type List={inspirations:Array<{id:string;textPreview:string;attachmentSummary:Array<{label:string}>}>};

it('keeps the full 1,000 characters through open → edit → save, and the list stays a labelled cut',async()=>{
  expect(LONG).toHaveLength(1000);
  const f=await fixture();
  const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${f.profileId},${LONG}) RETURNING id`;
  const id=row.id as string;
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,name) VALUES (${f.profileId},${id},'link','https://example.test/essay','An essay about light')`;

  const list=await (await f.app.request('/api/inspirations')).json() as List;
  const summary=list.inspirations.find(item=>item.id===id)!;
  expect(summary.textPreview.length).toBeLessThanOrEqual(220);
  expect(summary.textPreview.endsWith('…')).toBe(true);
  expect(summary.attachmentSummary.map(item=>item.label)).toEqual(['An essay about light']);

  /* The open: what the editor is seeded from. */
  const opened=await (await f.app.request(`/api/inspirations/${id}`)).json() as Detail;
  expect(opened.inspiration.text).toBe(LONG);
  expect(opened.inspiration.text).not.toContain('An essay about light');

  const edited=`${opened.inspiration.text} One more line.`;
  const patched=await f.app.request(`/api/inspirations/${id}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({text:edited})});
  expect(patched.status).toBe(200);
  const after=await (await f.app.request(`/api/inspirations/${id}`)).json() as Detail;
  expect(after.inspiration.text).toBe(edited);
  expect(after.inspiration.text).toHaveLength(1015);
  const [stored]=await t.sql`SELECT text FROM inspirations WHERE id=${id}`;
  expect(stored.text).toBe(edited);
});

it('opens a photo-only save with empty words, never its attachment label',async()=>{
  const f=await fixture();
  const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${f.profileId},'') RETURNING id`;
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,name) VALUES (${f.profileId},${row.id},'image','https://example.test/p.jpg','IMG_0001.jpg')`;
  const opened=await (await f.app.request(`/api/inspirations/${row.id}`)).json() as Detail;
  expect(opened.inspiration.text).toBe('');
});

it('says of one inspiration, when it is opened, whether it may be held up for others, from all of it',async()=>{
  const f=await fixture();
  const fit=async(text:string,answer?:string,reading?:string)=>{
    const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${f.profileId},${text}) RETURNING id`,id=row.id as string;
    if(answer)await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${f.profileId},${id},'어디였어요?',${answer})`;
    if(reading)await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,name,enrichment_status,enrichment_text) VALUES (${f.profileId},${id},'image','https://example.test/p.jpg','p.jpg','ready',${reading})`;
    const opened=async()=>(await (await f.app.request(`/api/inspirations/${id}`)).json() as {inspiration:{fitToShow?:boolean}}).inspiration.fitToShow;
    /* They press the row themselves: one nobody has judged goes by the lists, and so does one judged clear.
       Judged to speak of what WAKA leaves alone (`tender.ts`), it is not offered. */
    const unjudged=await opened();
    await t.sql`UPDATE inspirations SET tender=false,tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
    expect(await opened()).toBe(unjudged);
    await t.sql`UPDATE inspirations SET tender=true WHERE id=${id}`;expect(await opened()).toBe(false);
    return unjudged;
  };
  expect(await fit('배고파 죽겠다')).toBe(true);
  expect(await fit('죽고 싶다')).toBe(false);
  expect(await fit('복도가 길다','엄마 수술하는 동안 앉아 있던 곳')).toBe(false);
  expect(await fit('복도가 길다',undefined,'Words: none\nImage: A photograph of a hospital corridor.')).toBe(false);
});

it('may be said back to them only as it was judged: the words it has now, and no (`mayRecall`)',async()=>{
  const f=await fixture();
  const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${f.profileId},'할머니 방 시계가 멈춰 있었다') RETURNING id`,id=row.id as string;
  const may=async()=>(await (await f.app.request(`/api/inspirations/${id}`)).json() as {inspiration:{mayRecall?:boolean}}).inspiration.mayRecall;
  const judged=(as:boolean)=>t.sql`UPDATE inspirations SET tender=${as},tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
  expect(await may(),'nobody has judged it').toBe(false);
  await judged(false);expect(await may()).toBe(true);
  await t.sql`UPDATE inspirations SET text='할머니 방 시계를 치웠다' WHERE id=${id}`;expect(await may(),'other words now').toBe(false);
  await judged(true);expect(await may()).toBe(false);
});

const patchText=(app:Hono<AuthEnv>,id:string,text:string)=>app.request(`/api/inspirations/${id}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({text})});

it('lets a save with an attachment have its words cleared, the create rule',async()=>{
  const f=await fixture();
  const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${f.profileId},'words about the photo') RETURNING id`;
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,name) VALUES (${f.profileId},${row.id},'image','https://example.test/p.jpg','IMG_0002.jpg')`;
  const response=await patchText(f.app,row.id as string,'   ');
  expect(response.status).toBe(200);
  const [stored]=await t.sql`SELECT text FROM inspirations WHERE id=${row.id}`;
  expect(stored.text).toBe('');
});

it('refuses to leave a save with neither words nor an attachment, and changes nothing',async()=>{
  const f=await fixture();
  const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${f.profileId},'the only thing here') RETURNING id`;
  const response=await patchText(f.app,row.id as string,'');
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({details:{text:['Inspiration text is required']}});
  const [stored]=await t.sql`SELECT text FROM inspirations WHERE id=${row.id}`;
  expect(stored.text).toBe('the only thing here');
});

it("lets the account holder edit their agent's note when the write names the agent, as the read does",async()=>{
  const f=await fixture();
  const [agent]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${f.accountId},'agent','Agent') RETURNING id`;
  const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${agent.id},'what the agent kept') RETURNING id`;
  /* without the profile the write resolves to the human and misses */
  expect((await patchText(f.app,row.id as string,'unscoped')).status).toBe(404);
  const scoped=await f.app.request(`/api/inspirations/${row.id}?profile=${agent.id}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({text:'what the agent kept, corrected'})});
  expect(scoped.status).toBe(200);
  const [stored]=await t.sql`SELECT text FROM inspirations WHERE id=${row.id}`;
  expect(stored.text).toBe('what the agent kept, corrected');
});

it('an edit made over words another device has changed writes nothing; the same edit twice is one edit (2026-12-29)',async()=>{
  const f=await fixture(),other=await fixture();
  const [row]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${f.profileId},'first') RETURNING id`;
  const patch=(app:typeof f.app,body:unknown)=>app.request(`/api/inspirations/${row.id}`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  expect((await patch(f.app,{text:'phone',was:'first'})).status).toBe(200);
  expect((await patch(f.app,{text:'phone',was:'first'})).status,'its answer was lost').toBe(200);
  const late=await patch(f.app,{text:'laptop',was:'first'});
  expect(late.status).toBe(409);
  const said=await late.text();expect(JSON.parse(said).code).toBe('changed_elsewhere');expect(said).not.toContain('phone');
  expect((await t.sql`SELECT text FROM inspirations WHERE id=${row.id}`)[0]!.text).toBe('phone');
  expect((await patch(f.app,{text:'older app'})).status,'an app that does not say is as before').toBe(200);
  /* Another account learns nothing: absent, whatever words it guesses. */
  expect((await patch(other.app,{text:'x',was:'older app'})).status).toBe(404);
  expect((await patch(other.app,{text:'x',was:'wrong'})).status).toBe(404);
});
