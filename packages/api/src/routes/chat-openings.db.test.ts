/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies owned
 * sessions and `ModelProvider` returns scripted questions and replies (the
 * fake model; no paid provider, no key). Real routes, queue claims, SQL
 * transactions, foreign keys and the gate run on a disposable local schema.
 *
 * Founder, 2026-12-28: "이거 누르면 대화 이어가는줄 알았는데 아니라 좀
 * 놀랐도 / 체팅 경험 너무 느리고 / its not like ur initiating the convo so
 * idk what to do". Held here: what the person might ask next is written
 * AHEAD and served with its line; a chat on the line waits for no model
 * call; the same line pressed again finds its chat; the questions go with
 * their saves.
 *
 * NOT SHOWN HERE: what a real model writes. The questions are hand-written. */
import {randomUUID} from 'node:crypto';
import {Hono} from 'hono';
import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {createConversationRoutes} from './conversations.js';
import type {AuthEnv} from '../lib/middleware.js';
import {getDb} from '../lib/db.js';
import {setDefaultModelProviderForTests,type NextQuestionsResult,type ConversationOpenerInput,type ConversationReplyInput,type ConversationReplyResult,type ModelProvider} from '../lib/model-provider.js';
import {postgresBackgroundJobStore,processBackgroundJob} from '../lib/queue.js';
import {answerReactionAsks,openingSubjectHash,readStandingOpenings,standingChatFor,writeChatOpenings} from '../lib/chat-openings.js';
import {openerSavesFor,openerWork} from '../lib/conversation-replies.js';
import {getLiveTopOfMind} from './top-of-mind.js';
import {readCurrentHunch,writeHunchForProfile} from '../lib/hunches.js';
let t:TestDatabase;const connection=process.env.DB_CONNECTION_URL!;
const SHIP='Ship before it feels ready. The page is never done.',POLISH='A week spent polishing one page taught me what I was afraid of.',LINE='You keep circling the gap between finishing and releasing.';
const ASKS=['What would shipping the page today cost?','When did the polishing start?'];
const next=vi.fn<(input:ConversationOpenerInput)=>Promise<NextQuestionsResult>>(async()=>({asks:ASKS}));
const answer=vi.fn<(input:ConversationReplyInput)=>Promise<ConversationReplyResult>>(async input=>{const at=input.sources.findIndex(source=>source.text===POLISH);return {kind:'reply',answer:'Lately the polishing: you saved “polishing one page” last.',followUpQuestion:null,citations:at>=0?[{sourceNumber:at+1,quote:'polishing one page'}]:[]};});
const provider=()=>({name:'openings-fixture',answerConversation:answer,askNextQuestions:next} as unknown as ModelProvider);
beforeAll(async()=>{vi.stubEnv('WAKA_DB_POOL_MAX','1');t=await createTestDatabase();const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();next.mockClear();next.mockImplementation(async()=>({asks:ASKS}));answer.mockClear();vi.stubEnv('WAKA_CONVERSATION_REPLIES','1');setDefaultModelProviderForTests(provider());});
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();vi.unstubAllEnvs();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});
async function person(){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`;
  const app=new Hono<AuthEnv>();app.route('/conversations',createConversationRoutes({getDatabase:()=>t.db as never,authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:account.id,email:'fixture@example.test'},profile:{id:profile.id,accountId:account.id,type:'human',name:'Fixture',preferredLocale:'en-US'}});await next();}}));
  const post=(suffix:string,body:unknown)=>app.request(`/conversations${suffix}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=async(suffix:string)=>await(await app.request(`/conversations${suffix}`)).json() as any;
  const save=async(text:string,daysAgo=0)=>(await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${profile.id},${text},now()-${daysAgo+' days'}::interval) RETURNING id`)[0].id as string;
  return {post,get,save,profileId:profile.id as string};
}
async function line(f:Awaited<ReturnType<typeof person>>,version=1){
  const ship=await f.save(SHIP),polish=await f.save(POLISH);
  const entryId=await entry(f,[ship,polish],version);
  return {ship,polish,entryId};
}
/** A reading with the one line, resting on the two saves. A later version is a new row with a new id, as a real refresh writes. */
async function entry(f:Awaited<ReturnType<typeof person>>,saves:string[],version:number){
  await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${f.profileId}`;
  const [artifact]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status) VALUES(${f.profileId},${version},'live') RETURNING id`;
  const [row]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${artifact.id},'pattern',${LINE},now()) RETURNING id`;
  for(const inspirationId of saves){
    const [signal]=await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES(${f.profileId},'A supported signal.','emerging') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${f.profileId},${f.profileId},${signal.id},${inspirationId},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${inspirationId}`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${row.id},${signal.id},1,1)`;
  }
  return row.id as string;
}
const write=(f:{profileId:string})=>writeChatOpenings(t.db as never,f.profileId,{provider:provider(),openerSavesFor,openerWork});
const binding=async(f:Awaited<ReturnType<typeof person>>,entryId:string)=>(await(await f.post('/opening',{locale:'en-US',text:LINE,source:{kind:'top_of_mind_entry',id:entryId,why:true}})).json() as any).opening.binding;
const work=async()=>{const job=await postgresBackgroundJobStore.claimNext(new Date());if(job)await processBackgroundJob(job);return job;};

