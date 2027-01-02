// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations` supplies owned
 * records and lost responses; `lib/api` supplies `fetchPrinciples` for a chat
 * opened from a principle; `Storage.setItem` simulates a quota failure.
 * `matchMedia` and `visualViewport` supply mobile and keyboard metrics;
 * DOM scroll geometry supplies a measurable viewport for the arrival test;
 * `ResizeObserver` is replaced so the pin-to-latest tests can say when the
 * transcript or the scroller changed size, which jsdom never measures;
 * `crypto.subtle.digest` is held open to keep a chat's opening loading.
 * Real UI, owner-scoped drafts and recovery run; reply text is synthetic.
 *
 * WHAT THIS SUITE PROTECTS NOW, AFTER THE SURFACE WAS CUT TO A TRANSCRIPT, A
 * BOX AND A STOP (2026-10-10). Founder: "So the talk with Waka experience is
 * the most confusing chat experience ever with so many different buttons that
 * I have no idea what its supposed to do."
 *
 * Eleven tests in here were about controls that no longer exist, and each one
 * is tombstoned where it stood rather than quietly dropped — a test deleted
 * without a sentence saying what it used to guard reads, six months later, as
 * a rule nobody ever had. What is left is the half of this file that was
 * never about buttons: that a message is saved exactly once, that a lost
 * response is reconciled by reading rather than writing again, that a draft
 * belongs to one account, that the transcript does not jump away from what
 * you were reading, and that every failure still says so on screen. */
import {act} from 'react';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {ConversationPanel} from '../src/components/ConversationPanel';
import {fetchPrinciples} from '../src/lib/api';
import {createConversation,fetchConversation,fetchConversationReply,requestConversationReply,listConversations,saveConversationMessage,stopConversationReply,type ApiConversation,type ConversationReplyState} from '../src/lib/api/conversations';
import {readConversationDrafts} from '../src/lib/conversation-drafts';
import {ApiError} from '../src/lib/api/http';
vi.mock('../src/lib/api',async original=>({...await original<typeof import('../src/lib/api')>(),fetchPrinciples:vi.fn()}));
vi.mock('../src/lib/api/conversations',async original=>({...await original<typeof import('../src/lib/api/conversations')>(),createConversation:vi.fn(),fetchConversation:vi.fn(),fetchConversationReply:vi.fn(),requestConversationReply:vi.fn(),stopConversationReply:vi.fn(),listConversations:vi.fn(),saveConversationMessage:vi.fn()}));
const scope={accountId:'owner',profileId:'profile'},id='11111111-1111-4111-8111-111111111111',choose=vi.fn(),history=vi.fn();
/* THE SAME JOB, DONE BY THE RULE THAT CAN DO IT SYMMETRICALLY.
   This asked `.jar-conversation-body` in `chrome.css` for
   `padding-inline-end: var(--sp-8)` — a gutter on the END side only, to keep
   an overlay scrollbar off the words. It worked, and it also made the
   transcript's right gutter 8px wider than its left and 8px wider than the
   composer's, which was half of the misalignment `chat.css` opens by claiming
   it had fixed.

   `scrollbar-gutter: stable both-edges` reserves the same room on BOTH sides,
   so the scrollbar still never lands on the text and the column stays
   centred. `both-edges` rather than bare `stable` for the same reason: bare
   `stable` reserves one side and shifts the column by the gutter's width
   wherever classic scrollbars exist. */
it('leaves reply text clear of scrollbars without moving the column',()=>{
  const css=readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'../src/styles/chat.css'),'utf8');
  const scroll=css.match(/\.chat-scroll\s*\{([^}]+)\}/)?.[1]??'';
  expect(scroll).toContain('scrollbar-gutter: stable both-edges');
  const chrome=readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'../src/styles/chrome.css'),'utf8');
  expect(chrome.match(/\.jar-conversation-body\s*\{([^}]+)\}/)?.[1]).not.toContain('padding-inline-end');
});
let root:Root,host:HTMLDivElement,stored:ApiConversation,replyState:ConversationReplyState;
const replyId='22222222-2222-4222-8222-222222222222';
beforeEach(()=>{vi.resetAllMocks();vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});localStorage.clear();sessionStorage.clear();(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  stored={id,profileId:scope.profileId,revision:0,createdAt:'2026-10-03T00:00:00Z',updatedAt:'2026-10-03T00:00:00Z',messages:[]};
  vi.mocked(fetchConversation).mockImplementation(async()=>structuredClone(stored));vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:false});
  replyState={profileId:scope.profileId,conversationId:id,messageId:null,requestId:null,phase:'idle',revision:0,failureCode:null,retryAfter:null,runAfter:null,canRetry:false,generationEnabled:true};
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone(replyState));
  vi.mocked(saveConversationMessage).mockImplementation(async(_profile,_id,input)=>{stored={...stored,revision:stored.revision+1,messages:[...stored.messages,{...input,profileId:scope.profileId,conversationId:id,position:stored.revision+1,role:'user',createdAt:'2026-10-03T01:00:00Z'}]};if(input.requestReply)replyState={...replyState,messageId:input.id,requestId:replyId,revision:stored.revision,phase:'pending'};return structuredClone(stored);});
  host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
const mount=(conversationId:string|null=id,owner=scope)=>act(async()=>root.render(<ConversationPanel key={`${owner.accountId}:${owner.profileId}:${conversationId}`} scope={owner} id={conversationId} locale="en-US" onChoose={choose} onHistory={history}/>));
/* BY NAME, NOT BY INK. Send and Stop are circular icon-only buttons now —
   the shape the reference ships and the founder asked for — so they carry
   no text content at all. The `aria-label` is what they are CALLED, and it
   is also what a person using this product by ear hears, so matching on it
   tests the name that actually has to be right. Both are checked, because
   the controls that still have words should keep them. */
const click=(label:string)=>act(async()=>{
  const row=[...host.querySelectorAll('button')].find(b=>b.textContent===label||b.getAttribute('aria-label')===label);
  if(!row)throw new Error(`no control called ${label}`);
  row.click();
});
/* WHAT THE SURFACE CALLS ITS CONTROLS. Send and Stop carry their names on
   `aria-label` now rather than in ink — see `click` above — so an inventory
   taken from `textContent` reads a row of empty strings. This reads each
   control's accessible name, which is the thing the inventory was always
   really about: not how many `<button>`s there are, but how many things
   this surface offers. */
const named=()=>[...host.querySelectorAll('button')].map(b=>b.getAttribute('aria-label')??b.textContent);
const type=(content:string)=>act(async()=>{const area=host.querySelector('textarea')!;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,content);area.dispatchEvent(new Event('input',{bubbles:true}));});
const tick=(ms=2000)=>act(async()=>vi.advanceTimersByTimeAsync(ms));
it('keeps a limit-refused draft editable and opens history instead of offering a futile retry',async()=>{
  vi.mocked(createConversation).mockRejectedValueOnce(new ApiError({status:429,code:'conversation_limit_reached',message:'Conversation limit reached.'}));
  await mount(null);await type('Keep my question');await click('Send');
  expect(host.querySelector('[role="alert"]')!.textContent).toContain('reached the chat limit');
  expect(host.querySelector('textarea')!.disabled).toBe(false);
  expect(named()).not.toContain('Send again');
  expect(named()).not.toContain('Check if it was sent');
  expect((host.querySelector('[aria-label="Send"]') as HTMLButtonElement).disabled).toBe(true);
  expect(readConversationDrafts(scope,'new:general')[0]?.value).toMatchObject({content:'Keep my question',pending:false});
  await type('My edited question');await click('Past chats');expect(history).toHaveBeenCalledOnce();
  // Returning from history remounts the composer, retaining the draft. After
  // making room, the same first-send identity is safe to submit again.
  await mount(id);await mount(null);
  expect(host.querySelector('textarea')!.value).toBe('My edited question');
  vi.mocked(createConversation).mockImplementationOnce(async(_profile,conversationId,_signal,_principle,first)=>({...stored,id:conversationId,revision:1,generationEnabled:false,
    messages:[{id:first!.id,content:first!.content,profileId:scope.profileId,conversationId,position:1,role:'user',createdAt:stored.createdAt}]}));
  await click('Send');expect(createConversation).toHaveBeenCalledTimes(2);
  expect(vi.mocked(createConversation).mock.calls[1]![1]).toBe(vi.mocked(createConversation).mock.calls[0]![1]);
  expect(readConversationDrafts(scope,'new:general')).toEqual([]);
});
it('does not mistake a transient 429 for a definite chat-limit refusal',async()=>{
  vi.mocked(createConversation).mockRejectedValueOnce(new ApiError({status:429,message:'Try later'}));
  await mount(null);await type('An uncertain send');await click('Send');
  expect(named()).toContain('Send again');
  /* A WORD AGAIN SINCE 2026-11-30 (the save page's pebble): what it shows
     is its name, and both say what the press does: Send again. */
  const send=host.querySelector<HTMLButtonElement>('button.chat-send')!;
  expect(send.getAttribute('aria-label'),'the bar\'s Send is not named Send again').toBe('Send again');
  expect(send.textContent,'the pebble does not say what it is called').toBe('Send again');
  expect(named()).not.toContain('Past chats');
  expect(readConversationDrafts(scope,'new:general')[0]?.value.pending).toBe(true);
});
/* NO CORNER, "BACK TO NOW" IN THE BAR (founder, 2026-11-30: "I don't like
   how the close of the chat is on the top left when most actions are usually
   in the center or towards the bottom"). Pressed, not counted (Law 8). */
it('leaves by Back to now in its bar, the one way out it draws, and offers Past chats only when given somewhere to go',async()=>{
  const close=vi.fn(),past=vi.fn();
  await act(async()=>root.render(<ConversationPanel key="close" scope={scope} id={id} locale="en-US" onChoose={choose} onClose={close} onPastChats={past}/>));
  await tick(0);
  expect(host.querySelector('.waka-surface-back, .waka-surface-head'),'a corner came back').toBeNull();
  const back=host.querySelector<HTMLButtonElement>('footer.chat-composer .chat-bar > .chat-back-now');
  expect(back?.textContent).toBe('Back');
  await act(async()=>back!.click());expect(close).toHaveBeenCalledOnce();
  await click('Past chats');expect(past).toHaveBeenCalledOnce();
  await act(async()=>root.render(<ConversationPanel key="close" scope={scope} id={id} locale="en-US" onChoose={choose}/>));
  expect(host.querySelector('.chat-back-now'),'a Back to now with nowhere to go').toBeNull();
  expect(host.querySelector('.chat-past'),'a Past chats with nowhere to go').toBeNull();
});
/* A WAY OUT IN EVERY STATE (review, 2026-11-30): "Back to now" stands in
   the bar while the chat loads, when it cannot be read, when it is gone,
   while its opening is read, and with a send that could not be confirmed —
   not only once there is a box to type into. Each is pressed (Law 8). */
