// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations` supplies the
 * opening, the chat and the reply state, so a chat opened from a top of mind
 * line can be driven without a server. The real panel, its drafts and its
 * reply polling run; every word of a reply here is synthetic.
 * `lib/api/inspirations` `createInspiration` is replaced so saving a message's
 * words can be counted without a server.
 *
 * Founder, 2026-12-26: "chat about this from top of mind leads to this which
 * feels like extremely ugly and poor ux"; chat is for "thinking with my
 * saves"; from a line "WAKA asks one sharp question". */
import {act} from 'react';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi, onTestFinished} from 'vitest';
import { forgetStill } from '../src/lib/still-days';
import {ConversationPanel} from '../src/components/ConversationPanel';
import {createConversation,fetchConversation,fetchConversationReply,listConversations,openConversationWithQuestion,prepareConversationOpening,saveConversationMessage,type ApiConversation,type ConversationReplyState} from '../src/lib/api/conversations';
import {ApiError} from '../src/lib/api/http';
import {createInspiration} from '../src/lib/api/inspirations';
import {t} from '../src/lib/locales';
vi.mock('../src/lib/api/inspirations',async original=>({...await original<typeof import('../src/lib/api/inspirations')>(),createInspiration:vi.fn()}));
vi.mock('../src/lib/api/conversations',async original=>({...await original<typeof import('../src/lib/api/conversations')>(),createConversation:vi.fn(),fetchConversation:vi.fn(),fetchConversationReply:vi.fn(),requestConversationReply:vi.fn(),stopConversationReply:vi.fn(),listConversations:vi.fn(),saveConversationMessage:vi.fn(),prepareConversationOpening:vi.fn(),openConversationWithQuestion:vi.fn()}));
const scope={accountId:'owner',profileId:'profile'},id='11111111-1111-4111-8111-111111111111',entry='33333333-3333-4333-8333-333333333333',ship='44444444-4444-4444-8444-444444444444',polish='55555555-5555-4555-8555-555555555555';
const LINE='You keep circling the gap between finishing and releasing.',QUESTION='You saved “Ship before it feels ready” and a week polishing one page: which one is this month?';
const binding={version:1 as const,locale:'en-US' as const,hash:'a'.repeat(64),kind:'source' as const,source:{kind:'top_of_mind_entry' as const,id:entry,hash:'h'},why:true,supports:[{kind:'inspiration' as const,id:ship,hash:'h'},{kind:'inspiration' as const,id:polish,hash:'h'}]};
const opening={binding,available:true,provenance:'application' as const,ask:LINE,sources:[{id:ship,preview:'Ship before it feels ready.'},{id:polish,preview:'A week spent polishing one page.'}]};
const selection={locale:'en-US' as const,text:LINE,source:{kind:'top_of_mind_entry' as const,id:entry,why:true}};
let root:Root,host:HTMLDivElement,stored:ApiConversation,replyState:ConversationReplyState;
const choose=vi.fn(),created=vi.fn(),openSave=vi.fn();
beforeEach(()=>{vi.resetAllMocks();vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});localStorage.clear();sessionStorage.clear();(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  stored={id,profileId:scope.profileId,revision:0,createdAt:'2026-12-26T00:00:00Z',updatedAt:'2026-12-26T00:00:00Z',messages:[],opening,generationEnabled:true} as ApiConversation;
  replyState={profileId:scope.profileId,conversationId:id,messageId:null,requestId:'22222222-2222-4222-8222-222222222222',phase:'pending',revision:0,failureCode:null,retryAfter:null,runAfter:null,canRetry:false,generationEnabled:true};
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  vi.mocked(prepareConversationOpening).mockResolvedValue(opening);
  vi.mocked(openConversationWithQuestion).mockImplementation(async()=>structuredClone(stored));
  vi.mocked(fetchConversation).mockImplementation(async()=>structuredClone(stored));
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone(replyState));
  vi.mocked(saveConversationMessage).mockImplementation(async(_profile,_id,input)=>{stored={...stored,revision:stored.revision+1,messages:[...stored.messages,{...input,profileId:scope.profileId,conversationId:id,position:stored.revision+1,role:'user',createdAt:'2026-12-26T01:00:00Z'}]} as ApiConversation;return structuredClone(stored);});
  host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.useRealTimers();});
