import { BubbleActs, useUnderWaka } from "./UnderWaka";
import {openingJournal,openingJournalNow,type ConversationOpeningView,type OpeningSelection} from '../lib/conversation-opening';
import { useAgainByItself } from "../lib/again-by-itself";
import {opensWithQuestion,takeAhead} from '../lib/opening-ahead';
import {noteChatOn} from '../lib/chat-subjects';
import {noteTried} from '../lib/note-tried';
import {textLang} from '../lib/text-lang';
import { startJourney, startReplyTiming, observeReplyTiming, cancelReplyTiming } from '../lib/journey-performance';
/**
 * A TRANSCRIPT, A BOX, AND ONE WAY TO STOP.
 *
 * Founder, 2026-10-10: "So the talk with Waka experience is the most confusing
 * chat experience ever with so many different buttons that I have no idea what
 * its supposed to do." Pointing at the same screen earlier: "so ugly."
 *
 * He was counting correctly. This panel rendered FOURTEEN controls and
 * forty-nine pieces of copy, and almost none of them were about talking. They
 * were about the machinery UNDER talking: which memories the reply had been
 * allowed to read, which reply request was in flight and whether it could be
 * asked for again, which revision a saved draft was written against, which
 * principle you might like to re-word while you were here. Every one of them
 * was a real mechanism — and a person opening this screen for the first time
 * cannot tell a mechanism from a mistake.
 *
 * THE BAR THAT DECIDED EVERY REMOVAL: would someone who has never seen this
 * screen know what the control does, and want it on their first visit? Nothing
 * that exposes generation plumbing passes that bar, however honest the
 * plumbing is. So what is left is what a conversation IS:
 *
 *   THE TRANSCRIPT — what was said, in order, your turns dim and the reply
 *   lit, with its own top edge ("Load earlier messages") because a transcript
 *   that cannot reach its own beginning is not a transcript.
 *
 *   THE BOX — one field, one filled button, three labels between them
 *   ("Send", "Sending…", "Try sending again"). One control, its states.
 *
 *   AND ONE OTHER THING — "Stop reply", which exists only while a reply is
 *   being written. At rest this surface has no third control at all, which is
 *   the whole point; while WAKA is answering it has exactly one, sitting
 *   beside the sentence that says WAKA is answering.
 *
 * WHAT WENT, AND WHERE A FUTURE READER SHOULD LOOK FOR IT. Each of these is
 * also commented at the site it used to occupy:
 *
 *   YOUR MEMORY (`ConversationMemory`, `fetchConversationContext`) — a sheet
 *   listing the principles, readings and inspirations selected for the reply.
 *   This is the clearest possible example of the bar above: it is the model's
 *   context window with a label on it. Deleted outright.
 *
 *   REFERENCES (the `details` per reply, `ConversationReadingChoices`,
 *   `ConversationSourceDate`, `fetchConversationCitation`) — footnotes under
 *   each reply, opening a quote, offering "Discuss this". It also printed a
 *   COUNT — `References (2)` — against the founder law that states render and
 *   numerals never. Deleted outright.
 *
 *   CORRECT REPLY / UPDATE A PRINCIPLE (`ConversationPrincipleEdit`) — a
 *   second editor, with its own confirmation checkbox, conflict reconciliation
 *   and retry, nested inside a chat message. Editing a principle belongs on
 *   the principles surface, which has it.
 *
 *   SAVE INSIGHT / SAVE THOUGHT (`ConversationThought`) — the authored-save
 *   flow under every message: a disclosure, a textarea, an "I adopt this"
 *   checkbox, a draft picker, check and retry. Saving is this product's
 *   central act and it still has its own box on the home screen; it does not
 *   also need eight controls per transcript row. If it comes back here it
 *   comes back as ONE button that opens ONE field.
 *
 *   CONVERSATION OPTIONS (`···`) — a menu holding a draft picker and "Delete
 *   conversation". Deleting belongs to the LIST of conversations, beside the
 *   row being deleted, not inside the conversation you are reading; the
 *   client wrapper went with it (see `lib/api/conversations`). The draft
 *   picker exposed revisions of your own unsent sentence; the newest is
 *   restored silently now, and every fork is still on disk.
 *
 *   STARTERS — three buttons that SENT a message on one press, on the first
 *   screen a stranger sees. The box's own placeholder asks the same question
 *   and waits to be answered.
 *
 *   RETRY REPLY / GET A REPLY / CHECK REPLY — regeneration, by three names.
 *   A failed reply still says so in plain words; the way to ask again is to
 *   say something again.
 *
 * FAILURE IS STILL VISIBLE EVERYWHERE IT WAS. That was the one thing removal
 * was not allowed to touch: a lost save still says "Couldn’t confirm this
 * message", with the one control that can reconcile it next to the sentence;
 * an unopenable conversation still says so and still offers the only move
 * left; a reply that fails, stops or is rate-limited still prints a sentence
 * saying which. A quiet surface is not the same as a quiet failure.
 */
import {useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type SyntheticEvent} from 'react';
import {prepareConversationOpening,createConversation,openConversationWithQuestion,fetchConversation,listConversations,saveConversationMessage,type ApiConversation} from '../lib/api/conversations';
import {profileStorageKey,type ProfileStorageScope} from '../lib/profile-storage';
import {useConversationReply} from '../lib/use-conversation-reply';
import {Companion} from './Companion';
import {ConversationText} from './ConversationText';
import {HomeActionIcon} from './HomeActionIcon';
import {useNativeBack} from './SurfaceHeader';
import {usePageFollowsKeyboard} from '../lib/use-page-follows-keyboard';
import {askedHere,standsWhole,writtenFor} from '../lib/answer-typed';
import {prefersStillness} from '../lib/motion';
import {TheirWordsStay} from '../lib/their-words-stay';
import {ChatWaka,WakaPlace} from './ChatWaka';
import {SavedPhoto} from './SavedPhoto';
import {shownPreview} from '../lib/inspiration-preview';
import {timeOf} from '../lib/words';
import {citedOnce} from '../lib/same-words';
import {dictationAvailable,dictationErrorKey,useDictation} from '../lib/use-dictation';
import {useFieldGrows} from '../lib/use-field-grows';
import {useLongWords} from '../lib/long-words';
import {ApiError,fetchPrinciples,type ApiPrinciple} from '../lib/api';
import {createInspiration} from '../lib/api/inspirations';
import {helpIn} from '../lib/help-heard';
import {HelpHere} from './HelpHere';
import {t,type SupportedLocale} from '../lib/locales';
import {anotherAccountHere} from '../lib/whose-session';
import {readConversationDrafts,leftUnsent,storeConversationDraft,clearConversationDraft,moveToNewChat,type MovedToNewChat,type ConversationDraft as Draft,type ConversationDraftAttachment,type StoredConversationDraft} from '../lib/conversation-drafts';
import {holdChat} from '../lib/chat-outbox';
import {clearDraftLineage,recordDraftStored} from '../lib/draft-lineage';
import {NoteBarAttach} from './NoteBar';
import {ChatBar} from './ChatBar';
import {DictationRecoveryBar,ListeningView} from './ListeningView';
import {MessageAttachments} from './MessageAttachments';
import {pastedFiles} from '../lib/pasted';
import {holdBytes,letGoOfBytes} from '../lib/staged-bytes';
import {discardMessageAttachment,fetchAttachmentUrl,uploadMessageAttachment} from '../lib/api/attachments';
import {FILE_ACCEPT,FileRefused,MAX_MESSAGE_ATTACHMENTS,fileSizeWords,inspectAttachmentFile} from '../lib/api/file-accept';
import {attachmentLabel} from '../lib/attachment-label';
import {inspectInspirationPhoto,PhotoRefused} from '../lib/inspiration-photo';
import {formatMessage,type MessageKey} from '../lib/locales';
import {CREATURE_MARK} from '../character/sizes';
/** What stands where the answer will be. */
const WRITING={still_writing:'worldConversationWaitLong',writing:'worldConversationWaitWriting',thinking:'worldConversationWaitThinking'} as const;
/** After the last word: its inspirations, then what to ask next. */
const AFTER_WORDS=800;
/** A page drawn with its answer says it aloud this much later: what is there from the start is not read out. */
const SAID_AFTER=150;
interface Coming {id:string;whole:string;since:number;lead:number;still:boolean;rest?:number}
/** The answer that was asked for here is written from now on, or goes on on a page drawn again; null: it stands whole. */
function comesNow(chat:ApiConversation,came:ApiConversation['messages'][number],opener:ConversationPanelProps['opener']):Coming|null{
  /* A QUESTION OF WAKA'S THAT THEY PRESSED COUNTS WHERE IT IS ABOUT A LOSS (2026-12-31): whoever wrote the words, somebody who
     sent them is not kept waiting for what answers it, a word at a time. Its everyday words say nothing of how they are. */
  const offered=new Set([...(opener?.asks??[]),opener?.say,...chat.messages.flatMap(message=>message.nextAsks??[])].map(ask=>ask?.trim()));
  const sent=chat.messages.filter(message=>message.role==='user').slice(-3),of=(asked:boolean)=>sent.filter(message=>offered.has(message.content.trim())===asked).map(message=>message.content).join('\n');
  if(document.hidden||standsWhole(came,of(false),Boolean(chat.still),of(true)))return null;
  const since=askedHere.writes(chat.id,came.id);
  return {id:came.id,whole:[came.content,came.followUpQuestion].filter(Boolean).join('\n'),since,lead:performance.now()-since,still:prefersStillness()};
}
/** Where it is in what is written, for the light that goes along it (`chat.css`). */
const comesStyle=(coming:Coming)=>({'--ends':`${Math.round(coming.rest??writtenFor(coming.whole))}ms`,'--lead':`${Math.round(coming.lead)}ms`}) as CSSProperties;


/* ═══ ONE PHOTO OR FILE ON ITS WAY INTO A MESSAGE ═════════════════════════
   A chip above the field. `file` is set while this tab holds the bytes (an
   upload in flight, or one it uploaded) so the chip can draw a photo without
   a round trip; a chip restored from a saved draft has only its id and asks
   the server for a short-lived look. Soft rather than bordered — a low fill
   and a round corner, the founder's 몽글몽글 — because a row of boxed chips
   above a bordered field is three edges stacked. */
function Chip({type,name,size,file,attachmentId,state,locale,onRemove,onRetry}:{type:'image'|'file';name:string;size:number|null;file?:File;attachmentId?:string;
  state:'ready'|'uploading'|'failed';locale:SupportedLocale;onRemove:()=>void;onRetry?:()=>void}){
  const [url,setUrl]=useState('');
  const [undrawn,setUndrawn]=useState<File|null>(null);
  const local=type==='image'&&file&&file!==undrawn?file:undefined;
  useEffect(()=>{
    if(!local||typeof URL.createObjectURL!=='function')return;const value=URL.createObjectURL(local);setUrl(value);return()=>{setUrl('');URL.revokeObjectURL(value);};
  },[local]);
  /* AN IPHONE'S PHOTO THIS BROWSER CANNOT DRAW is read back once it is up, as the message will show it. */
  useEffect(()=>{
    if(type!=='image'||local||!attachmentId)return;const stop=new AbortController();
    fetchAttachmentUrl(attachmentId,stop.signal).then(setUrl,()=>undefined);return()=>{setUrl('');stop.abort();};
  },[type,local,attachmentId]);
  const say=(key:MessageKey)=>t(locale,key);
  return <li className={state==='uploading'?'chat-chip chat-chip--uploading':state==='failed'?'chat-chip chat-chip--failed':'chat-chip chat-chip--ready'} title={name}>
    {type==='image'?(url?<img className="chat-chip-thumb" src={url} alt={name} onError={()=>{setUrl('');if(file)setUndrawn(file);}}/>:<span className="chat-chip-thumb" aria-hidden="true"><HomeActionIcon kind="photo"/></span>)
      :<span className="chat-chip-file"><HomeActionIcon kind="file"/><span className="chat-chip-name">{name}</span>{size?<span className="chat-chip-size">{fileSizeWords(size)}</span>:null}</span>}
    {state==='uploading'?<span className="chat-chip-state" role="status">{say('worldComposerUploading')}</span>
      :state==='failed'?<span className="chat-chip-state" role="alert">{say('worldAttachFailed')}</span>:null}
    {state==='failed'&&onRetry?<button type="button" className="chat-chip-act" aria-label={formatMessage(locale,'worldComposerRetryFile',{name})} onClick={onRetry}>↻</button>:null}
    <button type="button" className="chat-chip-act" aria-label={formatMessage(locale,'worldComposerRemoveFile',{name})} onClick={onRemove}>×</button>
  </li>;
}
/** An upload this tab started and has not finished, or that failed. No
    `name` when the file had none — the chip says "Photo" or "File", the
    server is told nothing (`attachmentLabel`). */
interface Upload{key:string;file:File;type:'image'|'file';contentType:string;name?:string;failed:boolean}
/* WHAT A PICK BECOMES, OR WHY IT WAS REFUSED. "Add photos" is sniffed;
   "Add file" is read against the server's list — and a photo that arrives
   by "Add file" is a photo, so it is sniffed too and sent as one. Each
   refusal is a key, said in the reader's language on the status line. */
async function checkPick(file:File,door:'photo'|'file'):Promise<{file:File;type:'image'|'file';contentType:string}>{
  if(door==='file'){const verdict=inspectAttachmentFile(file);if(verdict.kind==='file')return {file:verdict.file,type:'file',contentType:verdict.contentType};}
  const photo=await inspectInspirationPhoto(file);return {file:photo,type:'image',contentType:photo.type};
}
/** No answer, a server in trouble, or too many at once: the same message may
    still go, as it does once its chat is closed (`chat-outbox`). Anything else
    was an answer, a chat that is full among them. */
const mayStillGo=(reason:unknown)=>!(reason instanceof ApiError)||reason.status===0||reason.status===408||reason.status===429&&reason.code!=='conversation_full'||reason.status>=500;
/** As the saves that wait (`WeekOutboxFlush`): soon, then further apart. */
/** The server's own bound on one message (`CONVERSATION_LIMITS.inputCharacters`). */
const MESSAGE_LETTERS=4_000;
const RESEND_MS=[4_000,10_000,30_000,60_000,120_000,300_000];
/** The browser's own word that there is no network — the one case where a
    failed request is known not to have left this device. */
const offlineNow=()=>typeof navigator!=='undefined'&&navigator.onLine===false;
const refusalOf=(reason:unknown):MessageKey=>reason instanceof PhotoRefused?reason.reason
  :reason instanceof FileRefused?(reason.reason==='too_large'?'worldAttachTooLarge':reason.reason==='empty'?'worldPhotoEmpty':'worldAttachUnsupported'):'worldAttachFailed';