it.each([
  ['loading', async()=>{vi.mocked(fetchConversation).mockImplementation(()=>new Promise(()=>undefined));return id;}],
  ['unreadable', async()=>{vi.mocked(fetchConversation).mockRejectedValue(new Error('Read failed'));return id;}],
  ['gone', async()=>{vi.mocked(fetchConversation).mockRejectedValue(new ApiError({status:404,code:'not_found',message:'Gone'}));return id;}],
  ['a send not confirmed', async()=>{vi.mocked(createConversation).mockRejectedValue(new ApiError({status:500,message:'Lost'}));return null;}],
] as const)('keeps Back to now in the bar while %s',async(state,arrange)=>{
  const close=vi.fn(),at=await arrange();
  await act(async()=>root.render(<ConversationPanel key={state} scope={scope} id={at} locale="en-US" onChoose={choose} onClose={close}/>));await tick(0);
  if(state==='a send not confirmed'){await type('Did this arrive?');await click('Send');await tick(0);expect(host.textContent).toContain('Not sure this sent. It will try again by itself.');}
  const back=host.querySelector<HTMLButtonElement>('footer.chat-composer .chat-bar > .chat-back-now');
  expect(back,`no way out while ${state}`).toBeTruthy();
  /* Nothing to write into: no field and no empty pill, only Back (review). */
  if(state==='loading'||state==='gone'||state==='unreadable')expect(host.querySelector('footer.chat-composer textarea, footer.chat-composer .chat-pill'),`a field while ${state}`).toBeNull();
  await act(async()=>back!.click());expect(close).toHaveBeenCalledOnce();
});
it('keeps Back to now in the bar while the opening it was asked from is read',async()=>{
  vi.spyOn(crypto.subtle,'digest').mockImplementation(()=>new Promise(()=>undefined));
  const close=vi.fn();
  await act(async()=>root.render(<ConversationPanel key="opening" scope={scope} id={null} locale="en-US" onChoose={choose} onClose={close} opener={{ask:'What made you choose it?'}}/>));
  expect(host.querySelector('.chat-page')?.getAttribute('aria-busy')).toBe('true');
  const back=host.querySelector<HTMLButtonElement>('.chat-back-now');
  expect(back,'no way out while the opening is read').toBeTruthy();
  await act(async()=>back!.click());expect(close).toHaveBeenCalledOnce();
});
function completeReply(){stored={...stored,revision:stored.revision+1,messages:[...stored.messages,{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:stored.revision+1,role:'assistant',content:'Consider the conditions of the choice.',followUpQuestion:'Which condition matters most today?',replyRequestId:replyId,memoryChanged:false,citations:[{index:0,kind:'principle',id:'principle',available:true}],createdAt:'2026-10-03T01:00:01Z'}]};replyState={...replyState,phase:'ready',revision:stored.revision};}
/* ── FOUR TOMBSTONES: CORRECTING A REPLY, AND THE FOOTNOTES UNDER IT ────────
   `restores the correction target with its draft and sends it as a new
   message` and `canceling correction preserves typed words without sending or
   editing memory` guarded "Correct reply" — a control that opened a second
   editor, re-labelled the composer, and carried a principle editor with it.
   `keeps compact actions and descriptive references with the reply they
   belong to` and `brings an opened reference into the transcript without
   scrolling the whole page` guarded the footnote list and the quote panel it
   opened, including the `References (2)` count that should never have been on
   screen at all. All four surfaces are deleted (see `ConversationPanel`'s
   header); their API wrappers went with them, so there is nothing left for a
   test to press. The scroll-containment rule the fourth one measured is not
   lost: `restores a scoped non-bottom transcript position after reopening`
   and `does not jump away from older messages when a new reply arrives` below
   hold the transcript's scrolling to account. */
/* THE SENTENCE WENT; WHAT IT PROTECTED IS WHAT THIS ALWAYS TESTED.
   Founder, pointing at "WAKA can't reply yet — no model is connected. What
   you write is kept.": "remove this."

   THE HISTORY MATTERS HERE, because this is the second rewording of one
   line and now the deletion of it. It began as "Replies aren't connected
   yet. Your messages are saved privately." — founder: "what does this
   mean" — and was rewritten to name the cause and the consequence. The
   remaining objection is not about the words: a standing fact about the
   deployment, printed above the one control on the surface, is read once
   and stepped over forever, which is the rule that cleared the permanent
   explainers off every other screen.

   SO THIS CASE IS NOW WRITTEN AS THE NEGATIVE IT ALWAYS WAS. "Must not
   imply a reply is coming when none can" never needed a sentence to be
   true — it needed the surface to be silent about a reply, which is a
   stronger claim and the one asserted below. The save behaviour it guards
   is untouched. */
it('clearly saves messages without promising an assistant reply',async()=>{
  await mount();
  expect(host.textContent).not.toContain('Thinking');
  await type('I want quiet mornings.');await click('Send');
  expect(host.textContent).toContain('I want quiet mornings.');expect(host.querySelector('textarea')!.value).toBe('');expect(stored.messages).toHaveLength(1);expect(readConversationDrafts(scope,id)).toEqual([]);
  /* AND STILL NOTHING AFTER THE PRESS, which is the moment a person would
     start waiting. Nothing on screen says one is on the way. */
  expect(host.textContent).not.toContain('Thinking');
  expect(host.textContent).not.toContain('Still working');
});
/* Audit f2afcbe2 (desk/93): offline, a new chat said "This conversation
   couldn't be opened" over a page with nothing to open, "Your messages are
   still saved" under words that were never sent, and Send stayed dead. */
it('says words typed offline were not sent, keeps them editable, and sends them on Retry',async()=>{
  vi.mocked(listConversations).mockRejectedValue(new Error('Offline'));
  await mount(null);
  expect(host.textContent).toContain('WAKA can’t be reached right now.');
  expect(host.textContent).not.toContain('couldn’t be opened');
  expect(host.textContent).not.toContain('still saved');
  await type('Words from the train');await click('Send');
  expect(host.textContent).toContain('Couldn’t send');
  expect(host.querySelector('textarea')!.value).toBe('Words from the train');
  expect(host.querySelector('textarea')!.disabled).toBe(false);
  expect(createConversation).not.toHaveBeenCalled();
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:false});
  vi.mocked(createConversation).mockImplementation(async(_profile,conversationId,_signal,_principle,first)=>({...stored,id:conversationId,revision:1,
    messages:[{...first!,attachments:[],profileId:scope.profileId,conversationId,position:1,role:'user',createdAt:'2026-10-03T01:00:00Z'}]}) as ApiConversation);
  await click('Send again');
  expect(createConversation).toHaveBeenCalledOnce();
  expect(vi.mocked(createConversation).mock.calls[0]![4]).toMatchObject({content:'Words from the train'});
  expect(host.textContent).not.toContain('Couldn’t send');
});

it('offers a new-chat exit when a conversation is unavailable, without showing old words',async()=>{
  vi.mocked(fetchConversation).mockRejectedValueOnce(new Error('Unavailable'));await mount();
  /* No box to type in, so the exit has to be visible without opening
     anything — it sits next to the sentence that reports the failure. */
  expect(host.querySelector('textarea')).toBeNull();expect(host.querySelector('.chat-notice')?.textContent).toContain('New chat');
  await click('New chat');expect(choose).toHaveBeenCalledWith(null);expect(createConversation).not.toHaveBeenCalled();
});
it('reconciles a lost save response with a read, without resending',async()=>{
  const save=vi.mocked(saveConversationMessage).getMockImplementation()!;
  vi.mocked(saveConversationMessage).mockImplementationOnce(async(...args)=>{await save(...args);throw new Error('Response lost');});
  await mount();await type('Keep my exact thought');await click('Send');
  expect(host.querySelector('textarea')!.value).toBe('');
  expect(host.querySelector('.chat-sending')?.textContent).toContain('Keep my exact thought');
  /* 2026-12-28: said once, under the message; the line at the top said it again. */
  expect(host.textContent).toContain('Not sure this sent. It will try again by itself.');expect(host.querySelector('.chat-notice')).toBeNull();
  /* No "Check if it was sent" (founder, 2026-11-12): the chat reads it back on its own. */
  expect(named()).not.toContain('Check if it was sent');await tick(1600);expect(saveConversationMessage).toHaveBeenCalledTimes(1);expect(stored.messages).toHaveLength(1);expect(host.querySelector('textarea')!.value).toBe('');
});
/* Review round 6: a failed list read on an open conversation used to be
   swallowed, leaving "are replies on?" unknown and Send "loading" for good. */
it('says when the list read fails and nothing else can tell whether replies are on',async()=>{
  vi.mocked(listConversations).mockRejectedValue(new Error('Offline'));
  vi.mocked(fetchConversation).mockImplementation(()=>new Promise(()=>{}));
  await mount();
  expect(host.textContent).toContain('WAKA can’t be reached right now.');
  expect([...host.querySelectorAll('.chat-notice button')].map(b=>b.textContent)).toContain('Try again');
});
/* Review: Send waits for the list read when replies are unknown; whatever
   changed meanwhile, the press was for the words as they stood. */
it('re-checks every send guard after the pre-flight read, and sends nothing if the words changed or went',async()=>{
  vi.mocked(listConversations).mockRejectedValueOnce(new Error('Offline'));
  await mount(null);
  let answer!:(value:Awaited<ReturnType<typeof listConversations>>)=>void;
  vi.mocked(listConversations).mockImplementation(()=>new Promise(resolve=>{answer=resolve;}));
  await type('First words');await click('Send');            // pre-flight in flight
  await type('Other words');                                  // changed meanwhile
  await act(async()=>{answer({profileId:scope.profileId,conversations:[],generationEnabled:false});});
  expect(createConversation).not.toHaveBeenCalled();
  expect(host.querySelector('textarea')!.value).toBe('Other words');
});
/* Review: a chat opened from a principle whose first read failed must load
   the principle before Send can go; unavailable, Send stays off and says so. */
it('loads the focus principle in the pre-flight, and sends nothing when it is unavailable',async()=>{
  vi.mocked(listConversations).mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:false});
  vi.mocked(fetchPrinciples).mockResolvedValue([]);              // the principle is gone
  await act(async()=>root.render(<ConversationPanel scope={scope} id={null} initialPrincipleId="principle-1" locale="en-US" onChoose={choose}/>));
  await type('About this principle');await click('Send');
  expect(fetchPrinciples).toHaveBeenCalled();
  expect(createConversation).not.toHaveBeenCalled();
  expect(host.textContent).toContain('This principle is no longer available.');
  expect((host.querySelector('.chat-send') as HTMLButtonElement).disabled).toBe(true);
});
it('a principle\'s own question is said at once, to that principle, as the first turn',async()=>{
  stored.generationEnabled=true;
  vi.mocked(fetchPrinciples).mockResolvedValue([{id:'principle-1',statement:'Leave room.',state:'held'} as never]);
  await act(async()=>root.render(<ConversationPanel scope={scope} id={null} initialPrincipleId="principle-1" locale="en-US" onChoose={choose} opener={{say:'When would this be wrong?'}}/>));await tick();
  expect(createConversation).toHaveBeenCalledTimes(1);
  const call=vi.mocked(createConversation).mock.calls[0]!;
  expect(call[3]).toBe('principle-1');expect(call[4]?.content).toBe('When would this be wrong?');
});
it('a new chat on a principle stands under it with the question to press, and nothing is asked or made until it is pressed',async()=>{
  stored.generationEnabled=true;
  vi.mocked(fetchPrinciples).mockResolvedValue([{id:'principle-1',statement:'Leave room.',state:'held'} as never]);
  await act(async()=>root.render(<ConversationPanel scope={scope} id={null} initialPrincipleId="principle-1" locale="en-US" onChoose={choose} opener={{asks:['When would this be wrong?']}}/>));await tick();
  expect(host.querySelector('.chat-lead')?.textContent).toContain('Leave room.');
  expect(createConversation).not.toHaveBeenCalled();
  await act(async()=>host.querySelector<HTMLButtonElement>('.chat-ask')!.click());await tick();
  expect(vi.mocked(createConversation).mock.calls[0]?.[3]).toBe('principle-1');
});
/* Review: the "Not sent" notice and its Retry stay until a send actually
   begins; a pre-flight whose guards bail must not wipe them. */