it('writes the next questions ahead from the line and its saves, once, and serves them with the line',async()=>{
  const f=await person(),l=await line(f);
  expect(await write(f)).toBe(1);
  expect(next).toHaveBeenCalledTimes(1);
  const asked=next.mock.calls[0]![0];
  expect(asked.subject).toEqual({kind:'top_of_mind_entry',text:LINE});
  expect(asked.saves.map(save=>save.text).sort()).toEqual([POLISH,SHIP].sort());
  const served=(await getLiveTopOfMind(t.db as never,{profileId:f.profileId}))!.entries.find(row=>row.id===l.entryId)!;
  expect(served.opening).toEqual({id:expect.any(String),asks:ASKS});
  expect(served.chatId).toBeNull();
  expect(await write(f)).toBe(0);expect(next).toHaveBeenCalledTimes(1);
});

it('a pressed question begins the chat on the line in one write; the line and its saves are in front of the reply’s writer',async()=>{
  const f=await person(),l=await line(f);await write(f);next.mockClear();
  const id=randomUUID();
  const made=await f.post('',{id,opening:await binding(f,l.entryId),firstMessage:{id:randomUUID(),content:ASKS[0],requestReply:true}});
  expect(made.status).toBe(200);
  expect((await made.json() as any).conversation.messages.map((row:any)=>[row.position,row.role,row.content])).toEqual([[1,'user',ASKS[0]]]);
  expect(next).not.toHaveBeenCalled();
  await work();
  expect(answer.mock.calls[0]![0].sources.map(source=>source.text)).toEqual(expect.arrayContaining([LINE,SHIP,POLISH]));
});

it('finds the chat that already stands on a line, across a new version of the reading',async()=>{
  const f=await person(),l=await line(f);await write(f);
  const id=randomUUID();
  await f.post('',{id,opening:await binding(f,l.entryId),firstMessage:{id:randomUUID(),content:'When did the polishing start?'}});
  expect((await getLiveTopOfMind(t.db as never,{profileId:f.profileId}))!.entries[0]!.chatId).toBe(id);
  /* A refresh writes the same sentence as a NEW row with a new id. */
  const next=await entry(f,[l.ship,l.polish],2);expect(next).not.toBe(l.entryId);
  const view=await getLiveTopOfMind(t.db as never,{profileId:f.profileId});
  expect(view!.entries[0]).toMatchObject({id:next,chatId:id});
  /* And its next questions still stand under the same words, with no new call. */
  expect(view!.entries[0]!.opening).toMatchObject({asks:ASKS});
  /* A chat nobody has spoken in is not one to come back to. */
  const stranger=await person(),theirs=await line(stranger);
  expect((await standingChatFor(t.db as never,stranger.profileId,[{kind:'top_of_mind_entry',id:theirs.entryId,text:LINE}])).size).toBe(0);
  /* Never another person's chat, though the words are the same. */
  expect((await getLiveTopOfMind(t.db as never,{profileId:stranger.profileId}))!.entries[0]!.chatId).toBeNull();
  /* A deleted chat is not come back to. */
  await t.sql`UPDATE conversations SET deleted_at=now() WHERE id=${id}`;
  expect((await getLiveTopOfMind(t.db as never,{profileId:f.profileId}))!.entries[0]!.chatId).toBeNull();
});