const tick=(ms=0)=>act(async()=>vi.advanceTimersByTimeAsync(ms));
const panel=(chat:string|null)=><ConversationPanel scope={scope} id={chat} locale="en-US" initialConversation={chat?stored:undefined} onChoose={choose} onCreated={created} onOpenSave={openSave} onClose={vi.fn()} opener={{selection,ask:LINE,turn:true}}/>;
const mount=async(chat:string|null)=>{await act(async()=>root.render(panel(chat)));await tick(0);await tick(0);};
const answered=()=>{stored={...stored,revision:1,messages:[{id:'66666666-6666-4666-8666-666666666666',profileId:scope.profileId,conversationId:id,position:1,role:'assistant',content:QUESTION,createdAt:'2026-12-26T00:00:05Z',citations:[{index:0,kind:'inspiration',id:ship,available:true,preview:'Ship before it feels ready.'}]}]} as ApiConversation;replyState={...replyState,phase:'ready',revision:1};};

/* REPLACED, founder, 2026-12-28 ("체팅 경험 너무 느리고"): 2026-12-26's "WAKA asks
   one sharp question" no longer runs over a line. The line is what WAKA said. */
it('asks no model for an opening when a chat opens from a line, and makes no chat before the person speaks',async()=>{
  await mount(null);await tick(9000);
  expect(host.querySelector('.chat-lead-line')?.textContent).toBe(LINE);
  expect(openConversationWithQuestion).not.toHaveBeenCalled();expect(createConversation).not.toHaveBeenCalled();expect(choose).not.toHaveBeenCalled();
  expect(host.querySelector('.chat-waiting')).toBeNull();
});

it('says the line once, as WAKA’s first turn, with no save cards under it',async()=>{
  await mount(id);
  expect(host.querySelector('.chat-lead .chat-lead-line')?.textContent).toBe(LINE);
  /* The saves are what a reply brings, under it (founder, 2026-12-28: "그 이후
     경험도 이상함"); three cut-off cards stood here before anyone had asked. */
  expect(host.querySelector('.chat-lead .waka-ground-save')).toBeNull();
  expect(host.querySelectorAll('.chat-message[data-provenance="application"]'),'the line is said again as a turn').toHaveLength(1);
  expect(host.textContent,'a label names what the eye already sees').not.toContain('behind this');
  expect(host.querySelector('.chat-creature'),'a creature stands over the conversation').toBeNull();
});

it('shows the lights while the question comes, lets the person write meanwhile, then shows the question as WAKA’s first turn',async()=>{
  await mount(id);
  expect(host.querySelector('.chat-waiting'),'no lights while the question is on its way').toBeTruthy();
  expect(host.querySelector('textarea')!.disabled).toBe(false);
  expect([...host.querySelectorAll('button')].some(button=>button.getAttribute('aria-label')==='Stop'),'the opening question offers a Stop').toBe(false);
  answered();await tick(1100);await tick(0);
  const turns=[...host.querySelectorAll('.chat-message[data-role="assistant"] .chat-bubble')];
  expect(turns.map(turn=>turn.textContent)).toEqual([LINE,QUESTION]);
  expect(host.querySelector('.chat-waiting')).toBeNull();
  /* The save it speaks of is under it, once, and nowhere else. */
  expect([...host.querySelectorAll('.chat-save-card')].map(card=>card.textContent)).toEqual(['Ship before it feels ready.']);
});

it('lets the person speak before the question arrives',async()=>{
  await mount(id);
  await act(async()=>{const area=host.querySelector('textarea')!;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,'Polishing, honestly.');area.dispatchEvent(new Event('input',{bubbles:true}));});
  const send=[...host.querySelectorAll('button')].find(button=>button.getAttribute('aria-label')==='Send')!;
  expect(send.disabled,'the person is held back by a question nobody asked yet').toBe(false);
  await act(async()=>send.click());await tick(0);
  expect(saveConversationMessage).toHaveBeenCalledTimes(1);
});

it('stays an ordinary new chat, saying nothing, when there is nothing to ask from',async()=>{
  vi.mocked(openConversationWithQuestion).mockRejectedValue(new ApiError({status:409,code:'conversation_opener_unavailable',message:'There is nothing to open this chat with yet.'}));
  await mount(null);
  expect(choose).not.toHaveBeenCalled();
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.querySelector('.chat-lead-line')?.textContent).toBe(LINE);
  expect(host.querySelector('textarea')!.disabled).toBe(false);
});

