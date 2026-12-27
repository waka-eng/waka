// @vitest-environment jsdom
/** "CHAT ABOUT THIS" FROM A HOME LINE (founder, 2026-12-27: "이 내용으로
 * 대화하기 눌렀을때 이건 좀 이상한데?"; "아직 연결되지 않은게 있다고 대화
 * 유도해놓고 이따구면 좀...ㅎ"; "이것도 항상 suggested convo starter 몇개
 * 추천해줘").
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/conversations` is replaced so
 * the real chat panel can be driven without a server. `prepareConversationOpening`
 * is not a canned answer here: it is `server()`, which answers as the real
 * route does (it opens only on a stored line or save whose words still
 * match, on a catalogue prompt, and refuses every other sentence with 409),
 * so a line kind that sends something the server cannot open lands on the
 * gone state in this file exactly as it did for the founder. Every reply
 * word is synthetic; no model is reached. The stylesheet and Home's source
 * are read from disk, unmocked. */
import {act} from 'react';
import {readFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {ConversationPanel} from '../src/components/ConversationPanel';
import {fetchConversation,fetchConversationReply,fetchConversationStarters,listConversations,openConversationWithQuestion,prepareConversationOpening,type ApiConversation,type ConversationReplyState,type ConversationStarter} from '../src/lib/api/conversations';
import {ApiError} from '../src/lib/api/http';
import {chatOfferFor,selectionForSave,type SaidLine} from '../src/lib/chat-offer';
import type {OpeningSelection} from '../src/lib/conversation-opening';
import {askAhead,forgetAhead} from '../src/lib/opening-ahead';
import en from '../src/lib/i18n/messages/en-US.json';
import ko from '../src/lib/i18n/messages/ko-KR.json';
vi.mock('../src/lib/api/conversations',async original=>({...await original<typeof import('../src/lib/api/conversations')>(),createConversation:vi.fn(),fetchConversation:vi.fn(),fetchConversationReply:vi.fn(),requestConversationReply:vi.fn(),stopConversationReply:vi.fn(),listConversations:vi.fn(),saveConversationMessage:vi.fn(),prepareConversationOpening:vi.fn(),openConversationWithQuestion:vi.fn(),fetchConversationStarters:vi.fn()}));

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
const CITED=new Set([SAVES[1]!.id]);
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
const choose=vi.fn(),openSave=vi.fn(),starter=vi.fn();
beforeEach(()=>{vi.resetAllMocks();forgetAhead();vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});localStorage.clear();sessionStorage.clear();(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
  stored={id:chatId,profileId:scope.profileId,revision:0,createdAt:'2026-12-27T00:00:00Z',updatedAt:'2026-12-27T00:00:00Z',messages:[],generationEnabled:true} as ApiConversation;
  replyState={profileId:scope.profileId,conversationId:chatId,messageId:null,requestId:'22222222-2222-4222-8222-222222222222',phase:'pending',revision:0,failureCode:null,retryAfter:null,runAfter:null,canRetry:false,generationEnabled:true};
  vi.mocked(listConversations).mockResolvedValue({profileId:scope.profileId,conversations:[],generationEnabled:true});
  vi.mocked(prepareConversationOpening).mockImplementation(async(_profile,selection)=>server(selection as OpeningSelection) as never);
  vi.mocked(openConversationWithQuestion).mockImplementation(async(_profile,_id,input)=>{stored={...stored,opening:{...server(selectionOf.current!),binding:(input as {opening:never}).opening}} as ApiConversation;return structuredClone(stored);});
  vi.mocked(fetchConversation).mockImplementation(async()=>structuredClone(stored));
  vi.mocked(fetchConversationReply).mockImplementation(async()=>structuredClone(replyState));
  vi.mocked(fetchConversationStarters).mockResolvedValue([]);
  host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.useRealTimers();});