it('the questions go with their saves: deleted or taken out of memory',async()=>{
  const f=await person(),l=await line(f);await write(f);
  const standing=()=>readStandingOpenings(t.db as never,f.profileId);
  expect(await standing()).toHaveLength(1);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${l.polish}`;
  expect(await standing()).toHaveLength(0);
  await t.sql`UPDATE inspirations SET memory_excluded_at=NULL WHERE id=${l.polish}`;
  await t.sql`DELETE FROM inspirations WHERE id=${l.ship}`;
  const [left]=await t.sql`SELECT count(*)::int AS n FROM chat_openings WHERE profile_id=${f.profileId}`;expect(left.n).toBe(0);
});

it('stores nothing when the questions break their gate twice, and never a stand-in',async()=>{
  const f=await person(),l=await line(f);
  next.mockImplementation(async()=>({asks:['Tell me more?','Why?']}));
  expect(await write(f)).toBe(0);
  expect(next).toHaveBeenCalledTimes(2);expect(next.mock.calls[1]![0].repair!.problems.join(' ')).toMatch(/the PERSON would type/);
  expect((await getLiveTopOfMind(t.db as never,{profileId:f.profileId}))!.entries.find(row=>row.id===l.entryId)!.opening).toBeNull();
  /* A model that does not answer fails nothing. */
  next.mockImplementation(async()=>{throw new Error('no answer');});
  await expect(write(f)).resolves.toBe(0);
});

it('a line no longer said takes its questions with it',async()=>{
  const f=await person(),l=await line(f);await write(f);
  await t.sql`UPDATE top_of_mind_entries SET body='A different line altogether.' WHERE id=${l.entryId}`;
  await write(f);
  const rows=await t.sql`SELECT line FROM chat_openings WHERE profile_id=${f.profileId}`;expect(rows.map(row=>row.line)).not.toContain(LINE);
});

/* Founder, 2026-12-28: "답변 속도도 너무너무너무 느리고". The answer to a question
   WAKA offered is written with the question and said by the press itself. */
const SAID=['It tells you what a week of polishing cannot. You saved “polishing one page” as the lesson already.','Around the week you saved “polishing one page”, by your own account.'];
const answered=async(input:ConversationOpenerInput):Promise<NextQuestionsResult>=>{const at=input.saves.findIndex(save=>save.text===POLISH)+1;
  return {asks:ASKS,answers:SAID.map(said=>({answer:said,citations:[{saveNumber:at,quote:'polishing one page'}]}))};};
const press=async(f:Awaited<ReturnType<typeof person>>,entryId:string,content:string)=>{const id=randomUUID();
  const made=await f.post('',{id,opening:await binding(f,entryId),firstMessage:{id:randomUUID(),content,requestReply:true}});return {id,made,conversation:(await made.json() as any).conversation};};

it('answers a pressed question in the press itself: no job, no model call, its save under it and the other question after it',async()=>{
  const f=await person(),l=await line(f);next.mockImplementation(answered);await write(f);
  expect(next).toHaveBeenCalledTimes(1);
  const {id,made,conversation}=await press(f,l.entryId,ASKS[0]!);
  expect(made.status).toBe(200);
  expect(conversation.messages.map((row:any)=>[row.role,row.content])).toEqual([['user',ASKS[0]],['assistant',SAID[0]]]);
  expect(conversation.messages[1]).toMatchObject({followUpQuestion:null,nextAsks:[ASKS[1]],citations:[{kind:'inspiration',id:l.polish,available:true}]});
  expect((await f.get(`/${id}/reply`))).toMatchObject({phase:'ready'});
  expect(await work()).toBeNull();expect(answer).not.toHaveBeenCalled();
  /* The other one, asked in the same chat, is ready too. */
  const second=await f.post(`/${id}/messages`,{id:randomUUID(),revision:2,content:ASKS[1],requestReply:true});
  expect(second.status).toBe(200);
  const now=(await f.get(`/${id}`)).conversation.messages;expect(now.at(-1)).toMatchObject({role:'assistant',content:SAID[1],nextAsks:[]});
  expect(await work()).toBeNull();expect(answer).not.toHaveBeenCalled();
});

it('goes to the writer for their own words, a changed save, or a save taken out of memory',async()=>{
  const f=await person(),l=await line(f);next.mockImplementation(answered);await write(f);
  expect((await press(f,l.entryId,'What would you do?')).conversation.messages).toHaveLength(1);
  await t.sql`UPDATE inspirations SET text='A week spent resting.' WHERE id=${l.polish}`;
  await press(f,l.entryId,ASKS[0]!);
  const [said]=await t.sql`SELECT count(*)::int AS n FROM conversation_messages WHERE profile_id=${f.profileId} AND role='assistant'`;expect(said.n).toBe(0);
  const other=await person(),theirs=await line(other);await write(other);const bound=await binding(other,theirs.entryId);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${theirs.ship}`;
  await other.post('',{id:randomUUID(),opening:bound,firstMessage:{id:randomUUID(),content:ASKS[0],requestReply:true}});
  const [none]=await t.sql`SELECT count(*)::int AS n FROM conversation_messages WHERE profile_id=${other.profileId} AND role='assistant'`;expect(none.n).toBe(0);
});

