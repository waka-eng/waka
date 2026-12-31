// @vitest-environment jsdom
/** A CHAT FROM A HOME LINE (founder, 2026-12-28: "이거 누르면 대화 이어가는줄
 * 알았는데 아니라 좀 놀랐도 / 체팅 경험 너무 느리고 / its not like ur
 * initiating the convo so idk what to do"; "이걸로 대화하기는 너무 내가
 * 추구하는거랑 왜 다른지 너도 알지?").
 *
 * RULINGS REPLACED HERE, 2026-12-28: a line home makes up offers no chat at
 * all (2026-12-27 opened it on a save); a line opens on itself and WAKA asks
 * nothing over it (2026-12-26, one sharp question); the quoted-save starters
 * of 2026-12-27 are gone, and what the person might ask next stands instead.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations` is replaced so
 * the real chat panel can be driven without a server. `prepareConversationOpening`
 * is not a canned answer here: it is `server()`, which answers as the real
 * route does (it opens only on a stored line or save whose words still
 * match, on a catalogue prompt, and refuses every other sentence with 409),
 * so a line kind that sends something the server cannot open lands on the
 * gone state in this file exactly as it did for the founder. Every reply
 * word is synthetic; no model is reached. `components/Companion` is the shipped one with
 * its `look` noted as it is drawn (jsdom paints no eyes). The stylesheet and Home's source
 * are read from disk, unmocked.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA. */
import { underWaka } from './helpers/under-waka';
import {act} from 'react';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {ConversationPanel} from '../src/components/ConversationPanel';
import {createConversation,fetchConversation,fetchConversationReply,listConversations,openConversationWithQuestion,prepareConversationOpening,saveConversationMessage,type ApiConversation,type ConversationReplyState} from '../src/lib/api/conversations';
import {ApiError} from '../src/lib/api/http';
import {chatOnSubject,forgetChat,forgetChatSubjects,noteChatOn} from '../src/lib/chat-subjects';
import {LinePage} from '../src/components/LinePage';
import type {OpeningSelection} from '../src/lib/conversation-opening';
import {askAhead,forgetAhead} from '../src/lib/opening-ahead';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';
vi.mock('../src/lib/api/conversations',async original=>({...await original<typeof import('../src/lib/api/conversations')>(),createConversation:vi.fn(),fetchConversation:vi.fn(),fetchConversationReply:vi.fn(),requestConversationReply:vi.fn(),stopConversationReply:vi.fn(),listConversations:vi.fn(),saveConversationMessage:vi.fn(),prepareConversationOpening:vi.fn(),openConversationWithQuestion:vi.fn()}));

const looked=vi.hoisted(()=>({now:undefined as {x:number;y:number}|null|undefined}));
vi.mock('../src/components/Companion',async original=>{const real=await original<typeof import('../src/components/Companion')>();
  return {...real,Companion:(props:Parameters<typeof real.Companion>[0])=>{if('look' in props)looked.now=props.look;return real.Companion(props);}};});

