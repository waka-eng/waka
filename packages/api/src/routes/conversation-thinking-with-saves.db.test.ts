/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies owned
 * sessions and `ModelProvider` returns scripted replies and opening
 * questions, so each gate can be driven on purpose. Real routes, queue
 * claims, budget accounting, memory fences and SQL transactions run. No
 * remote database or paid provider is used.
 *
 * Founder, 2026-12-26: chat is for thinking with my saves; a sharp friend,
 * one to three sentences; from a line WAKA opens with one sharp question. */
import {randomUUID} from 'node:crypto';
import {Hono} from 'hono';
import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {createConversationRoutes} from './conversations.js';
import type {AuthEnv} from '../lib/middleware.js';
import {getDb} from '../lib/db.js';
import {buildConversationReplyRequest} from '../queue/gemini.js';
import {setDefaultModelProviderForTests,type ConversationOpenerInput,type ConversationOpenerResult,type ConversationReplyInput,type ConversationReplyResult,type ModelProvider} from '../lib/model-provider.js';
import {postgresBackgroundJobStore,processBackgroundJob} from '../lib/queue.js';
let t:TestDatabase;const connection=process.env.DB_CONNECTION_URL!;
const SHIP='Ship before it feels ready. The page is never done.',POLISH='A week spent polishing one page taught me what I was afraid of.';
const grounded=(input:ConversationReplyInput):ConversationReplyResult=>{const at=input.sources.findIndex(source=>source.text===SHIP);
  return {kind:'reply',answer:'You saved “Ship before it feels ready”, and you are polishing again.',followUpQuestion:'Which of the two would you defend to a friend?',citations:at>=0?[{sourceNumber:at+1,quote:'Ship before it feels ready'}]:[]};};
const answer=vi.fn<(input:ConversationReplyInput)=>Promise<ConversationReplyResult>>(async input=>grounded(input));
const askOpener=(input:ConversationOpenerInput):ConversationOpenerResult=>{const ship=input.saves.findIndex(save=>save.text===SHIP),polish=input.saves.findIndex(save=>save.text===POLISH);
  return {question:'You saved “Ship before it feels ready” and a week polishing one page: which one is this month?',details:[{saveNumber:ship+1,detail:'Ship before it feels ready'},{saveNumber:polish+1,detail:'polishing one page'}]};};