it('never says one person’s answer to another, though the line and the question are the same words',async()=>{
  const f=await person(),l=await line(f);next.mockImplementation(answered);await write(f);
  const stranger=await person(),theirs=await line(stranger);
  expect((await press(stranger,theirs.entryId,ASKS[0]!)).conversation.messages).toHaveLength(1);
  expect((await press(f,l.entryId,ASKS[0]!)).conversation.messages).toHaveLength(2);
});

it('the answers are erased with either save, and an answer that breaks a rule is not kept',async()=>{
  const f=await person(),l=await line(f);
  next.mockImplementation(async input=>({asks:ASKS,answers:[{answer:'It is still up to you. What do you think?',citations:[{saveNumber:1,quote:'nowhere in it'}]},(await answered(input)).answers![1]!]}));
  await write(f);
  const [row]=await t.sql`SELECT answers FROM chat_openings WHERE profile_id=${f.profileId}`;
  expect(row.answers.rows.map((kept:any)=>kept.ask)).toEqual([ASKS[1]]);
  expect((await press(f,l.entryId,ASKS[0]!)).conversation.messages).toHaveLength(1);
  await t.sql`DELETE FROM inspirations WHERE id=${l.polish}`;
  expect((await t.sql`SELECT 1 FROM chat_openings WHERE profile_id=${f.profileId}`)).toHaveLength(0);
});

it('writes a line again once when its questions are from before answers, and not after that',async()=>{
  const f=await person();await line(f);await write(f);
  await t.sql`UPDATE chat_openings SET answers=NULL`;next.mockImplementation(answered);
  expect(await write(f)).toBe(1);expect(await write(f)).toBe(0);
  const rows=await t.sql`SELECT answers FROM chat_openings WHERE profile_id=${f.profileId}`;expect(rows).toHaveLength(1);expect(rows[0]!.answers.rows).toHaveLength(2);
});

