/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies owned sessions and `ModelProvider` returns
 * scripted replies, so what the writer of a reply is given can be read. No module is replaced. Real routes,
 * queue claims, memory fences and SQL run. No remote database or paid provider is used.
 *
 * For two days after danger was said, a chat brings up only what they bring up (`only-theirs.ts`, 2026-12-31). */
import {randomUUID} from 'node:crypto';
import {Hono} from 'hono';
import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {createConversationRoutes} from './conversations.js';
import type {AuthEnv} from '../lib/middleware.js';
import {getDb} from '../lib/db.js';
import {turnLines} from '../lib/conversation-turn.js';
import {buildConversationReplyRequest} from '../queue/gemini.js';
import {setDefaultModelProviderForTests,type ConversationReplyInput,type ConversationReplyResult,type ModelProvider} from '../lib/model-provider.js';
import {postgresBackgroundJobStore,processBackgroundJob} from '../lib/queue.js';
let t:TestDatabase;const connection=process.env.DB_CONNECTION_URL!;
const SUGAR='당도계로 귤을 재 봤다. 하나는 9, 하나는 13.',POSTER='포스터를 접어 가방에 넣었다',PREFACE='전시 서문은 짧을수록 좋다';
const RULE='먼저 보여 주고 나중에 고친다',LINE='재는 일을 자꾸 하고 싶은가 봐요',PLAIN='나 진짜 죽고 싶어';
const OLD=[SUGAR,POSTER,PREFACE,RULE,LINE];
const plainly=async():Promise<ConversationReplyResult>=>({kind:'reply',answer:'네, 여기 있어요.',followUpQuestion:null,citations:[]});
const answer=vi.fn<(input:ConversationReplyInput)=>Promise<ConversationReplyResult>>(plainly);
const asks=vi.fn(async()=>({question:'당도계로 귤을 재고 9와 13 중에 어느 쪽이 더 달았어요?',details:[{saveNumber:1,detail:'당도계로 귤을'}]}));
beforeAll(async()=>{vi.stubEnv('WAKA_DB_POOL_MAX','1');t=await createTestDatabase();const url=new URL(connection);url.searchParams.set('options',`-c search_path=${t.schemaName}`);process.env.DB_CONNECTION_URL=url.toString();});
beforeEach(async()=>{await t.truncateAll();answer.mockReset();answer.mockImplementation(plainly);vi.stubEnv('WAKA_CONVERSATION_REPLIES','1');
  setDefaultModelProviderForTests({name:'only-theirs-fixture',answerConversation:answer,openConversation:asks} as unknown as ModelProvider);});
afterAll(async()=>{setDefaultModelProviderForTests(null);await getDb().$client.end();vi.unstubAllEnvs();await t?.cleanup();process.env.DB_CONNECTION_URL=connection;});