it('keeps "Not sent" and Retry when the re-checked guards stop the send',async()=>{
  vi.mocked(listConversations).mockRejectedValue(new Error('Offline'));
  await mount(null);
  await type('First words');await click('Send');
  expect(host.textContent).toContain('Couldn’t send');
  let answer!:(value:Awaited<ReturnType<typeof listConversations>>)=>void;
  vi.mocked(listConversations).mockImplementation(()=>new Promise(resolve=>{answer=resolve;}));
  await click('Send again');                          // pre-flight in flight
  await type('Other words');                                  // changed meanwhile: the send bails
  await act(async()=>{answer({profileId:scope.profileId,conversations:[],generationEnabled:false});});
  expect(createConversation).not.toHaveBeenCalled();
  expect(host.textContent).toContain('Couldn’t send');
  expect([...host.querySelectorAll('.chat-notice button')].map(b=>b.textContent)).toContain('Send again');
});
/* Round 7: the list read's failure never replaces a more specific sentence. */
it('keeps the conversation\'s own failure when the list read fails after it',async()=>{
  let failList!:(reason:unknown)=>void;
  vi.mocked(listConversations).mockImplementation(()=>new Promise((_,reject)=>{failList=reject;}));
  vi.mocked(fetchConversation).mockRejectedValue(new Error('Unavailable'));
  await mount();
  expect(host.textContent).toContain('Couldn’t open this chat.');
  await act(async()=>{failList(new Error('Offline'));});
  expect(host.textContent).toContain('Couldn’t open this chat.');
  expect(host.textContent).not.toContain('WAKA can’t be reached right now.');
});
/* Review round 3: a journalled message is never "Not sent" because a
   pre-flight failed — an earlier send under its id may have landed. */
it('calls a pending message "not confirmed", never "not sent", when the pre-flight fails',async()=>{
  vi.mocked(createConversation).mockRejectedValueOnce(new Error('Network'));
  await mount(null);await type('Words in flight');await click('Send');
  await act(async()=>root.unmount());root=createRoot(host);
  vi.mocked(listConversations).mockRejectedValue(new Error('Offline'));
  vi.mocked(fetchConversation).mockRejectedValue(new Error('Offline'));
  await mount(null);
  await click('Send again');
  expect(host.textContent).toContain('Not sure this sent. It will try again by itself.');
  expect(host.textContent).not.toContain('Couldn’t send');
});
/* And "Not sent" with nothing left in the box offers the re-read, not a
   Retry that has no words to send. */
it('offers the re-read once the unsent words are cleared from the box',async()=>{
  vi.mocked(listConversations).mockRejectedValue(new Error('Offline'));
  await mount(null);await type('Words from the train');await click('Send');
  expect(host.textContent).toContain('Couldn’t send');
  await type('');
  const acts=[...host.querySelectorAll('.chat-notice button')].map(b=>b.textContent);
  expect(acts).not.toContain('Send again');expect(acts).toContain('Try again');
});
/* Review: with a pending message and a conversation that could not be read,
   "Try again" was offered and did nothing (sending needs the conversation). */
it('offers the re-read, not a dead Retry, when a pending message sits on an unread conversation',async()=>{
  vi.mocked(saveConversationMessage).mockRejectedValueOnce(new Error('Response lost'));
  await mount();await type('A thought in flight');await click('Send');
  await act(async()=>root.unmount());root=createRoot(host);
  vi.mocked(fetchConversation).mockRejectedValue(new Error('Unavailable'));
  await mount();
  const acts=[...host.querySelectorAll('.chat-notice button')].map(b=>b.textContent);
  expect(acts).not.toContain('Send again');
  expect(acts).toContain('Try again');
  vi.mocked(fetchConversation).mockImplementation(async()=>structuredClone(stored));
  await click('Try again');
  expect(host.querySelector('.chat-notice')).toBeNull();
});
/* Review: the notice's Retry is offered only where `save` would act. Once the
   conversation is GONE (a 404 reply read), Retry would do nothing, so the
   notice offers the way out instead — a new chat. */
it('offers a new chat, not a dead Retry, beside a failed send once the conversation is gone',async()=>{
  stored={...stored,generationEnabled:true,revision:1,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  replyState={...replyState,revision:1};
  await mount();await tick(0);
  vi.mocked(saveConversationMessage).mockRejectedValueOnce(new Error('Response lost'));
  await type('Still there?');await click('Send');
  /* 2026-12-28: the one Send again is the bar's; a dead one is not lit. */
  const acts=()=>[...host.querySelectorAll<HTMLButtonElement>('.chat-notice[role="alert"] button, .chat-send')].filter(b=>!b.disabled).map(b=>b.textContent);
  expect(acts()).toContain('Send again');
  vi.mocked(fetchConversationReply).mockRejectedValue(new ApiError({status:404,message:'Gone'}));
  await act(async()=>{window.dispatchEvent(new Event('focus'));});await tick(1000);   // the next re-read finds it gone
  expect(host.textContent).toContain('This reply can’t be found anymore.');
  expect(acts()).not.toContain('Send again');
  expect(acts()).toContain('New chat');
});
/* REPLACES "offers no Retry … while the draft cannot be saved": there is one, and it goes under the same id. */
it('a send that failed can be sent again while the phone keeps nothing, under the same id',async()=>{
  await mount();vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('Quota');});
  vi.mocked(saveConversationMessage).mockRejectedValueOnce(new Error('Response lost'));
  await type('A thought');await click('Send');await click('Send again');
  const ids=vi.mocked(saveConversationMessage).mock.calls.map(call=>call[2].id);
  expect(ids).toHaveLength(2);expect(new Set(ids).size).toBe(1);
});
it('restores unsent words after reopening and forks edits instead of overwriting the previous writer',async()=>{
  /* THE DRAFT PICKER WENT; THE FORKING DID NOT. Two tabs still keep two
     drafts rather than one tab overwriting the other's sentence — what
     changed is that reopening restores the newest silently instead of
     offering a `<select>` of your own revisions. */
  await mount();await type('Original draft');await act(async()=>root.unmount());root=createRoot(host);await mount();
  expect(host.querySelector('textarea')!.value).toBe('Original draft');await type('Another tab version');
  expect(readConversationDrafts(scope,id).map(row=>row.value.content).sort()).toEqual(['Another tab version','Original draft']);
});
it('never restores another account’s draft',async()=>{
  await mount();await type('PRIVATE_DRAFT');await mount(id,{...scope,accountId:'different-account'});
  expect(host.querySelector('textarea')!.value).toBe('');expect(host.textContent).not.toContain('PRIVATE_DRAFT');
});
/* REPLACES "blocks sending on storage failure" (2026-12-29): a full phone could not chat at all. */
it('a phone that cannot hold the draft says so, and sends',async()=>{
  await mount();vi.spyOn(Storage.prototype,'setItem').mockImplementationOnce(()=>{throw new Error('Quota');});await type('Still visible');
  expect(host.querySelector('textarea')!.value).toBe('Still visible');expect(host.textContent).toContain('This device can’t hold a draft. Send it before you leave.');await click('Send');expect(saveConversationMessage).toHaveBeenCalledOnce();
});
it('reuses the exact conversation id when creation response is lost',async()=>{
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  vi.mocked(createConversation).mockRejectedValueOnce(new Error('Lost')).mockImplementationOnce(async(_profile,conversationId,_signal,_principle,first)=>({...stored,id:conversationId,revision:1,generationEnabled:true,messages:[{id:first!.id,content:first!.content,profileId:scope.profileId,conversationId,position:1,role:'user',createdAt:stored.createdAt}]}));
  await mount(null);expect(createConversation).not.toHaveBeenCalled();await type('My first message');await click('Send');await click('Send again');
  expect(vi.mocked(createConversation).mock.calls[0][1]).toBe(vi.mocked(createConversation).mock.calls[1][1]);
  expect(vi.mocked(createConversation).mock.calls[0][4]).toEqual(vi.mocked(createConversation).mock.calls[1][4]);
  expect(choose).toHaveBeenCalledTimes(1);expect(readConversationDrafts(scope,'new:general')).toEqual([]);
});
it('reconciles a committed first Send after reload using GET only',async()=>{
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  vi.mocked(createConversation).mockImplementationOnce(async(_profile,conversationId,_signal,_principle,first)=>{
    stored={...stored,id:conversationId,revision:1,generationEnabled:true,messages:[{id:first!.id,content:first!.content,profileId:scope.profileId,conversationId,position:1,role:'user',createdAt:stored.createdAt}]};throw new Error('Response lost after commit');
  });
  await mount(null);await type('Keep my first question');await click('Send');
  expect(readConversationDrafts(scope,'new:general')[0].value).toMatchObject({pending:true,conversationId:stored.id});
  await act(async()=>root.unmount());root=createRoot(host);await mount(null);
  expect(fetchConversation).toHaveBeenCalledWith(scope.profileId,stored.id,expect.any(AbortSignal));
  expect(createConversation).toHaveBeenCalledOnce();expect(choose).toHaveBeenCalledWith(stored.id);
  expect(readConversationDrafts(scope,'new:general')).toEqual([]);
});
it('expands a later tail to confirm an old uncertain first Send without resending',async()=>{
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  vi.mocked(createConversation).mockImplementationOnce(async(_profile,conversationId,_signal,_principle,first)=>{
    stored={...stored,id:conversationId,revision:1,generationEnabled:true,messages:[{id:first!.id,content:first!.content,profileId:scope.profileId,conversationId,position:1,role:'user',createdAt:stored.createdAt}]};throw new Error('Response lost');
  });
  await mount(null);await type('My original question');await click('Send');
  const conversationId=stored.id,first=stored.messages[0];
  const all=[first,...Array.from({length:79},(_,i)=>({...first,id:`later-${i}`,position:i+2,content:`Later words ${i+2}`}))];
  stored={...stored,revision:80,messages:all};
  vi.mocked(fetchConversation).mockImplementation(async(_profile,_id,_signal,from)=>({...stored,messageWindowStart:from??51,messages:all.filter(message=>message.position>=(from??51))}));
  await act(async()=>root.unmount());root=createRoot(host);await mount(null);
  expect(fetchConversation).toHaveBeenLastCalledWith(scope.profileId,conversationId,expect.any(AbortSignal),1);
  expect(createConversation).toHaveBeenCalledOnce();expect(readConversationDrafts(scope,'new:general')).toEqual([]);
});
it('keeps a new-chat draft private and does not create a conversation on opening',async()=>{
  await mount(null);expect(host.querySelector('textarea')).not.toBeNull();expect(createConversation).not.toHaveBeenCalled();
  await type('My unfinished first message');await act(async()=>root.unmount());root=createRoot(host);await mount(null);
  expect(host.querySelector('textarea')!.value).toBe('My unfinished first message');expect(createConversation).not.toHaveBeenCalled();
  await mount(null,{accountId:'other',profileId:'other-profile'});expect(host.querySelector('textarea')!.value).toBe('');
});
it('sends on desktop Enter but preserves composition and Shift Enter',async()=>{
  stored.generationEnabled=true;await mount();await type('A composed message');
  const enter=(options:KeyboardEventInit)=>act(async()=>host.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true,...options})));
  await enter({isComposing:true});await enter({keyCode:229});await enter({shiftKey:true});await enter({altKey:true});await enter({repeat:true});expect(saveConversationMessage).not.toHaveBeenCalled();
  await enter({});expect(saveConversationMessage).toHaveBeenCalledOnce();
});
it('loads the current conversation even if its history list is unavailable',async()=>{
  vi.mocked(listConversations).mockRejectedValueOnce(new Error('List unavailable'));await mount();
  /* THE LIST IS NOT ON THIS PAGE ANY MORE — it is the top-left corner, on
     every screen. What this has always really been testing survives and is
     all that is asserted now: a conversation list that cannot be fetched
     does not stop the conversation you are actually in from opening and
     working. */
  expect(host.querySelector('textarea')).not.toBeNull();
  await type('My conversation still works');await click('Send');expect(saveConversationMessage).toHaveBeenCalledOnce();
});
it('restores a scoped non-bottom transcript position after reopening',async()=>{
  completeReply();await mount();const body=host.querySelector<HTMLElement>('.jar-conversation-body')!;
  Object.defineProperties(body,{scrollHeight:{configurable:true,value:1500},clientHeight:{configurable:true,value:300}});body.scrollTop=120;
  await act(async()=>body.dispatchEvent(new Event('scroll',{bubbles:true})));
  await act(async()=>root.unmount());root=createRoot(host);await mount();expect(host.querySelector<HTMLElement>('.jar-conversation-body')!.scrollTop).toBe(120);
  expect(fetchConversation).toHaveBeenLastCalledWith(scope.profileId,id,expect.any(AbortSignal),1);
});
it('keeps the surface to a transcript, a box and nothing at rest',async()=>{
  /* THE SHAPE ITSELF, ASSERTED. This replaces `keeps the composer behind the
     memory sheet and its backdrop`, which guarded the one remaining sheet —
     "what the reply was allowed to read" — and the rule that opening it did
     not cost you a draft. There is no sheet, no backdrop and no dialog on
     this surface now, and an empty conversation offers exactly one control:
     the box's own button. If a fifteenth button is ever added here, this is
     the test that should stop it. */
  await mount();await type('A sentence in the box');
  expect(host.querySelectorAll('[role="dialog"]')).toHaveLength(0);
  expect(host.querySelector('.chat-drawer-backdrop')).toBeNull();
  expect(host.querySelectorAll('select')).toHaveLength(0);
  expect(host.querySelectorAll('details')).toHaveLength(0);
  /* ONE CONTROL AT REST AGAIN. The drawer's trigger sat here for an hour —
     founder, cutting it: "let's get rid of the side part and referencing
     inspiration ... it's too complicated right now" — and this line is the
     ledger of that. If a fifteenth button is ever added here, this is still
     the test that should stop it.

     AND THE ＋ BESIDE IT (2026-10-16). Founder: a chat's ＋ offers "Add
     photos" and "Add file". Standing alone — no bar lending it a slot — the
     panel keeps it in its own footer, beside Send; on the home page it rides
     in the bar (`chat-bar.test.tsx`). Its two rows are not buttons until it
     is pressed.

     AND THE CREATURE ABOVE THEM (2026-11): pressed, it lights, as it does
     at home (`Companion`). It is the opening's own face rather than a new
     control, and it does nothing else — named for the creature, not for the
     press (code review, 2026-11-08). */
  expect(named()).toEqual(['WAKA','Add photo','Add file','Send']);
  expect(host.querySelector('textarea')!.value).toBe('A sentence in the box');
});
it('keeps the full-page composer within the visible keyboard viewport',async()=>{
  const viewport=Object.assign(new EventTarget(),{height:844,offsetTop:0});vi.stubGlobal('visualViewport',viewport);await mount();
  const page=host.querySelector<HTMLElement>('.chat-page')!;
  const transcript=host.querySelector<HTMLElement>('.chat-scroll')!;Object.defineProperty(transcript,'scrollHeight',{configurable:true,value:1200});
  viewport.height=340;viewport.offsetTop=40;await act(async()=>viewport.dispatchEvent(new Event('resize')));
  expect(page.style.getPropertyValue('--chat-height')).toBe('340px');expect(page.style.getPropertyValue('--chat-top')).toBe('40px');
  expect(transcript.scrollTop).toBe(1200);
  viewport.height=0;await act(async()=>viewport.dispatchEvent(new Event('resize')));expect(page.style.getPropertyValue('--chat-height')).toBe('340px');
});
/* Audit f2afcbe2 (mob, iphone-ioskb-chat): inside the world the chat is
   static in a fixed `.waka-page` sized to the LAYOUT viewport, which iOS does
   not shrink for its keyboard — so the variables above moved nothing and the
   composer sat under the keyboard. The page itself follows the keyboard. */