/* 2026-12-31: a question of loss or illness is left out, the others and the line stand, and nothing is asked of the writer for it. */
const LOSS='What did the funeral change about the page?';
const opened=async(f:Awaited<ReturnType<typeof person>>)=>(await getLiveTopOfMind(t.db as never,{profileId:f.profileId}))!.entries[0]!;
it('leaves out a question of loss, and each other one keeps its own answer',async()=>{
  const f=await person(),l=await line(f);next.mockImplementation(async input=>{const said=await answered(input);return {asks:[LOSS,...ASKS],answers:[{answer:'The funeral came first. You saved “polishing one page” after it.',citations:said.answers![0]!.citations},...said.answers!]};});
  expect(await write(f)).toBe(1);expect(next).toHaveBeenCalledTimes(1);expect((await opened(f)).opening).toMatchObject({asks:ASKS});
  const [row]=await t.sql`SELECT answers FROM chat_openings WHERE profile_id=${f.profileId}`;expect(row.answers.rows.map((kept:any)=>[kept.ask,kept.answer])).toEqual([[ASKS[0],SAID[0]],[ASKS[1],SAID[1]]]);
  expect((await press(f,l.entryId,ASKS[1]!)).conversation.messages.map((one:any)=>one.content)).toEqual([ASKS[1],SAID[1]]);expect(answer).not.toHaveBeenCalled();
});
it('with no other the line stands alone, and the writer is asked once and never again',async()=>{
  const f=await person();await line(f);next.mockImplementation(async()=>({asks:[LOSS,'Who died that week?']}));
  await write(f);await write(f);expect(next).toHaveBeenCalledTimes(1);const entry=await opened(f);expect(entry.body).toBe(LINE);expect(entry.opening).toBeNull();
});
it('one stored before that was checked is not served, under a line or under an answer, and is not written again',async()=>{
  const f=await person(),l=await line(f);next.mockImplementation(answered);await write(f);next.mockClear();
  const {id}=await press(f,l.entryId,ASKS[0]!);await t.sql`UPDATE chat_openings SET asks=${JSON.stringify([LOSS,ASKS[1]])}::jsonb WHERE profile_id=${f.profileId}`;await t.sql`UPDATE conversation_reply_requests SET next_asks=${JSON.stringify([LOSS,ASKS[1]])}::jsonb WHERE conversation_id=${id}`;
  expect((await opened(f)).opening).toMatchObject({asks:[ASKS[1]]});expect((await f.get(`/${id}`)).conversation.messages.at(-1)).toMatchObject({content:SAID[0],nextAsks:[ASKS[1]]});
  await t.sql`UPDATE chat_openings SET asks=${JSON.stringify([LOSS])}::jsonb WHERE profile_id=${f.profileId}`;expect((await opened(f)).opening).toBeNull();
  await write(f);expect(next).not.toHaveBeenCalled();
});

/* A SAVE'S OWN QUESTIONS (2026-12-28), written with its reaction and answered
   just after it. */