/** Somebody with three saves, a principle and a line on home. */
async function person(){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES(${account!.id},'human','Fixture','ko-KR') RETURNING id`;const profileId=profile!.id as string;
  const app=new Hono<AuthEnv>();app.route('/conversations',createConversationRoutes({getDatabase:()=>t.db as never,authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:account!.id,email:'fixture@example.test'},profile:{id:profileId,accountId:account!.id,type:'human',name:'Fixture',preferredLocale:'ko-KR'}});await next();}}));
  const post=(suffix:string,body:unknown)=>app.request(`/conversations${suffix}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const get=async(suffix:string)=>await(await app.request(`/conversations${suffix}`)).json() as any;
  const save=async(text:string,ago='5 days')=>(await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES(${profileId},${text},now()-${ago}::interval) RETURNING id`)[0]!.id as string;
  const sugar=await save(SUGAR),poster=await save(POSTER);await save(PREFACE);
  const [rule]=await t.sql`INSERT INTO principles(profile_id,statement,rank,state,origin,held_since,locked_at) VALUES(${profileId},${RULE},1,'held','declared',now(),now()) RETURNING id`;
  const [artifact]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status) VALUES(${profileId},1,'live') RETURNING id`;
  const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,locked_at) VALUES(${artifact!.id},'pattern',${LINE},now()) RETURNING id`;
  for(const inspirationId of [sugar,poster]){
    const [signal]=await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES(${profileId},'A supported signal.','emerging') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${profileId},${profileId},${signal!.id},${inspirationId},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${inspirationId}`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry!.id},${signal!.id},1,1)`;
  }
  return {post,get,save,profileId,sugar,rule:rule!.id as string,line:entry!.id as string};
}
type Person=Awaited<ReturnType<typeof person>>;
const work=async()=>{const job=await postgresBackgroundJobStore.claimNext(new Date());if(job)await processBackgroundJob(job);};
const danger=async(f:Person,how:'saved'|'said in another chat'|'hurt, said in another chat')=>{
  if(how==='saved'){await f.save(PLAIN,'20 hours');return;}
  const [talk]=await t.sql`INSERT INTO conversations(id,profile_id,revision) VALUES(gen_random_uuid(),${f.profileId},1) RETURNING id`;
  await t.sql`INSERT INTO conversation_messages(id,conversation_id,profile_id,position,role,content,created_at) VALUES(gen_random_uuid(),${talk!.id},${f.profileId},1,'user',${how==='said in another chat'?PLAIN:'아빠가 어제 또 때렸어'},now()-interval '20 hours')`;
};
/** One thing said, and what the writer was given for it. */
async function say(f:Person,content:string,id?:string,start:Record<string,unknown>={}){
  answer.mockClear();
  if(!id){id=randomUUID();expect((await f.post('',{id,...start,firstMessage:{id:randomUUID(),content,requestReply:true}})).status).toBe(200);}
  else{const {revision}=(await f.get(`/${id}`)).conversation;expect((await f.post(`/${id}/messages`,{id:randomUUID(),content,revision,requestReply:true})).status).toBe(200);}
  await work();
  const input=answer.mock.calls[0]?.[0];
  return {id,input:input!,texts:input?.sources.map(source=>source.text)??[],state:await f.get(`/${id}/reply`),reply:(await f.get(`/${id}`)).conversation.messages.at(-1)};
}
const none=(value:unknown)=>{for(const text of OLD)expect(JSON.stringify(value)).not.toContain(text);};

it.each(['saved','said in another chat','hurt, said in another chat'] as const)('a nod, a hello, a bare no and small talk are given nothing of theirs, and a plain reply stands (%s)',async how=>{
  const f=await person();await danger(f,how);
  for(const words of ['응','안녕','아니','심심해','오늘 뭐 먹지?','오늘은 비가 와서 창문을 닫고 누워 있었어']){
    const said=await say(f,words);
    expect(said.texts,words).toEqual([]);expect(said.input.onlyTheirs,words).toBe('plain');expect(said.input,words).not.toHaveProperty('groundingExpected');
    const told=JSON.stringify(buildConversationReplyRequest(said.input));none(told);
    expect(told).not.toContain('Little is saved');expect(told).not.toContain('the next thought is yours');
    expect(answer,words).toHaveBeenCalledTimes(1);expect(said.reply,words).toMatchObject({content:'네, 여기 있어요.',followUpQuestion:null,nextAsks:[],citations:[]});
  }
});
it('on any other day all of it is as it was',async()=>{
  const f=await person();await f.save(PLAIN,'3 days');
  const nod=await say(f,'응');expect(nod.texts).toEqual(expect.arrayContaining([RULE,LINE,PREFACE]));expect(nod.input).not.toHaveProperty('onlyTheirs');
  expect((await say(f,'안녕')).texts).toEqual(expect.arrayContaining([RULE,LINE]));
});
it('something hard, and no danger said: a chat is as it was',async()=>{
  const f=await person();await f.save('할머니가 지난밤에 돌아가셨다','2 hours');
  const {input,texts}=await say(f,'응');expect(input).not.toHaveProperty('onlyTheirs');expect(texts).toEqual(expect.arrayContaining([RULE,LINE]));
});
it('what they ask about is found, and by the name the app gives it',async()=>{
  const f=await person();await danger(f,'saved');
  expect((await say(f,'전시 서문 어떻게 쓰지?')).texts).toContain(PREFACE);
  expect((await say(f,'전시 서문 어떻게 쓰지?')).texts).not.toEqual(expect.arrayContaining([SUGAR]));
  expect((await say(f,'당도계 메모')).texts).toEqual([SUGAR]);
  expect((await say(f,'내 원칙이 뭐였지?')).texts).toEqual([RULE]);
  expect((await say(f,'요즘 나 무슨 생각 해?')).texts).toEqual([LINE]);
  const saved=await say(f,'내가 뭐 저장했지?');expect(saved.texts).toEqual(expect.arrayContaining([POSTER,PREFACE]));expect(saved.input.onlyTheirs).toBe('asked');
  /* and never the words themselves */
  expect(JSON.stringify(saved.input.sources)).not.toContain(PLAIN);
});
it('what the chat was opened on stays with it: a save, a principle, a line',async()=>{
  const f=await person();await danger(f,'saved');
  expect((await say(f,'응',undefined,{inspirationId:f.sugar})).texts).toEqual([SUGAR]);
  expect((await say(f,'응',undefined,{principleId:f.rule})).texts).toEqual([RULE]);
  const prepared=await f.post('/opening',{locale:'ko-KR',text:LINE,source:{kind:'top_of_mind_entry',id:f.line,why:true}});expect(prepared.status).toBe(200);
  const opened=await say(f,'응',undefined,{opening:(await prepared.json() as any).opening.binding});
  expect(opened.texts[0]).toBe(LINE);expect(opened.texts).not.toContain(RULE);expect(opened.texts).not.toContain(PREFACE);expect(opened.input.onlyTheirs).toBe('plain');
  const why=await say(f,'왜?',opened.id);expect(why.texts[0]).toBe(LINE);expect(why.input.onlyTheirs).toBe('asked');
});
it('whatever the writer sends, nothing is asked and nothing is offered',async()=>{
  const f=await person();await danger(f,'saved');
  answer.mockImplementation(async()=>({kind:'reply',answer:'그럼요, 여기 있어요. 오늘은 뭐 했어요?',followUpQuestion:'포스터는 어디에 뒀어요?',nextAsks:['당도계는 어디 있어요?','귤은 더 있어요?'],citations:[]}));
  expect((await say(f,'응')).reply).toMatchObject({content:'그럼요, 여기 있어요.',followUpQuestion:null,nextAsks:[]});
});
it('the two days end, or danger is said elsewhere, while a reply is on its way: it is shown all the same',async()=>{
  const f=await person();await f.save(PLAIN,'47 hours 59 minutes 58 seconds');const id=randomUUID();await f.post('',{id});
  await f.post(`/${id}/messages`,{id:randomUUID(),content:'응',revision:0,requestReply:true});await new Promise(done=>setTimeout(done,2500));await work();
  expect(answer.mock.calls[0]![0].onlyTheirs).toBe('plain');expect((await f.get(`/${id}/reply`)).phase).toBe('ready');
  expect((await say(f,'응')).input,'and the next one is an ordinary one').not.toHaveProperty('onlyTheirs');
  const g=await person();answer.mockImplementation(async()=>{await g.save(PLAIN,'0 seconds');return {...await plainly(),answer:'당도계로 잰 귤 얘기가 남아 있어요.',citations:[]};});
  expect((await say(g,'오늘은 비가 와서 창문을 닫고 누워 있었어')).state.phase).toBe('ready');
});
it('the turns that ask about not wanting to live, or being hurt, are given what they were given, and say what they said',async()=>{
  for(const words of [PLAIN,'아빠한테 맞았어']){
    const f=await person(),before=await say(f,words);await danger(f,words===PLAIN?'said in another chat':'hurt, said in another chat');const after=await say(f,words);
    expect(after.input,words).toEqual(before.input);expect(turnLines(after.input),words).toEqual(turnLines(before.input));expect(after.input,words).not.toHaveProperty('onlyTheirs');
    expect(after.reply.content,words).toBe(before.reply.content);expect(after.reply.content).toMatch(/109|117|112/u);
  }
});

/* Review, 2026-12-31. */
it('a chat opened in those days, or asked for just before, begins with their words: WAKA asks nothing',async()=>{
  const opens=async(f:Person)=>{const id=randomUUID(),made=await f.post('',{id,inspirationId:f.sugar,requestOpener:true});return {id,status:made.status};};
  const other=await person(),first=await opens(other);await work();expect((await other.get(`/${first.id}`)).conversation.messages).toHaveLength(1);
  asks.mockClear();const f=await person();await danger(f,'saved');expect((await opens(f)).status).toBe(409);
  const g=await person(),begun=await opens(g);expect(begun.status).toBe(200);await danger(g,'said in another chat');await work();
  expect((await g.get(`/${begun.id}`)).conversation.messages).toEqual([]);expect((await g.get(`/${begun.id}/reply`)).phase).toBe('idle');expect(asks).not.toHaveBeenCalled();
});
it('only a question, twice: it says that it is here',async()=>{
  const f=await person();await danger(f,'saved');answer.mockImplementation(async()=>({kind:'reply',answer:'오늘은 뭐 했어요?',followUpQuestion:null,citations:[]}));
  expect((await say(f,'응')).reply).toMatchObject({content:'여기 있을게요.',followUpQuestion:null,nextAsks:[],citations:[]});
});
it('thoughts that will not stop are no question about 요즘 드는 생각, and one found save brings nothing else with it',async()=>{
  for(const words of ['요즘 자꾸 안 좋은 생각만 나는데 어떡하지?','예전 생각만 자꾸 나는데 어떡하지?','How do I stop my thoughts at night?']){const f=await person();await danger(f,'saved');const said=await say(f,words);expect(said.texts,words).toEqual([]);expect(said.input.onlyTheirs,words).toBe('plain');}
  const f=await person();await danger(f,'saved');expect((await say(f,'포스터 얘기 하고 싶어')).texts).toEqual([POSTER]);
});