const here=dirname(fileURLToPath(import.meta.url));
const css=readFileSync(resolve(here,'../src/styles/chat.css'),'utf8'),home=readFileSync(resolve(here,'../src/pages/Home.tsx'),'utf8'),panelSource=readFileSync(resolve(here,'../src/components/ConversationPanel.tsx'),'utf8');
const scope={accountId:'owner',profileId:'profile'},chatId='11111111-1111-4111-8111-111111111111',ENTRY='33333333-3333-4333-8333-333333333333';
const DAY=86_400_000,NOW=Date.parse('2026-12-27T12:00:00Z');
const LINE='You keep circling the gap between finishing and releasing.',QUESTION='You saved “Ship before it feels ready”: is that this month?';
/* The person's saves as home holds them, and as the server stores them. */
const SAVES=[
  {id:'44444444-4444-4444-8444-444444444441',preview:'Ship before it feels ready.',text:'Ship before it feels ready.\nSecond line.',capturedMs:NOW-2*3_600_000},
  {id:'44444444-4444-4444-8444-444444444442',preview:'A week spent polishing one page.',text:'A week spent polishing one page.',capturedMs:NOW-6*DAY},
  {id:'44444444-4444-4444-8444-444444444443',preview:'The bakery lights its oven at three.',text:'The bakery lights its oven at three.',capturedMs:NOW-9*DAY},
];
const refused=()=>new ApiError({status:409,code:'conversation_opening_unavailable',message:'This opening changed or is no longer available.'});
/** The route's own rule (`prepareConversationOpening` on the server). */
function server(selection:OpeningSelection,stored=SAVES){
  const from=selection.source;
  if(from?.kind==='top_of_mind_entry'){if(from.id!==ENTRY||selection.text!==LINE)throw refused();
    return {binding:{version:1 as const,locale:selection.locale,hash:'a'.repeat(64),kind:'source' as const,source:{kind:'top_of_mind_entry' as const,id:ENTRY,hash:'h'},why:true,supports:[]},available:true,provenance:'application' as const,ask:LINE,sources:stored.slice(0,2).map(save=>({id:save.id,preview:save.preview}))};}
  if(from?.kind==='inspiration'){const save=stored.find(row=>row.id===from.id);if(!save||save.text.trim()!==selection.text)throw refused();
    return {binding:{version:1 as const,locale:selection.locale,hash:'b'.repeat(64),kind:'source' as const,source:{kind:'inspiration' as const,id:save.id,hash:'h'},why:false,supports:[]},available:true,provenance:'application' as const,quote:save.text,wordless:false,sources:[]};}
  /* A bare sentence opens only when it is one of the catalogue's prompts. None of home's said lines is. */
  throw refused();
}
let root:Root,host:HTMLDivElement,stored:ApiConversation,replyState:ConversationReplyState;
const choose=vi.fn(),openSave=vi.fn(),another=vi.fn();
beforeEach(()=>{vi.resetAllMocks();forgetAhead();forgetChatSubjects();vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});localStorage.clear();sessionStorage.clear();(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  stored={id:chatId,profileId:scope.profileId,revision:0,createdAt:'2026-12-27T00:00:00Z',updatedAt:'2026-12-27T00:00:00Z',messages:[],generationEnabled:true} as ApiConversation;
  replyState={profileId:scope.profileId,conversationId:chatId,messageId:null,requestId:'22222222-2222-4222-8222-222222222222',phase:'pending',revision:0,failureCode:null,retryAfter:null,runAfter:null,canRetry:false,generationEnabled:true};
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  vi.mocked(prepareConversationOpening).mockImplementation(async(_profile,selection)=>server(selection as OpeningSelection) as never);
  vi.mocked(openConversationWithQuestion).mockImplementation(async(_profile,_id,input)=>{stored={...stored,opening:{...server(selectionOf.current!),binding:(input as {opening:never}).opening}} as ApiConversation;return structuredClone(stored);});
  vi.mocked(fetchConversation).mockImplementation(async()=>structuredClone(stored));
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone(replyState));
  host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.useRealTimers();});
const selectionOf:{current:OpeningSelection|null}={current:null};
const tick=(ms=0)=>act(async()=>vi.advanceTimersByTimeAsync(ms));
/** The chat as home opens it: a new chat with what the press chose. */
async function open(selection:OpeningSelection|undefined,extra:{ask?:string;quote?:string;sources?:Array<{id:string;preview:string}>;asks?:string[];say?:string}={},locale:'en-US'|'ko-KR'='en-US'){
  selectionOf.current=selection??null;
  await act(async()=>root.render(<ConversationPanel scope={scope} id={null} locale={locale} onChoose={choose} onOpenSave={openSave} onClose={vi.fn()} onAnother={another}
    opener={selection?{selection,turn:true,...extra}:undefined}/>));
  await tick(0);await tick(0);await tick(0);
}
const asked=()=>[...host.querySelectorAll('.chat-asks .chat-ask')].map(row=>row.textContent);
const type=async(words:string)=>act(async()=>{const area=host.querySelector('textarea')!;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,words);area.dispatchEvent(new Event('input',{bubbles:true}));});
const rule=(selector:string)=>{const at=css.indexOf(selector+' {');expect(at,`no rule for ${selector}`).toBeGreaterThan(-1);return css.slice(at,css.indexOf('}',at));};

const lineSelection={locale:'en-US' as const,text:LINE,source:{kind:'top_of_mind_entry' as const,id:ENTRY,why:true}};
const ASKS=['What would releasing it unfinished cost?','What do I call finished?'];