it('puts at most two of the saves a reply used under it, and each opens its save',async()=>{
  const other='77777777-7777-4777-8777-777777777777',third='88888888-8888-4888-8888-888888888888';
  stored={...stored,opening:undefined,revision:2,messages:[
    {id:'99999999-9999-4999-8999-999999999991',profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Ship or polish?',createdAt:'2026-12-26T00:00:00Z'},
    {id:'99999999-9999-4999-8999-999999999992',profileId:scope.profileId,conversationId:id,position:2,role:'assistant',content:'You saved both.',createdAt:'2026-12-26T00:00:05Z',citations:[
      {index:0,kind:'inspiration',id:other,available:true,preview:'Ship before it feels ready.'},{index:1,kind:'principle',id:polish,available:true,preview:'A principle.'},
      {index:2,kind:'inspiration',id:third,available:false}]}]} as ApiConversation;
  replyState={...replyState,phase:'ready',revision:2,messageId:'99999999-9999-4999-8999-999999999991'};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose} onOpenSave={openSave}/>));await tick(0);
  const cards=[...host.querySelectorAll<HTMLButtonElement>('.chat-used-saves .chat-save-card')];
  expect(cards.map(card=>card.textContent)).toEqual(['Ship before it feels ready.']);
  /* Founder, 2026-12-28: "이것들이 inspiration인것도 티가 하나도 안 나고". */
  expect(host.querySelector('.chat-used-caption')?.textContent,'one mark, one name: home\'s').toBe(t('en-US','worldBarSaves'));
  await act(async()=>cards[0]!.click());expect(openSave).toHaveBeenCalledWith(other);
  expect(host.querySelector('.chat-meta--time'),'a time is printed under the reply').toBeTruthy();
});

it('shows an inspiration that is only a photo as the photo, and says the word for one to a screen reader alone',async()=>{
  const photo='77777777-7777-4777-8777-777777777777',picture='88888888-8888-4888-8888-888888888888';
  stored={...stored,opening:undefined,revision:2,messages:[
    {id:'99999999-9999-4999-8999-999999999991',profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Ship or polish?',createdAt:'2026-12-26T00:00:00Z'},
    {id:'99999999-9999-4999-8999-999999999992',profileId:scope.profileId,conversationId:id,position:2,role:'assistant',content:'You saved both.',createdAt:'2026-12-26T00:00:05Z',citations:[{index:0,kind:'inspiration',id:photo,available:true,preview:'Photo',photoId:picture}]}]} as ApiConversation;
  replyState={...replyState,phase:'ready',revision:2,messageId:'99999999-9999-4999-8999-999999999991'};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose} onOpenSave={openSave}/>));await tick(0);
  const card=host.querySelector<HTMLButtonElement>('.chat-used-saves .chat-save-card')!;
  expect(card.querySelector('.waka-saved-photo')).toBeTruthy();expect(card.querySelector('span:not([aria-hidden])')?.className).toBe('sr-only');
  await act(async()=>card.click());expect(openSave).toHaveBeenCalledWith(photo);
});

/* An audit of a student's first week, 2026-12-28: the inspiration the chat stands on was at the top, whole, and again under every reply. */
it('does not put the save the chat stands on under a reply again, and keeps the other one',async()=>{
  const about={...binding,source:{kind:'inspiration' as const,id:ship,hash:'h'},why:false,supports:[],reaction:'b'.repeat(64)},cite=(row:string,preview:string,index:number)=>({index,kind:'inspiration',id:row,available:true,preview});
  stored={...stored,opening:{binding:about,available:true,provenance:'application',quote:'Ship before it feels ready.',ask:LINE,sources:[]},revision:2,messages:[
    {id:'99999999-9999-4999-8999-999999999991',profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Ship or polish?',createdAt:'2026-12-26T00:00:00Z'},
    {id:'99999999-9999-4999-8999-999999999992',profileId:scope.profileId,conversationId:id,position:2,role:'assistant',content:'You saved both.',createdAt:'2026-12-26T00:00:05Z',citations:[cite(ship,'Ship before it feels ready.',0),cite(polish,'A week spent polishing one page.',1)]}]} as ApiConversation;
  replyState={...replyState,phase:'ready',revision:2,messageId:'99999999-9999-4999-8999-999999999991'};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose} onOpenSave={openSave}/>));await tick(0);
  expect(host.querySelector('.chat-shared')?.textContent).toContain('Ship before it feels ready.');
  expect([...host.querySelectorAll('.chat-save-card')].map(card=>card.textContent)).toEqual(['A week spent polishing one page.']);
});

it('makes the chat’s bar home’s bar: one pill the width of the bar, Back inside it, nothing beside it',()=>{
  const css=readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'../src/styles/chat.css'),'utf8');
  expect(css).toMatch(/\.chat-page \.chat-bar \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  expect(css).toMatch(/\.chat-bar \{[^}]*width: var\(--bar-width\)/);
  expect(css).toMatch(/\.chat-page\[data-paper\] \.chat-composer \{[^}]*var\(--bar-bottom\)/);
});