const selectionOf:{current:OpeningSelection|null}={current:null};
const tick=(ms=0)=>act(async()=>vi.advanceTimersByTimeAsync(ms));
/** The chat as home opens it: a new chat with what the press chose. */
async function open(selection:OpeningSelection|undefined,extra:{ask?:string;quote?:string;sources?:Array<{id:string;preview:string}>}={},locale:'en-US'|'ko-KR'='en-US'){
  selectionOf.current=selection??null;
  await act(async()=>root.render(<ConversationPanel scope={scope} id={null} locale={locale} onChoose={choose} onOpenSave={openSave} onClose={vi.fn()} onStarter={starter}
    opener={selection?{selection,turn:true,...extra}:undefined}/>));
  await tick(0);await tick(0);await tick(0);
}
const type=async(words:string)=>act(async()=>{const area=host.querySelector('textarea')!;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,words);area.dispatchEvent(new Event('input',{bubbles:true}));});
const rule=(selector:string)=>{const at=css.indexOf(selector+' {');expect(at,`no rule for ${selector}`).toBeGreaterThan(-1);return css.slice(at,css.indexOf('}',at));};

/* ═══ EVERY KIND OF LINE HOME CAN SAY ═════════════════════════════════════
   For each: what the bubble's foot offers, and, when it offers a chat, the
   chat it opens, walked through the server's own rule. */
const KINDS:Array<{name:string;said:SaidLine;opensOn:string|'new chat'|'no offer';saves?:typeof SAVES}>=[
  {name:'the unconnected-save line (frontier), first wording',said:{from:'home',key:'worldSayFrontier1'},opensOn:SAVES[2]!.id},
  {name:'the unconnected-save line (frontier), second wording',said:{from:'home',key:'worldSayFrontier2'},opensOn:SAVES[2]!.id},
  {name:'the frontier line when every older save is already cited or too new',said:{from:'home',key:'worldSayFrontier1'},opensOn:'no offer',saves:SAVES.slice(0,2)},
  {name:'the "still on your mind" line, first wording',said:{from:'home',key:'worldSayWarm1'},opensOn:SAVES[0]!.id},
  {name:'the "still on your mind" line, second wording',said:{from:'home',key:'worldSayWarm2'},opensOn:SAVES[0]!.id},
  {name:'the day’s activity sentence ("You saved 2 today.")',said:{from:'activity'},opensOn:SAVES[0]!.id},
  {name:'the day’s activity sentence with nothing worded saved',said:{from:'activity'},opensOn:'no offer',saves:[]},
  {name:'the creature’s own offer to chat',said:{from:'offer'},opensOn:'new chat'},
  {name:'the young, quiet and empty lines',said:{from:'home',key:'worldSayQuiet1'},opensOn:'no offer'},
  {name:'a status or trouble ("Saved", "Link copied", a failure)',said:{from:'other'},opensOn:'no offer'},
];
describe('a line offers a chat only if the chat can open on it',()=>{
  for(const kind of KINDS)it(`${kind.name}: ${kind.opensOn==='no offer'?'offers no chat':kind.opensOn==='new chat'?'opens a new chat':'opens on one of the person’s own saves, and WAKA’s question is asked'}`,async()=>{
    const saves=kind.saves??SAVES,offer=chatOfferFor(kind.said,saves,{now:NOW,cited:CITED});
    if(kind.opensOn==='no offer'){expect(offer).toBeNull();return;}
    if(kind.opensOn==='new chat'){expect(offer).toEqual({kind:'open'});await open(undefined);
      expect(host.querySelector('.chat-gone'),'a plain new chat apologised').toBeNull();expect(prepareConversationOpening).not.toHaveBeenCalled();return;}
    expect(offer).toEqual({kind:'save',id:kind.opensOn});
    /* home reads the save whole at the press and sends its words as they stand */
    const save=SAVES.find(row=>row.id===kind.opensOn)!,selection=selectionForSave(save,'en-US')!;
    await open(selection,{quote:selection.text});
    expect(host.querySelector('.chat-gone'),'THE CHAT ARRIVED ON THE GONE STATE').toBeNull();
    expect(host.textContent,'the chat apologised').not.toContain(en.worldConversationOpeningUnavailable);
    expect(host.querySelector('.chat-shared')?.textContent,'the save is not shown as what the chat is about').toContain(save.preview);
    expect(openConversationWithQuestion,'WAKA’s question was not asked for').toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledWith(chatId);
  });
  it('the lead line opens on the line itself, over the saves home showed, and the question is asked',async()=>{
    await open({locale:'en-US',text:LINE,source:{kind:'top_of_mind_entry',id:ENTRY,why:true}},{ask:LINE,sources:SAVES.slice(0,2)});
    expect(host.querySelector('.chat-gone')).toBeNull();
    expect(host.querySelector('.chat-subject-line')?.textContent).toBe(LINE);
    expect(openConversationWithQuestion).toHaveBeenCalledTimes(1);
  });
  it('CONTROL: what home used to send (the said sentence itself) is refused by the server and lands on the gone state',async()=>{
    for(const sentence of [ko.worldSayFrontier1,'오늘 메모 2개를 저장했어요.','무슨 생각 중이에요?']){
      expect(()=>server({locale:'ko-KR',text:sentence}),sentence).toThrow();}
    await open({locale:'ko-KR',text:ko.worldSayFrontier1},{ask:ko.worldSayFrontier1},'ko-KR');
    for(let turn=0;turn<6&&!host.querySelector('.chat-gone');turn++){await act(async()=>{vi.useRealTimers();await new Promise(done=>setTimeout(done,30));vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});});await tick(0);}
    expect(host.querySelector('.chat-gone'),'the control no longer reproduces the founder’s screen, so the walk above proves nothing').not.toBeNull();
  });
  it('home’s bubble foot offers the chat through the rule, and never sends the said sentence as the subject',()=>{
    expect(home).toContain('chatOfferFor(saidLine');
    expect(home).toMatch(/lineOffer \? \(/);
    expect(home,'the foot that sent any said line to the chat is back').not.toMatch(/chatOn\(\s*charSay ===/);
    expect(home).not.toMatch(/ask: charSay, turn: true/);
    expect(home,'an agent’s wall offers a chat').toMatch(/standingAsAgent \? null : chatOfferFor/);
  });
});

