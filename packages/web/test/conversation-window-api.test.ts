/** WHAT THIS MOCKS, AND WHY: `fetch` supplies contiguous/malformed wire
 * windows. The real client preserves total revisions and request scope. */
import {afterEach,expect,it,vi} from 'vitest';
import {fetchConversation,fetchConversationReply,listConversations,saveConversationMessage} from '../src/lib/api/conversations';
afterEach(()=>vi.unstubAllGlobals());
const createdAt='2026-10-05T12:00:00Z';
const row={id:'conversation',profileId:'profile',revision:40,createdAt,updatedAt:createdAt,messageWindowStart:11,
  messages:Array.from({length:30},(_,i)=>({id:`message-${i+11}`,profileId:'profile',conversationId:'conversation',position:i+11,role:'user',content:'Synthetic words.',createdAt}))};
it('requests a bounded first window and accepts complete tail positions',async()=>{
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({conversation:row,generationEnabled:false})));vi.stubGlobal('fetch',fetch);
  expect((await fetchConversation('profile','conversation')).messages).toHaveLength(30);
  expect(fetch).toHaveBeenCalledWith('/api/conversations/conversation?profile=profile&limit=30',expect.objectContaining({credentials:'include'}));
});
it('requests the earlier loaded span explicitly',async()=>{
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({conversation:row,generationEnabled:false})));vi.stubGlobal('fetch',fetch);
  await fetchConversation('profile','conversation',undefined,11);
  expect(fetch.mock.calls[0][0]).toBe('/api/conversations/conversation?profile=profile&from=11');
});
it.each([{messageWindowStart:0},{messageWindowStart:null},{messageWindowStart:12},{revision:41}])('refuses malformed range or missing positions %#',async override=>{
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({conversation:{...row,...override},generationEnabled:false}))));
  await expect(fetchConversation('profile','conversation')).rejects.toMatchObject({code:'invalid_conversation'});
});
it('falls back only for an older server query refusal, keeping durable write identity',async()=>{
  const legacy={...row,revision:1,messageWindowStart:undefined,messages:[{...row.messages[0],position:1}]};
  const fetch=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({error:'Invalid profile'}),{status:400})).mockResolvedValueOnce(new Response(JSON.stringify({conversation:legacy,generationEnabled:false})));vi.stubGlobal('fetch',fetch);
  const input={id:'durable-message',content:'Owned words.',revision:0};await saveConversationMessage('profile','conversation',input);
  expect(fetch).toHaveBeenCalledTimes(2);expect(fetch.mock.calls[1][0]).toBe('/api/conversations/conversation/messages?profile=profile');
  expect(fetch.mock.calls[0][1].body).toBe(fetch.mock.calls[1][1].body);
});
it('does not replay ambiguous or actual window failures',async()=>{
  const fetch=vi.fn().mockResolvedValue(new Response(JSON.stringify({error:'Invalid message window.'}),{status:400}));vi.stubGlobal('fetch',fetch);
  await expect(saveConversationMessage('profile','conversation',{id:'durable',content:'Owned words.',revision:0})).rejects.toThrow();expect(fetch).toHaveBeenCalledOnce();
});
const state={profileId:'profile',conversationId:'conversation',messageId:'message-40',requestId:'request',phase:'ready',revision:40,failureCode:null,retryAfter:null,runAfter:null,canRetry:false,generationEnabled:true};
it('asks for the chat along with the news of a reply, and believes it on the same terms',async()=>{
  const fetch=vi.fn().mockImplementation(async()=>new Response(JSON.stringify({...state,conversation:row})));vi.stubGlobal('fetch',fetch);
  const news=await fetchConversationReply('profile','conversation',undefined,{revision:39,from:11});
  expect(fetch.mock.calls[0][0]).toBe('/api/conversations/conversation/reply?profile=profile&from=11&after=39');
  expect(news.conversation?.messages).toHaveLength(30);expect(news.phase).toBe('ready');
  for(const wrong of [{profileId:'someone-else'},{id:'another'},{revision:41}]){
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({...state,conversation:{...row,...wrong}}))));
    await expect(fetchConversationReply('profile','conversation',undefined,{revision:39,from:11})).rejects.toMatchObject({code:'invalid_conversation'});
  }
});
it('a server from before the news carried the chat is asked as it was',async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({error:'Invalid profile'}),{status:400})).mockResolvedValueOnce(new Response(JSON.stringify(state)));vi.stubGlobal('fetch',fetch);
  expect(await fetchConversationReply('profile','conversation',undefined,{revision:39})).toEqual(state);
  expect(fetch.mock.calls[1][0]).toBe('/api/conversations/conversation/reply?profile=profile');
});

it('accepts an optional match position while refusing impossible search destinations',async()=>{
 const summary={id:row.id,profileId:row.profileId,revision:40,preview:'Opening words',updatedAt:row.updatedAt};
 const response=(entry:unknown)=>new Response(JSON.stringify({profileId:row.profileId,generationEnabled:false,conversations:[entry]}));
 for(const value of [undefined,1,40]){
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response({...summary,matchPosition:value})));
  expect((await listConversations('profile',undefined,'words')).conversations[0].matchPosition).toBe(value);
 }
 for(const value of [0,-1,41,201,1.5,'3',null]){
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response({...summary,matchPosition:value})));
  await expect(listConversations('profile',undefined,'words')).rejects.toMatchObject({code:'invalid_conversation'});
 }
});