/* A THOUGHT SENT TO CHAT BY MISTAKE (home's one box, 2026-12-26) becomes a
   save in one press, from the person's own latest message. */
it('saves the person’s latest words as a save in one press, lights the mark, and leaves the message in the chat',async()=>{
  const first='99999999-9999-4999-8999-999999999991',last='99999999-9999-4999-8999-999999999993';
  stored={...stored,opening:undefined,revision:3,messages:[
    {id:first,profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'An earlier thought.',createdAt:'2026-12-26T00:00:00Z'},
    {id:'99999999-9999-4999-8999-999999999992',profileId:scope.profileId,conversationId:id,position:2,role:'assistant',content:'A reply.',createdAt:'2026-12-26T00:00:05Z'},
    {id:last,profileId:scope.profileId,conversationId:id,position:3,role:'user',content:'  Ship before it feels ready.  ',createdAt:'2026-12-26T00:00:09Z'}]} as ApiConversation;
  replyState={...replyState,phase:'idle',revision:3,messageId:last,requestId:null};
  let settle!:()=>void;vi.mocked(createInspiration).mockImplementation(()=>new Promise(resolve=>{settle=()=>resolve({id:'kept'} as never);}));
  const kept=vi.fn();await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose} onKeptWords={kept}/>));await tick(0);
  const marks=()=>[...host.querySelectorAll<HTMLButtonElement>('.chat-keep-words')];
  expect(marks(),'one mark, on the latest own message only').toHaveLength(1);
  expect(marks()[0]!.closest('.chat-message')?.textContent).toContain('Ship before it feels ready.');
  expect(marks()[0]!.getAttribute('aria-label')).toBe('Save these words');
  expect(marks()[0]!.textContent).toBe('Save');
  await act(async()=>marks()[0]!.click());await act(async()=>marks()[0]!.click());
  expect(createInspiration).toHaveBeenCalledTimes(1);
  expect(createInspiration).toHaveBeenCalledWith({text:'Ship before it feels ready.',source:'app',arrivedVia:'chat'},{profile:scope.profileId,requestId:last});
  expect(kept).not.toHaveBeenCalled();await act(async()=>settle());expect(kept,'home does not hear of it').toHaveBeenCalledExactlyOnceWith({id:'kept'});
  expect(marks()[0]!.hasAttribute('data-kept')).toBe(true);expect(marks()[0]!.getAttribute('aria-label')).toBe('Saved');
  /* The word itself says it (2026-12-28; it was a disk that only lit), and the message is still there. */
  expect(host.querySelector('[role="alert"]')).toBeNull();expect(marks()[0]!.textContent).toBe('Saved');expect(marks()[0]!.querySelector('svg')).toBeNull();
  expect(host.querySelectorAll('.chat-message[data-role="user"]')).toHaveLength(2);
  await act(async()=>marks()[0]!.click());expect(createInspiration).toHaveBeenCalledTimes(1);
});