it('pins the enclosing page to the visual viewport while an iOS keyboard is up, and lets go after',async()=>{
  const viewport=Object.assign(new EventTarget(),{height:window.innerHeight,offsetTop:0,scale:1});vi.stubGlobal('visualViewport',viewport);
  const page=document.createElement('div');page.className='waka-page';host.append(page);const inner=createRoot(page);
  await act(async()=>inner.render(<ConversationPanel scope={scope} id={id} locale="en-US" onChoose={choose}/>));
  page.querySelector('textarea')!.focus();
  expect(page.style.height).toBe('');expect(page.dataset.keyboard).toBeUndefined();
  /* A PINCH IS NOT A KEYBOARD (review): the viewport shrinks but its scale
     is not 1, and the page is left alone. */
  viewport.height=window.innerHeight-300;viewport.offsetTop=120;viewport.scale=2;await act(async()=>viewport.dispatchEvent(new Event('resize')));
  expect(page.dataset.keyboard).toBeUndefined();
  viewport.scale=1;await act(async()=>viewport.dispatchEvent(new Event('resize')));
  expect(page.style.height).toBe(`${window.innerHeight-300}px`);expect(page.style.top).toBe('120px');expect(page.dataset.keyboard).toBe('1');
  viewport.height=window.innerHeight;viewport.offsetTop=0;await act(async()=>viewport.dispatchEvent(new Event('resize')));
  expect(page.style.height).toBe('');expect(page.dataset.keyboard).toBeUndefined();
  await act(async()=>inner.unmount());
});
/* Review: offline is not proof a journalled message never reached the
   server, so it is "not confirmed", and Retry resends the same id. */
it('calls a pending message lost offline not confirmed, and retries it under the same id',async()=>{
  await mount();
  vi.mocked(saveConversationMessage).mockRejectedValueOnce(new Error('Network'));
  const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
  await type('Words on the train');await click('Send');
  expect(host.textContent).toContain('It sends itself once you’re connected.');expect(host.textContent).not.toContain('Couldn’t send');
  const first=vi.mocked(saveConversationMessage).mock.calls[0]![2].id;
  expect(host.querySelector('textarea')!.value).toBe('');
  expect(host.querySelector('.chat-sending')?.textContent).toContain('Words on the train');
  online.mockReturnValue(true);
  const retry=[...host.querySelectorAll('button')].filter(b=>b.textContent==='Send again')[0] as HTMLButtonElement;
  expect([...host.querySelectorAll('button')].filter(b=>b.textContent==='Send again'),'the same press is offered twice').toHaveLength(1);
  expect(retry).toBeTruthy();
  await act(async()=>retry.click());
  expect(vi.mocked(saveConversationMessage).mock.calls[1]![2].id).toBe(first);
  online.mockRestore();
});
/* ── TWO TOMBSTONES: DELETING A CONVERSATION, AND READING ITS MEMORY ────────
   `requires confirmation for deletion and removes only this conversation’s
   drafts` guarded "Delete conversation", which lived in a `···` menu on this
   page. The capability is not replaced anywhere yet and that is deliberate
   and reported: deleting belongs beside the row in the LIST of conversations,
   not inside the one you are reading, and `lib/api/conversations` carries the
   note for whoever restores it. The draft-clearing half of what it checked is
   still checked — `reconciles a lost save response with a read` and the
   account-isolation test above both read the journal directly.

   `shows current disputed and unconfirmed memory without creating a message`
   guarded the "Your memory" sheet: the principles, readings and inspirations
   selected for the next reply, with their disputed and unconfirmed states.
   That is the model's context window with a label on it, and it is the single
   clearest thing the founder's sentence was pointing at. */
