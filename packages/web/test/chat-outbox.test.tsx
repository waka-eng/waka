// @vitest-environment jsdom
/**
 * A MESSAGE WRITTEN WITH NO NETWORK GOES, THOUGH ITS CHAT WAS CLOSED (2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations`, as a server that
 * keeps one message per id; who is signed in (`lib/auth-context`), because no
 * session runs here; and the browser's word on the network. Timers are fake.
 * The real panel, drafts, storage and the flush every page carries run.
 */
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
vi.mock('../src/lib/api/conversations',async original=>({...await original<typeof import('../src/lib/api/conversations')>(),
  createConversation:vi.fn(),fetchConversation:vi.fn(),fetchConversationReply:vi.fn(),listConversations:vi.fn(),saveConversationMessage:vi.fn()}));
const me={account:{id:'11111111-1111-4111-8111-111111111111'},profile:{id:'22222222-2222-4222-8222-222222222222'}},other={account:{id:'44444444-4444-4444-8444-444444444444'},profile:{id:'55555555-5555-4555-8555-555555555555'}};
let signedIn:typeof me|null=me;
vi.mock('../src/lib/auth-context',async original=>({...await original<typeof import('../src/lib/auth-context')>(),useAuth:()=>signedIn??{account:null,profile:null}}));
import {ApiError} from '../src/lib/api';
import {createConversation,fetchConversation,fetchConversationReply,listConversations,saveConversationMessage,type ApiConversation} from '../src/lib/api/conversations';
import {ConversationPanel} from '../src/components/ConversationPanel';
import {WeekOutboxFlush} from '../src/components/WeekOutboxFlush';
import {forgetChatOutbox} from '../src/lib/chat-outbox';
import {leftUnsent,storeConversationDraft} from '../src/lib/conversation-drafts';
const scope={accountId:me.account.id,profileId:me.profile.id},id='33333333-3333-4333-8333-333333333333';
let root:Root,host:HTMLDivElement,online:boolean,refuses:boolean;const kept=new Map<string,string>();
const chat=(at=id):ApiConversation=>({id:at,profileId:scope.profileId,revision:kept.size,createdAt:'2026-12-28T00:00:00Z',updatedAt:'2026-12-28T00:00:00Z',generationEnabled:false,messages:[...kept].map(([message,content],n)=>({id:message,content,role:'user',profileId:scope.profileId,conversationId:at,position:n+1,createdAt:'2026-12-28T00:00:00Z'}))} as unknown as ApiConversation);
const reach=()=>{if(!online)throw new ApiError({status:0,message:'network unreachable'});};
const take=(made:{id:string;content:string},at?:string)=>{reach();if(refuses)throw new ApiError({status:409,message:'New messages arrived.'});kept.set(made.id,made.content);return chat(at);};
beforeEach(()=>{vi.resetAllMocks();forgetChatOutbox();vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});localStorage.clear();sessionStorage.clear();kept.clear();signedIn=me;online=true;refuses=false;(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  vi.spyOn(navigator,'onLine','get').mockImplementation(()=>online);
  vi.mocked(fetchConversation).mockImplementation(async()=>{reach();return chat();});
  vi.mocked(listConversations).mockImplementation(async()=>{reach();return {profileId:scope.profileId,conversations:[],generationEnabled:false};});
  vi.mocked(fetchConversationReply).mockImplementation(async()=>{throw new ApiError({status:0,message:'unused'});});
  vi.mocked(saveConversationMessage).mockImplementation(async(_profile,_id,input)=>take(input));
  vi.mocked(createConversation).mockImplementation(async(_profile,made,_signal,_principle,first)=>take(first!,made));
  host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.useRealTimers();});