const REACTED='The page and the fear were the same thing.';
async function reacted(f:Awaited<ReturnType<typeof person>>){
  const polish=await f.save(POLISH),ship=await f.save(SHIP);
  await t.sql`INSERT INTO chat_openings(profile_id,subject_hash,line,asks,inspiration_id,other_inspiration_id) VALUES(${f.profileId},${openingSubjectHash('inspiration',polish,'')},${REACTED},${JSON.stringify(ASKS)}::jsonb,${polish},${ship})`;
  return {polish,ship};
}
const answerSave=(f:Awaited<ReturnType<typeof person>>,id:string)=>answerReactionAsks(getDb(),f.profileId,id,{provider:provider(),openerWork});
const stored=async(f:Awaited<ReturnType<typeof person>>)=>(await t.sql`SELECT answers FROM chat_openings WHERE profile_id=${f.profileId}`)[0]?.answers;
it('answers a save’s own questions once, as they were shown, and the press waits for nothing',async()=>{
  const f=await person(),{polish}=await reacted(f);next.mockImplementation(answered);
  expect(await answerSave(f,polish)).toBe(true);
  expect(next.mock.calls[0]![0]).toMatchObject({given:ASKS,subject:{text:REACTED},saves:[{text:POLISH},{text:SHIP}]});
  expect(await answerSave(f,polish)).toBe(false);expect(next).toHaveBeenCalledTimes(1);
  const made=await f.post('',{id:randomUUID(),inspirationId:polish,firstMessage:{id:randomUUID(),content:ASKS[0],requestReply:true}});
  expect(made.status).toBe(200);
  expect((await made.json() as any).conversation.messages.map((row:any)=>row.content)).toEqual([ASKS[0],SAID[0]]);
  expect(answer).not.toHaveBeenCalled();
});
it('answers the rest of a save’s questions once where one of loss is stored among them, and asks nothing where it is the only one',async()=>{
  const f=await person(),{polish}=await reacted(f);await t.sql`UPDATE chat_openings SET asks=${JSON.stringify([LOSS,...ASKS])}::jsonb WHERE profile_id=${f.profileId}`;next.mockImplementation(answered);
  expect(await answerSave(f,polish)).toBe(true);expect(next.mock.calls[0]![0].given).toEqual(ASKS);expect((await stored(f)).rows).toHaveLength(2);expect(await answerSave(f,polish)).toBe(false);expect(next).toHaveBeenCalledTimes(1);
  const g=await person(),{polish:only}=await reacted(g);await t.sql`UPDATE chat_openings SET asks=${JSON.stringify([LOSS])}::jsonb WHERE profile_id=${g.profileId}`;
  expect(await answerSave(g,only)).toBe(false);expect(next).toHaveBeenCalledTimes(1);
});
it('keeps an answer only under the question it answers',async()=>{
  const f=await person(),{polish}=await reacted(f);
  next.mockImplementation(async input=>{const said=await answered(input);return {asks:[ASKS[1]!,'Something else entirely?'],answers:[said.answers![1]!,said.answers![0]!]};});
  await answerSave(f,polish);
  expect((await stored(f)).rows.map((row:any)=>[row.ask,row.answer])).toEqual([[ASKS[1],SAID[1]]]);
});
it('writes no answer for a reaction that changed while it was being written, a save out of memory, or another person’s save',async()=>{
  const f=await person(),{polish,ship}=await reacted(f);
  next.mockImplementation(async input=>{await t.sql`UPDATE chat_openings SET line='A newer line.' WHERE profile_id=${f.profileId}`;return answered(input);});
  expect(await answerSave(f,polish)).toBe(false);expect(await stored(f)).toBeNull();
  const stranger=await person();next.mockClear();
  expect(await answerSave(stranger,polish)).toBe(false);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${ship}`;
  expect(await answerSave(f,polish)).toBe(false);expect(next).not.toHaveBeenCalled();
});

/* HOME'S EARLY GUESS (2026-12-28): what someone new hears before there is a
   reading leads on as a line of the reading does. */
const GUESS='Finishing and being afraid may be one thing here.';
async function guessed(f:Awaited<ReturnType<typeof person>>,body=GUESS){
  const polish=await f.save(POLISH),ship=await f.save(SHIP);
  const model={writeHunch:vi.fn(async()=>({hunch:body,inspirationIds:[polish,ship]})),askNextQuestions:next} as unknown as ModelProvider;
  const again=(said=body)=>writeHunchForProfile(getDb(),{...model,writeHunch:vi.fn(async()=>({hunch:said,inspirationIds:[polish,ship]}))} as unknown as ModelProvider,{profileId:f.profileId,openerWork});
  expect(await again()).toBe('written');
  return {polish,ship,again,read:()=>readCurrentHunch(getDb(),f.profileId)};
}
const onGuess=(f:Awaited<ReturnType<typeof person>>,row:{id:string;body:string},id:string)=>f.post('/opening',{locale:'en-US',text:row.body,source:{kind:'inspiration',id,hunch:row.id}});
it('an early guess arrives with their next questions, and a press on one is answered at once on both its saves',async()=>{
  const f=await person();next.mockImplementation(answered);const g=await guessed(f),row=(await g.read())!;
  expect(row).toMatchObject({body:GUESS,asks:ASKS,chatId:null});expect(next).toHaveBeenCalledTimes(1);
  const opened=(await(await onGuess(f,row,g.polish)).json() as any).opening;
  expect(opened).toMatchObject({available:true,ask:GUESS});expect(opened.quote).toBeUndefined();
  expect(opened.sources.map((save:any)=>save.id)).toEqual([g.polish,g.ship]);
  const id=randomUUID(),made=await f.post('',{id,opening:opened.binding,firstMessage:{id:randomUUID(),content:ASKS[0],requestReply:true}});
  if(made.status!==200)throw new Error(await made.text());
  expect((await made.json() as any).conversation.messages.map((message:any)=>message.content)).toEqual([ASKS[0],SAID[0]]);
  expect(answer).not.toHaveBeenCalled();
  /* Pressed again it goes on there; the chat about the save itself is another one. */
  expect((await g.read())!.chatId).toBe(id);
  expect((await standingChatFor(getDb(),f.profileId,[{kind:'inspiration',id:g.polish}])).size).toBe(0);
  /* Answered or replaced later, the chat still opens on it; their own words go to the writer with both saves. */
  await t.sql`UPDATE hunches SET status='replaced'`;
  expect((await f.get('/'+id)).conversation.opening).toMatchObject({available:true,ask:GUESS});
  const said=await f.post(`/${id}/messages`,{id:randomUUID(),content:'I think it began with the page.',revision:2,requestReply:true});
  expect(said.status,await said.clone().text()).toBe(200);
  while(!answer.mock.calls.length&&await work());
  expect(answer.mock.calls[0]![0]).toMatchObject({applicationOpening:{text:GUESS}});
  expect(answer.mock.calls[0]![0].sources.map(source=>source.text)).toEqual(expect.arrayContaining([POLISH,SHIP]));
});
it('a new guess takes the last one’s questions with it, a reading’s pass leaves them, and a silent model leaves the guess alone',async()=>{
  const f=await person();next.mockImplementation(answered);const g=await guessed(f);
  await write(f);expect((await g.read())!.asks).toEqual(ASKS);
  next.mockRejectedValueOnce(new Error('Synthetic silence'));
  expect(await g.again('Another thought about the page.')).toBe('written');
  expect(await g.read()).toMatchObject({body:'Another thought about the page.',asks:[]});
  expect(await t.sql`SELECT 1 FROM chat_openings WHERE profile_id=${f.profileId}`).toHaveLength(0);
});
it('opens on no guess that is another person’s, not worded so, or resting on a different save; and goes with its save',async()=>{
  const f=await person();next.mockImplementation(answered);const g=await guessed(f),row=(await g.read())!,stranger=await person();
  expect((await onGuess(stranger,row,g.polish)).status).toBe(409);
  expect((await onGuess(f,{...row,body:'Something else.'},g.polish)).status).toBe(409);
  expect((await onGuess(f,row,g.ship)).status).toBe(409);
  await t.sql`DELETE FROM inspirations WHERE id=${g.ship}`;
  expect((await onGuess(f,row,g.polish)).status).toBe(409);
  expect(await t.sql`SELECT 1 FROM chat_openings WHERE profile_id=${f.profileId}`).toHaveLength(0);
});

/* FOUND 2026-12-28 while building the early guess's chat: `reaction` had been a
   field of the opening since 2026-11-28, and the column's check never allowed it,
   so a question pressed under a new save's reaction made no chat at all. */
it('a question pressed under a save’s reaction makes the chat, on the line it was pressed under',async()=>{
  const f=await person(),{polish,ship}=await reacted(f);next.mockImplementation(answered);await answerSave(f,polish);
  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES(${f.profileId},${polish},${REACTED},${[ship]}::uuid[])`;
  const opened=(await(await f.post('/opening',{locale:'en-US',text:POLISH,source:{kind:'inspiration',id:polish,reaction:true}})).json() as any).opening;
  expect(opened).toMatchObject({available:true,ask:REACTED,binding:{reaction:expect.any(String)}});
  const made=await f.post('',{id:randomUUID(),opening:opened.binding,inspirationId:polish,firstMessage:{id:randomUUID(),content:ASKS[0],requestReply:true}});
  expect(made.status,await made.clone().text()).toBe(200);
  expect((await made.json() as any).conversation.messages.map((message:any)=>message.content)).toEqual([ASKS[0],SAID[0]]);
});

it('answers none of a save’s questions while a reader has it, or the other one, again, before or during the writing',async()=>{
  for(const which of ['polish','ship'] as const)for(const during of [false,true]){
    const f=await person(),both=await reacted(f),edited=()=>t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,idempotency_key,run_after) VALUES(${f.profileId},'derive_signals',${JSON.stringify({inspirationId:both[which]})}::text::jsonb,'pending',${'derive_signals:'+both[which]},now()+interval '1 hour')`;
    next.mockClear();next.mockImplementation(async input=>{if(during)await edited();return answered(input);});if(!during)await edited();
    expect(await answerSave(f,both.polish),`${which} ${during}`).toBe(false);expect(next).toHaveBeenCalledTimes(during?1:0);expect(await stored(f)).toBeNull();
  }
});