describe('the gone state, when it honestly happens',()=>{
  const goneSave={locale:'ko-KR' as const,text:'지운 메모',source:{kind:'inspiration' as const,id:'55555555-5555-4555-8555-555555555555'}};
  it('is the creature with one sentence in its bubble and the way on at the bubble’s foot; what was typed stays',async()=>{
    await open(goneSave,{quote:'지운 메모'},'ko-KR');
    const gone=host.querySelector('.chat-creature[data-gone] .chat-creature-says.chat-gone')!;
    expect(gone,'the gone state is not the creature’s to say').toBeTruthy();
    expect(gone.querySelector('.chat-gone-line')?.textContent).toBe('그 내용은 바뀌었거나 지워졌어요.');
    const acts=[...gone.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-act')];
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
  const lineSelection={locale:'en-US' as const,text:LINE,source:{kind:'top_of_mind_entry' as const,id:ENTRY,why:true}};
  it('shows the line and home’s own save tiles at once, with the lights directly under them, before any answer',async()=>{
    vi.mocked(prepareConversationOpening).mockReturnValue(new Promise(()=>undefined));
    await open(lineSelection,{ask:LINE,sources:[{id:SAVES[0]!.id,preview:'the span home quoted'},{id:SAVES[1]!.id,preview:SAVES[1]!.preview}]});
    expect(host.querySelector('.chat-subject-line')?.textContent,'the page waited for the server before showing what it is about').toBe(LINE);
    const tiles=[...host.querySelectorAll<HTMLButtonElement>('.chat-subject .waka-ground-save')];
    expect(tiles.map(tile=>tile.textContent),'the tiles are not home’s, with the words home showed').toEqual(['the span home quoted',SAVES[1]!.preview]);
    expect(host.querySelector('.chat-subject .chat-save-card'),'the chat’s second kind of card is back under the line').toBeNull();
    const waiting=host.querySelectorAll('.chat-waiting');
    expect(waiting.length,'there is not exactly one waiting drawing').toBe(1);
    expect(waiting[0]!.closest('.chat-messages'),'the lights are not where the question will stand').toBeTruthy();
    expect(host.querySelector('.chat-creature'),'a creature stands over a chat that has a subject').toBeNull();
    await act(async()=>tiles[1]!.click());expect(openSave).toHaveBeenCalledWith(SAVES[1]!.id);
  });
  it('uses the request made at the press: the page asks for neither the opening nor the chat a second time',async()=>{
    askAhead(scope.profileId,lineSelection);selectionOf.current=lineSelection;await tick(0);
    expect(prepareConversationOpening).toHaveBeenCalledTimes(1);expect(openConversationWithQuestion).toHaveBeenCalledTimes(1);
    await open(lineSelection,{ask:LINE});
    expect(prepareConversationOpening,'the opening was read again').toHaveBeenCalledTimes(1);
    expect(openConversationWithQuestion,'a second chat was made').toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledWith(chatId);
  });
  it('says so in one line where the question would have stood when the question cannot be made, and the person can write',async()=>{
    vi.mocked(openConversationWithQuestion).mockRejectedValue(new ApiError({status:500,message:'no'}));
    await open(lineSelection,{ask:LINE});
    const notice=host.querySelector('.chat-messages > .chat-notice');
    expect(notice?.textContent).toBe(en.worldConversationOpenerFailed);
    expect(host.querySelector('.chat-waiting'),'the lights go on after the trouble').toBeNull();
    expect(host.textContent,'it says a message is still here when none was sent').not.toContain('still here');
    expect(host.querySelector('textarea')!.disabled).toBe(false);
    expect(host.querySelector('.chat-subject-line')?.textContent).toBe(LINE);
  });
  it('says nothing at all when there is simply nothing to ask from',async()=>{
    vi.mocked(openConversationWithQuestion).mockRejectedValue(new ApiError({status:409,code:'conversation_opener_unavailable',message:'nothing'}));
    await open(lineSelection,{ask:LINE});
    expect(host.querySelector('.chat-notice')).toBeNull();expect(host.querySelector('.chat-waiting')).toBeNull();
    expect(host.querySelector('textarea')!.disabled).toBe(false);
  });
  it('is one column with the bar: the thread’s measure is the bar’s width, and the subject reads at reading size in full ink',()=>{
    expect(css).toMatch(/\.waka-over--talk\s*\{[^}]*--chat-measure:\s*var\(--bar-width\)/);
    const line=rule('.chat-page[data-paper] .chat-subject-line');
    expect(line).toContain('font-size: var(--t-read)');expect(line).toMatch(/color: var\(--ink\)/);
    expect(css,'the subject’s own card style is back').not.toContain('.chat-subject-saves');
  });
  it('has one placeholder for the one bar, in every state',()=>{
    expect(panelSource.match(/placeholder=\{say\('worldConversationWriteHere'\)\}/g)?.length).toBe(1);
    expect(panelSource).not.toMatch(/placeholder=\{say\(empty\?/);
  });
});

describe('a new chat offers a few things to begin on',()=>{
  const rows:ConversationStarter[]=[
    {kind:'top_of_mind_entry',id:ENTRY,from:'line',text:LINE,say:'Which one is this month: finishing, or releasing?'},
    {kind:'principle',id:'66666666-6666-4666-8666-666666666666',from:'principle',say:'“I only trust what I have built myself” Still true lately?'},
    {kind:'inspiration',id:SAVES[0]!.id,from:'newest',text:SAVES[0]!.text,say:'“Ship before it feels ready.” What made you save this?'}];
  it('shows them over the bar under the lone creature, read once, and a press hands that thing to home',async()=>{
    vi.mocked(fetchConversationStarters).mockResolvedValue(rows);
    await open(undefined);
    const shown=[...host.querySelectorAll<HTMLButtonElement>('.chat-composer .chat-starters .chat-starter')];
    expect(shown.map(row=>row.textContent)).toEqual(rows.map(row=>row.say));
    expect(host.querySelector('.chat-creature[data-empty]'),'the creature left').toBeTruthy();
    expect(host.querySelector('.chat-creature-says'),'the creature speaks over the starters').toBeNull();
    await tick(5000);await act(async()=>root.render(<ConversationPanel scope={scope} id={null} locale="en-US" onChoose={choose} onOpenSave={openSave} onClose={vi.fn()} onStarter={starter}/>));await tick(0);
    expect(fetchConversationStarters,'they are read again while the page is looked at').toHaveBeenCalledTimes(1);
    await act(async()=>shown[2]!.click());
    expect(starter).toHaveBeenCalledWith(rows[2]);
    expect(prepareConversationOpening,'a press sent something in the person’s name from here').not.toHaveBeenCalled();
  });
  it('steps aside once the person starts writing, and shows nothing when there is nothing true to offer',async()=>{
    vi.mocked(fetchConversationStarters).mockResolvedValue(rows);
    await open(undefined);await type('my own words');
    expect(host.querySelector('.chat-starters')).toBeNull();
    await act(async()=>root.unmount());root=createRoot(host);
    vi.mocked(fetchConversationStarters).mockResolvedValue([]);
    await open(undefined);
    expect(host.querySelector('.chat-starters')).toBeNull();expect(host.querySelector('.chat-creature[data-empty]')).toBeTruthy();
  });
  it('is not read for a chat that already has a subject, and home opens each kind by the path it already uses',async()=>{
    await open({locale:'en-US',text:LINE,source:{kind:'top_of_mind_entry',id:ENTRY,why:true}},{ask:LINE});
    expect(fetchConversationStarters).not.toHaveBeenCalled();
    const wired=home.slice(home.indexOf('onStarter={'),home.indexOf('onPastChats={',home.indexOf('onStarter={')));
    expect(wired).toContain("source: { kind: 'top_of_mind_entry', id: starter.id, why: true }");
    expect(wired).toContain("source: { kind: 'inspiration', id: starter.id }");
    expect(wired).toContain('openTalk(null, starter.id)');
    expect(wired,'a starter is offered on an agent’s wall').toContain('standingAsAgent ? undefined');
  });
  it('the rows are the raised save material in the bar’s column, and both languages have their words',()=>{
    const list=rule('.chat-page[data-paper] .chat-starters'),row=rule('.chat-page[data-paper] .chat-starter');
    expect(list).toContain('width: var(--bar-width)');expect(row).toContain('background: var(--save-card-fill)');
    for(const key of ['worldStarterPrinciple','worldStarterNewest','worldStarterEarlier','worldStartersLabel'] as const){expect(ko[key]).toBeTruthy();expect(en[key]).toBeTruthy();}
    for(const key of ['worldStarterPrinciple','worldStarterNewest','worldStarterEarlier'] as const){expect(ko[key]).toContain('{words}');expect(en[key]).toContain('{words}');expect(ko[key]).not.toMatch(/니다|당신|노트|남겼/);}
  });
});

it('names the way to past chats with its word, never with the bubble glyph that means "new chat" on that list',()=>{
  const door=panelSource.slice(panelSource.indexOf('className="chat-past"'),panelSource.indexOf('</button>',panelSource.indexOf('className="chat-past"')));
  expect(door).toContain("say('worldPastChats')}");
  expect(door,'the bubble glyph is back on the door to past chats').not.toContain('HomeActionIcon');
});