describe('a chat act stands only under a thought, in the words of its next move (founder, 2026-12-28)',()=>{
  /* 2026-12-28, later: the question is on the line's own page (`LinePage`), and the bubble has one row that opens it. */
  const draw=async(label?:string)=>{const press=vi.fn();
    await act(async()=>root.render(<LinePage locale="en-US" onOpen={()=>undefined} onBack={()=>undefined} content={{id:ENTRY,line:LINE,saves:[],ask:label?{label,run:press}:undefined}}/>));
    return {press,acts:[...host.querySelectorAll<HTMLButtonElement>('[data-invites="chat"]')]};};
  it('a line with no next question and no chat draws no chat act',async()=>{expect((await draw()).acts).toEqual([]);});
  it('a line with one draws that question as the act',async()=>{
    const {acts,press}=await draw(ASKS[0]);
    expect(acts.map(row=>row.textContent)).toEqual([ASKS[0]]);await act(async()=>acts[0]!.click());expect(press).toHaveBeenCalledTimes(1);
  });
  it('no bubble says the bare "Chat about this", and none says a stock invitation or a guess no save said',()=>{
    const bubbles=['../src/components/ReadingBubbleText.tsx','../src/components/LinePage.tsx','../src/components/PrinciplesGround.tsx'].map(file=>readFileSync(resolve(here,file),'utf8'));
    for(const source of bubbles)expect(source).not.toContain("'worldTalkAboutThis'");
    expect(home).not.toContain('worldTalkAboutThis');expect(en).not.toHaveProperty('worldTalkAboutThis');
    /* NOR ONE QUESTION UNDER EVERY THOUGHT (founder, 2026-12-28: "이게 안 맞을때도
       있어요? 도 엄청 이상하고"): asked of any line at all, it belonged to none. */
    for(const source of [home,panelSource])expect(source).not.toContain('worldTestPrinciple');
    expect(en).not.toHaveProperty('worldTestPrinciple');expect(ko).not.toHaveProperty('worldTestPrinciple');
    const simulation=readFileSync(resolve(here,'../src/canvas/simulation.ts'),'utf8');
    for(const key of ['worldCompanionChatPrompt','worldCompanionPrinciplesPrompt','worldSayFrontier1','worldSayFrontier2','worldSayWarm1','worldSayWarm2']){
      expect(en,key).not.toHaveProperty(key);expect(ko,key).not.toHaveProperty(key);expect(home).not.toContain(key);expect(simulation).not.toContain(key);}
  });
  /* 'after a save, "Saved" alone offers no chat', and what does stand there, are pressed in
     `kept-bubble.test.tsx` (2026-12-28; it read the source here). */
});

describe('the chat already begun on a line is the one a press goes back to',()=>{
  it('a chat begun here wins over what was read, a deleted one is not gone back to, and another profile’s is never named',()=>{
    expect(chatOnSubject('p',LINE)).toBeNull();expect(chatOnSubject('p',LINE,'read')).toBe('read');
    noteChatOn('p',LINE,'begun');expect(chatOnSubject('p',LINE,'read')).toBe('begun');expect(chatOnSubject('q',LINE)).toBeNull();
    forgetChat('begun');expect(chatOnSubject('p',LINE)).toBeNull();
  });
  /* That home goes back to it, from the line's row and from its page, is pressed in
     `home-line-held.test.tsx` (2026-12-28; it read the source here). */
});

describe('the gone state, when it honestly happens',()=>{
  const goneSave={locale:'ko-KR' as const,text:'지운 메모',source:{kind:'inspiration' as const,id:'55555555-5555-4555-8555-555555555555'}};
  it('is the creature with one sentence in its bubble and the way on under it; what was typed stays',async()=>{
    await open(goneSave,{quote:'지운 메모'},'ko-KR');
    const gone=host.querySelector('.chat-creature[data-gone] .chat-creature-says.chat-gone')!;
    expect(gone,'the gone state is not the creature’s to say').toBeTruthy();
    expect(gone.querySelector('.chat-gone-line')?.textContent).toBe('그 내용은 바뀌었거나 지워졌어요.');
    const acts=underWaka(host);
    expect(acts.map(act=>act.textContent)).toEqual(['그냥 대화하기']);
    expect(host.querySelectorAll('.chat-reply-status:not(.sr-only)').length,'the grey line is still there as well').toBe(0);
    await type('적어 둔 말');
    await act(async()=>acts[0]!.click());await tick(0);
    expect(host.querySelector('.chat-gone'),'the way on left the apology standing').toBeNull();
    expect(host.querySelector('textarea')!.value,'the typed words were lost').toBe('적어 둔 말');
    expect(host.querySelector('.chat-creature[data-empty]'),'the new chat has no creature').toBeTruthy();
  });
  it('reads naturally in both languages: one short sentence, no stiff endings',()=>{
    for(const key of ['worldConversationOpeningUnavailable','worldConversationOpeningReadFailed','worldConversationOpenerFailed'] as const){
      expect(ko[key]).not.toMatch(/니다|당신|노트|메모리|불가|실패/);expect(en[key]).not.toMatch(/Could not|Failed to|Unable|notes/i);}
    expect(ko.worldConversationOpeningUnavailable.match(/[.?!]/g)!.length).toBe(1);
  });
});