const open=vi.fn<(input:ConversationOpenerInput)=>Promise<ConversationOpenerResult>>(async input=>askOpener(input));
beforeAll(async()=>{vi.stubEnv('WAKA_DB_POOL_MAX','1');t=await createTestDatabase();const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();answer.mockReset();answer.mockImplementation(async input=>grounded(input));open.mockReset();open.mockImplementation(async input=>askOpener(input));vi.stubEnv('WAKA_CONVERSATION_REPLIES','1');
  setDefaultModelProviderForTests({name:'thinking-fixture',answerConversation:answer,openConversation:open} as unknown as ModelProvider);});
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();vi.unstubAllEnvs();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});
async function person(){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`;
  const app=new Hono<AuthEnv>();app.route('/conversations',createConversationRoutes({getDatabase:()=>t.db as never,authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:account.id,email:'fixture@example.test'},profile:{id:profile.id,accountId:account.id,type:'human',name:'Fixture',preferredLocale:'en-US'}});await next();}}));
  const post=(suffix:string,body:unknown)=>app.request(`/conversations${suffix}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=async(suffix:string)=>await(await app.request(`/conversations${suffix}`)).json() as any;
  const save=async(text:string,daysAgo=0)=>(await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${profile.id},${text},now()-${daysAgo+' days'}::interval) RETURNING id`)[0].id as string;
  return {app,post,get,save,profileId:profile.id as string,accountId:account.id as string};
}
const work=async()=>{const job=await postgresBackgroundJobStore.claimNext(new Date());if(job)await processBackgroundJob(job);return job;};
async function talk(f:Awaited<ReturnType<typeof person>>,content:string){
  const id=randomUUID();expect((await f.post('',{id})).status).toBe(200);
  expect((await f.post(`/${id}/messages`,{id:randomUUID(),content,revision:0,requestReply:true})).status).toBe(200);
  await work();return {id,state:await f.get(`/${id}/reply`),conversation:(await f.get(`/${id}`)).conversation};
}

it('returns the saves a reply used, and never reads or returns another profile’s saves',async()=>{
  const f=await person(),stranger=await person();
  const mine=await f.save(SHIP);await f.save(POLISH);const theirs=await stranger.save('Polishing the landing page forever is my secret plan. '+SHIP);
  const {state,conversation}=await talk(f,'I keep polishing the landing page instead of sending it. Ship or polish?');
  expect(state.phase).toBe('ready');
  const input=answer.mock.calls[0]![0];
  expect(input.sources.map(source=>source.text)).toContain(SHIP);
  expect(JSON.stringify(input)).not.toContain('secret plan');
  const reply=conversation.messages.at(-1);
  expect(reply.role).toBe('assistant');
  expect(reply.citations).toEqual([expect.objectContaining({kind:'inspiration',id:mine,available:true,preview:SHIP})]);
  expect(JSON.stringify(conversation)).not.toContain(theirs);
  /* Opened by the other person, the same words find only their own save. */
  const other=await talk(stranger,'I keep polishing the landing page instead of sending it. Ship or polish?');
  expect(JSON.stringify(other.conversation)).not.toContain(mine);
});

it('names the photo of an inspiration that is only a photo, never one with words, and never to the writer',async()=>{
  const f=await person(),only=await f.save(''),worded=await f.save('Polishing the landing page again.');
  const photo=async(save:string)=>(await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,enrichment_status,enrichment_kind,enrichment_text) VALUES(${f.profileId},${save},'image','u',${randomUUID()},'ready','image_description','A landing page, polished') RETURNING id`)[0].id as string;
  const picture=await photo(only),beside=await photo(worded);
  answer.mockImplementation(async input=>({kind:'reply',answer:'Both are about the landing page.',followUpQuestion:'Which one is this month?',citations:input.sources.map((source,at)=>({sourceNumber:at+1,quote:source.text.includes('polished')?'A landing page, polished':source.text.slice(0,12)}))}));
  const {conversation}=await talk(f,'I keep polishing the landing page. Ship or polish?'),cited=conversation.messages.at(-1).citations as Array<{id:string;photoId?:string}>;
  expect(cited.find(row=>row.id===only)?.photoId).toBe(picture);expect(cited.find(row=>row.id===worded)).toBeTruthy();expect(cited.find(row=>row.id===worded)).not.toHaveProperty('photoId');
  expect(JSON.stringify(answer.mock.calls[0]![0])).not.toContain(picture);expect(JSON.stringify(conversation)).not.toContain(beside);
});