const tick=(ms=0)=>act(async()=>{await vi.advanceTimersByTimeAsync(ms);});
const show=async(open:string|null|false)=>{await act(async()=>root.render(<><WeekOutboxFlush/>{open===false?null:<ConversationPanel scope={scope} id={open} locale="ko-KR" onChoose={()=>{}}/>}</>));await tick();};
const write=async(words:string)=>{await act(async()=>{const area=host.querySelector('textarea')!;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,words);area.dispatchEvent(new Event('input',{bubbles:true}));});};
const press=async()=>{await act(async()=>host.querySelector<HTMLButtonElement>('button[aria-label="보내기"]')!.click());await tick();};
const back=async()=>{online=true;await act(async()=>window.dispatchEvent(new Event('online')));await tick();};
const drafts=()=>Object.keys(localStorage).filter(key=>key.includes(':draft:'));
it.each([['a chat already begun',id],['a new chat',null]] as const)('%s: closed before it could be sent, it goes when the network is back, once, and nothing is left behind',async(_name,open)=>{
  await show(open);online=false;await write('비 오는 날엔 뭐가 좋아요?');await press();expect(kept.size).toBe(0);
  await show(false);await tick(5000);expect(kept.size).toBe(0);
  await back();expect([...kept.values()]).toEqual(['비 오는 날엔 뭐가 좋아요?']);expect(drafts()).toEqual([]);
  if(open)expect(vi.mocked(saveConversationMessage).mock.calls.at(-1)![2]).toMatchObject({requestReply:true,revision:0});
  else expect(vi.mocked(createConversation).mock.calls.at(-1)![4]).toMatchObject({requestReply:true});
  const calls=vi.mocked(saveConversationMessage).mock.calls.length+vi.mocked(createConversation).mock.calls.length;
  await tick(600_000);await back();expect(vi.mocked(saveConversationMessage).mock.calls.length+vi.mocked(createConversation).mock.calls.length).toBe(calls);
});
it('words never sent stay words never sent',async()=>{
  await show(id);await write('아직 보내지 않은 말');await show(false);await back();await tick(20_000);
  expect(kept.size).toBe(0);expect(drafts()).toHaveLength(1);
});
it('a chat on the screen sends its own, and is not sent for',async()=>{
  await show(id);online=false;await write('열려 있는 대화');await press();const before=vi.mocked(saveConversationMessage).mock.calls.length;
  await back();expect(vi.mocked(saveConversationMessage).mock.calls.length).toBe(before+1);expect(host.textContent).toContain('열려 있는 대화');
});
it('one the server refuses is asked once and kept for its chat to explain',async()=>{
  await show(id);online=false;await write('늦은 말');await press();await show(false);refuses=true;const before=vi.mocked(saveConversationMessage).mock.calls.length;
  await back();await tick(600_000);expect(vi.mocked(saveConversationMessage).mock.calls.length).toBe(before+1);expect(drafts()).toHaveLength(1);
});
it('never goes as another person who signs in on the same phone',async()=>{
  await show(id);online=false;await write('내 말');await press();await show(false);
  signedIn=other;await show(false);await back();await tick(20_000);
  expect(kept.size).toBe(0);
});
/* REPLACES "takes its unsent words with it": nothing a person wrote is lost (2026-12-29). */
it('the words left in a chat deleted on another device wait in a new one, so the chat button does not open the dead one for ever; one that only could not be read keeps them',async()=>{
  await show(id);await write('다 못 쓴 말');await show(false);expect(leftUnsent(scope,undefined,undefined,true)?.journal).toBe(id);
  vi.mocked(fetchConversation).mockImplementation(async()=>{throw new ApiError({status:500,message:'HTTP 500'});});
  await show(id);await show(false);expect(leftUnsent(scope,undefined,undefined,true)?.journal).toBe(id);
  vi.mocked(fetchConversation).mockImplementation(async()=>{throw new ApiError({status:404,message:'no such chat'});});
  await show(id);await show(false);expect(leftUnsent(scope,undefined,undefined,true)).toMatchObject({journal:'new:general',value:{content:'다 못 쓴 말',pending:false}});
});
it('a message sent into a chat deleted on another device is in a new chat, said once, with the way there; closed with it waiting, too',async()=>{
  await show(id);await write('지워진 대화에 쓴 말');
  vi.mocked(saveConversationMessage).mockImplementation(async()=>{throw new ApiError({status:410,message:'This conversation was deleted.'});});
  await press();
  expect(host.textContent).toContain('적은 말은 새 대화에 옮겨 뒀어요.');expect([...host.querySelectorAll('button')].filter(one=>one.textContent==='새 대화')).toHaveLength(1);
  expect(leftUnsent(scope)).toMatchObject({journal:'new:general',value:{content:'지워진 대화에 쓴 말',pending:false}});
  await show(false);localStorage.clear();
  await show(id);online=false;await write('닫고 간 말');await press();await show(false);await back();
  expect(leftUnsent(scope)?.value.content).toBe('닫고 간 말');expect(kept.size).toBe(0);
});
it('closed with a message waiting while the chat went on elsewhere: it goes into the chat as it is now, once (2026-12-29)',async()=>{
  await show(id);online=false;await write('늦게 가는 말');await press();await show(false);
  const {id:_same,...rest}=await vi.mocked(fetchConversation).getMockImplementation()!('p',id).catch(()=>({id})) as {id:string};void _same;
  vi.mocked(fetchConversation).mockImplementation(async()=>({...rest,id,revision:7}) as never);
  const keep=vi.mocked(saveConversationMessage).getMockImplementation()!;
  vi.mocked(saveConversationMessage).mockImplementation(async(...call)=>{if(call[2].revision!==7)throw new ApiError({status:409,code:'conversation_moved',message:'New messages arrived.'});return keep(...call);});
  await back();expect([...kept.values()]).toEqual(['늦게 가는 말']);expect(drafts()).toEqual([]);
});
it('a photo waiting in a closed chat that was deleted elsewhere is not lost without a word: the new chat is marked, and says so (2026-12-29)',async()=>{
  const photo={id:crypto.randomUUID(),type:'image' as const,name:'x.png',contentType:'image/png',size:9};
  storeConversationDraft(scope,id,{id:crypto.randomUUID(),writer:crypto.randomUUID(),updatedAt:Date.now(),content:'',revision:3,pending:true,attachments:[photo]});
  vi.mocked(saveConversationMessage).mockImplementation(async()=>{throw new ApiError({status:404,message:'gone'});});
  await show(false);await back();
  expect(leftUnsent(scope,undefined,undefined,true)).toMatchObject({journal:'new:general',value:{content:'',photoLeft:true}});
  await show(null);expect(host.textContent).toContain('지운 대화에 있던 사진이나 파일은 못 옮겼어요. 다시 추가해 주세요.');
  await show(false);expect(drafts()).toEqual([]);
});