it('sends one durable reply intent and displays the follow-up',async()=>{
  stored.generationEnabled=true;await mount();await type('What could I try?');await click('Send');
  expect(saveConversationMessage).toHaveBeenCalledWith(scope.profileId,id,expect.objectContaining({content:'What could I try?',requestReply:true}),expect.any(AbortSignal));
  expect(host.textContent).toContain('Your message is sent. WAKA’s reply is pending.');completeReply();await tick();expect(host.textContent).toContain('Which condition matters most today?');
  /* The reply arrived, so nothing is being waited for and the one other
     control on the surface goes away with the sentence it interrupted. */
  /* 2026-12-26: the creature stands only in the empty chat (it replaced
     2026-11-30 "stays at the top of every chat"). */
  expect(host.textContent).not.toContain('Your message is sent. WAKA’s reply is pending.');/* 2026-12-26: the person's latest message carries one quiet mark that saves its words. */expect(named()).toEqual(['Save these words','Add photo','Add file','Send']);
});
it('stops a pending reply and still shows that the message was saved',async()=>{
  stored.generationEnabled=true;await mount();await type('Keep this question');await click('Send');
  vi.mocked(stopConversationReply).mockImplementation(async()=>{replyState={...replyState,phase:'stopped',canRetry:true};return structuredClone(replyState);});
  await click('Stop');expect(host.textContent).toContain('Stopped. Your message is still here.');expect(stored.messages).toHaveLength(1);
  /* AND NO WAY TO RE-RUN THE GENERATOR. "Try again" was the other half of
     this test; a stopped reply now ends in a sentence, and asking again means
     saying something again through the box. */
  /* 2026-12-26: the person's latest message carries one quiet mark that saves its words. */expect(named()).toEqual(['Save these words','Add photo','Add file','Send']);
  expect(host.querySelector('textarea')!.disabled).toBe(false);
});
it('does not jump away from older messages when a new reply arrives',async()=>{
  stored.generationEnabled=true;await mount();await type('A question');await click('Send');
  const body=host.querySelector<HTMLElement>('.jar-conversation-body')!;
  Object.defineProperties(body,{scrollHeight:{configurable:true,value:1500},clientHeight:{configurable:true,value:300}});body.scrollTop=10;
  await act(async()=>body.dispatchEvent(new Event('scroll',{bubbles:true})));completeReply();await tick();
  /* The "New messages ↓" button that used to announce this went with the
     other controls; the rule it announced is what mattered and is asserted
     here directly — the transcript does not move under you. */
  expect(body.scrollTop).toBe(10);expect(host.textContent).not.toContain('New messages');
});
it('keeps following when the thread grows before its own scroll event arrives',async()=>{
  stored.generationEnabled=true;await mount();await type('A question');await click('Send');
  const body=host.querySelector<HTMLElement>('.jar-conversation-body')!;const at=body.scrollTop;
  Object.defineProperties(body,{scrollHeight:{configurable:true,value:1500},clientHeight:{configurable:true,value:300}});
  /* the browser settles the page two pixels as it grows: nobody moved */
  body.scrollTop=at+2;await act(async()=>body.dispatchEvent(new Event('scroll',{bubbles:true})));completeReply();await tick();
  expect(body.scrollTop).toBe(1500);
});
function windowedThread(){
  const messages=Array.from({length:60},(_,i)=>({id:`window-${i+1}`,role:'user' as const,profileId:scope.profileId,conversationId:id,position:i+1,content:`Owned message ${i+1}`,createdAt:stored.createdAt}));
  stored={...stored,revision:60,messageWindowStart:31,preview:'The original human topic',messages:messages.slice(30)};
  return messages;
}
it('loads earlier words while preserving the visible scroll anchor and original topic',async()=>{
  const messages=windowedThread();await mount();const scroll=host.querySelector<HTMLElement>('.chat-scroll')!;
  Object.defineProperties(scroll,{scrollHeight:{configurable:true,get:()=>host.querySelectorAll('.chat-message').length*100},clientHeight:{configurable:true,value:300}});
  scroll.scrollTop=10;await act(async()=>scroll.dispatchEvent(new Event('scroll',{bubbles:true})));
  vi.mocked(fetchConversation).mockResolvedValueOnce({...stored,messageWindowStart:1,messages});
  await click('Load earlier messages');expect(fetchConversation).toHaveBeenLastCalledWith(scope.profileId,id,expect.any(AbortSignal),1);
  expect(host.querySelectorAll('.chat-message')).toHaveLength(60);expect(scroll.scrollTop).toBe(3010);
  expect(host.textContent).not.toContain('Load earlier messages');expect(saveConversationMessage).not.toHaveBeenCalled();
});
/* PINNED TO THE LATEST WHILE IT SETTLES, NEVER SNAPPED FROM OLDER WORDS
   (review, 2026-11-30). The transcript and the scroller are both observed: a
   picture loading or the paper growing keeps the last reply in view when you
   were at the bottom, and only then; an earlier window prepended is not
   growth to follow. */
function observeSizes(){const seen:Array<()=>void>=[];
  vi.stubGlobal('ResizeObserver',class{constructor(callback:()=>void){seen.push(callback);}observe(){}unobserve(){}disconnect(){}});
  return ()=>act(async()=>{for(const callback of seen)callback();});}
it('keeps the latest in view as the transcript or the paper changes size, only while at the bottom',async()=>{
  const resized=observeSizes();await mount();const scroll=host.querySelector<HTMLElement>('.chat-scroll')!;
  let height=1000;Object.defineProperties(scroll,{scrollHeight:{configurable:true,get:()=>height},clientHeight:{configurable:true,value:300}});
  scroll.scrollTop=700;await act(async()=>scroll.dispatchEvent(new Event('scroll',{bubbles:true})));
  height=1240;await resized();
  expect(scroll.scrollTop,'a picture loading pushed the last reply out of view').toBe(1240);
  scroll.scrollTop=100;await act(async()=>scroll.dispatchEvent(new Event('scroll',{bubbles:true})));
  height=1500;await resized();
  expect(scroll.scrollTop,'growth moved older words being read').toBe(100);
});
it('does not snap to the bottom when an earlier window is prepended',async()=>{
  const resized=observeSizes();const messages=windowedThread();await mount();const scroll=host.querySelector<HTMLElement>('.chat-scroll')!;
  Object.defineProperties(scroll,{scrollHeight:{configurable:true,get:()=>host.querySelectorAll('.chat-message').length*100},clientHeight:{configurable:true,value:300}});
  scroll.scrollTop=10;await act(async()=>scroll.dispatchEvent(new Event('scroll',{bubbles:true})));
  vi.mocked(fetchConversation).mockResolvedValueOnce({...stored,messageWindowStart:1,messages});
  await click('Load earlier messages');expect(scroll.scrollTop).toBe(3010);
  await resized();
  expect(scroll.scrollTop,'loading older messages snapped to the bottom').toBe(3010);
});
it('an earlier-read failure preserves current messages and the unfinished draft',async()=>{
  windowedThread();await mount();await type('Keep my unfinished thought');
  vi.mocked(fetchConversation).mockRejectedValueOnce(new Error('Read failed'));await click('Load earlier messages');
  expect(host.querySelectorAll('.chat-message')).toHaveLength(30);expect(host.querySelector('textarea')!.value).toBe('Keep my unfinished thought');
  expect(host.textContent).toContain('Couldn’t load earlier messages.');expect(saveConversationMessage).not.toHaveBeenCalled();
});
it('reopens the same scoped loaded window before restoring an older scroll position',async()=>{
  windowedThread();await mount();const scroll=host.querySelector<HTMLElement>('.chat-scroll')!;
  Object.defineProperties(scroll,{scrollHeight:{configurable:true,value:3000},clientHeight:{configurable:true,value:300}});scroll.scrollTop=120;
  await act(async()=>scroll.dispatchEvent(new Event('scroll',{bubbles:true})));
  await act(async()=>root.unmount());root=createRoot(host);vi.mocked(fetchConversation).mockClear();await mount();
  expect(fetchConversation).toHaveBeenCalledWith(scope.profileId,id,expect.any(AbortSignal),31);
  expect(host.querySelector<HTMLElement>('.chat-scroll')!.scrollTop).toBe(120);
});
it('treats the first reply-read failure as transient rather than flashing an error',async()=>{
  stored.generationEnabled=true;vi.mocked(fetchConversationReply).mockRejectedValueOnce(new Error('Transient'));await mount();
  expect(host.textContent).not.toContain('Couldn’t check for a reply');await tick(1000);expect(host.textContent).not.toContain('Couldn’t check for a reply');
});
/* REPLACES "stops … until Check again" (2026-12-29, walking with the network
   gone): two failed reads still end the fast watch, and it is looked at now and
   then after that, so a chat left open is answered when the server is back. */
/* A CHECK THAT FAILED IS NOT AN ANSWER. The reply under your own last message
   may still be running, so Send stays off while progress cannot be read — but
   the watch never stops: it says it is retrying, keeps asking on its own, and
   lets Send go the moment the server answers. "Check again" asks at once. */