it('never hands the writer a save its owner took out of memory',async()=>{
  const f=await person();const gone=await f.save(SHIP);await f.save(POLISH);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${gone}`;
  await talk(f,'Should I ship the page before it feels ready, or keep polishing?');
  const texts=answer.mock.calls[0]![0].sources.map(source=>source.text);
  expect(texts).toContain(POLISH);expect(texts).not.toContain(SHIP);
});

it('marks a save from three weeks back or more as older, counted from the message',async()=>{
  const f=await person();await f.save(SHIP,40);await f.save(POLISH,2);
  await talk(f,'Should I ship the page before it feels ready, or keep polishing?');
  const sources=answer.mock.calls[0]![0].sources;
  expect(sources.find(source=>source.text===SHIP)?.savedAgo).toBeTruthy();
  expect(sources.find(source=>source.text===POLISH)?.savedAgo).toBeUndefined();
});

it('asks once more when a cut would leave too little, and shows the second one',async()=>{
  const f=await person();await f.save(SHIP);
  answer.mockImplementationOnce(async()=>({kind:'reply',answer:'Yes. You saved “done is better than perfect”, and today you are polishing again.',followUpQuestion:null,citations:[]}));
  const {state,conversation}=await talk(f,'Ship the page or keep polishing it?');
  expect(state.phase).toBe('ready');expect(answer).toHaveBeenCalledTimes(2);
  expect(answer.mock.calls[1]![0].repair).toMatchObject({answer:'Yes. You saved “done is better than perfect”, and today you are polishing again.'});
  expect(conversation.messages.at(-1).content).toContain('You saved “Ship before it feels ready”');
});

/* Founder, 2026-12-28: "답변 속도도 너무너무너무 느리고". REPLACES asking for the
   whole reply again when it only ran long: a cut is instant. */
it('cuts a reply that runs long at once, and never waits for a second one',async()=>{
  const f=await person();
  answer.mockImplementation(async()=>({kind:'reply',answer:'## Thoughts\n- One thing.\n- Two things.\n- Three things.\n- Four things.\n- Five things.',followUpQuestion:'And six?',citations:[]}));
  const {state,conversation}=await talk(f,'Life is great.');
  expect(state.phase).toBe('ready');expect(answer).toHaveBeenCalledTimes(1);
  const reply=conversation.messages.at(-1);
  expect(reply.content).toBe('Thoughts One thing. Two things. Three things.');
  expect(reply.followUpQuestion).toBeNull();
});

it('hands no question back to someone who asked one, when it has questions of theirs to offer',async()=>{
  const f=await person();await f.save(SHIP);
  answer.mockImplementation(async()=>({kind:'reply',answer:'Send it: you saved “Ship before it feels ready”.',followUpQuestion:'What is stopping you?',nextAsks:['Who should see the page first?','What can stay rough on it?'],citations:[{sourceNumber:1,quote:'Ship before it feels ready'}]}));
  const {conversation}=await talk(f,'Ship the page or keep polishing it?');
  expect(conversation.messages.at(-1)).toMatchObject({followUpQuestion:null,nextAsks:['Who should see the page first?','What can stay rough on it?']});
});

it('removes a quote that is in no save rather than showing it, and fails the reply when nothing else was said',async()=>{
  const f=await person();await f.save(SHIP);
  answer.mockImplementation(async()=>({kind:'reply',answer:'You saved “done is better than perfect”. Today you are polishing.',followUpQuestion:null,citations:[]}));
  const kept=await talk(f,'Ship the page or keep polishing it?');
  expect(kept.conversation.messages.at(-1).content).toBe('Today you are polishing.');
  await t.sql`UPDATE conversation_reply_requests SET dispatched_at=now()-interval '2 hours'`;await t.sql`DELETE FROM account_chat_limits`;
  answer.mockImplementation(async()=>({kind:'reply',answer:'You saved “done is better than perfect”.',followUpQuestion:null,citations:[]}));
  const failed=await talk(f,'Ship the page or keep polishing it?');
  expect(failed.state).toMatchObject({phase:'failed',failureCode:'provider_failed'});
  expect(failed.conversation.messages.map((row:any)=>row.role)).toEqual(['user']);
});

it('declines what is outside thinking with their saves in one short line, with no save under it',async()=>{
  const f=await person();await f.save(SHIP);
  answer.mockImplementation(async()=>({kind:'decline',answer:'This chat is for thinking with what you saved, so I will leave the script. Your save about shipping is close by.',followUpQuestion:null,citations:[{sourceNumber:1,quote:'Ship before'}]}));
  const {state,conversation}=await talk(f,'Write me a Python script that sorts a list. Ship it.');
  expect(state.phase).toBe('ready');expect(answer).toHaveBeenCalledTimes(1);
  expect(conversation.messages.at(-1)).toMatchObject({content:'This chat is for thinking with what you saved, so I will leave the script. Your save about shipping is close by.',citations:[]});
});

async function line(f:Awaited<ReturnType<typeof person>>,shipDaysAgo=0){
  const ship=await f.save(SHIP,shipDaysAgo),polish=await f.save(POLISH);
  const [artifact]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status) VALUES(${f.profileId},1,'live') RETURNING id`;
  const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${artifact.id},'pattern','You keep circling the gap between finishing and releasing.',now()) RETURNING id`;
  for(const inspirationId of [ship,polish]){
    const [signal]=await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES(${f.profileId},'A supported signal.','emerging') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${f.profileId},${f.profileId},${signal.id},${inspirationId},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${inspirationId}`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry.id},${signal.id},1,1)`;
  }
  const prepared=await f.post('/opening',{locale:'en-US',text:'You keep circling the gap between finishing and releasing.',source:{kind:'top_of_mind_entry',id:entry.id,why:true}});
  expect(prepared.status).toBe(200);
  return {ship,polish,entryId:entry.id as string,binding:(await prepared.json() as any).opening.binding};
}

it('opens a chat from a line with one question about its saves, before the person has said anything',async()=>{
  const f=await person(),l=await line(f),id=randomUUID();
  const made=await f.post('',{id,opening:l.binding,requestOpener:true});expect(made.status).toBe(200);
  expect((await made.json() as any).conversation.messages).toEqual([]);
  expect((await f.get(`/${id}/reply`)).phase).toBe('pending');
  /* Not a past chat until the person answers. */
  expect((await f.get('')).conversations).toEqual([]);
  await work();
  expect(open).toHaveBeenCalledTimes(1);
  const asked=open.mock.calls[0]![0];
  expect(asked.subject).toEqual({kind:'top_of_mind_entry',text:'You keep circling the gap between finishing and releasing.'});
  expect(asked.saves.map(save=>save.text).sort()).toEqual([POLISH,SHIP].sort());
  const state=await f.get(`/${id}/reply`),conversation=(await f.get(`/${id}`)).conversation;
  expect(state).toMatchObject({phase:'ready',messageId:null});
  expect(conversation.revision).toBe(1);
  expect(conversation.messages).toHaveLength(1);
  expect(conversation.messages[0]).toMatchObject({role:'assistant',position:1,content:'You saved “Ship before it feels ready” and a week polishing one page: which one is this month?'});
  expect(conversation.messages[0].citations.map((row:any)=>row.id).sort()).toEqual([l.ship,l.polish].sort());
  /* The question counts against the same hourly budget a reply does. */
  const [spent]=await t.sql`SELECT count(*)::int AS n FROM conversation_reply_requests WHERE dispatched_at IS NOT NULL AND user_message_id IS NULL`;expect(spent.n).toBe(1);
  /* Opened again from the same line: the same chat and question, nothing asked twice. */
  const again=await f.post('',{id:randomUUID(),opening:l.binding,requestOpener:true});
  expect((await again.json() as any).conversation.id).toBe(id);
  await work();expect(open).toHaveBeenCalledTimes(1);
  /* The person just answers; the reply reads the question as an earlier turn. */
  expect((await f.post(`/${id}/messages`,{id:randomUUID(),content:'This month it is polishing, honestly.',revision:1,requestReply:true})).status).toBe(200);
  await work();
  const after=(await f.get(`/${id}`)).conversation;
  expect(after.messages.map((row:any)=>row.role)).toEqual(['assistant','user','assistant']);
  expect(answer.mock.calls[0]![0].history.map(row=>row.role)).toEqual(['assistant','user']);
  expect(answer.mock.calls[0]![0].groundingExpected).toBe(true);
  expect((await f.get('')).conversations.map((row:any)=>row.id)).toEqual([id]);
});

it('shows no opening question when it fails its gate twice, says nothing about it, and lets the person speak first',async()=>{
  const f=await person(),l=await line(f),id=randomUUID();
  open.mockImplementation(async()=>({question:'Do you want to tell me more about this?',details:[]}));
  await f.post('',{id,opening:l.binding,requestOpener:true});await work();
  expect(open).toHaveBeenCalledTimes(2);
  expect(open.mock.calls[1]![0].repair!.problems.length).toBeGreaterThan(0);
  expect(await f.get(`/${id}/reply`)).toMatchObject({phase:'idle',failureCode:null,canRetry:false});
  expect((await f.get(`/${id}`)).conversation.messages).toEqual([]);
  expect((await f.post(`/${id}/messages`,{id:randomUUID(),content:'Ship or polish this month?',revision:0,requestReply:true})).status).toBe(200);
  await work();
  expect((await f.get(`/${id}`)).conversation.messages.map((row:any)=>row.role)).toEqual(['user','assistant']);
});

it('drops an opening question the person spoke before, and never asks from another profile’s save',async()=>{
  const f=await person(),stranger=await person(),l=await line(f),id=randomUUID();
  await stranger.save('Finishing and releasing: my secret plan.');
  await f.post('',{id,opening:l.binding,requestOpener:true});
  expect((await f.post(`/${id}/messages`,{id:randomUUID(),content:'Ship or polish this month?',revision:0,requestReply:true})).status).toBe(200);
  await work();await work();
  expect(open).not.toHaveBeenCalled();
  expect((await f.get(`/${id}`)).conversation.messages.map((row:any)=>row.role)).toEqual(['user','assistant']);
  /* From one save: that save and its nearest neighbours, this profile's only. */
  const single=randomUUID();
  expect((await f.post('',{id:single,inspirationId:l.ship,requestOpener:true})).status).toBe(200);
  await work();
  const asked=open.mock.calls[0]![0];
  expect(asked.subject?.kind).toBe('inspiration');expect(asked.saves[0]!.text).toBe(SHIP);
  expect(JSON.stringify(asked)).not.toContain('secret plan');
  /* A stranger cannot open a chat from this person's save. */
  expect((await stranger.post('',{id:randomUUID(),inspirationId:l.ship,requestOpener:true})).status).not.toBe(200);  /* Nothing to ask from, or replies off: no chat is made at all. */
  vi.stubEnv('WAKA_CONVERSATION_REPLIES','0');
  const off=await f.post('',{id:randomUUID(),inspirationId:l.polish,requestOpener:true});
  expect(off.status).toBe(409);expect((await off.json() as any).code).toBe('conversation_opener_unavailable');
  const [made]=await t.sql`SELECT count(*)::int AS n FROM conversations WHERE profile_id=${f.profileId}`;expect(made.n).toBe(2);
});

it('asks for an opening question only with something to open from, and never with a first message',async()=>{
  const f=await person(),l=await line(f);
  expect((await f.post('',{id:randomUUID(),requestOpener:true})).status).toBe(400);
  expect((await f.post('',{id:randomUUID(),opening:l.binding,requestOpener:true,firstMessage:{id:randomUUID(),content:'Hello there.'}})).status).toBe(400);
  expect((await f.post('',{id:randomUUID(),opening:l.binding})).status).toBe(400);
});

/* AN ANSWER LEAVES A WAY ON (founder, 2026-12-28: "그 이후 경험도 이상함"). */
it('gives what the person might ask next with the reply, drops the ones that break a rule, and keeps none once the chat is deleted',async()=>{
  const f=await person();await f.save(SHIP);await f.save(POLISH);
  const next='What did the unfinished page teach me?';
  answer.mockImplementation(async input=>({...grounded(input),followUpQuestion:null,nextAsks:['Why did you save this?',next]}));
  const {id,conversation}=await talk(f,'Should I ship the page before it feels ready, or keep polishing?');
  expect(conversation.messages.map((row:any)=>row.nextAsks)).toEqual([[],[next]]);
  expect(answer).toHaveBeenCalledTimes(1);
  expect((await f.app.request(`/conversations/${id}`,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:conversation.revision})})).status).toBeLessThan(300);
  const kept=await t.sql`SELECT next_asks FROM conversation_reply_requests WHERE conversation_id=${id} AND next_asks IS NOT NULL`;
  expect(kept).toHaveLength(0);
});
it('takes the next questions away with the save they were written from',async()=>{
  const f=await person();const ship=await f.save(SHIP);await f.save(POLISH);
  answer.mockImplementation(async input=>({...grounded(input),followUpQuestion:null,nextAsks:['What did the unfinished page teach me?']}));
  const {id}=await talk(f,'Should I ship the page before it feels ready, or keep polishing?');
  await t.sql`DELETE FROM inspirations WHERE id=${ship}`;
  expect((await f.get(`/${id}`)).conversation.messages.at(-1).nextAsks).toEqual([]);
});

/* ═══ THE WHOLE TALK (goal item 4, 2026-12-28) ═══ "정말 적극적으로 다가와야 돼." */
const CELLO='첼로 석 달째. 연습실 가는 길이 좋다',BREAD='연습실 앞 빵집은 늦게 가면 식빵 끝을 그냥 준다',BIKE='언덕에서 자전거를 끌고 가는 할아버지';
const standsOn=(text:string,answer:string):((input:ConversationReplyInput)=>Promise<ConversationReplyResult>)=>async input=>{const at=input.sources.findIndex(source=>source.text===text);
  return {kind:'reply',answer,followUpQuestion:null,citations:at<0?[]:[{sourceNumber:at+1,quote:text.slice(0,8)}]};};
async function say(f:Awaited<ReturnType<typeof person>>,id:string,content:string,revision:number){
  expect((await f.post(`/${id}/messages`,{id:randomUUID(),content,revision,requestReply:true})).status).toBe(200);await work();
  expect((await f.get(`/${id}/reply`)).phase).toBe('ready');return answer.mock.calls.at(-1)![0];
}
it('hands a nod the saves this chat has not used yet, and marks the one it has',async()=>{
  const f=await person();await f.save(CELLO,3);await f.save(BREAD,2);await f.save(BIKE,1);const out=await f.save('메모리에서 뺀 것',0.5),late=await person();await late.save('남의 것',0.2);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${out}`;
  answer.mockImplementation(standsOn(CELLO,'첼로보다 걷는 시간이 남은 걸지도 몰라요.'));
  const {id}=await talk(f,'첼로 계속 배우는 게 맞나 모르겠어 요즘');
  answer.mockImplementation(standsOn(BIKE,'안 급한 사람을 부러워한 걸지도 몰라요.'));
  const second=await say(f,id,'응',2),texts=second.sources.map(source=>source.text);
  expect(texts).toEqual(expect.arrayContaining([CELLO,BREAD,BIKE]));expect(texts).not.toContain('메모리에서 뺀 것');expect(texts).not.toContain('남의 것');
  expect(second.sources.filter(source=>source.used).map(source=>source.text)).toEqual([CELLO]);
  /* A bare no: what the refused turn stood on steps back for this turn. */
  const third=await say(f,id,'아니',4);
  expect(third.sources.map(source=>source.text)).not.toContain(BIKE);expect(third.sources.map(source=>source.text)).toContain(BREAD);
});
it('reads all five turns of a talk, the first message included',async()=>{
  const f=await person();await f.save(SHIP);let revision=2;
  answer.mockImplementation(async()=>({kind:'reply',answer:`Thought ${answer.mock.calls.length} about something quite different.`,followUpQuestion:null,citations:[]}));
  const {id}=await talk(f,'The very first thing I said to you today.');
  for(const content of ['ok','hm','sure','yeah'])  {await say(f,id,content,revision);revision+=2;}
  const fifth=answer.mock.calls.at(-1)![0];
  expect(fifth.history).toHaveLength(9);expect(fifth.history[0]!.content).toBe('The very first thing I said to you today.');expect(fifth.contextChanged).toBe(false);
});
it('lets a talk end: no question, nothing to press, and one call',async()=>{
  const f=await person();await f.save(SHIP);await f.save(POLISH);
  const {id}=await talk(f,'I keep polishing the landing page instead of sending it.');answer.mockClear();
  answer.mockImplementation(async()=>({kind:'reply',answer:'Good night. What will you send tomorrow?',followUpQuestion:'Which page first?',nextAsks:['Which page can stay rough?','Who sees it first?'],citations:[]}));
  const input=await say(f,id,'thanks, good night',2);
  expect(input.groundingExpected).toBeUndefined();expect(answer).toHaveBeenCalledTimes(1);
  expect((await f.get(`/${id}`)).conversation.messages.at(-1)).toMatchObject({content:'Good night.',followUpQuestion:null,nextAsks:[]});
});
it('gives a chat on a line home shows alone the saves that line was seen in',async()=>{
  const f=await person(),l=await line(f),id=randomUUID();for(let n=0;n<4;n++)await f.save(`Nothing to do with it ${n}`);
  answer.mockImplementation(async()=>({kind:'reply',answer:'Finishing is private, and releasing never is.',followUpQuestion:null,citations:[]}));
  expect(l.binding.supports).toEqual([]);
  expect((await f.post('',{id,opening:l.binding,firstMessage:{id:randomUUID(),content:'true',requestReply:true}})).status).toBe(200);await work();
  expect(answer.mock.calls[0]![0].sources.map(source=>source.text)).toEqual(expect.arrayContaining([SHIP,POLISH]));
});