type ConversationPanelProps={scope:ProfileStorageScope;id:string|null;initialPrincipleId?:string;initialConversation?:ApiConversation;matchPosition?:number;onMatchArrival?:()=>void;locale:SupportedLocale;onChoose:(id:string|null)=>void;onCreated?:(row:ApiConversation)=>void;onHistory?:()=>void;
  /** "Back to now" in the bar (2026-11-30): leaves the chat for home. The
      same handler the page's Escape and the platform's back gesture call;
      absent, the bar has no way out of its own (a host that frames it). */
  onClose?:()=>void;
  /** The page's address, for the platform's back gesture (`useNativeBack`). */
  gesture?:string|null;
  /** "Past chats", the quiet word under the creature: present only when
      there are other chats to go to. */
  onPastChats?:()=>void;
  /** The next thought, in place of the one a new chat opened on; absent when there is no other. */
  onAnother?:()=>void;
  /** Words of theirs said here are a save of theirs now: home answers it. */
  onKeptWords?:(made:Awaited<ReturnType<typeof createInspiration>>)=>void;
  /** Puts what WAKA brought away, for a chat about nothing yet (2026-12-29). */
  onEmpty?:(pressed?:boolean)=>void;
  /** Opens one save (a card under a reply, or under the line the chat is about). */
  onOpenSave?:(id:string)=>void;
  /** No question is offered to press, here or under an answer. */
  asksNothing?:boolean;
  /** The creature's question the chat was opened from ("Chat about this"
      under it on home): it asks it again here, in its own bubble, so the
      first message is an answer to it (founder, 2026-11-12). */
  opener?:{/** They asked for an empty chat: words left unsent elsewhere stay where they are. */empty?:boolean;/** An explicit new chat has its own draft, not the previous unfinished one. */blankId?:string;/** It stood here before the page was loaded again: not shown before the server says it still may be. */kept?:'stands'|'asking'|'gone';selection?:OpeningSelection;ask?:string;quote?:string;photoId?:string;wordless?:boolean;turn?:boolean;inspirationId?:string;sources?:ReadonlyArray<{id:string;preview:string;photoId?:string|null;wordless?:boolean}>;
    /** What the person might ask next about the line, to press (2026-12-28). */
    asks?:readonly string[];
    /** The one already pressed under the line on home: said at once. */
    say?:string;
    /** They asked for more of what WAKA said, and no question was in sight: WAKA
        speaks first, and nothing is said for them (2026-12-28). */
    goesOn?:boolean;
    /** Nothing fresh to bring: what WAKA says over the empty field instead, and
        the presses under it. Never quotes them (2026-12-29). */
    greets?:{line:string;ways?:readonly{word:string;go:()=>void}[]}};
};
const selectionFor=(props:ConversationPanelProps)=>props.opener?.selection??(props.opener?.inspirationId?{locale:props.locale,text:props.opener.quote??'',source:{kind:'inspiration' as const,id:props.opener.inspirationId}}:props.opener?.ask?{locale:props.locale,text:props.opener.ask}:undefined);
const noBack=()=>undefined;
export function ConversationPanel(props:ConversationPanelProps){
  /* THE PLATFORM'S BACK IS "BACK TO NOW" (2026-11-30): the corner that used
     to carry the gesture is gone, so the panel listens for it itself. */
  useNativeBack(props.onClose??noBack,props.onClose?props.gesture??null:null);
  const selection=selectionFor(props),identity=JSON.stringify(selection??null);
  /* A NEW CHAT OPENED WITH NOTHING TO OPEN ON, BUT WITH WORDS LEFT UNSENT
     (2026-12-28; a reload, or the phone closed the app): it is those words,
     and the thought they answer. Read once, so sending them moves nothing. */
  const [left]=useState(()=>!props.id&&!selection&&!props.opener?.empty?leftUnsent(props.scope,props.initialPrincipleId):null);
  const [journal,setJournal]=useState<{identity:string;key:string}|null>(null),[journalFailed,setJournalFailed]=useState(false);
  useEffect(()=>{let active=true;setJournalFailed(false);if(!props.id&&selection)void openingJournal(selection).then(key=>{if(active)setJournal({identity,key});},()=>{if(active)setJournalFailed(true);});return()=>{active=false;};},[props.scope.accountId,props.scope.profileId,props.id,identity]);
  /* A line's or a save's key is its own identity, known at once: the page
     the press opens is the chat itself, never a waiting page first
     (2026-12-27; the lights used to show in three places within a second). */
  const instant=!props.id&&selection?openingJournalNow(selection):null;
  if(!props.id&&selection&&!instant&&journal?.identity!==identity)return <section className="chat-page" data-paper="1" aria-busy="true"><div className="chat-main">
    {/* waiting is the app's three lights, where the answer will land (2026-12-26) */}
    {journalFailed?<p className="chat-notice" role="status">{t(props.locale,'worldConversationOpeningUnavailable')}</p>
      :<div className="chat-waiting chat-waiting--open" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">{t(props.locale,'worldChatLoading')}</span></div>}
    {/* Its way out while the opening is read, or when it cannot be. */}
    {props.onClose?<footer className="chat-composer"><ChatBar locale={props.locale} onBack={props.onClose}/></footer>:null}</div></section>;
  const blank=props.opener?.empty&&props.opener.blankId&&/^[0-9a-f-]{36}$/i.test(props.opener.blankId)?`new:blank:${props.opener.blankId}`:null;
  const resume=props.opener?.empty?null:left;
  const plain=`new:${props.initialPrincipleId??'general'}`,key=props.id??(selection?instant??journal!.key:blank??resume?.journal??plain);
  return <ConversationPanelBody {...props} resumes={Boolean(resume)&&!props.id&&!selection} key={`${props.scope.accountId}:${props.scope.profileId}:${key}`} journal={key}/>;
}
function ConversationPanelBody({scope,id,initialPrincipleId,initialConversation,matchPosition,onMatchArrival,locale,onChoose,onCreated,onHistory,onClose,onPastChats,onAnother,onKeptWords,onEmpty,onOpenSave,asksNothing=false,opener:requestedOpener,journal:boundJournal,resumes=false}:ConversationPanelProps&{journal:string;/** It opens on words left unsent: their draft names what they answer. */resumes?:boolean}){
  /* THE MIC AND THE ATTACH TOOLS LIVE IN THIS PANEL'S OWN NOTE BAR (`NoteBar`,
     2026-11-08): the page's bar no longer lends them a slot. */
  const [under,wrap]=useUnderWaka();
  const selection=selectionFor({scope,id,locale,onChoose,opener:requestedOpener});
  const journal=boundJournal;
  const [openingView,setOpeningView]=useState<ConversationOpeningView|null>(null),[openingBusy,setOpeningBusy]=useState(Boolean(!id&&(selection||resumes))),[openingFailed,setOpeningFailed]=useState(false),[openingReadFailed,setOpeningReadFailed]=useState(false),[openingAttempt]=useState(0);
  const openingViewRef=useRef(openingView);openingViewRef.current=openingView;
  const [searchedAt]=useState(()=>id?matchPosition:undefined), arrival=useRef(searchedAt);
  const initial=initialConversation?.id===id&&initialConversation.profileId===scope.profileId&&
    (searchedAt===undefined||initialConversation.messages.some(message=>message.position===searchedAt))?initialConversation:null;
  /* What the press already asked for (`lib/opening-ahead.ts`), taken once. */
  const [ahead]=useState(()=>id?null:takeAhead(scope.profileId,selection));
  const bootstrap=useRef(initial);
  const [conversation,setConversation]=useState<ApiConversation|null>(initial),[draft,setDraft]=useState<Draft|null>(null);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(!initial),[error,setError]=useState<string|null>(null),[storageFailed,setStorageFailed]=useState(false);
  /* True when the notice is about words that never left this device — the
     notice's own button then sends them again rather than re-reading. */
  const [unsent,setUnsent]=useState(false),[movedOn,setMovedOn]=useState(false);
  /* A pressed message that did not get through but still may: it goes again by
     itself (`resend`, below), and its own line says what it waits for. Null
     while nothing waits, and after a refusal, which going again would not change. */
  const [waits,setWaits]=useState<'network'|'server'|'turn'|null>(null);
  const [limitReached,setLimitReached]=useState(false);
  const [mobile,setMobile]=useState(()=>window.matchMedia?.('(max-width:760px)').matches??false);
  const [earlierBusy,setEarlierBusy]=useState(false),[earlierFailed,setEarlierFailed]=useState(false);
  const prependScroll=useRef<{height:number;top:number}|null>(null),prepended=useRef(false);
  const [focusPrinciple,setFocusPrinciple]=useState<ApiPrinciple|null>(null),[focusFailed,setFocusFailed]=useState(false);
  const lifecycle=useRef(new AbortController()),draftRef=useRef<Draft|null>(null),working=useRef(false);
  const conversationRef=useRef<ApiConversation|null>(initial),writer=useRef(crypto.randomUUID()),receipt=useRef<StoredConversationDraft>();
  const [generationEnabled,setGenerationEnabled]=useState<boolean|null>(initial?.generationEnabled??null);
  const generationRef=useRef(generationEnabled);generationRef.current=generationEnabled;
  const root=useRef<HTMLElement>(null),body=useRef<HTMLDivElement>(null),editor=useRef<HTMLTextAreaElement>(null),nearBottom=useRef(true);
  const restoredScroll=useRef<{top:number;nearBottom:boolean;messageWindowStart?:number}|null>(null),scrollKey=profileStorageKey(scope,`conversationScroll:${journal}`)!;
  // Scroll position is navigation metadata, not the durable authored draft.
  // Capture geometry immediately, persist at most once per frame, and flush
  // before leave/visibility changes. Each snapshot carries its original owner key.
  const lastTop=useRef(0);
  /* ═══ WHAT THEY SAID STANDS STILL, AND THE ANSWER COMES IN UNDER IT
     (founder, 2026-12-30: "갑자기 답이 갑자기 나타나서 … disoriented") ═══ `stands` keeps the
     page by their words (`lib/their-words-stay`), and `coming` is the answer being said
     now (`lib/answer-typed`). Only one that was asked for here comes in: opened again,
     or arrived while they looked away, it stands whole. `lead`: how much of it was
     written before this page was drawn; `rest`: when they pressed for all of it. */
  /* The page they asked on, drawn again under the chat's address. */
  const [goesOnHere]=useState(()=>id!==null&&askedHere.waits(id));
  /* A PAGE DRAWN WITH THE ANSWER ALREADY IN IT SAYS NOTHING TO A SCREEN READER: only what is added to a log is read out.
     So what they asked for here is said once beside it, whole, and is gone again. */
  const [aloud,setAloud]=useState(''),silent=useRef<string|null>(null);
  useState(()=>{const came=initial?.messages.at(-1);if(initial&&came?.role==='assistant'&&askedHere.waits(initial.id)&&!askedHere.wasHeard(initial.id))silent.current=[came.content,came.followUpQuestion].filter(Boolean).join('\n').replace(/\*\*|`/g,'');});
  useEffect(()=>{if(!silent.current)return;const say=window.setTimeout(()=>setAloud(silent.current??''),SAID_AFTER),gone=window.setTimeout(()=>{silent.current=null;setAloud('');},3_000);return()=>{window.clearTimeout(say);window.clearTimeout(gone);};},[]);
  const stands=useRef<TheirWordsStay|null>(null),[coming,setComing]=useState<Coming|null>(()=>{const came=initial?.messages.at(-1);return initial&&came?.role==='assistant'&&askedHere.waits(initial.id)?comesNow(initial,came,requestedOpener):null;}),comingRef=useRef(coming);comingRef.current=coming;
  const waitedFor=useRef(false),[wereSaid,setWereSaid]=useState<ReadonlyMap<string,{still:boolean;rest?:number}>>(()=>new Map());
  /** The chat this page is: its address, or the one its first message makes. */
  const chatHere=useRef(id);if(id)chatHere.current=id;
  const asksHere=(chat:string)=>{chatHere.current=chat;askedHere.asks(chat);};
  useEffect(()=>{if(id)askedHere.stays(id);return()=>{if(chatHere.current)askedHere.leaves(chatHere.current);};},[id]);
  /* A PRESS ON THE ANSWER IS FOR ALL OF IT (2026-12-31), and the rest comes in one breath, never in one frame. It was
     cut short by a scroll, a press beside it, choosing a word of it and the first letter of a reply: none of them asks
     for it. Sending on is going on: what they leave is whole. */
  const sayRest=()=>{stands.current?.touched();setComing(now=>now&&now.rest===undefined?{...now,rest:performance.now()-now.since}:now);};
  const toEnd=(node:HTMLElement)=>{if(stands.current?.holds)stands.current.end();else node.scrollTop=node.scrollHeight;lastTop.current=node.scrollTop;};
  const scrollWrite=useRef<number|null>(null),scrollSnapshot=useRef<{key:string;raw:string}|null>(null);
  const flushScroll=()=>{
    if(scrollWrite.current!==null){window.cancelAnimationFrame(scrollWrite.current);scrollWrite.current=null;}
    const pending=scrollSnapshot.current;scrollSnapshot.current=null;
    if(pending)try{sessionStorage.setItem(pending.key,pending.raw);}catch{/* Reading remains available. */}
  };
  const onScroll=()=>{
    const node=body.current;if(!node)return;
    /* ONLY A MOVE LEAVES THE END (2026-12-28), never growth. A scroll event
       can arrive after the thread has grown and before the observer below has
       followed it. MEASURED at 390x844, a reply that failed: the browser
       settled the page 2px (745 to 747) as 215px of saves arrived under it,
       and that was taken for someone reading older words. So the distance is
       counted from the last place that was the end, and a few pixels are not
       a move. */
    stands.current?.moved();
    if((stands.current?.holds?stands.current.below():node.scrollHeight-node.scrollTop-node.clientHeight)<80){nearBottom.current=true;lastTop.current=node.scrollTop;}
    else if(Math.abs(node.scrollTop-lastTop.current)>8)nearBottom.current=false;
    /* The soft top fade only once something has scrolled under it. */
    node.toggleAttribute('data-scrolled',node.scrollTop>4);
    scrollSnapshot.current={key:scrollKey,raw:JSON.stringify({top:node.scrollTop,nearBottom:nearBottom.current,...(conversationRef.current?.messageWindowStart!==undefined?{messageWindowStart:conversationRef.current.messageWindowStart}:{})})};
    if(scrollWrite.current===null)scrollWrite.current=window.requestAnimationFrame(()=>{scrollWrite.current=null;flushScroll();});
  };
  useEffect(()=>{
    const hidden=()=>{if(document.hidden)flushScroll();};
    window.addEventListener('pagehide',flushScroll);document.addEventListener('visibilitychange',hidden);
    return()=>{window.removeEventListener('pagehide',flushScroll);document.removeEventListener('visibilitychange',hidden);flushScroll();};
  },[scrollKey]);
  const detached=draft?.opening===null;
  const resolvedOpening=conversation?.opening??(!detached?openingView:null);
  const fromBefore=!id&&!conversation&&!detached&&Boolean(selection)?requestedOpener?.kept:undefined,unheard=fromBefore!==undefined&&(fromBefore!=='stands'||!openingView);
  const opener=unheard?undefined:resolvedOpening?resolvedOpening.available?{...resolvedOpening,turn:true}:undefined:(!id||!conversation)&&!detached&&!openingFailed&&!(draft?.pending&&!draft.opening)?requestedOpener:undefined;
  const hasOpeningQuote=opener?.quote!==undefined||Boolean(opener?.photoId);
  const openingUnavailable=Boolean(conversation?.opening&&!conversation.opening.available||openingFailed||fromBefore==='gone');
  /* With nothing of theirs in the field it goes without a word, and the chat is an empty one. */
  const goesQuietly=fromBefore!==undefined&&!loading&&(fromBefore==='gone'||openingFailed&&!openingReadFailed)&&!draft?.content.trim()&&!draft?.attachments?.length&&!draft?.pending;
  useEffect(()=>{if(goesQuietly)onEmpty?.();},[goesQuietly]);
  const say=(key:Parameters<typeof t>[1])=>t(locale,key);
  /* ═══ PHOTOS AND FILES ON THE WAY IN (2026-10-16) ══════════════════════
     Founder: "＋ menu rows: 'Add photos' and 'Add file' … upload
     immediately … show them as CHIPS above the text field". Uploaded ones
     live in the draft (`attachments`, written to storage with it); ones in
     flight or failed live here, because their bytes cannot be written down.
     `localFiles` remembers the bytes of what this tab uploaded, so its own
     chips draw at once instead of asking the server for a look. */
  const [uploads,setUploads]=useState<Upload[]>([]),uploadsRef=useRef<Upload[]>([]);
  const localFiles=useRef(new Map<string,File>());
  /* ONE STOP PER UPLOAD, so × on a chip still uploading can call off that
     request and no other — but only while it is still presigning
     (`uploadMessageAttachment`): past that the bytes or the row may already
     exist, so the upload finishes and what it made is discarded. Keyed by
     the chip's local key. */
  const uploadStops=useRef(new Map<string,AbortController>());
  const [attachNote,setAttachNote]=useState<MessageKey|null>(null);
  const track=(next:(rows:Upload[])=>Upload[])=>{uploadsRef.current=next(uploadsRef.current);setUploads(uploadsRef.current);};
  useEffect(()=>{const media=window.matchMedia?.('(max-width:760px)');if(!media)return;const change=()=>setMobile(media.matches);media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
  /* ═══ THE PAGE FOLLOWS THE KEYBOARD ON iOS (audit f2afcbe2, mob) ══════════
     The two variables below place a STANDALONE `.chat-page` in the visual
     viewport. Inside the world it is not standalone: `.waka-over--talk
     .chat-page` is `position: static` (home.css) and the fixed box is the
     enclosing `.waka-page`, sized to the LAYOUT viewport — which iOS does
     not shrink for its keyboard. So the composer sat under the keyboard.
     While a keyboard is up (the visual viewport is a keyboard's height
     shorter than the layout one) the page itself is pinned to the visual
     viewport, and `data-keyboard` drops the dock's reserve, since the dock
     is under the keyboard too. Android resizes the layout viewport with its
     keyboard and desktop has none, so for both the difference is ~0 and
     nothing is written. */
  usePageFollowsKeyboard(root,viewport=>{const node=root.current;if(!node)return;node.style.setProperty('--chat-height',`${viewport.height}px`);node.style.setProperty('--chat-top',`${viewport.offsetTop}px`);
    if(nearBottom.current&&body.current)toEnd(body.current);});
  /* THE TEXTAREA SIZES ITSELF, AND ONLY ONE THING DECIDES HOW. Four
     mechanisms used to fight over this element: a CSS `min-height`, a CSS
     `max-height`, `field-sizing: content`, and a `Math.max(52, Math.min(
     scrollHeight, 180))` written here — whose floor contradicted the CSS
     floor and whose cap contradicted the CSS cap. `field-sizing: content`
     between the two CSS bounds does the whole job, so the inline style that
     fought them is gone rather than reconciled. An iPhone before iOS 26.2
     does not know it, and is helped there alone (`use-field-grows`). */
  const run=async<T,>(work:(signal:AbortSignal)=>Promise<T>)=>{
    const owner=lifecycle.current,request=new AbortController(),abort=()=>request.abort();owner.signal.addEventListener('abort',abort,{once:true});const timer=window.setTimeout(abort,15000);
    const stopped=()=>rejectStopped(new Error('Conversation request stopped'));let rejectStopped!:(error:Error)=>void;
    const canceled=new Promise<never>((_,reject)=>{rejectStopped=reject;});request.signal.addEventListener('abort',stopped,{once:true});
    try{if(owner.signal.aborted)throw new Error('Conversation request stopped');const value=await Promise.race([work(request.signal),canceled]);if(request.signal.aborted||owner.signal.aborted)throw new Error('Conversation request stopped');return value;}
    finally{window.clearTimeout(timer);owner.signal.removeEventListener('abort',abort);request.signal.removeEventListener('abort',stopped);}
  };
  /* A FORK IS WRITTEN DOWN (L10): when this store lands under a new key over a
     draft whose bytes are still what THIS tab wrote, the draft it replaced is recorded, so a confirmed
     send clears both. Another tab's draft is never linked. */
  const keep=(next:Draft)=>{draftRef.current=next;setDraft(next);try{const before=receipt.current;receipt.current=storeConversationDraft(scope,journal,next,before);recordDraftStored(scope,receipt.current,before);setStorageFailed(false);return true;}catch{setStorageFailed(true);return false;}};
  const observe=(next:ApiConversation)=>{
    observeReplyTiming(next);noteTried(scope.profileId,next);
    if(conversationRef.current?.id===next.id&&conversationRef.current.profileId===next.profileId&&conversationRef.current.revision>next.revision)next=conversationRef.current;
    const shown=conversationRef.current,came=next.messages.at(-1);
    if(came?.role==='assistant'&&(waitedFor.current&&shown?.id===next.id||askedHere.waits(next.id))&&!(shown?.id===next.id&&shown.messages.some(message=>message.id===came.id))){
      const comes=comesNow(next,came,requestedOpener);if(comes)setComing(comes);
    }
    conversationRef.current=next;setConversation(next);setGenerationEnabled(next.generationEnabled??false);
    /* THE ID IS THE MESSAGE. Ids are chosen here, and the server refuses (409)
       a second write under one id with different words, so a message under
       the pending id IS this send — whatever form the server kept its words
       in. (Comparing words too meant keeping a copy of the server's rule
       for blank ones here, and a photo sent with only spaces read as unsent
       forever the day the copy drifted.) */
    const pending=draftRef.current;
    if(pending?.pending&&next.messages.some(message=>message.id===pending.id)){
      try{if(receipt.current){clearConversationDraft(receipt.current);clearDraftLineage(scope,receipt.current.key);}}catch{setStorageFailed(true);}letGoOfBytes(pending.attachments);
      receipt.current=undefined;draftRef.current=null;setDraft(null);setError(null);
      if(!id){const about=requestedOpener?.selection?.source??(pending.opening?.kind==='source'?pending.opening.source:undefined),said=requestedOpener?.selection?.text??openingViewRef.current?.ask;if(about){const line=about.kind==='top_of_mind_entry'||'hunch' in about&&about.hunch||pending.opening?.kind==='source'&&pending.opening.hunch;if(!line||said)noteChatOn(scope.profileId,line?said!:about.id,next.id);}onCreated?.(next);onChoose(next.id);}
      /* Answered in a chat WAKA opened on a principle: that is the chat to go on with. */
      else if(next.initialPrinciple)noteChatOn(scope.profileId,next.initialPrinciple.id,next.id);
    }
  };
  const reply=useConversationReply(scope.profileId,id,Boolean(conversation?.generationEnabled),conversation?.revision??0,observe,conversation?.messageWindowStart);
  useEffect(() => {
    if (id && (reply.terminal || reply.state?.phase === 'failed' || reply.state?.phase === 'stopped')) cancelReplyTiming(scope.profileId, id);
  }, [id, scope.profileId, reply.terminal, reply.state?.phase]);
  /* Its watch is over (a minute, or two reads that failed) and they may still be here: looked at now and then. */
  useAgainByItself(reply.unheard,reply.glance);
  const replyPending=reply.state?.phase==='pending'||reply.state?.phase==='running';
  const latestMessage=conversation?.messages.at(-1);
  /* WAKA STANDS BY ITS NEWEST WORDS (2026-12-30): after an answer it had gone back up to its
     first line and out of sight. The first message of its newest run; none yet, its opening. */
  const standsBy=useMemo(()=>{const all=conversation?.messages??[];let at=all.map(row=>row.role).lastIndexOf('assistant');while(at>0&&all[at-1]!.role==='assistant')at--;return at<0?null:all[at]!.id;},[conversation?.messages]);
  /* ═══ THE MESSAGE STILL IN FLIGHT IS PART OF THE TRANSCRIPT ══════════
     Named here, beside `latestMessage`, because the two are read together:
     the run arithmetic below asks what the last confirmed turn was AND
     whether something of yours is sitting under it. It was previously asked
     inline at the one place it was rendered, which is how it came to be
     outside the arithmetic that needed it (see the grouping note below).

     `pending` AND not already in `messages`, in that order: between the save
     landing and `observe` clearing the draft there is a frame where both are
     true, and rendering both would print your sentence twice. */
  const sending=draft?.pending&&!conversation?.messages.some(message=>message.id===draft.id)?draft:null;
  /* A CHECK THAT FAILED IS NOT AN ANSWER. The reply may still be running, so
     a failed progress read keeps it counted in flight and Send stays off —
     a second message sent under a reply that is still being written would
     cross it. What was wrong before was that the watch STOPPED after two
     failures, leaving Send off for good; `useConversationReply` now keeps
     retrying until the server answers, the line says it is retrying, and
     "Check again" asks at once. */
  /* Only a save with words of its own stands on top. One with none (a
     screenshot kept without a note) has nothing to show there, and matching
     its empty text would hide the person's real first message (every string
     starts with ''); its chat reads like any other. */
  const savedOrigin=conversation?.initialInspiration?.text.trim()?conversation.initialInspiration:null;
  const opening=conversation?.messages?.[0];
  const originRepeated=Boolean(savedOrigin&&(conversation?.messageWindowStart??1)<=1&&opening?.role==='user'&&opening.content.trim().startsWith(savedOrigin.text.trim()));
  // An explicit search for the hidden first message is a request for its exact words.
  const searchedOpening=searchedAt===1&&originRepeated;
  const replyUnconfirmed=Boolean(generationEnabled&&latestMessage?.role==='user'&&(!reply.state||reply.error));
  /* Only a 404 (`terminal`) is not a reply in flight: Send comes back and the
     notice offers a reload. An answer older than the screen (`behind`) keeps
     the reply unconfirmed — `reply.state` stays null — so Send stays off. */
  /* WAKA'S OPENING QUESTION IS ON ITS WAY (founder, 2026-12-26: from a line,
     "WAKA asks one sharp question"). It answers no message, so the lights
     show while it comes, and it never holds the person's own words back:
     they may send first, and the question is then simply not asked. */
  const openerPending=replyPending&&reply.state?.messageId===null&&!conversation?.messages.some(message=>message.role==='user');
  /* Asked for again, it can be written before the chat with it in has been read. */
  const replyAhead=reply.state?.phase==='ready'&&reply.state.revision>(conversation?.revision??0)&&latestMessage?.role==='user';
  const awaitingReply=!reply.terminal&&(replyAhead||reply.busy||reply.again||replyPending&&!openerPending||replyUnconfirmed);
  const [openerAsking,setOpenerAsking]=useState(false);
  /* ═══ ONE WAIT, IN ONE PLACE, FROM THE PRESS TO THE QUESTION (founder,
     2026-12-27: "이 내용으로 대화하기 눌렀을때 이건 좀 이상한데?") ═══
     Measured on the page: between the press and the question the lights
     came on and went off four times in three places (the waiting page, the
     chat being read, the question being asked, the reply being watched),
     each state knowing only its own request. A chat opened from a line is
     waiting for WAKA's question from the first frame until the question
     stands, the person speaks first, or the question is known not to be
     coming; `openerOff` is that last one, and nothing else ends the wait. */
  const [openerOff,setOpenerOff]=useState<'quiet'|'trouble'|null>(null);
  const openerFailed=!conversation?.messages.length&&reply.state?.messageId===null&&reply.state.phase==='failed';
  const openerTrouble=openerOff==='trouble'||openerFailed;
  const goesOn=requestedOpener?.goesOn===true;
  const lineExpectsQuestion=Boolean((goesOn&&!draft?.content.trim()||(id?conversation?conversation.opening?.available&&opensWithQuestion(conversation.opening):Boolean(requestedOpener&&selection?.source?.kind==='inspiration'&&!selection.source.question&&!selection.source.reaction&&!selection.source.hunch):selection?.source&&selection.source.kind==='inspiration'&&!selection.source.question&&!selection.source.reaction&&!selection.source.hunch&&requestedOpener&&!draft))
    &&!detached&&!openingFailed&&!conversation?.messages.length&&!sending&&!draft?.pending&&!openerOff&&!openerFailed&&generationEnabled!==false&&!error&&!reply.terminal&&!reply.stopped
    &&(!reply.state||replyPending));
  /* ═══ A PRESSED QUESTION IS SAID AT ONCE (founder, 2026-12-28: "체팅 경험
     너무 느리고") ═══ It is on the page in the frame of the press, while the
     chat's binding is still being read; it leaves by the ordinary send the
     moment the page may send. Refused, the words are in the field, never lost. */
  const [saying,setSaying]=useState<string|null>(()=>!id?requestedOpener?.say?.trim()||null:null);
  const waitingVisible=Boolean(saying||busy&&sending||(awaitingReply||openerPending||openerAsking||lineExpectsQuestion)&&!reply.error);
  waitedFor.current=waitingVisible;
  useEffect(()=>{if(id&&waitingVisible)askedHere.asks(id);},[id,waitingVisible]);
  const noAnswer=Boolean(reply.terminal||reply.state?.phase==='failed'||reply.state?.phase==='stopped')&&!waitingVisible;
  useEffect(()=>{if(id&&noAnswer)askedHere.over(id);},[id,noAnswer]);
  /* AN ANSWER THAT STANDS WHOLE ENDS THE WAIT HERE, on the page that has its address (2026-12-31). Ended the moment it came,
     the page drawn again with it did not know that it had been asked for: a screen reader was told nothing of a phone number
     to call, and what they said jumped. Not before it is said: drawn once more until then, that page says it. */
  useEffect(()=>{if(!id||latestMessage?.role!=='assistant'||coming||waitingVisible)return;const said=window.setTimeout(()=>askedHere.over(id),SAID_AFTER);return()=>window.clearTimeout(said);},[id,latestMessage?.id,coming,waitingVisible]);
  /* ONE WAKA, ONE PLACE FOR IT (`ChatWaka.tsx`): where the answer will be, where none came, or by its newest words. */
  const wakaWaits=waitingVisible&&!reply.state?.held,wakaRests=!wakaWaits&&(latestMessage?.role==='user'||Boolean(sending)||saying!==null);
  const [writingBeat,setWritingBeat]=useState(false);
  useEffect(()=>{setWritingBeat(false);if(!waitingVisible)return;const timer=window.setTimeout(()=>setWritingBeat(true),1200);return()=>window.clearTimeout(timer);},[waitingVisible]);
  const [longWait,setLongWait]=useState(false);
  useEffect(()=>{setLongWait(false);if(!waitingVisible)return;const timer=window.setTimeout(()=>setLongWait(true),8000);return()=>window.clearTimeout(timer);},[waitingVisible]);
  const sendInFlight=Boolean(saying||busy&&sending);
  const lastStage=useRef<keyof typeof WRITING>('writing');
  const writingStage=longWait||reply.waiting?(sendInFlight?'thinking':'still_writing'):!sendInFlight&&(reply.state?.phase==='running'||writingBeat)?'writing':'thinking';
  if(waitingVisible)lastStage.current=writingStage;
  // The send guards as they stand now, for code that resumes after an await.
  const guards=useRef({loading,awaitingReply,focusFailed,conversation,focusPrinciple});guards.current={loading,awaitingReply,focusFailed,conversation,focusPrinciple};
  useLayoutEffect(()=>{const node=body.current;if(!node||!conversation&&!sending&&!waitingVisible)return;const saved=restoredScroll.current;
    if(arrival.current!==undefined&&conversation){
      const target=node.querySelector<HTMLElement>(`[data-message-position="${arrival.current}"]`);
      if(target){
        arrival.current=undefined;restoredScroll.current=null;stands.current?.let();
        // Keep the found words in the readable middle of this scroller, not behind its fading edges.
        const box=node.getBoundingClientRect(), found=target.getBoundingClientRect();
        node.scrollTop+=found.top-box.top-Math.max(32,(node.clientHeight-found.height)/2);
        lastTop.current=node.scrollTop;nearBottom.current=node.scrollHeight-node.scrollTop-node.clientHeight<80;
        target.focus({preventScroll:true});onScroll();onMatchArrival?.();return;
      }
    }
    if(prependScroll.current){const previous=prependScroll.current;node.scrollTop=previous.top+node.scrollHeight-previous.height;lastTop.current=node.scrollTop;prependScroll.current=null;prepended.current=true;nearBottom.current=node.scrollHeight-node.scrollTop-node.clientHeight<80;return;}
    if(saved){nearBottom.current=saved.nearBottom;node.scrollTop=saved.nearBottom?node.scrollHeight:saved.top;lastTop.current=node.scrollTop;restoredScroll.current=null;}
    /* STILL NO JUMP AWAY FROM WHAT YOU WERE READING. The "New messages ↓"
       button that used to appear when a reply landed above your scroll
       position went with the other controls; the rule it existed to announce
       did not. If you are reading older words, nothing moves. */
    else if(stands.current?.settle()){lastTop.current=node.scrollTop;return;}
    else if(nearBottom.current){node.scrollTop=node.scrollHeight;lastTop.current=node.scrollTop;}
  },[conversation?.messages.length,conversation?.messageWindowStart,sending?.id,waitingVisible]);
  /* THEIR PRESS MAKES THE ROOM. From here to the next press nothing that arrives
     moves what they said. A new chat is drawn again when it gets its address, and
     goes on from the same place (`resumes`), its answer there already or not: with one
     written ahead what they said went down 213px in one frame (MEASURED at 1728x993,
     2026-12-31). */
  const lastSaid=latestMessage?.role==='user'?latestMessage.content:goesOnHere?conversation?.messages.filter(message=>message.role==='user').at(-1)?.content:undefined;
  const pressedWords=saying??(busy?sending?.content:undefined)??null,wasPressed=useRef<string|null>(null),heldFor=useRef<{in:string;message:string}|null>(null);
  useLayoutEffect(()=>{const node=body.current;if(!node)return;const held=stands.current??=new TheirWordsStay(node);
    if(pressedWords!==null){if(wasPressed.current===null){sayRest();nearBottom.current=true;held.pressed(pressedWords);lastTop.current=node.scrollTop;}}
    else if(searchedAt===undefined&&!held.holds&&lastSaid!==undefined&&held.resumes(lastSaid)){nearBottom.current=true;restoredScroll.current=null;lastTop.current=node.scrollTop;}
    /* SAID FROM ANOTHER OF THEIR DEVICES, while they were at the end of the thread: it takes the place words sent here take,
       and its answer comes under it. Put at the end again, it went up 432px as the answer came (MEASURED at 390x664). */
    else if(wasPressed.current===null&&latestMessage?.role==='user'&&heldFor.current?.in===conversation?.id&&latestMessage.id!==heldFor.current?.message&&nearBottom.current){sayRest();node.scrollTop=node.scrollHeight;held.pressed(latestMessage.content);lastTop.current=node.scrollTop;}
    if(conversation&&latestMessage)heldFor.current={in:conversation.id,message:latestMessage.role==='user'?latestMessage.id:heldFor.current?.in===conversation.id?heldFor.current.message:''};
    wasPressed.current=pressedWords;
  },[pressedWords,latestMessage?.id]);
  useEffect(()=>{stands.current?.stays();return()=>stands.current?.leave();},[]);
  /* It is followed only as far as it has been said, and once the last word is out, to its end. */
  useLayoutEffect(()=>{
    if(!coming)return;const held=stands.current,answer=body.current?.querySelector<HTMLElement>('.chat-message[data-comes]'),page=body.current?.firstElementChild;
    const words=[...answer?.querySelectorAll<HTMLElement>('.chat-piece')??[]].map(piece=>({piece,at:Number(piece.dataset.at)})),ends=(coming.rest===undefined?writtenFor(coming.whole):coming.rest)+AFTER_WORDS;
    if(nearBottom.current&&coming.rest===undefined)held?.follow(()=>{const now=performance.now()-coming.since;if(!answer?.isConnected||!page||now>ends+AFTER_WORDS)return null;
      return now>=ends-AFTER_WORDS/2?'end':([...words].reverse().find(word=>word.at<=now)?.piece??answer).getBoundingClientRect().bottom-page.getBoundingClientRect().top;});
    const timer=window.setTimeout(()=>{setComing(now=>now===coming?null:now);if(chatHere.current)askedHere.over(chatHere.current);},Math.max(0,ends-(performance.now()-coming.since)));
    const heard=window.setTimeout(()=>{if(chatHere.current)askedHere.heard(chatHere.current);},100);
    return()=>{window.clearTimeout(timer);window.clearTimeout(heard);};
  },[coming]);
  useEffect(()=>{if(coming)setWereSaid(said=>new Map(said).set(coming.id,coming));},[coming]);
  /* Heard while it is written that this is a hard time: all of it stands at once. */
  useEffect(()=>{if(conversation?.still&&coming){stands.current?.touched();setComing(null);askedHere.over(conversation.id);}},[conversation?.still,coming]);
  useEffect(()=>{const away=()=>{if(document.hidden&&comingRef.current){stands.current?.touched();setComing(null);if(chatHere.current)askedHere.over(chatHere.current);}};document.addEventListener('visibilitychange',away);return()=>document.removeEventListener('visibilitychange',away);},[]);
  /* THE LATEST STAYS IN VIEW WHILE THE TRANSCRIPT SETTLES (2026-11-30, Law
     6): a picture that loads after the jump to the bottom grew the page under
     it, so the last reply opened cut in half. The transcript's height is
     observed, not sampled once; it follows only while you were already at
     the bottom, so reading older words still never moves. */
  /* BOTH SIDES ARE WATCHED (review, 2026-11-30): the transcript growing (a
     picture loading) and the scroller shrinking (the paper growing as you
     type, chips arriving above it). And an EARLIER WINDOW BEING PREPENDED IS
     NOT GROWTH TO FOLLOW: `prepended` is set where the prepend is anchored
     and held until this has seen the change once, so loading older messages
     never snaps to the bottom. */
  useEffect(()=>{const node=body.current,inner=node?.firstElementChild;if(!node||!inner||typeof ResizeObserver!=='function')return;
    const watch=new ResizeObserver(()=>{if(prepended.current){prepended.current=false;stands.current?.settle();return;}if(stands.current?.settle()){lastTop.current=node.scrollTop;return;}if(nearBottom.current){node.scrollTop=node.scrollHeight;lastTop.current=node.scrollTop;}});
    /* what is in the thread and not the thread: the room under it is ours to change */
    for(const part of inner.children)watch.observe(part);watch.observe(node);
    /* what to ask next comes and goes at the end of it */
    const ends=new MutationObserver(()=>{if(stands.current?.settle()||nearBottom.current&&(node.scrollTop=node.scrollHeight,true))lastTop.current=node.scrollTop;});ends.observe(node,{childList:true});
    return()=>{watch.disconnect();ends.disconnect();};},[]);
  /* THE LIST ITSELF LIVES IN THE CORNER. What this still reads it for is
     `generationEnabled` — whether replies are connected at all, which the
     composer's own state depends on and which this endpoint happens to
     carry. The conversations it returns are not rendered here. */
  /**
   * ═══ WHOSE RUN IS THIS? — the guard that was asking the wrong object ═══
   *
   * Measured 2026-10-11 against the real API: every request on this surface
   * returned 200, the transcript rendered, and above it the page said "This
   * conversation couldn't be opened. Try again." A surface lying about its
   * own success, on the screen the founder called "the most confusing chat
   * experience ever".
   *
   * The cause is one word repeated eleven times. Every guard read
   * `lifecycle.current` — the controller for the run happening NOW — to
   * decide whether the run it is INSIDE was cancelled. Those are the same
   * object exactly until the effect replaces it, which it does on every
   * change of `[accountId, profileId, id, initialPrincipleId]`:
   *
   *   1. run A starts; `lifecycle.current` is A
   *   2. the effect tears down and aborts A; A's work rejects at once with
   *      the deliberate `Conversation request stopped`
   *   3. run B starts; `lifecycle.current` is now B
   *   4. A's `catch` asks whether `lifecycle.current` is aborted, is told no
   *      — because it is asking about B — and prints the failure
   *   5. B's request comes back, `observe` renders the transcript, and
   *      nothing clears A's sentence, because `observe` never touched it
   *
   * `id` changes from `null` to the new conversation's id on the FIRST SEND
   * of every new chat, so this is not a dev-only StrictMode artifact; it is
   * on the most ordinary path through the surface.
   *
   * BOTH HALVES ARE THE FIX, and step 5 is the one that makes it visible: a
   * wrong sentence that is cleared a frame later is a flicker, and a wrong
   * sentence nothing retracts is what was on screen. So each routine
   * captures the controller it belongs to and asks that one, AND a read
   * that works clears the sentence saying it did not.
   */
  const mine=(owner:AbortController)=>!owner.signal.aborted;
  /* Only whether replies are on is wanted of it, so one row is asked for (2026-12-28). */
  const refreshList=async(owner=lifecycle.current)=>{const next=await run(signal=>listConversations(scope.profileId,signal,'',{limit:1}));if(mine(owner)&&!id)setGenerationEnabled(next.generationEnabled);};
  /* A FAILED LIST READ IS SAID WHEN NOTHING ELSE CAN SAY WHETHER REPLIES ARE
     ON (review): left silent, `generationEnabled` stayed null and Send stayed
     "loading" with no way on. A conversation read that lands sets it and
     clears this; otherwise the notice offers Try again. */
  /* ...and never over a more specific sentence, nor once the conversation has
     loaded since (its own read answers the question): `setError` is given a
     function that keeps any error already standing. */
  const loadHistory=(owner=lifecycle.current)=>{void refreshList(owner).catch(()=>{if(mine(owner)&&generationRef.current===null&&!conversationRef.current)setError(current=>current??say('worldConversationUnreachable'));});};
  /** This chat is gone, and what was in the field is in a new one: only what is
      true of it is said, a photo that did not come among it. */
  const wentToNewChat=({words,photos,left}:MovedToNewChat)=>{receipt.current=undefined;draftRef.current=null;setDraft(null);setMovedOn(true);
    setError([...(words||photos?[say(photos?'worldConversationMovedAll':'worldConversationMovedOn')]:[]),...(left?[say('worldConversationPhotoLeft')]:[])].join(' '));};
  const refresh=async()=>{
    const owner=lifecycle.current;
    setLoading(true);setError(null);setUnsent(false);
    try{
      /* A NEW CHAT DOES NOT WAIT TO HEAR WHETHER REPLIES ARE ON (2026-12-28):
         its first message asks for one and the server, which decides, says so
         in its answer. */
      loadHistory(owner);
      const target=id??(draftRef.current?.pending?draftRef.current.conversationId:null);
      if(target){const committed=bootstrap.current;bootstrap.current=null;
        const pending=draftRef.current,from=arrival.current!==undefined?Math.max(1,arrival.current-3):conversationRef.current?.messageWindowStart??restoredScroll.current?.messageWindowStart;
        let next=committed?.id===target&&committed.profileId===scope.profileId?committed:await run(signal=>from!==undefined?fetchConversation(scope.profileId,target,signal,from):fetchConversation(scope.profileId,target,signal));
        // An uncertain write may not exist. First read current state; expand
        // only when its expected position is hidden by a confirmed later tail.
        const expected=pending?.pending?Math.max(1,pending.revision+1):null;
        if(expected!==null&&next.revision>=expected&&(next.messageWindowStart??1)>expected&&!next.messages.some(message=>message.id===pending!.id))next=await run(signal=>fetchConversation(scope.profileId,target,signal,expected));
        if(mine(owner)){observe(next);setError(null);}}
      if(!id&&initialPrincipleId){const available=await run(signal=>fetchPrinciples({profile:scope.profileId},signal));if(mine(owner)){const focus=available.find(row=>row.id===initialPrincipleId)??null;setFocusPrinciple(focus);setFocusFailed(!focus);}}
    }catch(reason){
      /* Deleted somewhere else, it takes its unsent words with it, as it does here: left behind, they
         made the chat button open this chat that is gone, every time (2026-12-28). */
      if(id&&mine(owner)&&reason instanceof ApiError&&(reason.status===404||reason.status===410)&&!await anotherAccountHere(scope.accountId)){
        const moved=await moveToNewChat(scope,id);if(!mine(owner))return;
        /* and it says where they went (2026-12-29); it said only that the chat could not be opened */
        if(moved&&(moved.words||moved.photos||moved.left)){wentToNewChat(moved);return;}
      }
      if(mine(owner)&&draftRef.current?.pending&&mayStillGo(reason))setWaits(offlineNow()?'network':'server');
      /* SAY WHICH THING COULD NOT BE REACHED (audit f2afcbe2, desk/93). A
         new chat has nothing to open, so "This conversation couldn't be
         opened" over an empty page was false: only the server was out of
         reach. A journalled (pending) message is NOT CONFIRMED rather than
         "not sent", offline or not: the browser's offline flag says nothing
         about whether an earlier request reached the server before the
         connection went (review). Retry sends it again under the same id. */
      const target=id??(draftRef.current?.pending?draftRef.current.conversationId:null);
      if(mine(owner))setError(say(draftRef.current?.pending?'worldConversationNotConfirmed':target?'worldConversationReadFailed':'worldConversationUnreachable'));}
    finally{if(mine(owner))setLoading(false);}
  };
  /* AN UNCONFIRMED SEND IS READ BACK BY THE CHAT, NOT BY A BUTTON (founder,
     2026-11-12, of "Check if it was sent": "never write that"). Once, a
     moment after the send went uncertain, and again whenever the page comes
     back into view; a confirmed message clears `pending` and stops it. */
  const pendingId=draft?.pending?draft.id:null;
  const refreshRef=useRef(refresh);refreshRef.current=refresh;
  /* NOT WHILE THE SEND IS STILL OUT (code review, 2026-11-12): a draft is
     `pending` from the moment Send is pressed, and a read racing the write
     on a new chat finds no chat yet and says the save failed. Only once the
     send has come back still unconfirmed (`busy` false) does it check. */
  useEffect(()=>{
    if(!pendingId||busy)return;
    const timer=window.setTimeout(()=>{if(!working.current)void refreshRef.current();},1500);
    /* one that goes again by itself is asked about by going again */
    const again=()=>{if(!waits&&document.visibilityState==='visible'&&!working.current)void refreshRef.current();};
    document.addEventListener('visibilitychange',again);
    return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',again);};
  },[pendingId,busy,waits]);
  const loadEarlier=async()=>{
    if(!id||earlierBusy||busy||loading||!conversation?.messageWindowStart||conversation.messageWindowStart<=1)return;
    const owner=lifecycle.current;
    setEarlierBusy(true);setEarlierFailed(false);
    try{const from=Math.max(1,conversation.messageWindowStart-30),next=await run(signal=>fetchConversation(scope.profileId,id,signal,from));
      if(!mine(owner))return;
      if(next.revision<(conversationRef.current?.revision??0)||(next.messageWindowStart??1)>from)throw new Error('Older history window');
      const node=body.current;if(node)prependScroll.current={height:node.scrollHeight,top:node.scrollTop};observe(next);
    }catch{if(mine(owner))setEarlierFailed(true);}finally{if(mine(owner))setEarlierBusy(false);}
  };
  useEffect(()=>{
    lifecycle.current=new AbortController();
    /* THE NEWEST UNSENT SENTENCE, WITHOUT ASKING WHICH. Two tabs each fork
       their own draft and both are still on disk; what went is the `<select>`
       that offered them to you by their first fifty characters, which is a
       revision list wearing a label. */
    try{const saved=readConversationDrafts(scope,journal);let first=saved[0];
      if(first?.value.photoLeft){
        /* Said here once, where it can be added again; the mark goes with the saying. */
        const {photoLeft:_said,...rest}=first.value;setAttachNote('worldConversationPhotoLeft');
        if(rest.content.trim()||rest.attachments?.length)first=storeConversationDraft(scope,journal,rest,first);
        else{clearConversationDraft(first);first=saved[1];}
      }
      if(first){receipt.current=first;draftRef.current=first.value;setDraft(first.value);if(first.value.pending)setWaits('server');}}catch{setStorageFailed(true);}
    try{const saved=JSON.parse(sessionStorage.getItem(scrollKey)??'null');if(saved&&Number.isFinite(saved.top)&&saved.top>=0&&typeof saved.nearBottom==='boolean'&&(saved.messageWindowStart===undefined||Number.isSafeInteger(saved.messageWindowStart)&&saved.messageWindowStart>=1&&saved.messageWindowStart<=200))restoredScroll.current={...saved,messageWindowStart:saved.messageWindowStart??1};}catch{/* Scrolling is recoverable without a stored position. */}
    void refresh();return()=>lifecycle.current.abort();
  },[scope.accountId,scope.profileId,id,initialPrincipleId,journal]);
  /* This page sends its own; closed, what it could not send goes from any page. */
  useEffect(()=>holdChat(scope,journal),[scope.accountId,scope.profileId,journal]);
  useEffect(()=>{
    if(id){setOpeningBusy(false);return;}
    const controller=new AbortController(),held=draftRef.current;
    // A pre-opening journal is replayed byte-for-byte under its existing IDs.
    if(held?.opening===null||held?.pending&&!held.opening){setOpeningView(null);setOpeningBusy(false);return;}
    /* A SENT DRAFT REPLAYS ITS BINDING; AN UNSENT ONE ASKS AGAIN (founder,
       2026-12-19: "Chat about this" opened on "The opening changed or is no
       longer available"). An unsent draft kept the binding its first press
       made, and any later change to what it names (a top of mind re-read,
       its support re-proved) turned every later press into that refusal,
       for good. Only a pending send must keep its exact binding. */
    const input=held?.pending&&held.opening?{binding:held.opening}:selection??(held?.opening?{binding:held.opening}:undefined);
    if(!input){setOpeningBusy(false);return;}
    setOpeningBusy(true);setOpeningFailed(false);setOpeningReadFailed(false);
    void (ahead&&!held&&openingAttempt===0?ahead.view:prepareConversationOpening(scope.profileId,input,controller.signal)).then(view=>{
      if(controller.signal.aborted)return;setOpeningView(view);
      const current=draftRef.current;
      if(current&&!current.pending&&view.binding&&JSON.stringify(current.opening??null)!==JSON.stringify(view.binding))keep({...current,opening:view.binding});
    }).catch(reason=>{if(!controller.signal.aborted){setOpeningView(null);setOpeningFailed(true);setOpeningReadFailed(!(reason instanceof ApiError&&reason.status===409));}}).finally(()=>{if(!controller.signal.aborted)setOpeningBusy(false);});
    return()=>controller.abort();
  },[scope.accountId,scope.profileId,id,journal,openingAttempt]);
  const save=async(byItself=false)=>{
    if(working.current||loading||openingBusy||!draftRef.current?.pending&&openingFailed||limitReached||(Boolean(id)&&generationEnabled===null&&!error)||awaitingReply||reply.terminal||!draftRef.current?.content.trim()&&!draftRef.current?.attachments?.length||uploadsRef.current.length||focusFailed||id&&!conversation||!draftRef.current?.pending&&(draftRef.current?.content.length??0)>MESSAGE_LETTERS)return;

    /* REPLIES UNKNOWN BECAUSE THE SERVER WAS UNREACHABLE: ask again first.
       Send used to be dead here — disabled as "loading" forever after a
       failed first read — so words typed offline could not be sent even
       once the network was back. If the server still cannot be reached, the
       words never left: the draft is NOT marked pending, so it stays
       editable, and the notice says it was not sent and offers to retry. */
    let replies=generationEnabled;
    const pressed=draftRef.current;
    /* THE PRE-FLIGHT, for what a failed first read left unknown: whether
       replies are on, and — for a chat opened from a principle — the
       principle itself (review: without it, Send would open the chat with
       no principle under it). */
    const needFocus=!id&&Boolean(initialPrincipleId)&&!guards.current.focusPrinciple;
    const unknown=replies===null&&Boolean(id||error);
    if(unknown||needFocus){
      const owner=lifecycle.current;working.current=true;setBusy(true);
      try{
        if(unknown){const listed=await run(signal=>listConversations(scope.profileId,signal,'',{limit:1}));if(!mine(owner))return;replies=listed.generationEnabled;setGenerationEnabled(replies);}
        if(needFocus){
          const available=await run(signal=>fetchPrinciples({profile:scope.profileId},signal));if(!mine(owner))return;
          const focus=available.find(row=>row.id===initialPrincipleId)??null;
          setFocusPrinciple(focus);setFocusFailed(!focus);
          // Unavailable: Send stays off and the existing notice says so.
          if(!focus)return;
        }
      }
      /* A JOURNALLED message is never "not sent" on a failed pre-flight
         (review): an earlier send under its id may have reached the server.
         Only words that were never sent at all are "not sent". */
      catch{if(mine(owner)){const held=Boolean(draftRef.current?.pending);setError(say(held?'worldConversationNotConfirmed':'worldConversationNotSent'));setUnsent(!held);if(held)setWaits(offlineNow()?'network':'server');}return;}
      finally{working.current=false;if(mine(owner))setBusy(false);}
      /* EVERY SEND GUARD AGAIN, AFTER THE AWAIT (review): the reads take time,
         and in them the words may have been cleared or changed, an upload
         begun, a reply started, a reload begun — or who the chat is with
         changed. The press was for the draft as it stood; anything else is
         not what the person sent. State read through `guards`, not this
         render's stale closure.
         The read answered, so its "can't be reached" notice is no longer true
         and goes (review); a "Not sent" stays, because it still is. If a
         guard then holds the send, the words stay and Send stays on — a
         quiet hold, nothing misleading. The agent counts
         only when the chat uses it: for "mine" its identity changes nothing. */
      setError(current=>current===say('worldConversationUnreachable')?null:current);
      const g=guards.current,now=draftRef.current;
      if(now!==pressed||!now||!now.content.trim()&&!now.attachments?.length||uploadsRef.current.length||working.current||
        g.loading||g.awaitingReply||g.focusFailed||(id&&!g.conversation))return;
    }
    if(!draftRef.current)return;
    // Who the chat is with, as it stands now (equal to the press, by the check above).
    const current=draftRef.current;
    const {talkWith: oldPerspective, agentId: oldAgent, ...words} = current;
    const intent: Draft = { ...words, ...(current.pending ? {talkWith: oldPerspective, agentId: oldAgent} : {}),
      revision:conversation?.revision??0,pending:true,updatedAt:Date.now(),
      ...(!id&&!current.pending&&!detached&&openingView?.binding?{opening:openingView.binding}:{}),
      ...(!id ? {conversationId:current.conversationId??crypto.randomUUID()} : {}) };

    /* a phone that cannot hold the draft can still send it, under this one id (2026-12-29) */
    keep(intent);const owner=lifecycle.current;working.current=true;setBusy(true);
    asksHere(id??intent.conversationId!);
    const acknowledge = startJourney('chat_acknowledged');
    if (replies !== false) startReplyTiming(scope.profileId, id ?? intent.conversationId!, intent.revision + 1);
    // The notice clears only now, with the send actually begun (review): a pre-flight that bails keeps it, and its Retry.
    setError(null);setUnsent(false);if(!byItself)nearBottom.current=true;
    try{
      // Preserve an already-pending legacy request's exact identity on replay.
      let talkAgent=intent.agentId;
      let legacyPerspective=intent.talkWith;
      if (!id && legacyPerspective) {
        // A lost first response may already have committed the old binding.
        // Only an authoritative 404 permits a new personal conversation under
        // the SAME chat/message IDs. Retain the original journal on failures:
        // a late old commit then remains discoverable on the next retry.
        try {
          const existing = await run(signal => fetchConversation(scope.profileId, intent.conversationId!, signal));
          if (!mine(owner)) return;
          if (existing.messages.some(message => message.id === intent.id)) {
            acknowledge(); observe(existing); return;
          }
        } catch (reason) {
          if (!(reason instanceof ApiError) || reason.status !== 404) throw reason;
          legacyPerspective=undefined; talkAgent=undefined;
        }
      }
      /* THE IDS OF WHAT IS ON THE CHIPS, and only those: the server links
         them to this message in the same write and drops anything else it
         staged under this id. */
      const attachmentIds=intent.attachments?.length?{attachmentIds:intent.attachments.map(item=>item.id)}:{};
      const next=id?await run(signal=>{const input={id:intent.id,content:intent.content,revision:intent.revision,...(replies?{requestReply:true}:{}),...attachmentIds},from=conversationRef.current?.messageWindowStart;
        return from!==undefined?saveConversationMessage(scope.profileId,id,input,signal,from):saveConversationMessage(scope.profileId,id,input,signal);})
        :await run(signal=>createConversation(scope.profileId,intent.conversationId!,signal,initialPrincipleId,{id:intent.id,content:intent.content,requestReply:replies!==false,...attachmentIds},legacyPerspective&&talkAgent?{perspective:legacyPerspective,agentId:talkAgent}:undefined,intent.opening===null?undefined:intent.opening?.kind==='source'&&intent.opening.source.kind==='inspiration'&&!intent.opening.hunch?intent.opening.source.id:requestedOpener?.inspirationId,intent.opening??undefined));
      acknowledge();
      if(mine(owner)){observe(next);setError(null);setUnsent(false);setAttachNote(null);if(id)reply.check();}
    }catch(reason){
      acknowledge(false);
      if(!mine(owner))return;
      if(!id&&reason instanceof ApiError&&reason.status===429&&reason.code==='conversation_limit_reached'){
        cancelReplyTiming(scope.profileId, intent.conversationId!);
        // A definite refusal created nothing. Keep the draft editable instead
        // of journalling an uncertain send that retries forever.
        const current=draftRef.current;
        if(current?.id===intent.id)keep({...current,pending:false,updatedAt:Date.now()});
        setLimitReached(true);setUnsent(false);setError(say('worldConversationLimitReached'));
        return;
      }
      /* ═══ A PHOTO THAT IS NO LONGER THERE ════════════════════════════
         A draft can outlive what it carries: the daily sweep takes a staged
         upload after seven days, and another tab's × takes one at once. The
         server then refuses the whole send (409 `attachment_not_ready`), and
         a draft left pending would be refused on every retry with its field
         and ＋ shut — words you can see and cannot send or change. So the
         send is called off, not retried: the chips the server named go (all
         of them if it named none), the words stay, and one plain line says
         what to do. The rest are still staged under this message's id, so
         the next Send links them. */
      const current=draftRef.current;
      if(!id&&reason instanceof ApiError&&reason.status===409&&reason.code==='conversation_opening_unavailable'){cancelReplyTiming(scope.profileId,intent.conversationId!);
        /* A question WAKA offered was about the line that is gone: it goes
           with it. Words the person wrote stay (2026-12-28). */
        if(current?.id===intent.id)keep({...current,content:pressedAsks.has(current.content.trim())?'':current.content,pending:false,updatedAt:Date.now()});setOpeningFailed(true);setError(null);return;}
      if(reason instanceof ApiError&&reason.status===409&&reason.code==='attachment_not_ready'&&current?.pending&&current.id===intent.id){
        cancelReplyTiming(scope.profileId, id ?? intent.conversationId!);
        const gone=new Set(reason.missingAttachmentIds?.length?reason.missingAttachmentIds:(current.attachments??[]).map(item=>item.id));
        const left=(current.attachments??[]).filter(item=>!gone.has(item.id));
        const back:Draft={...current,pending:false,updatedAt:Date.now()};
        if(left.length)back.attachments=left;else delete back.attachments;
        keep(back);
        setError(null);setAttachNote('worldAttachGone');
        return;
      }
      /* THE CHAT WAS DELETED ELSEWHERE: the words are in a new one, one press away. */
      const moved=id&&reason instanceof ApiError&&(reason.status===404||reason.status===410)&&!await anotherAccountHere(scope.accountId)?await moveToNewChat(scope,id):null;
      if(!mine(owner))return;
      if(id&&moved&&(moved.words||moved.photos||moved.left)){
        cancelReplyTiming(scope.profileId,id);wentToNewChat(moved);return;
      }
      /* THE CHAT WENT ON ELSEWHERE (2026-12-29): the same account said
         something in it on another device, so this send named an older chat
         and nothing was written. It was then refused at every press. Read, and
         sent into the chat as it is now. */
      if(id&&reason instanceof ApiError&&reason.code==='conversation_moved'){
        const fresh=await run(signal=>fetchConversation(scope.profileId,id,signal)).catch(()=>null);
        if(!mine(owner))return;
        if(fresh&&fresh.revision>intent.revision&&draftRef.current?.id===intent.id){observe(fresh);if(draftRef.current?.pending)resend.current.owed=true;}
        /* The server said nothing was written, so it is not "we do not know". */
        setError(say('worldConversationNotConfirmed'));setWaits('turn');return;
      }
      /* NOT CONFIRMED, NOT "NOT SENT": the request may have reached the server
         before the connection dropped, so only the server can say. Retry (and
         the send control, now "Retry this message") sends the same message
         under the same id, which the server dedupes. */
      setError(say('worldConversationNotConfirmed'));setWaits(mayStillGo(reason)?offlineNow()?'network':'server':null);
    }
    finally{working.current=false;if(mine(owner))setBusy(false);}
  };
  /* ═══ IT GOES AGAIN BY ITSELF (2026-12-28) ═══ Saves did and a message did
     not, so the person had to stand at the button. When the network returns,
     when the page is shown again, and on a clock between: the same message
     under the same id, which the server keeps once however often it comes
     (`conversations.ts`, "A replay"). A chat that could not be read is read
     first, and `owed` carries the send to the render that has it. */
  const saveRef=useRef(save);saveRef.current=save;
  const resend=useRef({tries:0,owed:false});
  /* told after every try, so the next is set even when a try came straight back */
  const [tried,setTried]=useState(0);
  useEffect(()=>{
    const turn=resend.current;
    if(!pendingId){resend.current={tries:0,owed:false};return;}
    if(!waits||busy||loading||openingBusy||awaitingReply)return;
    const go=()=>{
      if(document.visibilityState==='hidden'||working.current)return;
      if(id&&!conversationRef.current){turn.owed=true;void refreshRef.current();return;}
      turn.owed=false;void saveRef.current(true).finally(()=>setTried(n=>n+1));
    };
    if(turn.owed&&conversationRef.current){go();return;}
    const now=()=>{turn.tries=0;go();};
    const timer=window.setTimeout(()=>{turn.tries+=1;go();},RESEND_MS[Math.min(turn.tries,RESEND_MS.length-1)]);
    window.addEventListener('online',now);document.addEventListener('visibilitychange',now);
    return()=>{window.clearTimeout(timer);window.removeEventListener('online',now);document.removeEventListener('visibilitychange',now);};
  },[pendingId,waits,busy,loading,openingBusy,awaitingReply,Boolean(conversation),tried]);
  /* THE MESSAGE'S ID IS KEPT WHILE IT CARRIES ANYTHING. Photos and files are
     staged on the server under the id this message WILL be sent with, so a
     draft read back from another tab or a reload — which `edit` would
     otherwise fork under a fresh id — keeps its id, its chat id and its
     attachments, and this tab becomes its writer. Without any, the fork is
     as before: two tabs' words never overwrite each other. */
  const edit=(content:string)=>{const current=draftRef.current,carry=Boolean(current&&(current.writer===writer.current||current.attachments?.length));
    keep({id:carry?current!.id:crypto.randomUUID(),writer:writer.current,updatedAt:Date.now(),content,revision:conversation?.revision??0,pending:false,...(!id&&(current?.opening!==undefined||openingView?.binding)?{opening:current?.opening!==undefined?current.opening:openingView!.binding}:{}),
      ...(carry&&current!.conversationId?{conversationId:current!.conversationId}:{}),...(carry&&current!.attachments?.length?{attachments:current!.attachments}:{})});};
  /* A MESSAGE TO STAGE ONTO, made before the first chip if nothing is typed
     yet. A new chat's id is chosen here rather than at Send — the server
     stages a photo for a conversation that does not exist yet, and the
     create links it, so the two must name the same id. `save` already reuses
     `conversationId` when the draft has one. */
  const draftForAttaching=():Draft|null=>{
    const current=draftRef.current;if(current?.pending)return null;
    const carry=Boolean(current&&(current.writer===writer.current||current.attachments?.length));
    const next:Draft=carry?{...current!,writer:writer.current}:{id:crypto.randomUUID(),writer:writer.current,updatedAt:Date.now(),content:current?.content??'',revision:conversation?.revision??0,pending:false};
    if(!id&&!next.conversationId)next.conversationId=crypto.randomUUID();
    if(!id&&next.opening===undefined&&openingView?.binding)next.opening=openingView.binding;
    if(carry&&next.writer===current!.writer&&next.conversationId===current!.conversationId)return current;
    keep(next);return next;
  };
  const wanted=(key:string)=>uploadsRef.current.some(row=>row.key===key);
  const upload=async(item:Upload)=>{
    const target=draftForAttaching(),owner=lifecycle.current;
    if(!target){track(rows=>rows.map(row=>row.key===item.key?{...row,failed:true}:row));return;}
    track(rows=>rows.map(row=>row.key===item.key?{...row,failed:false}:row));
    uploadStops.current.get(item.key)?.abort();
    const stop=new AbortController(),leave=()=>stop.abort();uploadStops.current.set(item.key,stop);
    owner.signal.addEventListener('abort',leave,{once:true});
    try{
      /* NOT THROUGH `run`: its fifteen seconds are for a JSON round trip, and
         a 25 MB photo on a phone's connection can take longer than that. The
         page's own lifetime and this chip's × still call it off while it is
         presigning; after that it finishes, and lands below. */
      const row=await uploadMessageAttachment({profile:scope.profileId,conversationId:id??target.conversationId!,messageId:target.id,file:item.file,contentType:item.contentType,type:item.type,...(item.name?{name:item.name}:{})},stop.signal);
      /* × WHILE IT WAS ON ITS WAY, OR THE PAGE LEFT — the chip is gone, so
         the row must not come back as one; it is discarded, as × would have
         discarded it, rather than left staged against this message's caps. */
      if(!mine(owner)||!wanted(item.key)){void discardMessageAttachment(row.id,{profile:scope.profileId}).catch(()=>undefined);return;}
      localFiles.current.set(row.id,item.file);holdBytes(row.id,item.file);
      track(rows=>rows.filter(other=>other.key!==item.key));
      const current=draftRef.current;
      /* The message moved on while this was uploading (it was sent, or
         replaced): the staged row is the server's to sweep, never ours to
         attach to a different message. */
      if(!current||current.id!==target.id||current.pending)return;
      const attached:ConversationDraftAttachment={id:row.id,type:row.type,name:row.name,contentType:row.contentType,size:row.size};
      keep({...current,updatedAt:Date.now(),attachments:[...(current.attachments??[]),attached]});
    }catch{if(mine(owner)&&!stop.signal.aborted)track(rows=>rows.map(row=>row.key===item.key?{...row,failed:true}:row));}
    finally{owner.signal.removeEventListener('abort',leave);if(uploadStops.current.get(item.key)===stop)uploadStops.current.delete(item.key);}
  };
  /* × ON A CHIP STILL ON ITS WAY: off the box at once, and so out of the
     count below — a removed upload still finishing must not hold a place a
     new pick could take. Its request is called off if it has not started
     sending; otherwise it finishes and `upload` discards what it made. */
  const dropUpload=(key:string)=>{track(rows=>rows.filter(row=>row.key!==key));uploadStops.current.get(key)?.abort();uploadStops.current.delete(key);};
  /* WANTED ONES ONLY: what is on the draft and the chips still showing. */
  const attachedCount=(draft?.attachments?.length??0)+uploads.length;
  const occupied=()=>(draftRef.current?.attachments?.length??0)+uploadsRef.current.length;
  const pick=async(files:File[],door:'photo'|'file')=>{
    setAttachNote(null);
    const vacant=MAX_MESSAGE_ATTACHMENTS-occupied();
    if(files.length>vacant)setAttachNote('worldAttachLimit');
    for(const file of files.slice(0,Math.max(0,vacant))){
      try{const checked=await checkPick(file,door);
        /* SIX COUNTED AGAIN AT THE MOMENT OF ADDING. `vacant` was counted
           before the sniffing awaited, and a second pick made meanwhile has
           counted the same empty places; the one that arrives second finds
           them taken and says so. */
        if(occupied()>=MAX_MESSAGE_ATTACHMENTS){setAttachNote('worldAttachLimit');break;}
        const item:Upload={key:crypto.randomUUID(),file:checked.file,type:checked.type,contentType:checked.contentType,...(file.name?{name:file.name.slice(0,255)}:{}),failed:false};
        track(rows=>[...rows,item]);void upload(item);}
      catch(reason){setAttachNote(refusalOf(reason));}
    }
  };
  /* × TAKES IT OFF THIS MESSAGE, AND OFF THE SERVER. The upload is discarded
     at once (`DELETE /api/attachments/:id`); if that fails — offline, say — the
     send still deletes every staged row the message did not name, and a daily
     sweep clears week-old ones, so the chip goes either way and nothing is
     said about the miss. */
  const unattach=(attachmentId:string)=>{const current=draftRef.current;if(!current||current.pending)return;
    keep({...current,updatedAt:Date.now(),attachments:(current.attachments??[]).filter(item=>item.id!==attachmentId)});letGoOfBytes([{id:attachmentId}]);
    void discardMessageAttachment(attachmentId,{profile:scope.profileId}).catch(()=>undefined);};

  /* ═══ SPEAKING INTO THE FIELD ═════════════════════════════════════════
     The same hook the notepad uses, pointed at this draft. `use-dictation`
     carries the argument for why the microphone writes WORDS rather than a
     file; here it is simply that a chat has nowhere to put an audio blob.

     THE ANCHOR IS THE CURRENT DRAFT, read through a ref so a sentence
     spoken over one already typed joins it rather than replacing it. */
  const dictation=useDictation(()=>draftRef.current?.content??'',(text)=>edit(text),locale,{scope,surface:id?`chat:${id}`:'chat:new'});
  /* Autofocus belongs to the first opening, not the field remount after
     listening. Let ListeningView restore the mic (or the field if the mic
     has given way to Send), rather than opening the phone keyboard again. */
  const openedListening=useRef(false);
  const first=conversation?.initialPrinciple??(unheard?null:focusPrinciple),canCompose=!id||Boolean(conversation);
  useLongWords(editor,draft?.pending?'':draft?.content??'',canCompose&&!dictation.active);
  useFieldGrows(editor,draft?.pending?'':draft?.content??'',canCompose&&!dictation.active);
  const lineSaysIt=Boolean(sending&&canCompose&&!limitReached&&reply.terminal!=='gone');
  const unsentWaits=Boolean(draft?.pending&&!busy);
  const full=(conversation?.revision??0)>=(generationEnabled?199:200);
  /**
   * WHY SEND CANNOT BE PRESSED, in the order a person would meet the
   * reasons. `null` means it can.
   *
   * This was an inline boolean of eight terms with no way to ask it what it
   * meant, so the button could be dead for half a dozen different causes
   * and looked identical in all of them. `e2e:usability` H7 — "no control
   * is disabled with no reason" — caught it the first time that gate was
   * pointed at a conversation. Naming each cause is what lets the control
   * carry its own reason, and it also makes the condition readable, which
   * eight `||`s were not.
   */
  const whyNoSend = limitReached ? 'worldConversationLimitReached' as const
    /* GONE (404/410) IS GONE: never a Send onto a deleted conversation. The
       notice offers a new chat instead. */
    : reply.terminal === 'gone' ? 'worldConversationReplyGone' as const
    : focusFailed ? 'worldPrincipleUnavailable' as const
    : full ? 'worldConversationFull' as const
    : openingFailed&&!draft?.pending ? 'worldConversationOpeningUnavailable' as const
    : loading||openingBusy||id&&generationEnabled===null&&!error ? 'worldChatLoading' as const
    : awaitingReply ? 'worldConversationThinking' as const
    : busy ? 'worldChatSending' as const
    : uploads.some(row=>!row.failed) ? 'worldComposerUploading' as const
    : uploads.length ? 'worldAttachFix' as const
    /* A PHOTO IS A MESSAGE. Founder: "photo-only messages allowed" — words
       or at least one attachment, and the server accepts '' then. */
    : !draft?.content.trim()&&!draft?.attachments?.length ? 'worldConversationNeedsWords' as const
    /* A paste over the limit was cut at it without a word (2026-12-29). */
    : (draft?.content.length??0)>MESSAGE_LETTERS ? 'worldConversationTooLong' as const
    : null;
  const replyNotice=movedOn?null:reply.terminal==='gone'?'worldConversationReplyGone' as const
    :reply.behind?'worldConversationReplyBehind' as const
    :reply.stopped?'worldConversationReplyCheckStopped' as const
    :reply.error?'worldConversationReplyCheckFailed' as const
    :reply.state?.held&&reply.state.resting?'chatRests' as const
    :reply.state?.held||reply.comes?'worldConversationReplyLimit' as const
    :reply.again?null
    :reply.state?.phase==='failed'||reply.state?.phase==='stale'&&reply.state.messageId&&latestMessage?.role==='user'?(openerFailed?null:'worldConversationReplyFailed' as const)
    :reply.state?.phase==='stopped'?'worldConversationReplyStopped' as const:null;
  /* THE MIC AND THE ＋, rendered once and placed by whoever has room for
     them: the bar's lent group when there is one, this footer when not. */
  const vacant=MAX_MESSAGE_ATTACHMENTS-attachedCount;
  /* ON A PHONE, VOICE AND SEND SHARE ONE PLACE, as a phone's chat apps do:
     the mic while there is nothing to send, "Send" once there is (or
     while a send or a reply is under way). A desk shows both. */
  const mic=<button type="button" data-listen-mic=""
        /* Only ever drawn while not listening: the bar gives way to
           ListeningView, whose Done ends it. */
        className="waka-dock-tool chat-dictate"
        aria-label={say('worldComposerDictate')} title={say('worldComposerDictate')}
        disabled={busy||draft?.pending}
        onClick={()=>{openedListening.current=true;dictation.start();}}>
        <HomeActionIcon kind="record"/></button>;
  const micInSendsPlace=mobile&&dictationAvailable()&&whyNoSend==='worldConversationNeedsWords'&&!draft?.pending&&!(replyPending&&!openerPending);
  /* PHOTOS, VOICE, FILE (2026-11-30): the save page's order, on the
     notepad's own pair; Voice between them. At the server's cap the attach
     presses dim and their title is the reason. */
  /* ON A PHONE, ONE PLUS (founder, 2026-12-26: "not simplifying enough"). A
     phone's own chooser already offers its photos, its camera and its files
     from one press, so Photos and a "···" holding File were two controls for
     it. A photo picked there is still sent as a photo (`checkPick`). */
  /* A PICTURE DROPPED OR PASTED ON A CHAT GOES ON THE MESSAGE (2026-12-29), by
     the bar's own two presses; it did nothing, or the browser opened it. A
     drag begun on this page (one of its own pictures) is not an arrival. */
  const ownDrag=useRef(false);
  const arrived=(event:SyntheticEvent,files:File[])=>{if(!files.length||attachOff||ownDrag.current)return;event.preventDefault();
    for(const door of ['photo','file'] as const){const some=files.filter(file=>file.type.startsWith('image/')===(door==='photo'));if(some.length)void pick(some,door);}};
  const attachOff=!canCompose||busy||Boolean(draft?.pending)||vacant<=0,attachTitle=vacant<=0?say('worldAttachLimit'):undefined;
  const anyFile=useRef<HTMLInputElement>(null);
  const tools=()=>mobile?<>
      <button type="button" className="waka-dock-tool" data-attach="" aria-label={say('worldAddAnything')} title={attachTitle??say('worldAddAnything')} disabled={attachOff}
        onMouseDown={event=>event.preventDefault()} onClick={()=>anyFile.current?.click()}><HomeActionIcon kind="plus"/></button>
      <input ref={anyFile} type="file" hidden multiple accept={FILE_ACCEPT} onChange={event=>{const files=[...event.currentTarget.files??[]];event.currentTarget.value='';if(files.length)void pick(files,'file');}}/>
    </>:<NoteBarAttach photoLabel={say('worldAddPhotos')} fileLabel={say('worldAddFile')} fileWord={say('worldComposeSlashFile')} multiple
      disabled={attachOff} title={attachTitle} between={dictationAvailable()?mic:null}
      onPhotos={files=>{void pick(files,'photo');}} onFiles={files=>{void pick(files,'file');}}/>;
  /* THE CREATURE THINKS WHILE A REPLY IS COMING: once your words have
     landed and WAKA is answering, not while they are still on their way. */
  /* ═══ AN EMPTY CHAT IS THE CREATURE, ASKING (founder, 2026-11-30) ═══════
     Until the first message is on its way, the creature stands in the middle
     of the screen in its light, its cream bubble saying "What's on your
     mind?"; once something is sent it
     settles small at the top and the transcript begins under it. */
  /* ABOUT A LINE, IT IS ALREADY A CHAT (founder, 2026-12-26, of a whole read
     in the bubble, its head cut off by the top of the screen: "extremely ugly
     and poor ux"). The line is WAKA's first turn, whole, where turns are
     read, and the field is under it. */
  const empty=!conversation?.messages.length&&!sending&&!saying&&!hasOpeningQuote&&!first&&!savedOrigin&&!opener?.ask&&!opener?.sources?.length&&!dictation.active&&!loading&&!error&&!focusFailed&&!openingUnavailable&&!unheard;
  /* It eases to the top only when it leaves the middle (a first message);
     arriving, it is simply where it belongs. */
  /* ═══ WHAT THE CHAT IS ABOUT, AT THE TOP (founder, 2026-12-26) ═══════════
     "chat about this from top of mind leads to this which feels like
     extremely ugly and poor ux." The line and the saves it rests on used to
     arrive as three WAKA turns in the middle of the screen, under a label.
     They are the SUBJECT, not something said: they stand at the top, small,
     and stay there while WAKA asks its question and the person answers.
     A principle the chat began from stands in the same place. */
  /* ═══ WHAT THEY MIGHT ASK NEXT, TO PRESS (founder, 2026-12-28: "help me ask
     better questions, start better conversations … not expect me to do this
     from the very beginning") ═══ Two or three questions in the person's own
     voice, under the line the chat stands on, written ahead with it. A press
     says it: these are the person's words to WAKA, so they stand on the
     person's side. They leave once anything is typed or said.
     REPLACES the quoted-save starters of 2026-12-27 ("이건 왜 저장했어요?")
     and 2026-10's "a press never sends". */
  /* Until WAKA has gone on, or it is known that it cannot (a refusal, a
     question its gate would not let through), theirs are not offered yet. */
  const wakaFirst=goesOn&&(lineExpectsQuestion||openerAsking||openerPending);
  const unsaid=!id&&!conversation&&!saying&&!sending&&!draft?.pending&&!openerAsking&&!error&&!hasOpeningQuote;
  const pressedAsks=new Set([requestedOpener?.say,...(requestedOpener?.asks??[]),...(conversation?.messages??[]).flatMap(message=>message.nextAsks??[])].flatMap(ask=>ask?.trim()?[ask.trim()]:[]));
  /* AND UNDER EACH REPLY THAT ASKS NOTHING BACK (founder, 2026-12-28: "그 이후
     경험도 이상함"): an answer used to end in an empty field. The newest reply's
     own next questions stand where the first ones stood. */
  const newest=conversation?.messages.at(-1),asksOffered=wakaFirst&&!conversation?.messages.length?[]:!id&&!conversation||goesOn&&conversation&&!conversation.messages.length?(requestedOpener?.asks??[]).slice(0,3):newest?.role==='assistant'&&!awaitingReply&&!busy?newest.nextAsks??[]:[];
  const asksShown=!asksNothing&&!unheard&&!saying&&!sending&&!openingUnavailable&&!error&&!dictation.active&&!draft?.content.trim()&&!draft?.attachments?.length&&!uploads.length?asksOffered:[];
  /* UNDER AN ANSWER THEY ARE THE END OF THE THREAD (2026-12-30): they stand over the bar
     while there is room, and under the last word where there is none. MEASURED at 390x664:
     kept over the bar they lay across the inspirations the answer came from. */
  const asksUnder=Boolean(asksShown.length&&conversation?.messages.length);
  const asksRow=asksShown.length?<div className="chat-asks" data-comes={coming&&coming.id===newest?.id?'1':undefined} style={coming?comesStyle(coming):undefined} role="group" aria-label={say('worldAsksLabel')}>
    {asksShown.map(ask=><button key={ask} type="button" className="chat-ask" lang={textLang(ask)} onClick={()=>{nearBottom.current=true;setSaying(ask);}}>{ask}</button>)}
  </div>:null;
  const gone=!goesQuietly&&openingUnavailable&&!id&&!draft?.pending;
  const chatWithoutIt=()=>{const held=draftRef.current;const next:Draft=held?{...held,opening:null,updatedAt:Date.now()}:{id:crypto.randomUUID(),writer:writer.current,content:'',revision:0,pending:false,updatedAt:Date.now(),opening:null};if(keep(next)){setOpeningView(null);setOpeningFailed(false);setOpeningReadFailed(false);setOpeningBusy(false);}};
  const lineBinding=resolvedOpening?.binding??(conversation?.opening||detached?undefined:openingView?.binding);
  const aboutLine=lineBinding?lineBinding.kind==='source'&&(lineBinding.source.kind!=='inspiration'||lineBinding.hunch!==undefined):(!id||!conversation)&&!detached&&(selection?.source?.kind==='top_of_mind_entry'||selection?.source?.kind==='principle'||selection?.source?.hunch!==undefined)&&Boolean(opener);
  const subjectText=aboutLine?opener?.ask?.trim():first?.statement;
  /* The saves a reply used, under it: at most two. */
  /* NEVER THE ONE THE CHAT STANDS ON (2026-12-28): it is whole at the top, and
     every reply about it put it there again under "My inspirations". */
  const standsOn=savedOrigin?.id??(!hasOpeningQuote?undefined:lineBinding?.kind==='source'&&lineBinding.source.kind==='inspiration'?lineBinding.source.id:requestedOpener?.inspirationId);
  const usedSaves=(message:ApiConversation['messages'][number])=>message.role!=='assistant'?[]:citedOnce(message.citations??[]).filter(row=>row.id!==standsOn).slice(0,2);
  /* ASKED FOR ONCE, WHEN THE CHAT OPENS ON SOMETHING: a line, a principle,
     or a save with nothing said about it yet. The chat is made now so the
     question has somewhere to arrive; refused (nothing to ask from, replies
     off) leaves this an ordinary new chat where the person speaks first. */
  /* ═══ A THOUGHT SENT HERE BY MISTAKE BECOMES A SAVE IN ONE PRESS ══════════
     Home's one box sends a question to chat and a thought to a save
     (2026-12-26), so a thought can land here. The person's LATEST message
     carries one quiet mark; pressing it saves those words as a save and the
     mark lights and stays lit. Nothing is said, and the message stays where
     it is. The save is keyed by the message, so a second press or a lost
     answer is the same save, never a second one. Law 1: the mark is the
     save glyph and it saves; law 2's way back is the save's own delete. */
  const [keptWords,setKeptWords]=useState<Record<string,'saving'|'saved'>>({});
  const keepWords=async(message:{id:string;content:string})=>{
    if(keptWords[message.id]||!message.content.trim())return;
    setKeptWords(current=>({...current,[message.id]:'saving'}));
    try{const made=await createInspiration({text:message.content.trim(),source:'app',arrivedVia:'chat'},{profile:scope.profileId,requestId:message.id});onKeptWords?.(made);
      setKeptWords(current=>({...current,[message.id]:'saved'}));}
    catch{setKeptWords(current=>{const {[message.id]:_gone,...rest}=current;return rest;});}
  };
  useEffect(()=>{
    if(!saying||loading||openingBusy||working.current)return;
    if(draftRef.current?.content.trim()){setSaying(null);return;}
    /* The line it was about is gone, so the question is not left behind. A
       subject that only failed to load can be tried again with it. */
    if(openingFailed&&!openingReadFailed){setSaying(null);return;}
    edit(saying);setSaying(null);
    if(!openingFailed)void save();
  },[saying,loading,openingBusy,openingFailed,openingReadFailed]);
  const lastOwnId=[...(conversation?.messages??[])].reverse().find(message=>message.role==='user'&&message.content.trim()&&!message.onlyAnswer)?.id;
  const askedOpener=useRef(false);
  useEffect(()=>{
    /* A question already said, or offered to press, under a principle is the
       first turn: WAKA answers it rather than asking one of its own. */
    if(id||askedOpener.current||loading||draftRef.current||initialPrincipleId&&(requestedOpener?.say?.trim()||requestedOpener?.asks?.length))return;
    /* Asked at the press: its answer is taken as it stands, with no wait for
       the list of chats to say replies are on (the server refuses when they
       are not, and no chat is made). */
    if(ahead){
      askedOpener.current=true;setOpenerAsking(true);const owner=lifecycle.current;
      void ahead.chat.then(next=>{if(!mine(owner)||draftRef.current)return;asksHere(next.id);onCreated?.(next);onChoose(next.id);},reason=>{if(mine(owner))setOpenerOff(reason instanceof ApiError&&reason.status!==409?'trouble':'quiet');})
        .finally(()=>{if(mine(owner))setOpenerAsking(false);});
      return;
    }
    if(generationEnabled!==true||openingBusy)return;
    const binding=!detached&&openingView?.available?openingView.binding:undefined;
    const from=binding?.kind==='source'&&(goesOn||!binding.question&&!binding.reaction&&!binding.hunch&&binding.source.kind==='inspiration')?{opening:binding}
      :!selection&&initialPrincipleId&&focusPrinciple?{principleId:initialPrincipleId}:null;
    if(!from){setOpenerOff('quiet');return;}
    askedOpener.current=true;setOpenerAsking(true);const owner=lifecycle.current;
    void run(signal=>openConversationWithQuestion(scope.profileId,crypto.randomUUID(),from,signal))
      .then(next=>{if(!mine(owner)||draftRef.current)return;asksHere(next.id);onCreated?.(next);onChoose(next.id);},reason=>{if(mine(owner))setOpenerOff(reason instanceof ApiError&&reason.status!==409?'trouble':'quiet');})
      .finally(()=>{if(mine(owner))setOpenerAsking(false);});
  },[id,generationEnabled,loading,openingBusy,openingView,focusPrinciple,detached]);
  return wrap(<main ref={root} className="chat-page" data-paper="1" onInput={()=>stands.current?.touched()}
    onDragStart={()=>{ownDrag.current=true;}} onDragEnd={()=>{ownDrag.current=false;}}
    onDragOver={event=>{if(!attachOff&&!ownDrag.current&&event.dataTransfer.types.includes('Files'))event.preventDefault();}}
    onDrop={event=>arrived(event,[...event.dataTransfer.files])} onPaste={event=>arrived(event,pastedFiles(event.clipboardData))}>
    {/* NO ROW ACROSS THE TOP AT ALL. `.chat-top` held "Your memory" and a
        `···` menu, and a comment arguing it was "not a second header" — which
        it was, on a product whose other screens have one bar and two corner
        buttons. The corners are the navigation here as everywhere. */}
    <section className="chat-main" aria-label={say('worldConversationTitle')}>
      {/* ═══ THE ONE YOU ARE TALKING TO, SMALL AT THE TOP (2026-11-30) ═══
          Founder, of the chat beside the new save page: "improve this chat
          experience to match the aesthetics of saving the inspiration", and
          of its X: "I don't like how the close of the chat is on the top
          left when most actions are usually in the center or towards the
          bottom." So nothing stands in the top corners: the creature, in its
          own light, at the top of the column (it shows its thinking while a
          reply is coming), and the way out is "Back to now" in the bar.
          "Past chats" is the one quiet word under it, when there are others. */}
      {/* ═══ THE CREATURE ONLY WHERE NOTHING HAS BEEN SAID (2026-12-26) ═══
          Founder on this screen: "chat experience kinda ugly"; the bar:
          "Every single text and design component must earn its place". It
          stood at the top of every chat in a second, smaller size with
          "Past chats" printed under it. Now there is ONE size, in the empty
          chat only, with nothing under it and no bubble (the field asks);
          once words are on the page the page is theirs. Past chats is one
          quiet mark in the corner, where home keeps its own.
          REPLACES 2026-11-30 "the creature settles small at the top" and
          "Past chats is the one quiet word under the creature". */}
      {/* WITH NOTHING FRESH TO BRING, IT ASKS ABOUT THE LAST TALK (2026-12-29): the
          day after a talk opened on the creature and an empty field. One line in
          its bubble, its answers under it; the field is there as ever. */}
      {empty?<div className="chat-creature" data-empty="1" data-greets={requestedOpener?.greets?'1':undefined}>
        {requestedOpener?.greets?<div className="chat-creature-says chat-gone">
          <span className="chat-gone-line">{requestedOpener.greets.line}</span>
          {requestedOpener.greets.ways?.length?<BubbleActs>{requestedOpener.greets.ways.map(way=><button key={way.word} type="button" className="jar-char-bubble-act" onClick={way.go}>{way.word}</button>)}</BubbleActs>:null}
        </div>:null}
        <Companion size={CREATURE_MARK} label="WAKA"/>{under}</div>:null}
      {/* ═══ WHAT IT WAS ABOUT IS GONE: THE CREATURE SAYS SO (founder,
          2026-12-27: "…이따구면 좀...ㅎ") ═══ This state was an empty page
          with one grey run-on line over the bar. It can still happen
          honestly (the save was deleted in another tab), so it is drawn by
          the rules: the creature at the empty chat's size and place, ONE
          sentence in its bubble, and the way on as a word under it. The way on is a chat without
          that subject; whatever was typed stays in the field. */}
      {gone?<div className="chat-creature" data-empty="1" data-gone="1">
        <div className="chat-creature-says chat-gone" role="status">
          <span className="chat-gone-line">{say(openingReadFailed?'worldConversationOpeningReadFailed':'worldConversationOpeningUnavailable')}</span>
          <BubbleActs><button type="button" className="jar-char-bubble-act" onClick={chatWithoutIt}>{say('worldConversationContinueWithoutOpening')}</button></BubbleActs>
        </div>
        <Companion size={CREATURE_MARK} label="WAKA"/>{under}</div>:null}
      {onPastChats?<button type="button" className="chat-past" aria-label={say('worldPastChats')} onClick={onPastChats}>{/* A WORD, NOT THE BUBBLE GLYPH (2026-12-27): the round Chat on the past-chats list wears home's bubble and means "new chat"; one press away the same glyph here meant "past chats". One glyph, one meaning, so this door is named. */}{say('worldPastChats')}</button>:null}
      {/* NOT WHILE THE MESSAGE'S OWN LINE SAYS IT (2026-12-28): one fact was
          said here and under the message, each with its own Send again. The
          line says it, and the bar's Send again is the one press. */}
      {error&&!lineSaysIt?<div className="chat-notice" role="alert">{error} {movedOn?<button type="button" onClick={()=>onChoose(null)}>{say('worldConversationNew')}</button>:limitReached
        ? onHistory?<button type="button" onClick={onHistory}>{say('worldPastChats')}</button>:null
        : (unsent&&!draft?.pending&&Boolean(draft?.content.trim()||draft?.attachments?.length))||(draft?.pending&&(!id||conversation))?
        /* RETRY ONLY WHERE IT WORKS (review): `save` stops for every reason
           `whyNoSend` names, so a Retry beside one of them was a button that
           did nothing. A conversation that is GONE offers its way out — a new
           one — instead; any other hold offers nothing here, and the send
           button's own title says why. (Sending is the press already
           running: Retry stays, disabled, so it does not blink away.) */
        reply.terminal==='gone'?<button type="button" disabled={busy} onClick={()=>onChoose(null)}>{say('worldConversationNew')}</button>
        :!whyNoSend||whyNoSend==='worldChatSending'?<button type="button" disabled={busy||loading} onClick={()=>void save()}>{say('worldConversationRetry')}</button>:null
        /* A pending message on a conversation that could not be read cannot be
           re-sent (`save` needs the conversation), so the act offered is the
           re-read that brings it back (review): Retry only where it works. */
        :<button type="button" disabled={busy||loading} onClick={()=>void refresh()}>{say('worldRoomHistoryRetry')}</button>}
        {/* THE WAY OUT SITS BESIDE THE FAILURE. When a conversation cannot be
            opened there is no box to type in, so starting a fresh one is the
            only move left — and it used to be a button in a column down the
            side of the page. It belongs next to the sentence that says the
            conversation is gone. */}
        {id&&!conversation&&!movedOn&&!draft?.pending?<button type="button" disabled={busy} onClick={()=>onChoose(null)}>{say('worldConversationNew')}</button>:null}</div>:null}
      {loading&&!subjectText?<div className="chat-waiting chat-waiting--open" role="status"><span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">{say('worldChatLoading')}</span></div>:null}
      {focusFailed?<p className="chat-notice" role="alert">{say('worldPrincipleUnavailable')} <button type="button" onClick={()=>onChoose(null)}>{say('worldConversationNew')}</button></p>:null}
      <div className="jar-conversation-body chat-scroll" ref={body} onScroll={onScroll} onPointerDown={()=>stands.current?.touched()} onWheel={()=>stands.current?.touched()}>
        <div className="chat-transcript">
          {/* WHOSE MEMORY THIS CHAT READS is said once, by the creature's line in
              the empty chat ("This chat only uses what {name} kept"); the
              "What {name} kept" line over it said the same thing again. */}
          {/* The transcript's own top edge, not a feature beside it: a window
              of thirty messages that cannot reach the thirty before it is a
              transcript with its beginning cut off. */}
          {(conversation?.messageWindowStart??1)>1?<div className="chat-earlier"><button type="button" disabled={earlierBusy||busy||loading} onClick={()=>void loadEarlier()}>{say(earlierBusy?'worldChatEarlierLoading':'worldChatEarlierMessages')}</button>{earlierFailed?<p role="alert">{say('worldChatEarlierFailed')}</p>:null}</div>:null}
          {/* WHAT THIS CONVERSATION IS ABOUT, when it was opened from a
              principle. The quote stays because arriving from elsewhere with
              no sign of where you came from is its own confusion; the state
              word under it ("Marked as disputed") went, because a principle's
              standing is the principles surface's sentence to say. */}
          {/* ═══ THE SAVE ON TOP (design E5) ═════════════════════════════
              A chat opened from a save ("Talk about it") carries it as
              `initialInspiration`. It stands on top as what the chat is
              about, and the opening turn that only repeated it is not
              printed again under it — so the first thing said in the chat
              is the creature's question. */}
          {/* A chat that already has words keeps them; its subject is simply not shown. The chat that could not begin on its subject is the creature's to say (`chat-gone`, above). */}
          {openingUnavailable&&id?<p className="chat-reply-status" role="status">{say('worldConversationOpeningUnavailable')}</p>:null}
          {savedOrigin&&!hasOpeningQuote&&!searchedOpening?<div className="chat-topic" data-about="save"><span>{say('worldConversationAboutSave')}</span><blockquote>{savedOrigin.called??(originRepeated?conversation!.messages[0]!.content:savedOrigin.text)}</blockquote></div>:null}
          {/* ═══ THE ONE YOU ARE TALKING TO IS ON SCREEN ════════════════
              Founder, of the home screen: "this is my only favorite screen
              of the experience." Of this one, empty: "nothing here feels
              몽글몽글." The difference between those two sentences was
              standing right here — a conversation with WAKA with no WAKA in
              it, which is a form, and read as one.

              It sits where the first turn will sit, so the first real turn
              replaces it in place and nothing jumps — the seat argument
              above is unchanged.

              AT THE OPENING ONLY. Once there are turns on screen the
              companion is speaking IN them, and a portrait above the
              transcript would be a second claim to the same voice. It holds
              the empty page the way it holds the home screen, and then it
              gets out of the way.

              AND IT STAYS WHILE YOU TYPE. Founder, 2026-10-15, of the page
              going blank on the first keystroke: "till user sends first
              message, keep [it] on." Typing is not a turn yet; the opening
              leaves when the first message is actually on its way. */}
          {/* While the microphone is open the creature stands in the listening
              view below, so the opening steps aside: one creature, not two. */}
          {/* ═══ IT ASKS THE QUESTION IT ASKED ON HOME (founder, 2026-11-12:
              "it should be like the character is asking you that same exact
              question so you respond") ═══ Opened from a bubble's "Chat about
              this", the creature stands with that same question over it, in
              home's bubble, instead of the general line. */}
          {/* THE PORTRAIT THAT HELD THE EMPTY PAGE IS THE CREATURE AT THE TOP
              NOW (2026-11-30): one creature on the page, always there. A
              question it asked on home is its first line below, quietly. */}
          {/* AND ONCE IT HAS STARTED, A CHAT THAT IS NOT ONLY YOURS SAYS SO,
              in one quiet line, so an answer from the agent's memory is
              never read as one from yours. */}
          {conversation?.messages.length&&conversation.perspective==='agent'?
            <p className="chat-with-note">{say('worldConversationEarlierMemory')}</p>:null}
          {/* ═══ THE TRANSCRIPT, ON THE REFERENCE'S MESSAGE ANATOMY ═════
              Founder: "make the chat message list and the chat message
              thing also follow what you see on this AI chat conversation."

              `role="log"` RATHER THAN A BARE LIST. The reference library's
              message-list component is documented as providing 'role="log" with
              aria-live="polite"', and log is the right role for a
              transcript: it tells a screen reader this is a running record
              where new entries arrive at the end, which `aria-live` alone
              on an `<ol>` does not.

              FILLED FOR YOU, GHOST FOR WAKA — the reference's two bubble
              variants, and this surface had already reasoned its way to
              half of it. The old note here is worth keeping because it
              explains why the asymmetry is not decoration: "a container
              implies an utterance and cannot hold a document". Your turns
              are utterances, so they get the container; a reply can run to
              paragraphs, lists and code, so it gets 'ghost' — transparent,
              keeping the alignment padding, exactly as named.

              AND GROUPING, which is the part that was missing entirely.
              Consecutive turns from one speaker tighten their facing
              corners so a run reads as one person continuing rather than
              as two separate sayings. */}
          <p className="sr-only" role="status" data-aloud="">{aloud}</p>
          <div className="chat-messages" role="log" aria-label={say('worldConversationMessages')} aria-live="polite" aria-relevant="additions">
            {/* ═══ THE LINE IS WAKA'S FIRST MESSAGE (founder, 2026-12-28, of
                the bubble over a small creature in a new chat: "이것보단 그냥
                유저 또는 상대방한테 온 텍스트로 보여주는게 나은 듯") ═══ It comes
                from WAKA's side: WAKA is who thought it, and what the person
                might say back already stands on theirs. It is a turn like
                every other, over the bar where the answer will be, and it
                stays where it is when they answer; WAKA stands by it, small, so it
                reads as sent by someone and not as a caption. REPLACES the bubble before
                the first word and the title over the talk after it. */}
            {subjectText?<article className="chat-message chat-lead" data-role="assistant" data-provenance="application" data-run="fl" aria-label={say('worldConversationStartingFrom')}>
              <p className="chat-said">{say('worldConversationWaka')}</p>
              {standsBy||wakaWaits||wakaRests?null:<WakaPlace/>}
              <div className="chat-bubble"><p className="chat-lead-line" lang={textLang(subjectText)}>{subjectText}</p></div>
              {(onAnother||onEmpty)&&unsaid&&!draft?.content.trim()&&!draft?.attachments?.length&&!uploads.length?<div className="chat-lead-ways">
                {onAnother?<button type="button" className="chat-lead-another" onClick={onAnother}>{say('worldAnotherThought')}</button>:null}
                {onEmpty?<button type="button" className="chat-lead-another" data-empties onClick={()=>onEmpty(true)}>{say('worldChatStartEmpty')}</button>:null}
              </div>:null}
            </article>:null}
            {/* ═══ THE CREATURE SENDS IT, IN FULL (founder, 2026-11-12: "it
                should be an actual chat that comes from the other side ...
                because this way it's gonna be cut", then "the inspiration
                should come from the other side, not as me sending it") ═══
                Opened from the review card (gone since 2026-12-29), the chat starts as WAKA's turn:
                your inspiration, whole, as a card it holds up, then its
                question; you reply. Opened from home's bubble (no quote),
                the question stays above your answer once you give one. */}
            {hasOpeningQuote?<article className="chat-message chat-message--shared" data-role="assistant" data-provenance="application" data-run={opener?.ask?'fm':'fl'}>
              <p className="chat-said">{say('worldConversationWaka')}</p>
              <figure className="chat-shared"><figcaption>{say('worldInspirationReviewOriginal')}</figcaption>{opener?.photoId?<SavedPhoto id={opener.photoId}/>:null}{opener?.quote?(opener.wordless?<span className="sr-only">{shownPreview(locale,opener.quote)}</span>:<ConversationText text={opener.quote}/>):null}</figure>
            </article>:null}
            {opener?.ask&&!aboutLine&&!empty&&(hasOpeningQuote||opener.turn||conversation?.messages.length||sending||!loading&&!error&&!dictation.active)?<article className="chat-message" data-role="assistant" data-provenance="application" data-run={hasOpeningQuote?'ml':opener.sources?.length?'fm':'fl'}>
              <p className="chat-said">{say('worldConversationWaka')}</p>
              <div className="chat-bubble"><ConversationText text={opener.ask}/></div>
            </article>:null}
            {/* ═══ WHY?, TOLD IN THE CHAT (founder, 2026-11-12) ═══════════
                After WAKA says the read, it says where it came from: each
                save it rests on, as a card (its picture when it is one),
                and you can ask about any of it. */}
            {opener?.sources?.length&&!aboutLine?<article className="chat-message chat-message--shared" data-role="assistant" data-provenance="application" data-run="ml">
              <p className="chat-said">{say('worldConversationWaka')}</p>
              <div className="chat-bubble"><p>{say('worldReadingWhyLabel')}</p></div>
              {opener.sources.map(row=><figure key={row.id} className="chat-shared">
                {row.photoId?<SavedPhoto id={row.photoId}/>:null}
                {row.wordless&&row.photoId?<span className="sr-only">{shownPreview(locale,row.preview)}</span>:<ConversationText text={shownPreview(locale,row.preview)}/>}
              </figure>)}
            </article>:null}
            {(conversation?.messages??[]).map((message,at,all)=>{
              if(at===0&&originRepeated&&!searchedOpening)return null;
              /* AND THE ONE BEING SENT IS A NEIGHBOUR LIKE ANY OTHER. The
                 draft used to be rendered after this `map` with a fixed
                 `data-run="fl"`, which made a question you had just pressed
                 Send on into a run of its own: a confirmed question with
                 `after === undefined` claimed to be the end of a run, the
                 draft claimed to be the start AND end of another, and two
                 of your own consecutive bubbles printed two metadata rows
                 with a loosened corner between them — against the rule this
                 file quotes and obeys everywhere else. A reviewer's probe,
                 2026-10-11: `got ["user:fl","user:fl"], want ["user:fm",
                 "user:ml"]`. Reachable with replies unconnected, or after a
                 reply is stopped, because Send re-enables with a user
                 message last.

                 Standing it in as `after` rather than appending it to `all`
                 is deliberate: an unconfirmed draft in the array that the
                 keys, the metadata and the window arithmetic all read would
                 be a second kind of message for every one of them to know
                 about. One neighbour test is the whole of what it changes. */
              const before=all[at-1],after=all[at+1]??(sending?{role:'user' as const}:undefined);
              const run=`${before?.role===message.role?'m':'f'}${after?.role===message.role?'m':'l'}`;
              const comes=coming!==null&&coming.id===message.id,said=comes?coming:wereSaid.get(message.id),whole=[message.content,message.followUpQuestion].filter(Boolean).join('\n'),pieced=said?{whole,still:said.still,rest:said.rest}:null;
              return <article key={message.id} className="chat-message" data-message-position={message.position} tabIndex={searchedAt===message.position?-1:undefined} data-role={message.role} data-run={run} data-comes={comes?'1':undefined} style={comes?comesStyle(coming):undefined}>
                <p className="chat-said">{say(message.role==='user'?'worldConversationYou':'worldConversationWaka')}</p>
                {message.id===standsBy&&!wakaWaits&&!wakaRests?<WakaPlace/>:null}
                {/* the label it stood in for goes as the first words come, never a blank between */}
                {comes?<span className="chat-writing-gone" aria-hidden="true">{say(WRITING[lastStage.current])}</span>:null}
                {/* WHAT WAS SENT WITH IT IS ON THE SAME PAPER (2026-11-30): your
                    message is one sheet, its words and then its pictures, as
                    on the save page. A photo-only turn is a sheet of pictures;
                    a reply never has any. */}
                {message.content||message.followUpQuestion||message.attachments?.length?<div className="chat-bubble" onClick={comes?()=>{if(window.getSelection?.()?.isCollapsed!==false)sayRest();}:undefined}>
                  {message.content?<ConversationText text={message.content} comes={pieced?{...pieced,before:''}:undefined}/>:null}{message.followUpQuestion?<ConversationText text={message.followUpQuestion} comes={pieced?{...pieced,before:message.content}:undefined}/>:null}
                  <MessageAttachments attachments={message.attachments??[]} locale={locale}/>
                </div>:null}
                {/* ═══ THE METADATA ROW, ON THE LAST BUBBLE OF A RUN ══════
                    The reference's rule, verbatim: "put metadata in the
                    last ChatMessageBubble metadata slot when the message
                    uses bubbles" and "do not put the same metadata on both
                    a bubble and its enclosing message." A timestamp under
                    every bubble in a run is the repetition the speaker
                    label was already removed for. */}
                {/* THE SAVES THIS REPLY RESTS ON (founder, 2026-12-26: chat is
                    for "thinking with my saves"). At most two, small, and
                    each opens its save. REPLACES 2026-10-10 "References …
                    deleted outright": that was a numbered list of sources
                    and hashes; this is the person's own words, to tap. */}
                {/* A WORD, NOT A MARK (2026-12-28): it was a floppy disk. And a question
                    WAKA wrote for the person to press is not their thought to save. "ㅇㅇ"
                    and "그냥 잘래" are passed over (2026-12-29): the word stays by the last thing
                    they said that has something in it, so a talk can end and still be saved from. */}
                {message.role==='user'&&(message.id===lastOwnId||keptWords[message.id])&&!pressedAsks.has(message.content.trim())&&(!conversation?.still||keptWords[message.id])?<button type="button" className="chat-keep-words" data-kept={keptWords[message.id]==='saved'?'1':undefined}
                  aria-label={say(keptWords[message.id]==='saved'?'worldChatWordsSaved':'worldChatSaveWords')} aria-pressed={keptWords[message.id]==='saved'} disabled={keptWords[message.id]==='saving'}
                  onClick={()=>void keepWords(message)}>{say(keptWords[message.id]==='saved'?'worldChatWordsSaved':'worldSave')}</button>:null}
                {/* Saved before it is answered, or where the talk went on: home, which has the way to somebody, is under this page. */}
                {keptWords[message.id]==='saved'&&helpIn(message.content)?<HelpHere help={helpIn(message.content)!} locale={locale}/>:null}
                {/* AND THEY SAY WHOSE THEY ARE (founder, 2026-12-28: "이것들이 inspiration인것도 티가 하나도 안 나고"): home's words and mark for the same thing. */}
                {usedSaves(message).length?<div className="chat-used"><p className="chat-used-caption"><HomeActionIcon kind="saves"/>{say('worldBarSaves')}</p><ul className="chat-used-saves">{usedSaves(message).map(row=><li key={row.id}>
                  <button type="button" className="chat-save-card" disabled={!onOpenSave} onClick={()=>onOpenSave?.(row.id)}>{row.photoId?<SavedPhoto id={row.photoId} small/>:null}<span className={row.photoId?'sr-only':undefined}>{shownPreview(locale,row.preview??'')}</span></button></li>)}</ul></div>:null}
                {run.endsWith('l')&&message.createdAt?<p className="chat-meta chat-meta--time">{timeOf(Date.parse(message.createdAt),locale)}</p>:null}
              </article>;
            })}
            {/* AND IT IS THE END OF THE RUN, WHICH END BEING THE WHOLE
                QUESTION. It is the last thing on screen, so it takes the
                `l` and the confirmed message above it loses one; and the
                metadata row it keeps is the live status rather than a
                timestamp, which is the one of the two a person waiting on a
                send actually needs. The timestamp is not lost — it returns
                on the confirmed bubble the moment the save lands and this
                row stops being rendered. */}
            {sending?
              <article className="chat-message chat-sending" data-role="user" data-run={`${latestMessage?.role==='user'?'m':'f'}l`}>
                <p className="chat-said">{say('worldConversationYou')}</p>
                {/* What it carries, drawn the way it will be once it lands. */}
                {sending.content||sending.attachments?.length?<div className="chat-bubble">{sending.content?<ConversationText text={sending.content}/>:null}
                  <MessageAttachments locale={locale} attachments={(sending.attachments??[]).map(item=>({...item,conversationId:id??sending.conversationId??'',messageId:sending.id,staged:true,createdAt:new Date(sending.updatedAt).toISOString()}))}/></div>:null}
                {/* On its way is the lights under it; words only when it has not landed. */}
                {busy||lineSaysIt||!error?<p className={`chat-meta${busy&&!longWait?' chat-meta--time':''}`} role={busy?undefined:'status'}>{say(busy?'worldChatSending':waits==='network'?'worldSaveWaits':waits==='turn'?'worldSendsItself':waits?'worldConversationSendsAgain':'worldReviewPending')}</p>:null}
              </article>:null}
            {saying&&!sending?<article className="chat-message chat-sending" data-role="user" data-run="fl">
              <p className="chat-said">{say('worldConversationYou')}</p>
              <div className="chat-bubble"><ConversationText text={saying}/></div>
              <p className="chat-meta chat-meta--time">{say('worldChatSending')}</p>
            </article>:null}
            {/* WHERE THE ANSWER WILL LAND (founder, 2026-12-26: "sending it
                makes it do nothing"): the creature thinking at the top of the page was
                the only sign, and nobody who has just pressed Send looks there. 
                REPLACED, 2026-12-29: the three lights said a machine was working.
                WAKA has come over and leans in to what they just said, and the
                one that stood by its own line above is this one: never two. */}
            {/* THE QUESTION DID NOT COME: one line where it would have stood
                (law 5, "Trouble has one place"), and the field is free. Not under
                WAKA's own word that it is gone, which says the same. */}
            {openerTrouble&&!gone&&!conversation?.messages.length&&!sending?<p className="chat-notice" role="status">{say('worldConversationOpenerFailed')}</p>:null}
            {wakaWaits?<div className="chat-waiting" data-phase={sendInFlight?'sending':'waiting'} data-stage={writingStage} role="status" aria-live="polite">
              <span className="chat-said" aria-hidden="true">WAKA</span><WakaPlace/>
              <div className="chat-thinking">
                <span key={writingStage} className="chat-writing-label" aria-hidden="true">{say(WRITING[writingStage])}</span>
                {/* SAID ONCE (founder's iPhone, 2026-12-10: "sending showing in
                    2 places"). While your message is on its way, its own line
                    says so under the bubble; this row says it only to a screen
                    reader, and shows only what that line does not — that
                    delivery is taking long. */}
                <span className="sr-only">{say(busy&&sending?(longWait?'worldConversationSendWaiting':'worldChatSending'):reply.waiting?'worldConversationReplyWaiting':longWait?'worldConversationLongWait':'worldConversationThinking')}</span>
              </div>
            </div>:null}
            {/* No answer came, or none can: WAKA stands where it was listening. */}
            {wakaRests?<div className="chat-rests"><WakaPlace/></div>:null}
            {empty||gone?null:<ChatWaka does={wakaWaits?'listens':coming?'says':'rests'}/>}
          </div>
          {/* THE ONE OTHER CONTROL ON THE SURFACE, AND IT IS HERE RATHER THAN
              IN THE FOOTER ON PURPOSE: it interrupts this sentence, so it
              stands beside this sentence. The status text keeps the live
              region to itself — a button inside one gets re-announced every
              time the phase changes. */}
          {/* STOP LEFT THIS LINE FOR THE SEND BUTTON. It was here on the
              argument that it "interrupts this sentence, so it stands
              beside this sentence" — which is true and is outweighed by
              where a hand already is. The reference puts send and stop on
              one control in the composer, and a person who wants to
              interrupt a reply is looking at the place they asked for it,
              not at a status line halfway up a scrolling transcript. What
              is left is the status, which keeps the live region to itself
              — a button inside one gets re-announced on every phase. */}

        </div>
        {asksUnder?asksRow:null}
      </div>
      {/* A WAY OUT IN EVERY STATE (review, 2026-11-30): while it loads, when
          it cannot be read, when it is gone, the bar stands with "Back to
          now" even when there is nothing to write into yet. */}
      {canCompose||onClose?<footer className="chat-composer">
        {asksUnder?null:asksRow}
        {/* ═══ THE COMPOSER, ON THE ANATOMY THE REFERENCE SPELLS OUT ══════
            Founder, with a screenshot of the old one: "this is really ugly.
            So can you research some actual components that are used to
            design chat experiences? ... don't necessarily just use this
            code by code, but reference this and modify to match our own
            thing."

            The reference library publishes `ChatComposer` as five named parts, and
            the naming is the useful bit rather than the styling:

              FRAME — groups the body with a status message ABOVE or BELOW
              it. Not inside. That is the fix for the thing this surface got
              wrong twice: a notice that lives in the body moves the field
              when it appears.

              BODY — "rounded, elevated surface containing the header,
              input, and footer". One object, not a row of three.

              INPUT, then FOOTER — "row for caller-supplied footer and send
              actions plus the primary action". The send control belongs
              UNDER the text, not beside it, which is what lets the field
              grow to several lines without the button sliding down with it.

              SEND OR STOP — one control, "circular icon-only", toggling on
              streaming state.

            WHAT WE DO DIFFERENTLY, deliberately. The reference's default is
            `elevation="low"` — a raised surface — and it documents
            `elevation="none"` as "flat, with a text-input-style border and
            focus ring". We take the flat one: this product has exactly one
            floating object per screen and it is the dock, directly beneath
            this. Two raised pills stacked is the "double layer is so weird"
            the founder reported, and the reference happens to ship the
            variant that avoids it. */}
        {canCompose?<>
        {/* WHILE THE LIGHTS ARE SHOWING, THEY ARE THE STATUS (founder,
            2026-12-26; law 4: do not print what the person can already
            see). "Still waiting for the reply…" under three waiting lights
            said it twice, so those two lines are for screen readers only;
            a notice that something FAILED keeps its words and its way on. */}
        {/* ONE THING IS WRONG, SAID ONCE: with no network a message that waits to go already says so. */}
        {generationEnabled&&replyNotice&&!(unsentWaits&&reply.error)?<p className={`chat-reply-status${waitingVisible&&!reply.stopped&&(replyNotice==='worldConversationReplyBehind'||replyNotice==='worldConversationReplyCheckFailed')?' sr-only':''}`} role="status">{say(replyNotice)}
          {replyNotice==='worldConversationReplyFailed' && reply.state?.canRetry && !reply.error && !reply.behind && !reply.stopped ? <button type="button" className="chat-recheck" disabled={reply.busy || busy || Boolean(draft?.pending)} onClick={() => void reply.retry()}>{say(reply.busy ? 'worldConversationRetryingReply' : 'worldConversationRetryReply')}</button> : null}
        </p>:null}
        {/* THE WAY PAST "COULDN'T CHECK", and past the bounded wait running
            out. Both stop polling on purpose; neither may stop the person.
            This reads the reply's progress again — it does not ask for a new
            reply, so it is not one of the regeneration buttons that went. */}
        {generationEnabled&&reply.terminal&&!movedOn?<button type="button" className="chat-recheck" onClick={()=>onChoose(null)}>{say('worldConversationNew')}</button>
          :generationEnabled&&!unsentWaits&&(reply.error||reply.waiting||reply.behind)?<button type="button" className="chat-recheck" onClick={()=>reply.check()}>{say('worldReadingCheckAgain')}</button>:null}
        {/* AND WHEN REPLIES ARE NOT CONNECTED AT ALL, THE SURFACE SAYS SO.
            Every notice above is gated behind `generationEnabled`, correctly
            — but that left the one case where nothing will ever come back as
            the only case the composer was silent about. A person typed, sent,
            and waited on a surface whose whole argument is that you type and
            it answers. Found in a browser, not in the code: an agent probing
            the run grouping could send twice in a row precisely because this
            machine has replies switched off, and the panel never mentioned it.

            A STATUS, NOT A REFUSAL. It deliberately does NOT go through
            `whyNoSend`, which both titles and DISABLES the send button:
            sending still works here and must (the save path permits it and
            passes `requestReply:false`), so the message is kept. Saying "your
            messages are still saved" is the whole point — the words are not
            lost, they just will not be answered yet. */}
        {/* `=== false`, NOT falsy: `null` means the server could not be
            asked, and then "your messages are still saved" was a promise
            about messages that had not been sent (audit f2afcbe2). */}
        {/* Only once something was sent (audit, 2026-11-26): on an empty
            chat "your message is still here" spoke of a message that did not
            exist. */}
        {generationEnabled===false&&(conversation?.messages.length||sending)?<p className="chat-reply-status" role="status">{say('worldConversationRepliesUnavailable')}</p>:null}
        {whyNoSend==='worldConversationTooLong'?<p className="chat-reply-status" role="alert">{say(whyNoSend)}</p>:null}
        {storageFailed&&draft&&!draft.pending?<p className="chat-reply-status" role="alert">{say('worldConversationDraftFailed')}</p>:null}
        {full?<p className="chat-reply-status">{say('worldConversationFull')}</p>:null}
        {/* WHY A PICK WAS NOT ADDED, in the line the box already speaks in —
            a photo that is not one, a file over the cap or off the list, a
            seventh. Cleared by the next pick. */}
        {attachNote?<p className="chat-reply-status" role="status">{say(attachNote)}</p>:null}
        {dictationErrorKey(dictation.error,{engineRefused:dictation.engineRefused})&&!(dictation.hasSavedClip&&dictation.error==='dictation-failed')?<p className="chat-reply-status" role="alert">{say(dictationErrorKey(dictation.error,{engineRefused:dictation.engineRefused})!)}</p>:null}
        {canCompose&&!dictation.active&&dictation.hasSavedClip?<DictationRecoveryBar locale={locale} dictation={dictation}/>:null}
        </>:null}
        {/* ═══ THE NOTEPAD'S BAR, NOT A LOOKALIKE (founder, 2026-11-08) ══════
            "make this bottom for chatting feel EXACTLY like [the notepad's
            note bar]. use the same code so it looks identical." So the chat
            writes into `NoteBar`: the words across the full width, the mic,
            photo and file on the left, and Send as a quiet word on the
            right — dim until there is something to send, never filled.
            Enter still sends; the send path, the chips and the retry are
            this panel's own, unchanged. */}
        {/* ═══ THE SAVE PAGE'S QUICK PAPER AND ITS BAR (2026-11-30) ══════════
            The words are written on a small paper that hugs them (growing
            as they are typed, then scrolling), and under it floats the same
            pill the save page wears: Photos, Voice, File, then "Back to now",
            then Send as the outlined pebble with a lit edge, never filled.
            Enter still sends; the send path, the chips and the retry are
            this panel's own, unchanged. On a phone the bar sits on the
            keyboard (the page follows the visual viewport, above). */}
        {!canCompose||!dictation.active?null:<ListeningView locale={locale} words={draft?.content??''}
          onDone={()=>dictation.stop()} dictation={dictation}/>}
        {/* THE WAY OUT, IN THE MIDDLE OF THE BAR WHERE A HAND ALREADY IS: the
            same handler as Escape and the platform's back. The bar gives way
            only to the listening view, whose Done ends listening. */}
        {canCompose&&dictation.active?null:<ChatBar locale={locale} onBack={onClose} tools={canCompose?tools():undefined}
            above={canCompose?(!draft?.pending&&(draft?.attachments?.length||uploads.length)?<ul className="chat-chips" aria-label={say('worldAttachList')}>
              {(draft?.attachments??[]).map(item=><Chip key={item.id} type={item.type} name={attachmentLabel(locale,item.type,item.name)} size={item.size}
                file={localFiles.current.get(item.id)} attachmentId={item.id} state="ready" locale={locale} onRemove={()=>unattach(item.id)}/>)}
              {uploads.map(item=><Chip key={item.key} type={item.type} name={attachmentLabel(locale,item.type,item.name)} size={item.file.size} file={item.file} state={item.failed?'failed':'uploading'} locale={locale}
                onRemove={()=>dropUpload(item.key)} onRetry={()=>void upload(item)}/>)}
            </ul>:null):undefined}
            action={!canCompose?null:<>
              {micInSendsPlace?mic:replyPending&&!openerPending
                ?<button type="button" className="chat-send chat-send--stop chat-pebble waka-note-bar-action" aria-label={say('worldConversationStop')} title={say('worldConversationStop')}
                   disabled={reply.busy||!reply.state?.requestId} onClick={()=>void reply.stop()}>{say('worldConversationStopWord')}</button>
                :<button type="button" className="chat-send chat-pebble waka-note-bar-action"
                   /* THE SAME CONTROL RETRIES AN UNCERTAIN SAVE: a message whose
                      response was lost is sent again by the press that sends.
                      ITS WORD IS ITS NAME (WCAG 2.5.3): "Send again" shows on
                      the pebble when that is what the press does. */
                   /* NOT WHILE IT IS STILL GOING: a send in flight is not a
                      send to repeat, so "Send again" waits until it stopped
                      (same screenshot: the pill said it under "Sending…"). */
                   aria-label={say(draft?.pending&&!busy?'worldConversationRetry':'worldConversationSendWord')}
                   title={say(whyNoSend??(draft?.pending?'worldConversationRetry':'worldConversationSend'))}
                   disabled={Boolean(whyNoSend)}
                   /* A WORD (2026-12-30; an arrow before): the same "→" sent a message here, let
                      somebody in on a friend's link and put a question. Lit once there is something. */
                   data-ready={whyNoSend?undefined:'1'}
                   onClick={()=>void save()}>{say(draft?.pending&&!busy?'worldConversationRetry':'worldConversationSendWord')}</button>}
            </>}>
            {/* THE WORDS, INSIDE THE PILL: they grow upward with what is
                  typed (six lines, then they scroll). Only where there is
                  something to write into: loading, unreadable or gone, the
                  row is Back and the notice, with no field. */}
              {canCompose?<label className="chat-input-label"><span>{say('worldConversationMessage')}</span><textarea ref={editor} autoFocus={!openedListening.current&&(!mobile||requestedOpener?.empty&&!requestedOpener.greets)/* what WAKA says would be under the keyboard */} dir="auto" lang={textLang(draft?.content)} rows={1} aria-label={say('worldConversationMessage')} placeholder={say('worldConversationWriteHere')} value={draft?.pending?'':draft?.content??''} disabled={busy||draft?.pending} onKeyDown={event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.altKey&&(!mobile||event.metaKey||event.ctrlKey)&&!event.nativeEvent.isComposing&&event.nativeEvent.keyCode!==229&&!event.repeat){event.preventDefault();void save();}}} onChange={event=>edit(event.target.value)}/></label>:null}
          </ChatBar>}
        {/* "CHECK IF IT WAS SENT" WENT (founder, 2026-11-12: "never write
            that"). A save that was not confirmed is read back by the chat
            itself (the effect beside `refresh`), not by a button asking the
            person to do the checking. */}
      </footer>:null}
    </section>
    {/* ═══ THE SIDE PANEL IS GONE, AND SO IS PINNING ══════════════════
        Founder, having used it: "actually for now, let's get rid of the
        side part and referencing inspiration. I'm sorry. Let's get rid of
        it. It's too complicated right now."

        WHAT IT WAS. A drawer beside the transcript for picking one saved
        keep, which the server then pinned into what the reply may read —
        "when the user specifically brings that up then the agent can read
        it." The reason it came out is not that it failed: a chat with a
        picker, a chip, a drawer and a pinned state is four things to
        understand before you can ask a question, on a surface whose whole
        argument is that you type and it answers.

        WHAT SURVIVES, so this is one wiring job rather than a rebuild.
        The SERVER side is built, tested and live: `conversations
        .initialInspirationId`, `POST`/`PATCH` accepting it, and
        `readConversationContext` pinning the keep first in the reply's
        sources — with db tests for the round trip, the cross-profile
        refusal, and the pin reaching the model input. Migration 0070.
        Nothing on the client reaches it.

        AND THE NAMING IS WORTH KEEPING. Founder, mid-thought before
        cutting it: "maybe it should say 'reference and inspiration'
        instead of 'what is this about'." The label was the weakest part
        of what shipped, and that is a better one. */}
  </main>);
}