it('slows after two failed progress reads, keeping the reply in flight, and Try again asks at once',async()=>{
  stored={...stored,generationEnabled:true,revision:1,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockRejectedValue(new Error('Down'));await mount();await tick(1000);
  expect(vi.mocked(fetchConversationReply).mock.calls.length,'the first failure was not retried once').toBe(2);
  await tick(15000);await tick(15000);
  const looks=vi.mocked(fetchConversationReply).mock.calls.length;
  expect(looks,'nobody looked again').toBeGreaterThan(2);expect(looks,'failed reads were polled').toBeLessThanOrEqual(5);
  expect(host.textContent).toContain('Couldn’t check for a reply');
  expect(host.textContent,'it claims to retry after stopping').not.toContain('Trying again');
  await type('Still there?');
  const send=()=>[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Send')!;
  expect(send().disabled,'a failed progress read let a second message cross a reply that may be running').toBe(true);
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone({...replyState,revision:1}));
  await click('Try again');await tick(0);
  expect(host.textContent).not.toContain('Couldn’t check for a reply');
  expect(send().disabled,'Send stayed off after the server answered').toBe(false);
});
/* Only a 404 is terminal: the watch stops, says so, offers a reload, and Send
   comes back. A server answering with a state older than the screen is not an
   answer: Send stays off and the watch keeps asking, saying it is waiting. */
it('treats a 429 reply read as "try later", not gone: retried once, then Check again',async()=>{
  stored={...stored,generationEnabled:true,revision:1,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockRejectedValue(new ApiError({status:429,message:'Slow down'}));await mount();await tick(1000);
  expect(vi.mocked(fetchConversationReply).mock.calls.length).toBe(2);
  expect(host.textContent).not.toContain('This reply can’t be found anymore.');
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again')).toBe(true);
});
it.each([400,403])('treats a %i reply read as an error, not gone, and stops after two in a row: Check again, Send off',async(status)=>{
  stored={...stored,generationEnabled:true,revision:1,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockRejectedValue(new ApiError({status,message:'Bad'}));await mount();await tick(0);
  expect(host.textContent).toContain('Couldn’t check for a reply');
  expect(host.textContent).not.toContain('This reply can’t be found anymore.');
  await tick(2000);
  const calls=vi.mocked(fetchConversationReply).mock.calls.length;
  expect(calls,'a second 4xx was never asked for').toBe(2);
  await tick(15000);await tick(15000);
  expect(vi.mocked(fetchConversationReply).mock.calls.length,'a repeated 4xx kept being polled').toBe(calls);
  expect(host.textContent).not.toContain('Trying again');
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again')).toBe(true);
  await type('Still there?');
  expect([...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Send')!.disabled).toBe(true);
});
it('on a 401 reply read stops asking but says it could not check, with Check again, and keeps Send off',async()=>{
  stored={...stored,generationEnabled:true,revision:1,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockRejectedValue(new ApiError({status:401,message:'Signed out'}));await mount();await tick(0);
  const calls=vi.mocked(fetchConversationReply).mock.calls.length;
  await tick(15000);await tick(15000);
  expect(vi.mocked(fetchConversationReply).mock.calls.length,'a 401 saved being polled').toBe(calls);
  expect(host.textContent).not.toContain('This reply can’t be found anymore.');
  expect(host.textContent,'a 401 left the reply silently unconfirmed').toContain('Couldn’t check for a reply');
  expect(host.textContent,'it claims to be retrying while it has stopped').not.toContain('Trying again');
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again')).toBe(true);
  await type('Still there?');
  expect([...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Send')!.disabled).toBe(true);
});
it.each([404,410])('stops on a %i reply read, says it is gone, keeps Send off and offers a new chat',async(status)=>{
  stored={...stored,generationEnabled:true,revision:1,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockRejectedValue(new ApiError({status,message:'Gone'}));await mount();await tick(1000);
  const calls=vi.mocked(fetchConversationReply).mock.calls.length;
  await tick(15000);await tick(15000);
  expect(vi.mocked(fetchConversationReply).mock.calls.length,'a 404 saved being polled').toBe(calls);
  expect(host.textContent).toContain('This reply can’t be found anymore.');
  expect(host.textContent).not.toContain('Trying again');
  await type('Still there?');
  const send=[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Send')!;
  expect(send.disabled,'Send went back on onto a deleted conversation').toBe(true);
  /* Enter is the other way to send: it must not post onto a deleted conversation either */
  vi.mocked(saveConversationMessage).mockClear();
  await act(async()=>host.querySelector('textarea')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true})));
  await tick(0);
  expect(saveConversationMessage,'Enter sent onto a gone conversation').not.toHaveBeenCalled();
  const fresh=[...host.querySelectorAll<HTMLButtonElement>('button.chat-recheck')].find(b=>b.textContent==='New chat');
  expect(fresh,'a gone conversation offered no way on').toBeTruthy();
  vi.mocked(choose).mockClear();
  await act(async()=>fresh!.click());
  expect(choose).toHaveBeenCalledWith(null);
});
it('keeps Send off when a newer reply state arrives but its conversation read is still older',async()=>{
  stored={...stored,generationEnabled:true,revision:1,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone({...replyState,phase:'ready',revision:2}));await mount();
  await tick(1000);await tick(2000);
  await type('Still there?');
  const send=[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Send')!;
  expect(send.disabled,'a reply state was taken as landed before its conversation confirmed it').toBe(true);
});
it('keeps Send off and keeps asking while answers are older than the screen, then frees Send on a current one',async()=>{
  stored={...stored,generationEnabled:true,revision:3,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone({...replyState,revision:1}));await mount();
  for(let i=0;i<6;i+=1)await tick(15000);
  const calls=vi.mocked(fetchConversationReply).mock.calls.length;
  await tick(15000);await tick(15000);
  expect(vi.mocked(fetchConversationReply).mock.calls.length,'an older state ended the watch').toBeGreaterThan(calls);
  expect(host.textContent).toContain('Your message is saved. Keep writing, or stop the reply.');
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again')).toBe(true);
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Reload conversation'),'an older state was treated as terminal').toBe(false);
  await type('Still there?');
  const send=()=>[...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Send')!;
  expect(send().disabled,'Send came back while the reply was unconfirmed').toBe(true);
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone({...replyState,revision:3}));
  await click('Try again');await tick(0);
  expect(host.textContent).not.toContain('Your message is sent. WAKA’s reply is pending.');
  expect(send().disabled).toBe(false);
});
it('stops asking after the old window of older-than-shown answers, says it could not check, and keeps Send off',async()=>{
  stored={...stored,generationEnabled:true,revision:3,messages:[{id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Hello?',createdAt:'2026-10-03T01:00:00Z'}]};
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone({...replyState,revision:1}));await mount();
  /* this suite fakes only the timers, so the clock the wait is counted on
     follows them by hand */
  let clock=Date.now();const clockSpy=vi.spyOn(Date,'now').mockImplementation(()=>clock);
  const later=async(ms:number)=>{for(let left=ms;left>0;left-=1000){clock+=1000;await tick(1000);}};
  /* returning to the tab every ten seconds must not extend the wait */
  for(let i=0;i<8;i+=1){await later(10000);await act(async()=>{window.dispatchEvent(new Event('focus'));});}
  await later(5000);
  const calls=vi.mocked(fetchConversationReply).mock.calls.length;
  await later(30000);
  clockSpy.mockRestore();
  expect(vi.mocked(fetchConversationReply).mock.calls.length,'the older-state wait outlived about a minute (focus reset it)').toBe(calls);
  expect(host.textContent).toContain('Couldn’t check for a reply');
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again')).toBe(true);
  await type('Still there?');
  expect([...host.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='Send')!.disabled).toBe(true);
});
/* ── ELEVEN TOMBSTONES: THE READINGS AND SOURCES A REPLY CITED ──────────────
   A reply could end in a list of top-of-mind previews, each one a button that
   fetched its verified text and SENT a follow-up message composed from it;
   other citations opened a quote panel offering "Discuss this". Eleven tests
   covered that machinery — one click sends once, a typed draft is never
   overwritten by a chosen reading, an unavailable reading refuses rather than
   inventing a follow-up, a response for the wrong profile is rejected before
   its text is copied, a double click coalesces, a stalled read recovers, a
   navigation cancels, a lost send is reconciled by GET, and an earlier record
   carries its date into the message it composes.
   All of it is deleted, `fetchConversationCitation` included. It was the
   densest control cluster on the screen and the least explicable: a person
   who has never seen this page cannot tell "Top of mind → changed" from an
   error. The ownership rule those tests leaned on is NOT only theirs — every
   remaining read goes through `checked()` in `lib/api/conversations`, which
   refuses any record whose `profileId` is not the caller's, and
   `never restores another account’s draft` holds the client half. */
it('coalesces rapid sends and retains one durable sending intent',async()=>{
  /* THIS WAS A STARTER TEST. Three starter pills used to sit on the empty
     screen and SEND on one press, which is how a stranger's first click could
     post a question they did not write; they are gone, and the box's own
     button carries the invariant they were really guarding — two presses in
     one tick are one message, with one durable intent on disk. */
  stored.generationEnabled=true;let finish!:()=>void;const actual=vi.mocked(saveConversationMessage).getMockImplementation()!;
  vi.mocked(saveConversationMessage).mockImplementationOnce(async(...args)=>{await new Promise<void>(resolve=>{finish=resolve;});return actual(...args);});
  await mount();await type('What has changed in how I think?');
  const send=host.querySelector<HTMLButtonElement>('.chat-send')!;
  await act(async()=>{send.click();send.click();});expect(saveConversationMessage).toHaveBeenCalledOnce();expect(readConversationDrafts(scope,id)[0].value.pending).toBe(true);
  expect(host.textContent).toContain('Sending…');
  /* SAID ONCE (founder's iPhone, 2026-12-10: "sending showing in 2 places"):
     the message's own line says it; WAKA's waiting row only to a reader. And
     the pebble is not "Send again" while the first send is still going. */
  const shown=host.cloneNode(true) as HTMLElement;shown.querySelectorAll('.sr-only').forEach(node=>node.remove());
  expect(shown.textContent?.split('Sending…').length,'"Sending…" is shown in more than one place').toBe(2);
  expect(host.querySelector('.chat-sending .chat-meta')?.textContent,'the message no longer says it is sending').toBe('Sending…');
  expect(host.querySelector('.chat-send')?.textContent,'the pebble offers to send again mid-send').not.toBe('Send again');
  expect(host.querySelector('textarea')!.value).toBe('');
  expect(host.querySelectorAll('.chat-message')).toHaveLength(1);
  expect(host.querySelector('.chat-sending')?.textContent).toContain('What has changed in how I think?');
  await act(async()=>finish());expect(stored.messages).toHaveLength(1);
});
it('checks quick replies after one second rather than waiting two',async()=>{
  stored.generationEnabled=true;await mount();await type('A quick question');await click('Send');completeReply();await tick(1000);
  expect(host.textContent).toContain('Which condition matters most today?');
});
it('shows waiting immediately while reply status is still being read and preserves the next draft',async()=>{
  stored.generationEnabled=true;await mount();let finish!:(row:ConversationReplyState)=>void;
  vi.mocked(fetchConversationReply).mockImplementationOnce(()=>new Promise<ConversationReplyState>(resolve=>{finish=resolve;}));
  await type('A question');await click('Send');expect(host.textContent).toContain('Your message is sent. WAKA’s reply is pending.');await type('My next thought');
  const send=host.querySelector<HTMLButtonElement>('.chat-send')!;expect(send.disabled).toBe(true);
  await act(async()=>finish(structuredClone(replyState)));expect(host.querySelector('textarea')!.value).toBe('My next thought');
});
it('uses an immediately committed first-message response without another conversation read',async()=>{
  stored.generationEnabled=true;stored.revision=1;stored.messages=[{id:replyId,profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'The committed first question',createdAt:stored.createdAt}];
  replyState={...replyState,revision:1,messageId:replyId,requestId:replyId,phase:'pending'};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} initialConversation={structuredClone(stored)} locale="en-US" onChoose={choose}/>));
  expect(host.textContent).toContain('The committed first question');expect(fetchConversation).not.toHaveBeenCalled();expect(host.textContent).toContain('Your message is sent. WAKA’s reply is pending.');
});
it('bounds automatic progress reads and preserves saved-message reassurance',async()=>{
  /* The explicit "Check reply" button this used to end on was regeneration's
     third name and went with it. The bound is still a bound: polling stops,
     and the sentence tells you the work continues without you watching it.
     Returning to the tab resumes the read — see the focus listener in
     `lib/use-conversation-reply`. */
  stored.generationEnabled=true;await mount();await type('A longer question');await click('Send');
  const initialCalls=vi.mocked(fetchConversationReply).mock.calls.length;await tick(70000);
  expect(vi.mocked(fetchConversationReply).mock.calls.length-initialCalls).toBeLessThanOrEqual(35);
  expect(host.textContent).toContain('Your message is saved. Check for the reply when you’re ready.');
});

/**
 * ═══ IT DOES NOT SAY IT FAILED WHEN IT SUCCEEDED ═══════════════════════════
 *
 * Found by walking the real surface against the real API on 2026-10-11:
 * every request returned 200, the transcript rendered, and above it the page
 * read "This conversation couldn't be opened. Try again."
 *
 * The cause was a guard asking the wrong object. Each async routine here
 * decided whether it had been cancelled by reading `lifecycle.current` — the
 * controller for the run happening NOW — instead of the one it was started
 * under. When the effect re-runs it REPLACES that ref, so the abandoned
 * run's `catch` asked about its successor, was told "not aborted", and
 * printed a failure over the successor's perfectly good result.
 *
 * `id` goes from `null` to the new conversation's id on the first send of
 * every new chat, so this fires on the most ordinary path through the
 * surface rather than only under StrictMode.
 *
 * WHAT THIS PRESSES, and why it is shaped like this: remounting with a
 * different `id` is exactly what that navigation does, and the assertion is
 * on what a person READS, not on an internal flag — the defect was visible
 * only as a sentence on screen and every existing test passed throughout.
 */
it('does not print a read failure after a re-aimed load succeeds',async()=>{
  const second='33333333-3333-4333-8333-333333333333';
  /* THE KEY IS HELD CONSTANT ON PURPOSE. A changed key remounts, which gives
     the abandoned run a `lifecycle` ref of its own and hides the defect
     entirely — the first version of this test did that and passed against
     the bug. What the product actually does on a first send is keep the
     component and change `id`, so the effect re-runs IN PLACE and the one
     ref is overwritten under the run still in flight. That is the race. */
  const aim=(which:string|null)=>act(async()=>root.render(
    <ConversationPanel key="held" scope={scope} id={which} locale="en-US" onChoose={choose}/>));
  let releaseFirst:()=>void=()=>undefined;
  const firstInFlight=new Promise<void>(resolve=>{releaseFirst=resolve;});
  vi.mocked(fetchConversation).mockImplementation(async(_profile,which)=>{
    if(which===id){await firstInFlight;throw new Error('Conversation request stopped');}
    return structuredClone({...stored,id:second,messages:[{id:'m1',profileId:scope.profileId,conversationId:second,position:1,role:'user' as const,content:'probe one',createdAt:'2026-10-03T01:00:00Z'}]});
  });
  await aim(id);
  await aim(second);
  releaseFirst();
  await tick();
  expect(host.textContent,'the transcript never arrived, so this proves nothing').toContain('probe one');
  expect(
    host.textContent,
    'the surface says the conversation could not be opened while showing it',
  ).not.toContain('couldn’t be opened');
});


it('retries a failed reply against the saved message without sending another user message',async()=>{
  stored.generationEnabled=true; await mount();
  await type('A question worth retrying'); await click('Send');
  replyState={...replyState,phase:'failed',canRetry:true};
  /* Once more by itself first, with nothing said (2026-12-29); only then is it told. */
  vi.mocked(requestConversationReply).mockImplementation(async()=>structuredClone({...replyState}));
  await tick(1000);
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again'),'told before it was tried again').toBe(false);
  await tick(5000);
  expect(requestConversationReply).toHaveBeenCalledTimes(1);vi.mocked(requestConversationReply).mockClear();
  const sent=vi.mocked(saveConversationMessage).mock.calls.length;
  const messageId=stored.messages[0]!.id;
  let finish!:(state:ConversationReplyState)=>void;
  vi.mocked(requestConversationReply).mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
  await click('Try again');
  expect(vi.mocked(requestConversationReply).mock.calls[0]?.slice(0,4)).toEqual([scope.profileId,id,messageId,replyId]);
  expect(host.textContent).toContain('Your message is sent. WAKA’s reply is pending.');
  await click('Thinking…');
  expect(requestConversationReply).toHaveBeenCalledTimes(1);
  replyState={...replyState,phase:'pending',requestId:crypto.randomUUID(),canRetry:false};
  await act(async()=>finish(structuredClone(replyState)));
  expect(saveConversationMessage).toHaveBeenCalledTimes(sent);
  expect(stored.messages.filter(message=>message.role==='user')).toHaveLength(1);
});
/* A SAVE LANDED WHILE WAKA WROTE (2026-12-29): the reply ended 'stale', with
   nothing under the message and nothing said, and never came. */
it.each([['stale','memory_changed'],['failed','provider_failed']] as const)('a reply that ended %s with nothing written is asked for again by itself, and if it ends so again there is a way on',async(phase,failureCode)=>{
  stored.generationEnabled=true; await mount();
  await type('Why do I keep the blank ones?'); await click('Send');
  replyState={...replyState,phase,failureCode,canRetry:true};
  vi.mocked(requestConversationReply).mockImplementation(async()=>structuredClone({...replyState}));
  await tick(1000); expect(requestConversationReply).not.toHaveBeenCalled();
  await tick(5000); expect(requestConversationReply).toHaveBeenCalledOnce();
  await tick(20000); expect(requestConversationReply,'asked for without end').toHaveBeenCalledOnce();
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again')).toBe(true);
  expect(stored.messages.filter(message=>message.role==='user')).toHaveLength(1);
});
/* WAKA WAS "WRITING" OVER A REPLY THAT HAD FAILED FOR GOOD (2026-12-29): each
   opening of the chat asked for it once more by itself, up to the hour's end. */
it('a reply already asked for twice waits for a press when the chat is opened again, and nothing is promised',async()=>{
  stored.generationEnabled=true; await mount();
  await type('What is this for?'); await click('Send');
  replyState={...replyState,phase:'failed',failureCode:'provider_failed',canRetry:true,tries:2};
  await tick(1000); await tick(60_000);
  expect(requestConversationReply,'asked for again with nobody pressing').not.toHaveBeenCalled();
  expect(host.querySelector('.chat-waiting')).toBeNull();
  expect(host.textContent).toContain('Couldn’t finish the reply');
  expect([...host.querySelectorAll('button')].some(b=>b.textContent==='Try again')).toBe(true);
  /* the hour's room is full: it says it failed, never that it comes by itself */
  replyState={...replyState,canRetry:false,retryAfter:new Date(Date.now()+600_000).toISOString()};
  await act(async()=>{window.dispatchEvent(new Event('focus'));}); await tick(1000);
  expect(host.textContent).not.toContain('Yours comes by itself');
  expect(host.textContent).toContain('Couldn’t finish the reply');
});
it('while it is asked for again by itself, the failure is not said',async()=>{
  stored.generationEnabled=true; await mount();
  await type('What is this for?'); await click('Send');
  replyState={...replyState,phase:'failed',failureCode:'provider_failed',canRetry:true,tries:1};
  let finish!:(value:unknown)=>void;vi.mocked(requestConversationReply).mockImplementation(()=>new Promise(resolve=>{finish=resolve as never;}));
  await tick(1000); await tick(5000); expect(requestConversationReply).toHaveBeenCalledOnce();
  expect(host.textContent).not.toContain('Couldn’t finish the reply');expect(host.querySelector('.chat-waiting')).not.toBeNull();
  await act(async()=>finish(structuredClone({...replyState,phase:'pending',canRetry:false})));
});
it('a full hour is waited out, and the reply is asked for when there is room',async()=>{
  stored.generationEnabled=true; await mount();
  await type('One more thing'); await click('Send');
  replyState={...replyState,phase:'failed',failureCode:'budget',canRetry:false,retryAfter:new Date(Date.now()+600_000).toISOString()};
  vi.mocked(requestConversationReply).mockImplementation(async()=>structuredClone({...replyState}));
  await tick(1000); expect(host.textContent).toContain('Yours comes by itself');
  await tick(300_000); expect(requestConversationReply).not.toHaveBeenCalled();
  replyState={...replyState,canRetry:true,retryAfter:null};
  await tick(320_000); await tick(5000);
  expect(requestConversationReply).toHaveBeenCalledOnce();
});
it('a reply put off for a while says so in place of the lights, and stands once it comes',async()=>{
  stored.generationEnabled=true; await mount();
  await type('One more thing'); await click('Send');
  replyState={...replyState,phase:'pending',held:true};
  await tick(2000);
  expect(host.textContent).toContain('Yours comes by itself');expect(host.querySelector('.chat-waiting')).toBeNull();
  replyState={...replyState,phase:'running',held:false};
  await tick(20000);
  expect(host.textContent).not.toContain('Yours comes by itself');
});
it('while WAKA rests it says that, that their words stay, and that it answers when it wakes: no amount and no reason',async()=>{
  stored.generationEnabled=true; await mount();
  await type('One more thing'); await click('Send');
  replyState={...replyState,phase:'pending',held:true,resting:true};
  await tick(2000);
  expect(host.textContent).toContain('WAKA is resting now. What you wrote stays here. When it wakes, it goes on and answers you.');
  expect(host.textContent).not.toContain('Yours comes by itself');expect(host.querySelector('.chat-waiting')).toBeNull();
  replyState={...replyState,phase:'running',held:false,resting:undefined};
  await tick(20000);
  expect(host.textContent).not.toContain('WAKA is resting');
});
/* DESIGN E5: A CHAT STARTS FROM THE SAVE. "Talk about it" pins the save as
   `initialInspiration`; it stands on top, and the opening turn that only
   repeated it is not printed again, so the creature's question comes first. */
it('shows the save a chat was opened from on top, without repeating it as your turn',async()=>{
  stored={...stored,generationEnabled:true,revision:2,initialInspiration:{id:'kept',text:'Nobody feels ready.'},messages:[
    {id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'Nobody feels ready.',createdAt:'2026-10-03T01:00:00Z'},
    {id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:2,role:'assistant',content:'What are you waiting to feel ready for?',createdAt:'2026-10-03T01:00:01Z'}]};
  await mount();
  const topic=host.querySelector('.chat-topic[data-about="save"]');
  expect(topic?.textContent).toContain('You saved this');
  expect(topic?.querySelector('blockquote')?.textContent).toBe('Nobody feels ready.');
  expect([...host.querySelectorAll('.chat-message')].map(node=>node.getAttribute('data-role'))).toEqual(['assistant']);
});
it('a chat about a link stands under what the link calls itself, never its address (2026-12-28)',async()=>{
  stored={...stored,generationEnabled:true,revision:1,initialInspiration:{id:'kept',text:'https://page.example/film',called:'The scene a director cut'},messages:[
    {id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'https://page.example/film',createdAt:'2026-10-03T01:00:00Z'}]};
  await mount();
  expect(host.querySelector('.chat-topic blockquote')?.textContent).toBe('The scene a director cut');
  expect(host.querySelector('.chat-topic')?.closest('main,section,div[class]')?.parentElement?.textContent).not.toContain('page.example');
});
/* Code review, 2026-11-08: a save with no words of its own (a screenshot kept
   without a note) matched every opening turn — '' starts every string — and
   hid the person's real first message. */
it('does not hide your first message under a save that has no words of its own',async()=>{
  stored={...stored,generationEnabled:true,revision:1,initialInspiration:{id:'kept',text:''},messages:[
    {id:crypto.randomUUID(),profileId:scope.profileId,conversationId:id,position:1,role:'user',content:'What did that screenshot mean to me?',createdAt:'2026-10-03T01:00:00Z'}]};
  await mount();
  expect(host.querySelector('.chat-topic[data-about="save"]')).toBeNull();
  expect([...host.querySelectorAll('.chat-message')].map(node=>node.textContent)).toEqual([expect.stringContaining('What did that screenshot mean to me?')]);
});

/* ═══ IT ASKS THE QUESTION IT ASKED ON HOME (founder, 2026-11-12) ═══════════
   Opened from a bubble's "Chat about this", the empty chat shows the
   creature under that same question instead of the general line, and once
   you answer, the question stays above your answer as WAKA's first turn. */
it('opens with the home bubble\'s question and keeps it above the first answer',async()=>{
  const opener='Want to chat about what’s on your mind?';
  stored.opening={provenance:'application',available:true,ask:opener,binding:{version:1,locale:'en-US',kind:'prompt',key:'worldCompanionChatPrompt',hash:'0'.repeat(64)}};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" onChoose={choose} opener={{ask:opener}}/>));
  /* It is WAKA's first turn at once, whole, where turns are read (2026-12-26). */
  expect(host.querySelector('.chat-creature-says')).toBeNull();
  expect(host.querySelector('.chat-message[data-role="assistant"] .chat-bubble')?.textContent).toBe(opener);
  expect(host.textContent).not.toContain('WAKA answers from what you saved.');
  await type('The move, mostly');await click('Send');
  const turns=[...host.querySelectorAll('.chat-message')];
  expect(turns[0]?.getAttribute('data-role')).toBe('assistant');
  expect(turns[0]?.textContent).toContain(opener);
  expect(turns[1]?.textContent).toContain('The move, mostly');
});

/* WHY?, TOLD IN THE CHAT (founder, 2026-11-12): WAKA says the read, then
   "Because you saved these:" and each save it came from as a card, before
   you have said anything. */
it('opens on WAKA saying the read and then each save it came from', async () => {
  stored.opening={provenance:'application',available:true,ask:'You guard your quiet hours.',sources:[{id:'a',preview:'Turned off my phone at 9'},{id:'b',preview:'Said no to a dinner'}]};
  await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" onChoose={choose}
    opener={{ask:'You guard your quiet hours.',turn:true,sources:[{id:'a',preview:'Turned off my phone at 9'},{id:'b',preview:'Said no to a dinner'}]}}/>));
  const turns=[...host.querySelectorAll('.chat-message')];
  expect(turns.map(turn=>turn.getAttribute('data-role'))).toEqual(['assistant','assistant']);
  expect(turns[0]?.textContent).toContain('You guard your quiet hours.');
  expect(turns[1]?.textContent).toContain('Because you saved these');
  expect([...host.querySelectorAll('.chat-shared')].map(card=>card.textContent)).toEqual(['Turned off my phone at 9','Said no to a dinner']);
});

it('never offers an enabled no-op Stop while the current reply identity is still unknown',async()=>{
  stored.generationEnabled=true;vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  await mount();
  let read!:(state:ConversationReplyState)=>void;
  vi.mocked(fetchConversationReply).mockImplementationOnce(()=>new Promise(resolve=>{read=resolve;}));
  await type('Keep this exact question');await click('Send');
  // Acknowledged words are visible before the delayed status response.
  expect(host.textContent).toContain('Keep this exact question');
  for(const control of host.querySelectorAll<HTMLButtonElement>('[aria-label="Stop"]'))expect(control.disabled).toBe(true);
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Send"]')?.disabled??true).toBe(true);
  expect(stopConversationReply).not.toHaveBeenCalled();
  await act(async()=>read({...replyState,phase:'pending',requestId:null}));
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Stop"]')!.disabled).toBe(true);
  replyState={...replyState,phase:'pending',requestId:replyId};await tick(1000);
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Stop"]')!.disabled).toBe(false);
  vi.mocked(stopConversationReply).mockResolvedValue({...replyState,phase:'stopped'});await click('Stop');
  expect(stopConversationReply).toHaveBeenCalledExactlyOnceWith(scope.profileId,id,replyId,expect.any(AbortSignal));
});

it('admits the optimistic message and stable wait cue before a delayed save acknowledgement without taking a reader away',async()=>{
  stored.generationEnabled=true;vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  await mount();const scroll=host.querySelector<HTMLElement>('.chat-scroll')!;
  let height=1000;Object.defineProperties(scroll,{scrollHeight:{configurable:true,get:()=>height+(host.querySelector('.chat-sending')?120:0)},clientHeight:{configurable:true,value:400}});
  scroll.scrollTop=600;await act(async()=>scroll.dispatchEvent(new Event('scroll',{bubbles:true})));
  const original=vi.mocked(saveConversationMessage).getMockImplementation()!;let acknowledge!:()=>void;
  vi.mocked(saveConversationMessage).mockImplementation(async(...args)=>{await new Promise<void>(resolve=>{acknowledge=resolve;});return original(...args);});
  await type('Immediate visible acknowledgement');await click('Send');
  expect(saveConversationMessage).toHaveBeenCalledTimes(1);expect(stored.messages).toHaveLength(0);
  expect(host.querySelector('.chat-sending')?.textContent).toContain('Immediate visible acknowledgement');expect(host.querySelector('.chat-waiting')?.getAttribute('data-phase')).toBe('sending');
  expect(scroll.scrollTop).toBe(1120);expect(host.querySelector('textarea')!.disabled).toBe(true);
  // A reader who scrolls up during the acknowledgement gap keeps that position.
  scroll.scrollTop=80;await act(async()=>scroll.dispatchEvent(new Event('scroll',{bubbles:true})));height=1300;
  await act(async()=>acknowledge());expect(scroll.scrollTop).toBe(80);expect(host.querySelector('.chat-waiting')?.getAttribute('data-phase')).toBe('waiting');
  expect(host.querySelector('textarea')!.disabled).toBe(false);
});

/* ═══ A CONVENTIONAL CHAT (founder, 2026-11-30: "Horrible and unconventional
   chatting experience") ═══ An empty chat is the creature in the middle.
   REPLACED 2026-12-26 ("Every single text and design component must earn
   its place"): no bubble over it and no second, smaller creature over the
   transcript. The field asks the question; once something is sent the
   creature is gone and the page is the conversation. */
/* 2026-12-29: and it stays, small, as it does in a chat opened from home (2026-12-30: by where the answer will be). */
it('stands the creature in the middle of an empty chat, the field asking, and small at its head once something is sent',async()=>{
  await act(async()=>root.render(<ConversationPanel key="empty" scope={scope} id={null} locale="en-US" onChoose={choose} onClose={vi.fn()}/>));await tick(0);
  expect(host.querySelector('.chat-creature[data-empty] .waka-companion, .chat-creature[data-empty] > *'),'the empty chat has no creature').toBeTruthy();
  expect(host.querySelector('.chat-creature-says'),'a bubble stands over the creature').toBeNull();
  /* ONE PLACEHOLDER FOR THE ONE BAR (founder ruling, 2026-12-27, replacing
     2026-12-26's "the field asks"): the empty chat's field read "What's on
     your mind?" and every other chat's read "Write here", two wordings for
     one bar. It is "Write here" in every state now. */
  expect(host.querySelector('footer.chat-composer .chat-bar > .chat-pill textarea')?.getAttribute('placeholder'),'the bar has a second placeholder').toBe('Write here');
  await type('Something');await click('Send');await tick(0);
  expect(host.querySelector('.chat-creature'),'the creature stayed in the middle after a send').toBeNull();
  expect(host.querySelectorAll('.chat-messages > .chat-waka:not([hidden]) .waka-companion'),'WAKA was gone once something was sent').toHaveLength(1);
  expect(host.querySelector('footer.chat-composer .chat-bar > .chat-pill textarea')?.getAttribute('placeholder')).toBe('Write here');
  expect(host.querySelector('.chat-creature-says'),'the bubble stayed over the transcript').toBeNull();
});

/* On a phone the words keep their room: voice and send share one place,
   and one plus takes photos and files. */
it('puts the mic in the send arrow\'s place on a phone until there are words, and one plus for photos and files',async()=>{
  class StubRecognition{start():void{}stop():void{}abort():void{}}
  (window as unknown as {SpeechRecognition?:unknown}).SpeechRecognition=StubRecognition;
  const wide=window.matchMedia;
  Object.defineProperty(window,'matchMedia',{configurable:true,value:(query:string)=>({matches:query.includes('max-width'),media:query,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){},onchange:null,dispatchEvent:()=>false})});
  try{
    await act(async()=>root.render(<ConversationPanel key="phone" scope={scope} id={null} locale="en-US" onChoose={choose} onClose={vi.fn()}/>));await tick(0);
    const pill=()=>host.querySelector('.chat-pill')!;
    expect(pill().querySelector('.chat-dictate'),'no mic while there is nothing to send').toBeTruthy();
    expect(pill().querySelector('.chat-send'),'an arrow with nothing to send').toBeNull();
    await type('Words');
    expect(pill().querySelector('.chat-send')?.getAttribute('aria-label')).toBe('Send');
    expect(pill().querySelector('.chat-dictate'),'the mic stayed beside the arrow').toBeNull();
    /* One press for photos, the camera and files: a phone's own chooser has them. */
    const attach=[...pill().querySelectorAll<HTMLButtonElement>('.waka-note-bar-tools button')];
    expect(attach.map(node=>node.getAttribute('aria-label'))).toEqual(['Add a photo or file']);
    const input=pill().querySelector<HTMLInputElement>('input[type="file"]')!,opened=vi.spyOn(input,'click').mockImplementation(()=>undefined);
    await act(async()=>attach[0]!.click());
    expect(opened).toHaveBeenCalledOnce();
    expect(input.accept).toContain('image/jpeg');expect(input.accept).toContain('application/pdf');
  }finally{
    Object.defineProperty(window,'matchMedia',{configurable:true,value:wide});
    delete (window as unknown as {SpeechRecognition?:unknown}).SpeechRecognition;
  }
});

it('shows a visible writing cue beside the three lights that progresses from thinking to writing to still writing',async()=>{
  stored.generationEnabled=true;vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  replyState={...replyState,phase:'pending',revision:1,requestId:replyId,messageId:'msg-write-1'};
  await mount();
  await type('What stands out here?');await click('Send');
  expect(host.querySelector('.chat-waiting')?.getAttribute('data-stage')).toBe('thinking');
  expect(host.querySelector('.chat-writing-label')?.textContent).toBe('WAKA is thinking');
  // Switching to server phase `running` immediately shows "WAKA is writing".
  replyState={...replyState,phase:'running',revision:1,requestId:replyId,messageId:'msg-write-1'};
  await tick(1000);
  expect(host.querySelector('.chat-waiting')?.getAttribute('data-stage')).toBe('writing');
  expect(host.querySelector('.chat-writing-label')?.textContent).toBe('WAKA is writing');
  // After the long-wait threshold it softens to "WAKA is still writing".
  await tick(7500);
  expect(host.querySelector('.chat-waiting')?.getAttribute('data-stage')).toBe('still_writing');
  expect(host.querySelector('.chat-writing-label')?.textContent).toBe('WAKA is still writing');
  // Once the reply arrives, the waiting indicator clears completely.
  stored.messages.push({id:'reply-write-1',position:2,role:'assistant',content:'One clear thread keeps coming back.',createdAt:'2026-08-22T01:00:05.000Z',followUpQuestion:null,memoryChanged:false,replyRequestId:replyId,citations:[]});
  stored.revision=2;replyState={...replyState,phase:'ready',revision:2,requestId:replyId};
  await tick(2000);
  expect(host.querySelector('.chat-waiting')).toBeNull();
  expect(host.querySelector('.chat-writing-label')).toBeNull();
});

it('a message over the limit is whole in the field, says so, and is not sent until it is shorter',async()=>{
  await mount();const long='가'.repeat(4_001);await type(long);
  expect(host.querySelector('textarea')!.value).toHaveLength(4_001);expect(host.querySelector('textarea')!.maxLength).toBe(-1);
  expect(host.textContent).toContain('Too long for one message. Send it in parts.');
  await click('Send');expect(saveConversationMessage).not.toHaveBeenCalled();
  await type(long.slice(1));expect(host.textContent).not.toContain('Too long for one message.');
  await click('Send');expect(saveConversationMessage).toHaveBeenCalledOnce();
});

it('opens an earlier search match in one owned read, overriding remembered scroll but not sending',async()=>{
 const full=Array.from({length:80},(_,i)=>({id:'message-'+(i+1),position:i+1,conversationId:id,profileId:scope.profileId,role:'user' as const,content:i===6?'Search matched this earlier thought.':'Conversation turn '+(i+1),createdAt:stored.createdAt}));
 stored={...stored,revision:80,messages:full.slice(3),messageWindowStart:4};
 const arrival=vi.fn();
 await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" matchPosition={7} onMatchArrival={arrival} onChoose={choose}/>));
 expect(fetchConversation).toHaveBeenCalledWith(scope.profileId,id,expect.any(AbortSignal),4);
 const found=host.querySelector<HTMLElement>('[data-message-position="7"]')!;
 expect(found.textContent).toContain('Search matched this earlier thought.');
 expect(document.activeElement).toBe(found);expect(arrival).toHaveBeenCalledTimes(1);
 expect(saveConversationMessage).not.toHaveBeenCalled();expect(createConversation).not.toHaveBeenCalled();
});
it('shows the actual first searched words even when chat normally collapses the saved origin',async()=>{
 const content='Saved words, with additional conversation context.';
 stored={...stored,revision:1,initialInspiration:{id:'saved',text:'Saved words',called:'Title'},messages:[{id:'first',position:1,conversationId:id,profileId:scope.profileId,role:'user',content,createdAt:stored.createdAt}]};
 await act(async()=>root.render(<ConversationPanel scope={scope} id={id} locale="en-US" matchPosition={1} onChoose={choose}/>));
 expect(host.querySelector('[data-message-position="1"]')?.textContent).toContain(content);
 expect(host.querySelector('.chat-topic')).toBeNull();
});