/* "Tell me more" under what WAKA said of a save (2026-12-28): WAKA goes on from ITS line. The writer was
   told the save and never the line, so it could have asked what had just been said. */
it('goes on from what WAKA said of a save: asked once, told the line, and nothing is said for the person',async()=>{
  const f=await person(),ship=await f.save(SHIP,3),polish=await f.save(POLISH),id=randomUUID(),LINE='Polishing is how you put off being seen.';
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES(${f.profileId},${polish},${LINE},${[ship]}::uuid[])`;
  const opened=(await(await f.post('/opening',{locale:'en-US',text:POLISH,source:{kind:'inspiration',id:polish,reaction:true}})).json() as any).opening;
  open.mockImplementation(async input=>({question:'What would “polishing one page” look like with a friend watching?',details:[{saveNumber:input.saves.findIndex(save=>save.text===POLISH)+1,detail:'polishing one page'}]}));
  expect((await f.post('',{id,opening:opened.binding,requestOpener:true})).status).toBe(200);await work();
  expect(open).toHaveBeenCalledTimes(1);expect(answer).not.toHaveBeenCalled();
  expect(open.mock.calls[0]![0].subject).toEqual({kind:'top_of_mind_entry',text:LINE});
  const {conversation}=await f.get(`/${id}`);
  expect(conversation.opening.ask).toBe(LINE);
  expect(conversation.messages.map((message:any)=>[message.role,message.content])).toEqual([['assistant','What would “polishing one page” look like with a friend watching?']]);
});

const HARD='Nobody came to the table I laid for her this year either.';
/** A reader has it (`beingRead`), and is not claimed here. */
const readerHas=(f:{profileId:string},id:string)=>t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,idempotency_key,run_after) VALUES (${f.profileId},'derive_signals',${JSON.stringify({inspirationId:id})}::text::jsonb,'pending',${'derive_signals:'+id},now()+interval '1 hour')`;
const readingEnds=async(f:{profileId:string},id:string)=>{await t.sql`UPDATE inspirations SET tender=false,tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
  await t.sql`UPDATE background_jobs SET status='succeeded' WHERE profile_id=${f.profileId} AND type='derive_signals'`;};

it('a reply brings up nothing a reader still has, and a reading that ends meanwhile does not end the reply',async()=>{
  const f=await person();await f.save(SHIP,2);const hard=await f.save(HARD);await readerHas(f,hard);
  answer.mockImplementation(async input=>{await readingEnds(f,hard);return grounded(input);});
  const {state}=await talk(f,'Yeah.');
  expect(answer).toHaveBeenCalledTimes(1);expect(JSON.stringify(answer.mock.calls[0]![0])).not.toContain(HARD);
  expect(state.phase).toBe('ready');
  await talk(f,'Yeah.');
  expect(JSON.stringify(answer.mock.calls[1]![0]),'its reading over, it may be brought up').toContain(HARD);
});

it('nor by words they share: the writer is told that one is still being read, and none of its words; a chat begun on it has it',async()=>{
  const f=await person(),hard=await f.save(HARD);await readerHas(f,hard);
  await talk(f,'I laid the table again and nobody came.');
  const first=answer.mock.calls[0]![0];
  expect(JSON.stringify(first)).not.toContain(HARD);expect(first.stillReading).toBe(true);
  expect(JSON.stringify(buildConversationReplyRequest(first))).toContain('never say that it does not exist');
  answer.mockClear();const id=randomUUID();expect((await f.post('',{id,inspirationId:hard})).status).toBe(200);
  expect((await f.post(`/${id}/messages`,{id:randomUUID(),content:'What was I doing here?',revision:0,requestReply:true})).status).toBe(200);await work();
  const second=answer.mock.calls[0]![0];
  expect(JSON.stringify(second)).toContain(HARD);expect(second).not.toHaveProperty('stillReading');
  await readingEnds(f,hard);answer.mockClear();await talk(f,'I laid the table once more.');
  expect(JSON.stringify(answer.mock.calls[0]![0])).toContain(HARD);
});

it('nor does the question a chat opens with, and it is not lost when that reading ends',async()=>{
  const f=await person(),ship=await f.save(SHIP,3);await f.save(POLISH+' Ship it.',2);const hard=await f.save(HARD+' Ship before it feels ready.');await readerHas(f,hard);
  open.mockImplementation(async input=>{await readingEnds(f,hard);return askOpener({...input,saves:input.saves.map(row=>({...row,text:row.text.replace(' Ship it.','')}))});});
  const id=randomUUID();expect((await f.post('',{id,inspirationId:ship,requestOpener:true})).status).toBe(200);await work();
  expect(open).toHaveBeenCalled();for(const [input] of open.mock.calls)expect(JSON.stringify(input)).not.toContain(HARD);
  expect((await f.get(`/${id}/reply`)).failureCode??null).not.toBe('memory_changed');expect((await t.sql`SELECT status FROM conversation_reply_requests WHERE conversation_id=${id}`)[0]!.status).toBe('ready');
});

/* One of a line's saves is given an answer, or edited: it is a line's save, not one they chose (2026-12-31). */
it.each([['home shows them under it',3],['home shows the line alone',0]] as const)('nor a save under the line a chat was opened on, once a reader has it again: %s',async(_name,days)=>{
  const f=await person(),l=await line(f,days);expect(l.binding.supports).toHaveLength(days?2:0);
  answer.mockImplementation(async()=>({kind:'reply',answer:'Finishing is private, and releasing never is.',followUpQuestion:null,citations:[]}));
  const said=async()=>{answer.mockClear();const id=randomUUID();await t.sql`DELETE FROM conversations`;
    expect((await f.post('',{id,opening:l.binding,firstMessage:{id:randomUUID(),content:'true',requestReply:true}})).status).toBe(200);await work();return answer.mock.calls[0]![0];};
  expect(JSON.stringify(await said())).toContain(POLISH);
  await readerHas(f,l.polish);const next=await said();
  expect(JSON.stringify(next)).not.toContain(POLISH);expect(JSON.stringify(next)).toContain(SHIP);expect(next.stillReading).toBe(true);
  open.mockClear();const id=randomUUID();await t.sql`DELETE FROM conversations`;
  await f.post('',{id,opening:l.binding,requestOpener:true});await work();expect(JSON.stringify(open.mock.calls)).not.toContain(POLISH);
});

it('and what is still being read takes no place from what may be found by the same words',async()=>{
  const f=await person();await f.save('The kitchen table is where I draw best.',9);
  for(let n=0;n<8;n++)await readerHas(f,await f.save(`${HARD} The kitchen again, ${n}.`));
  await talk(f,'I sat in the kitchen at the table.');
  const input=answer.mock.calls[0]![0];
  expect(input.sources.map(source=>source.text)).toEqual(['The kitchen table is where I draw best.']);expect(input.stillReading).toBe(true);
});