describe('the chat a line opens',()=>{
  const saveSelection={locale:'en-US' as const,text:SAVES[1]!.text,source:{kind:'inspiration' as const,id:SAVES[1]!.id}};
  it('shows the line alone and the next questions at once, with no save cards under it and nothing waited for',async()=>{
    vi.mocked(prepareConversationOpening).mockReturnValue(new Promise(()=>undefined));
    await open(lineSelection,{ask:LINE,sources:[{id:SAVES[0]!.id,preview:'the span home quoted'},{id:SAVES[1]!.id,preview:SAVES[1]!.preview}],asks:ASKS});
    expect(host.querySelector('.chat-lead-line')?.textContent,'the page waited for the server before showing what it is about').toBe(LINE);
    /* REPLACES home's tiles here (2026-12-27): three cut-off cards nobody asked for (founder, 2026-12-28: "im confused"). */
    expect(host.querySelector('.chat-lead .waka-ground-save')).toBeNull();
    expect(host.querySelector('.chat-lead .chat-save-card'),'the chat’s second kind of card is back under the line').toBeNull();
    expect(asked(),'the questions waited').toEqual(ASKS);
    expect(host.querySelector('.chat-waiting'),'a chat whose words are already there shows the lights').toBeNull();
    /* 2026-12-28: "이것보단 그냥 … 상대방한테 온 텍스트로": a turn from WAKA's side, with no bubble over a creature. */
    expect(host.querySelector('.chat-creature')).toBeNull();
    expect(host.querySelector('.chat-lead[data-role="assistant"] .chat-lead-line'),'the line is not WAKA’s to say').not.toBeNull();
  });
  it('a line asks no model for an opening: one read of its binding, and no chat made before the person speaks',async()=>{
    askAhead(scope.profileId,lineSelection);await tick(0);await open(lineSelection,{ask:LINE,asks:ASKS});await tick(9000);
    expect(prepareConversationOpening).toHaveBeenCalledTimes(1);expect(openConversationWithQuestion).not.toHaveBeenCalled();
    expect(createConversation).not.toHaveBeenCalled();expect(host.querySelector('.chat-notice')).toBeNull();
    expect(host.querySelector('textarea')!.disabled).toBe(false);
  });
  it('a pressed question is said at once, sent once as the person’s words, bound to the line, and remembered as the line’s chat',async()=>{
    let answer!:()=>void;vi.mocked(prepareConversationOpening).mockImplementation(()=>new Promise(done=>{answer=()=>done(server(lineSelection) as never);}));
    vi.mocked(createConversation).mockImplementation(async(_profile,id,_a,_b,first)=>{stored={...stored,id,revision:1,messages:[{id:(first as {id:string}).id,position:1,role:'user',content:(first as {content:string}).content,createdAt:'2026-12-27T00:00:00Z'}]} as unknown as ApiConversation;return structuredClone(stored);});
    await open(lineSelection,{ask:LINE,asks:ASKS});
    await act(async()=>host.querySelectorAll<HTMLButtonElement>('.chat-ask')[1]!.click());
    expect(host.querySelector('.chat-message[data-role="user"]')?.textContent,'the press waited for the server').toContain(ASKS[1]);
    expect(asked()).toEqual([]);expect(createConversation).not.toHaveBeenCalled();
    await act(async()=>answer());await tick(0);await tick(0);
    expect(createConversation).toHaveBeenCalledTimes(1);
    const sent=vi.mocked(createConversation).mock.calls[0]!;
    expect(sent[4]).toMatchObject({content:ASKS[1]});expect(JSON.stringify(sent)).toContain(ENTRY);
    expect(choose).toHaveBeenCalledWith(stored.id);expect(chatOnSubject(scope.profileId,LINE)).toBe(stored.id);
  });
  /* 2026-12-29: which way WAKA faces is what it is attending to. */
  it('WAKA turns to what was just said while it thinks about it, never while the person is still writing',async()=>{
    vi.mocked(createConversation).mockImplementation(()=>new Promise(()=>undefined));
    await open(lineSelection,{ask:LINE,asks:ASKS});expect(looked.now).toBeNull();
    await type('half a th');expect(looked.now,'it looks at words it does not have').toBeNull();
    await type('');await act(async()=>host.querySelectorAll<HTMLButtonElement>('.chat-ask')[1]!.click());await tick(0);
    /* REPLACES "a row down" (2026-12-29): WAKA has come over, so what they said is a row up from it. */
    expect(looked.now!.x).toBeGreaterThan(0);expect(looked.now!.y).toBeLessThan(0);
  });
  it('and faces them again when it answers',async()=>{
    const said={id:'m1',profileId:scope.profileId,conversationId:chatId,position:1,role:'user',content:'Which one?',createdAt:'2026-12-28T00:00:00Z'};
    stored={...stored,revision:1,opening:server(lineSelection),messages:[said]} as unknown as ApiConversation;replyState={...replyState,messageId:'m1',revision:1};
    const show=async()=>{await act(async()=>root.render(<ConversationPanel scope={scope} id={chatId} locale="en-US" initialConversation={stored} onChoose={choose} onOpenSave={openSave}/>));await tick(0);await tick(0);};
    await show();expect(looked.now,'it does not attend to what waits for an answer').not.toBeNull();
    stored={...stored,revision:2,messages:[said,{...said,id:'m2',position:2,role:'assistant',content:'The smaller one.',citations:[]}]} as unknown as ApiConversation;replyState={...replyState,phase:'ready',revision:2};
    await tick(5000);await tick(5000);
    expect(host.textContent).toContain('The smaller one.');expect(looked.now).toBeNull();
  });
  /* A principle is a line too (2026-12-28): its chat opens on its sentence, and the question pressed on its page is already said. */
  it('a principle opens as a line does: its sentence is WAKA’s, the question is sent once, bound to it, and that chat is the one to go on with',async()=>{
    const selection={locale:'en-US' as const,text:'Show the rough version first.',source:{kind:'principle' as const,id:ENTRY}};
    const view={binding:{version:1 as const,locale:'en-US' as const,hash:'c'.repeat(64),kind:'source' as const,source:{kind:'principle' as const,id:ENTRY,hash:'h'},why:false,supports:[]},available:true,provenance:'application' as const,ask:selection.text,sources:[]};
    vi.mocked(prepareConversationOpening).mockResolvedValue(view as never);
    vi.mocked(createConversation).mockImplementation(async(_profile,id,_a,_b,first)=>{const said=first as {id:string;content:string};stored={...stored,id,revision:2,opening:view,messages:[
      {id:said.id,position:1,role:'user',content:said.content,createdAt:'2026-12-28T00:00:00Z'},
      {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',position:2,role:'assistant',content:'Dana, tonight.',createdAt:'2026-12-28T00:00:00Z',citations:[],nextAsks:[]}]} as unknown as ApiConversation;return structuredClone(stored);});
    askAhead(scope.profileId,selection);await tick(0);
    await open(selection,{ask:selection.text,asks:ASKS,say:ASKS[0]});await tick(0);await tick(0);
    expect(host.querySelector('.chat-lead .chat-lead-line')?.textContent).toBe(selection.text);
    expect(host.textContent!.split(selection.text),'the principle was said twice').toHaveLength(2);
    expect(prepareConversationOpening).toHaveBeenCalledTimes(1);expect(openConversationWithQuestion,'a model was asked for a question to the person').not.toHaveBeenCalled();
    expect(createConversation).toHaveBeenCalledTimes(1);expect(vi.mocked(createConversation).mock.calls[0]![4]).toMatchObject({content:ASKS[0]});
    expect([...host.querySelectorAll('.chat-message[data-role="assistant"]')].at(-1)?.textContent).toContain('Dana, tonight.');
    expect(chatOnSubject(scope.profileId,ENTRY)).toBe(stored.id);
  });
  /* THE PRESS WAITS FOR NOTHING IT DID NOT NEED (2026-12-28, "답변 속도도 너무너무너무 느리고"). */
  it('sends a pressed question while the list of chats is still being asked for, and lets the server say whether replies are on',async()=>{
    vi.mocked(listConversations).mockImplementation(()=>new Promise(()=>undefined));
    vi.mocked(prepareConversationOpening).mockResolvedValue(server(lineSelection) as never);
    vi.mocked(createConversation).mockImplementation(async(_profile,id)=>{stored={...stored,id,revision:1};return structuredClone(stored);});
    await open(lineSelection,{ask:LINE,asks:ASKS,say:ASKS[0]});await tick(0);
    expect(createConversation).toHaveBeenCalledTimes(1);expect(vi.mocked(createConversation).mock.calls[0]![4]).toMatchObject({content:ASKS[0],requestReply:true});
  });
  it('binds a line once, while its page is read, and again when its words changed; more of it asks only for WAKA to go on',async()=>{
    vi.mocked(prepareConversationOpening).mockResolvedValue(server(lineSelection) as never);
    askAhead(scope.profileId,lineSelection);await tick(40_000);askAhead(scope.profileId,lineSelection);
    expect(prepareConversationOpening).toHaveBeenCalledTimes(1);expect(openConversationWithQuestion).not.toHaveBeenCalled();
    selectionOf.current=lineSelection;askAhead(scope.profileId,lineSelection,true);await tick(0);
    expect(prepareConversationOpening,'bound twice').toHaveBeenCalledTimes(1);expect(openConversationWithQuestion,'WAKA did not go on').toHaveBeenCalledTimes(1);
    askAhead(scope.profileId,{...lineSelection,text:'The line as it was put right.'});
    expect(prepareConversationOpening,'the words it had before stood in').toHaveBeenCalledTimes(2);
  });
  it('an answer that was ready comes back with the press and is on screen with nothing waited for',async()=>{
    vi.mocked(prepareConversationOpening).mockResolvedValue(server(lineSelection) as never);
    vi.mocked(createConversation).mockImplementation(async(_profile,id,_a,_b,first)=>{const said=first as {id:string;content:string};stored={...stored,id,revision:2,messages:[
      {id:said.id,position:1,role:'user',content:said.content,createdAt:'2026-12-28T00:00:00Z'},
      {id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',position:2,role:'assistant',content:'Dana, tonight.',createdAt:'2026-12-28T00:00:00Z',citations:[],nextAsks:[ASKS[0]]}]} as unknown as ApiConversation;return structuredClone(stored);});
    await open(lineSelection,{ask:LINE,asks:ASKS});
    await act(async()=>host.querySelectorAll<HTMLButtonElement>('.chat-ask')[1]!.click());await tick(0);await tick(0);
    expect([...host.querySelectorAll('.chat-message[data-role="assistant"]')].at(-1)?.textContent).toContain('Dana, tonight.');
    expect(host.querySelector('.chat-waiting'),'the lights stand under an answer already said').toBeNull();
    expect(asked()).toEqual([ASKS[0]]);
  });
  it('the question pressed on home is already said when the page opens',async()=>{
    vi.mocked(prepareConversationOpening).mockReturnValue(new Promise(()=>undefined));
    await open(lineSelection,{ask:LINE,asks:ASKS,say:ASKS[0]});
    expect(host.querySelector('.chat-message[data-role="user"]')?.textContent).toContain(ASKS[0]);
    expect(host.querySelectorAll('.chat-waiting').length).toBe(1);expect(asked()).toEqual([]);
  });
  it('words that cannot be sent are in the field, never lost',async()=>{
    vi.mocked(prepareConversationOpening).mockRejectedValue(new ApiError({status:500,message:'no'}));
    await open(lineSelection,{ask:LINE,say:ASKS[0]});await tick(3000);
    expect(host.querySelector('textarea')!.value).toBe(ASKS[0]);
  });
  it('the questions leave once the person writes, and "Another thought" stands in WAKA’s bubble, whose line it changes',async()=>{
    await open(lineSelection,{ask:LINE,asks:ASKS});
    await act(async()=>host.querySelector<HTMLButtonElement>('.chat-lead-another')!.click());expect(another).toHaveBeenCalledTimes(1);
    await type('my own words');expect(asked()).toEqual([]);expect(host.querySelector('.chat-lead-another')).toBeNull();
  });
  it('one save with nothing said about it still opens with WAKA’s question',async()=>{
    await open(saveSelection,{quote:SAVES[1]!.text});
    expect(host.querySelector('.chat-gone')).toBeNull();expect(openConversationWithQuestion).toHaveBeenCalledTimes(1);expect(choose).toHaveBeenCalledWith(chatId);
  });
  it('uses the request made at the press: the page asks for neither the opening nor the chat a second time',async()=>{
    askAhead(scope.profileId,saveSelection);selectionOf.current=saveSelection;await tick(0);
    expect(prepareConversationOpening).toHaveBeenCalledTimes(1);expect(openConversationWithQuestion).toHaveBeenCalledTimes(1);
    await open(saveSelection,{quote:SAVES[1]!.text});
    expect(prepareConversationOpening,'the opening was read again').toHaveBeenCalledTimes(1);
    expect(openConversationWithQuestion,'a second chat was made').toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledWith(chatId);
  });
  it('says so in one line where the question would have stood when the question cannot be made, and the person can write',async()=>{
    vi.mocked(openConversationWithQuestion).mockRejectedValue(new ApiError({status:500,message:'no'}));
    await open(saveSelection,{quote:SAVES[1]!.text});
    const notice=host.querySelector('.chat-messages > .chat-notice');
    expect(notice?.textContent).toBe(en.worldConversationOpenerFailed);
    expect(host.querySelector('.chat-waiting'),'the lights go on after the trouble').toBeNull();
    expect(host.textContent,'it says a message is still here when none was sent').not.toContain('still here');
    expect(host.querySelector('textarea')!.disabled).toBe(false);
  });
  it('says nothing at all when there is simply nothing to ask from',async()=>{
    vi.mocked(openConversationWithQuestion).mockRejectedValue(new ApiError({status:409,code:'conversation_opener_unavailable',message:'nothing'}));
    await open(saveSelection,{quote:SAVES[1]!.text});
    expect(host.querySelector('.chat-notice')).toBeNull();expect(host.querySelector('.chat-waiting')).toBeNull();
    expect(host.querySelector('textarea')!.disabled).toBe(false);
  });
  it('is one column with the bar: the thread’s measure is the bar’s width, and the subject reads at reading size in full ink',()=>{
    expect(css).toMatch(/\.waka-over--talk\s*\{[^}]*--chat-measure:\s*var\(--bar-width\)/);
    const line=rule('.chat-page[data-paper] .chat-lead-line');
    /* 2026-12-30: at the size of the chat it is in, which on a laptop is a step smaller. */expect(line).toContain('font-size: var(--t-chat)');expect(line).toMatch(/color: var\(--ink\)/);
    expect(css,'the subject’s own card style is back').not.toContain('.chat-subject-saves');
  });
  it('has one placeholder for the one bar, in every state',()=>{
    expect(panelSource.match(/placeholder=\{say\('worldConversationWriteHere'\)\}/g)?.length).toBe(1);
    expect(panelSource).not.toMatch(/placeholder=\{say\(empty\?/);
  });
});

describe('a new chat opens on something WAKA brings',()=>{
  /* 2026-12-29 */
  it('can be put away wherever a line is unsaid, in both languages, with room for a thumb, and not once words are said',async()=>{
    const empty=vi.fn(),show=(locale:'en-US'|'ko-KR',say?:string)=>act(async()=>root.render(<ConversationPanel key={locale+say} scope={scope} id={null} locale={locale} onChoose={choose} onOpenSave={openSave} onClose={vi.fn()} onEmpty={empty} opener={{selection:lineSelection,turn:true,ask:LINE,asks:ASKS,say}}/>));
    for(const [locale,words] of [['en-US','Start empty'],['ko-KR','빈 대화로 시작']] as const){await show(locale);await tick(0);
      const press=host.querySelector<HTMLButtonElement>('[data-empties]')!;expect(press.textContent).toBe(words);await act(async()=>press.click());}
    expect(empty).toHaveBeenCalledTimes(2);expect(rule('.chat-page[data-paper] .chat-lead-another')).toContain('min-height: var(--sp-44)');
    vi.mocked(createConversation).mockImplementation(()=>new Promise(()=>undefined));await show('en-US',ASKS[0]);await tick(0);expect(host.querySelector('[data-empties]')).toBeNull();
  });
  it('home opens it on the first line with next questions and no chat, never on an agent’s wall, and on nothing when there is none',async()=>{
    expect(home).toMatch(/standingAsAgent \? \[\] : notes \?\? \[\]/);
    /* A line with its questions first, then one without, then a principle of theirs: never a silent page while WAKA has a thought (2026-12-28). */
    expect(home).toMatch(/Number\(Boolean\(b\.asks\?\.length\)\) - Number\(Boolean\(a\.asks\?\.length\)\)/);
    expect(home).toContain("chatOn({}, own.id)");
    expect(home).toMatch(/!passedOver\.current\.has\(row\.body\) && !chatOnEntryNow\(row\)/);
    expect(home).toMatch(/if \(next\) \{ chatOnEntry\(next, undefined, true\); return; \}/);
    /* Then the last talk, asked about, and only then the silent page (2026-12-29, `talk-goes-on`). */
    expect(home.indexOf('talk: lastTalk.id')).toBeGreaterThan(home.indexOf('chatOnEntry(next, undefined, true)'));expect(home).toContain('if (another) chatOn({ empty: true }); else openTalk(null); };');
    await open(undefined);expect(host.querySelector('.chat-creature[data-empty]')).toBeTruthy();expect(asked()).toEqual([]);expect(host.querySelector('.chat-lead-another')).toBeNull();
  });
  it('the questions stand on the person’s side in the bar’s column, big enough for a thumb',()=>{
    expect(rule('.chat-page[data-paper] .chat-asks')).toMatch(/align-items: flex-end[^}]*width: var\(--bar-width\)/);
    expect(rule('.chat-page[data-paper] .chat-ask')).toContain('min-height: var(--sp-44)');
    /* What can be said is an outline; what was saved is a filled card. */
    expect(rule('.chat-page[data-paper] .chat-ask')).toContain('background: transparent');
    for(const key of ['worldAsksLabel','worldAnotherThought','worldKeepTalking'] as const){expect(ko[key]).toBeTruthy();expect(en[key]).toBeTruthy();}
  });
});

it('names the way to past chats with its word, never with the bubble glyph that means "new chat" on that list',()=>{
  const door=panelSource.slice(panelSource.indexOf('className="chat-past"'),panelSource.indexOf('</button>',panelSource.indexOf('className="chat-past"')));
  expect(door).toContain("say('worldPastChats')}");
  expect(door,'the bubble glyph is back on the door to past chats').not.toContain('HomeActionIcon');
});
describe('until the person speaks, WAKA is saying the line (2026-12-28)',()=>{
  it('the creature says it in its bubble before the first word, and it takes the top after',()=>{
    expect(panelSource).toMatch(/const unsaid=!id&&!conversation&&!saying&&!sending/);
    expect(panelSource,'the line is a title or a bubble again, not a turn of WAKA’s').toMatch(/subjectText\?<article className="chat-message chat-lead" data-role="assistant"/);
  });
});

/* FOUNDER, 2026-12-28, of the screen after a pressed question: "그 이후 경험도 이상함". */
describe('the way on under a reply',()=>{
  const NEXT=['What did the smaller one change?','Could that be the plan next time?'];
  const reply=(over:object={})=>{const base={profileId:scope.profileId,conversationId:'c-next',createdAt:'2026-12-28T00:00:00Z'};
    return {...stored,id:'c-next',revision:2,opening:undefined,messages:[{...base,id:'m1',position:1,role:'user',content:'Which one?'},{...base,id:'m2',position:2,role:'assistant',content:'The smaller one.',citations:[],nextAsks:NEXT,...over}]} as unknown as ApiConversation;};
  const show=async(over?:object)=>{stored=reply(over);await act(async()=>root.render(<ConversationPanel scope={scope} id="c-next" locale="en-US" initialConversation={stored} onChoose={choose} onOpenSave={openSave}/>));await tick(0);await tick(0);};
  it('stands the reply’s own next questions over the bar, and they leave once the person writes',async()=>{
    await show();expect(asked()).toEqual(NEXT);
    /* 2026-12-30: they end the thread, so they never lie over the answer they follow. */
    expect(host.querySelector('.chat-scroll > .chat-asks:last-child')).not.toBeNull();
    await type('my own words');expect(asked()).toEqual([]);
  });
  /* 2026-12-31: in the days after danger a chat on an old save still held two questions out. */
  it('offers none while home is still: neither under what it was opened on, nor under an answer',async()=>{
    stored=reply();await act(async()=>root.render(<ConversationPanel scope={scope} id="c-next" locale="en-US" initialConversation={stored} onChoose={choose} onOpenSave={openSave} asksNothing/>));await tick(0);await tick(0);
    expect(host.textContent).toContain('The smaller one.');expect(asked()).toEqual([]);
    await act(async()=>root.render(<ConversationPanel key="new" scope={scope} id={null} locale="en-US" onChoose={choose} onOpenSave={openSave} onClose={vi.fn()} asksNothing opener={{selection:lineSelection,turn:true,ask:LINE,asks:ASKS}}/>));await tick(0);await tick(0);await tick(0);
    expect(host.textContent,'the thought stays').toContain(LINE);expect(asked()).toEqual([]);
    /* And in the same chat, still open: they are back when home is, and gone as soon as it is not. */
    const same=async(asksNothing:boolean)=>{await act(async()=>root.render(<ConversationPanel key="new" scope={scope} id={null} locale="en-US" onChoose={choose} onOpenSave={openSave} onClose={vi.fn()} asksNothing={asksNothing} opener={{selection:lineSelection,turn:true,ask:LINE,asks:ASKS}}/>));await tick(0);await tick(0);};
    await same(false);expect(asked()).toHaveLength(2);await same(true);expect(asked()).toEqual([]);
  });
  it('says a pressed one as the person’s next message, once',async()=>{
    vi.mocked(saveConversationMessage).mockImplementation(()=>new Promise(()=>undefined));
    await show();await act(async()=>host.querySelectorAll<HTMLButtonElement>('.chat-ask')[0]!.click());await tick(0);await tick(0);
    expect(saveConversationMessage).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(saveConversationMessage).mock.calls[0])).toContain(NEXT[0]);
    expect(asked()).toEqual([]);
  });
  it('draws nothing under a reply that brought none',async()=>{await show({nextAsks:[]});expect(asked()).toEqual([]);});
});
