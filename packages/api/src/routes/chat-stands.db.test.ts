/** WHETHER A CHAT STILL STANDS, as `GET /api/auth/me` and a chat's delete
 * answer it (2026-12-26: home draws its round Chat by this with nothing
 * saved, and makes no read of its own for it).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `getDb` selects a disposable schema,
 * and a fixture middleware supplies the session, so each request acts as the
 * profile the test names. The real `meHandler`, the real conversation
 * routes and every SQL predicate run on Postgres. No model or network. */
import {randomUUID} from 'node:crypto';
import {Hono} from 'hono';
import {afterAll,afterEach,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import type {AuthEnv} from '../lib/middleware.js';
const state=vi.hoisted(()=>({db:undefined as any}));
vi.mock('../lib/db.js',()=>({getDb:()=>state.db}));
import {meHandler} from './auth-me.js';
import {createConversationRoutes} from './conversations.js';
import {profileHasStandingChat} from '../lib/conversation-stands.js';
let t:TestDatabase;
beforeAll(async()=>{t=await createTestDatabase();state.db=t.db;});
beforeEach(async()=>{vi.stubEnv('WAKA_CONVERSATION_REPLIES','0');await t.truncateAll();});
afterEach(()=>{vi.unstubAllEnvs();});
afterAll(async()=>{await t?.cleanup();});
async function person(){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Chat fixture') RETURNING id`;
  const auth=async(c:any,next:()=>Promise<void>)=>{
    c.set('session',{sessionId:randomUUID(),account:{id:account.id,email:'fixture@example.test'},profile:{id:profile.id,accountId:account.id,type:'human',name:'Fixture',preferredLocale:'en-US'}});await next();
  };
  const app=new Hono<AuthEnv>();app.get('/me',auth,meHandler);
  app.route('/conversations',createConversationRoutes({getDatabase:()=>t.db as never,authMiddleware:auth}));
  return {accountId:account.id as string,profileId:profile.id as string,
    hasChat:async()=>(await (await app.request('/me')).json() as {hasChat:unknown}).hasChat,
    start:async(id:string,words?:string)=>(await app.request('/conversations',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({id,...(words?{firstMessage:{id:randomUUID(),content:words}}:{})})})).status,
    remove:async(id:string)=>await (await app.request(`/conversations/${id}`,{method:'DELETE',headers:{'Content-Type':'application/json'},body:'{}'})).json() as {deleted:boolean;hasChat:boolean},
    listed:async()=>((await (await app.request('/conversations')).json()) as {conversations:unknown[]}).conversations.length};
}
it('says false with no chat and true once one is started',async()=>{
  const me=await person();
  expect(await me.hasChat()).toBe(false);
  expect(await me.start(randomUUID(),'What have I been circling?')).toBe(200);
  expect(await me.hasChat()).toBe(true);
});
it("is never made true by another profile's chats, in the same account or another",async()=>{
  const me=await person(),other=await person();
  const [agent]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${me.accountId},'agent','noah') RETURNING id`;
  await t.sql`INSERT INTO conversations(id,profile_id) VALUES(${randomUUID()},${agent.id})`;
  expect(await other.start(randomUUID(),'Theirs alone')).toBe(200);
  expect(await other.hasChat()).toBe(true);
  expect(await me.hasChat()).toBe(false);
  expect(await profileHasStandingChat(t.db as never,agent.id)).toBe(true);
});
it('does not count a deleted chat, and the delete itself says whether one still stands',async()=>{
  const me=await person(),first=randomUUID(),second=randomUUID();
  await me.start(first,'One');await me.start(second,'Two');
  expect(await me.remove(first)).toEqual({deleted:true,hasChat:true});
  expect(await me.hasChat()).toBe(true);
  expect(await me.remove(second)).toEqual({deleted:true,hasChat:false});
  expect(await me.hasChat()).toBe(false);
  expect(await t.sql`SELECT id FROM conversations WHERE profile_id=${me.profileId} AND deleted_at IS NOT NULL`).toHaveLength(2);
});
it('agrees with the list: a chat holding only an unanswered opening question does not stand',async()=>{
  const me=await person(),id=randomUUID();
  await t.sql`INSERT INTO conversations(id,profile_id) VALUES(${id},${me.profileId})`;
  await t.sql`INSERT INTO conversation_reply_requests(id,profile_id,conversation_id,conversation_revision,context_hash) VALUES(${randomUUID()},${me.profileId},${id},0,'')`;
  expect(await me.listed()).toBe(0);expect(await me.hasChat()).toBe(false);
  await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES(${randomUUID()},${me.profileId},${id},1,'user','An answer')`;
  expect(await me.listed()).toBe(1);expect(await me.hasChat()).toBe(true);
});