it('offers no save beside words written while the talk is about not going on (2026-12-29)',async()=>{
  onTestFinished(forgetStill);
  const last='99999999-9999-4999-8999-999999999993';
  stored={...stored,opening:undefined,revision:1,still:true,messages:[{id:last,profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Everything, really.',createdAt:'2026-12-26T00:00:09Z'}]} as ApiConversation;
  replyState={...replyState,phase:'idle',revision:1,messageId:last,requestId:null};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose}/>));await tick(0);
  expect(host.textContent).toContain('Everything, really.');expect(host.querySelector('.chat-keep-words')).toBeNull();
});
it('offers no save on a question WAKA wrote and the person only pressed',async()=>{
  const last='99999999-9999-4999-8999-999999999993';
  stored={...stored,opening:undefined,revision:1,messages:[{id:last,profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Which one is this month?',createdAt:'2026-12-26T00:00:09Z'}]} as ApiConversation;
  replyState={...replyState,phase:'idle',revision:1,messageId:last,requestId:null};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose} opener={{selection,ask:LINE,asks:['Which one is this month?']}}/>));await tick(0);
  expect(host.textContent).toContain('Which one is this month?');expect(host.querySelector('.chat-keep-words')).toBeNull();
});
it('has the way to somebody under words that say so, once they are saved here, and under no others',async()=>{
  const last='99999999-9999-4999-8999-999999999993',way=()=>host.querySelector('[data-help-here]')?.textContent??null;
  for(const [content,there] of [['I want to die','See who you can call'],['A thought.',null]] as const){
    stored={...stored,opening:undefined,revision:1,messages:[{id:last,profileId:scope.profileId,conversationId:id,position:1,role:'user',content,createdAt:'2026-12-26T00:00:09Z'}]} as ApiConversation;
    replyState={...replyState,phase:'idle',revision:1,messageId:last,requestId:null};vi.mocked(createInspiration).mockResolvedValue({id:'kept'} as never);
    await act(async()=>root.render(<ConversationPanel key={content} scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose}/>));await tick(0);
    expect(way()).toBeNull();await act(async()=>host.querySelector<HTMLButtonElement>('.chat-keep-words')!.click());await tick(0);expect(way()).toBe(there);
  }
});
it('puts the mark back, unlit, when the save did not go through',async()=>{
  const last='99999999-9999-4999-8999-999999999993';
  stored={...stored,opening:undefined,revision:1,messages:[{id:last,profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'A thought.',createdAt:'2026-12-26T00:00:09Z'}]} as ApiConversation;
  replyState={...replyState,phase:'idle',revision:1,messageId:last,requestId:null};
  vi.mocked(createInspiration).mockRejectedValue(new Error('offline'));
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose}/>));await tick(0);
  const mark=()=>host.querySelector<HTMLButtonElement>('.chat-keep-words')!;
  await act(async()=>mark().click());await tick(0);
  expect(mark().hasAttribute('data-kept')).toBe(false);expect(mark().disabled).toBe(false);
});

/* Founder: "this is weird because im starting a convo, but then im asking myself a
   question by clicking on these options" (found again 2026-12-28): "Tell me more" sent a question they had never seen as theirs. */
it('goes on by itself when they asked for more: WAKA speaks, nothing is said for them, and its questions stand only if it cannot',async()=>{
  const ASK='Which page was it?',more=(chat:string|null)=><ConversationPanel scope={scope} id={chat} locale="en-US" initialConversation={chat?stored:undefined} onChoose={choose} onCreated={created} onClose={vi.fn()} opener={{selection,ask:LINE,turn:true,asks:[ASK],goesOn:true}}/>;
  await act(async()=>root.render(more(null)));
  expect(host.querySelector('.chat-lead-line')?.textContent).toBe(LINE);
  expect(host.querySelector('.chat-waiting'),'the first frame does not say WAKA is going on').toBeTruthy();
  expect(host.querySelector('.chat-asks')).toBeNull();
  await tick(0);await tick(0);
  expect(openConversationWithQuestion).toHaveBeenCalledTimes(1);expect(vi.mocked(openConversationWithQuestion).mock.calls[0]![2]).toEqual({opening:binding});
  expect(createConversation,'words were sent as theirs').not.toHaveBeenCalled();expect(choose).toHaveBeenCalledWith(id);
  await act(async()=>root.render(more(id)));await tick(0);
  answered();await tick(1100);await tick(0);
  expect(host.querySelector('.chat-message[data-role="user"]')).toBeNull();
  expect([...host.querySelectorAll('.chat-message[data-role="assistant"] .chat-bubble')].map(turn=>turn.textContent)).toEqual([LINE,QUESTION]);
});
it('offers its questions when what WAKA wrote did not pass its gate, in the chat already made',async()=>{
  replyState={...replyState,phase:'idle',requestId:null};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" initialConversation={stored} onChoose={choose} onClose={vi.fn()} opener={{selection,ask:LINE,turn:true,asks:['Which page was it?'],goesOn:true}}/>));await tick(1100);await tick(0);
  expect(host.querySelector('.chat-waiting')).toBeNull();
  expect([...host.querySelectorAll('.chat-ask')].map(node=>node.textContent)).toEqual(['Which page was it?']);
});
it('offers its questions to press when WAKA has nothing to go on with',async()=>{
  vi.mocked(openConversationWithQuestion).mockRejectedValue(new ApiError({status:409,code:'conversation_opener_unavailable',message:'none'}));
  await act(async()=>root.render(<ConversationPanel scope={scope} id={null} locale="en-US" onChoose={choose} onClose={vi.fn()} opener={{selection,ask:LINE,turn:true,asks:['Which page was it?'],goesOn:true}}/>));await tick(0);await tick(0);
  expect(host.querySelector('.chat-waiting')).toBeNull();
  expect([...host.querySelectorAll('.chat-ask')].map(node=>node.textContent)).toEqual(['Which page was it?']);
});
