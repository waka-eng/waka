import {talkIsWeary} from '../lib/still-days.js';
import { databaseSqlState, safeErrorDiagnostic } from '../lib/error-diagnostics.js';
import {conversationOpeningSchema,openingSelectionSchema,openingIdentity,prepareConversationOpening,projectConversationOpening,resolveConversationOpening} from '../lib/conversation-opening.js';
import {chargeChatRequest,ChatRateLimitError} from '../lib/chat-rate-limit.js';
import {Hono} from 'hono';
import {openingSubjectHash} from '../lib/chat-openings.js';
import {z} from 'zod';
import {and,asc,desc,eq,gte,isNotNull,isNull,sql} from 'drizzle-orm';
import {attachments,conversationMessages,conversationPerspectiveValues,conversationReplyRequests,conversations,inspirationConversationOrigins,inspirations,principles,profiles} from '../db/index.js';
import {getDb} from '../lib/db.js';
import {listedConversation,profileHasStandingChat} from '../lib/conversation-stands.js';
import {lastTalk} from '../lib/last-talk.js';
import {requireAuth,humanSessionsOnly,type AuthEnv} from '../lib/middleware.js';
import {resolveTargetProfile} from './inspirations-tenancy.js';
import {profileQuerySchema} from './inspirations-validation.js';
import {CONVERSATION_LIMITS,conversationCapabilities,conversationMemory,conversationRepliesEnabled,currentConversationReferences,readPerspectiveContext,type ConversationSource} from '../lib/conversation-context.js';
import {CONVERSATION_STARTERS,conversationPreview} from '../lib/conversation-preview.js';
import {ConversationReplyError,conversationReplyWindow,projectConversationMessages,readConversationReference,readConversationReplyState,requestConversationReply,requestsFor,requestConversationReplyInTransaction,requestConversationOpenerInTransaction,stopConversationReply} from '../lib/conversation-replies.js';
import {wakeCommittedBackgroundJobs,warmReplyWorker} from '../lib/queue.js';
import {measurePerformanceStage} from '../lib/performance-stages.js';
import {createConversationApiTiming} from '../lib/conversation-timing.js';
import {together} from '../lib/together.js';
import {personalPrincipleReadable} from '../lib/personal-output.js';
import {PRINCIPLE_MIN_SIGNALS} from '../lib/principle-generation.js';
import {ConversationAttachmentError,MAX_MESSAGE_ATTACHMENTS,conversationAttachmentKeys,linkMessageAttachments,readMessageAttachments} from '../lib/conversation-attachments.js';
import {linkTitle,quotedText} from '../lib/quoted-save.js';
import {findWords} from '../lib/find-words.js';
import {sweepAttachmentObjects,type DeleteAttachmentObjects} from '../lib/attachment-sweep.js';

const uuid=z.string().uuid().transform(value=>value.toLowerCase());
/* PHOTOS AND FILES GO WITH THE MESSAGE (0076). `attachmentIds` name uploads
   already finalized onto this message id (`POST /api/attachments` with
   `{conversationId, messageId}`); the send links them in its own transaction.
   Words are optional only when something is attached — the CHECK cannot see
   the attachments table, so this refine and the link below are the rule. */
const attachmentIdsInput=z.array(uuid).min(1).max(MAX_MESSAGE_ATTACHMENTS).refine(ids=>new Set(ids).size===ids.length,'An attachment is included twice');
const messageFields=z.object({id:uuid,content:z.string().max(CONVERSATION_LIMITS.inputCharacters),revision:z.number().int().min(0).max(CONVERSATION_LIMITS.messages),requestReply:z.boolean().optional(),correctsMessageId:uuid.optional(),attachmentIds:attachmentIdsInput.optional()}).strict();
const wordsOrAttachments=(value:{content:string;attachmentIds?:string[]})=>value.content.trim().length>0||Boolean(value.attachmentIds?.length);
const messageInput=messageFields.refine(wordsOrAttachments);
const firstMessageInput=messageFields.omit({revision:true,correctsMessageId:true}).refine(wordsOrAttachments);
/** A photo-only message stores exactly '' — never whitespace the CHECK would refuse. */
const storedContent=(content:string)=>content.trim().length>0?content:'';
const sameAttachments=(existing:ReadonlyArray<{id:string}>,requested:string[]|undefined)=>
  existing.map(row=>row.id).sort().join()===[...(requested??[])].sort().join();
type ConversationEnv=AuthEnv&{Variables:{conversationProfileId:string}};
class ConversationError extends Error{constructor(message:string,readonly status:400|404|409|410|429,readonly code?:string){super(message);}}
type MessageWindow={from?:number;limit?:number};
function messageWindow(from?:string,limit?:string):MessageWindow|undefined{
  if(from===undefined&&limit===undefined)return undefined;
  if(from!==undefined&&limit!==undefined)throw new ConversationError('Choose one message window.',400);
  const value=Number(from??limit);if(!Number.isInteger(value)||value<1||value>200)throw new ConversationError('Invalid message window.',400);
  return from!==undefined?{from:value}:{limit:value};
}
function messageWindowStart(revision:number,window:MessageWindow){
  const start=window.from??Math.max(1,revision-window.limit!+1);
  if(start>Math.max(1,revision))throw new ConversationError('Invalid message window.',400);return start;
}
function windowedConversation<T extends{revision:number;messages:Array<{position:number;id:string}>}>(row:T,window?:MessageWindow,anchorId?:string){
  if(!window)return row;const start=messageWindowStart(row.revision,window);
  const first=Math.min(start,row.messages.find(message=>message.id===anchorId)?.position??start);
  return {...row,messageWindowStart:first,messages:row.messages.filter(message=>message.position>=first)};
}
type Db=ReturnType<typeof getDb>;
type Reader=Pick<Db,'select'|'execute'>;
/** `oneSnapshot`: the caller's transaction is repeatable read, so everything read here is of one moment. */
async function readConversation(db:Reader,profileId:string,id:string,window?:MessageWindow,oneSnapshot=false){
  return measurePerformanceStage('reply_read','conversation',async()=>{
  const [row]=await db.select().from(conversations).where(and(eq(conversations.id,id),eq(conversations.profileId,profileId)));
  if(!row)throw new ConversationError('Conversation not found.',404);
  if(row.deletedAt)throw new ConversationError('This conversation was deleted.',410);
  const start=window?messageWindowStart(row.revision,window):1;
  /* Nothing below needs the next, so they are asked for together. */
  const messages=db.select().from(conversationMessages).where(and(eq(conversationMessages.profileId,profileId),eq(conversationMessages.conversationId,id),gte(conversationMessages.position,start))).orderBy(asc(conversationMessages.position)).limit(CONVERSATION_LIMITS.messages);
  const principle=row.initialPrincipleId?db.select({id:principles.id,statement:principles.statement,state:principles.state}).from(principles)
    .where(and(eq(principles.profileId,profileId),eq(principles.id,row.initialPrincipleId),personalPrincipleReadable(profileId,PRINCIPLE_MIN_SIGNALS))):[];
  /* The chip above the composer: which keep this conversation is pointed at.
   * Trimmed to 120 characters because that is this route's one and only text
   * budget for a label — `GET /` previews a thread with
   * `left(trim(m.content),120)` and `conversationPreview` slices to the same
   * 120 — and a keep's text is unbounded, so handing the whole thing over for
   * a chip would ship kilobytes per read to render one line. The reply reads
   * the full text through `readConversationContext`; this field exists only so
   * the person can see what they picked.
   *
   * No readability predicate, unlike `initialPrinciple` beside it: a principle
   * can be machine-minted and not yet earned enough evidence to be shown, so
   * reading one has a gate. A keep is the person's own saved words with no
   * such state — owner scoping is the entire test, and `eq(profileId)` plus
   * the composite FK are both already carrying it. */
  const pinned=row.initialInspirationId?db.select({id:inspirations.id,text:sql<string>`left(trim(${inspirations.text}),120)`,title:linkTitle()}).from(inspirations)
    .where(and(eq(inspirations.profileId,profileId),eq(inspirations.id,row.initialInspirationId))):[];
  const savedFrom=db.select({messageId:inspirationConversationOrigins.messageId,inspirationId:inspirationConversationOrigins.inspirationId}).from(inspirationConversationOrigins)
    .where(and(eq(inspirationConversationOrigins.profileId,profileId),eq(inspirationConversationOrigins.conversationId,id)));
  const topicOf=window?db.select({role:conversationMessages.role,content:conversationMessages.content}).from(conversationMessages)
    .where(and(eq(conversationMessages.profileId,profileId),eq(conversationMessages.conversationId,id),eq(conversationMessages.role,'user'),sql`length(trim(${conversationMessages.content}))>0`))
    .orderBy(sql`CASE WHEN trim(${conversationMessages.content}) IN (${sql.join(CONVERSATION_STARTERS.map(value=>sql`${value}`),sql`, `)}) THEN 1 ELSE 0 END`,asc(conversationMessages.position)).limit(1):null;
  /* Whose memory it reads, worked out once and handed to the projection, and
     reported as it is now: an agent since removed reads as 'mine'. */
  const [shown,[initialPrinciple],[initialInspiration],saved,topic,memory,opening,asked,media]=await together(()=>messages,()=>principle,()=>pinned,()=>savedFrom,()=>topicOf,()=>conversationMemory(db,profileId,row),()=>projectConversationOpening(db,profileId,row.opening,{oneSnapshot}),()=>row.revision>1?requestsFor(db,profileId,id):undefined,
    ()=>readMessageAttachments(db,profileId,id));
  const told=await projectConversationMessages(db,profileId,id,shown,memory,asked,media);
  return {...row,...(talkIsWeary(shown)?{still:true as const}:{}),opening,perspective:memory.perspective,agentProfileId:memory.agentId,preview:conversationPreview(topic??shown),...(window?{messageWindowStart:start}:{}),initialPrinciple:initialPrinciple??null,initialInspiration:initialInspiration?namedPin(initialInspiration):null,messages:told.map(message=>({...message,savedInspirationIds:saved.filter(item=>item.messageId===message.id).map(item=>item.inspirationId)}))};
  });
}
/** The save a chat stands under. Only a link, it is `called` what the link calls
    itself (`quoted-save.ts`); `text` stays theirs, so an opening turn that only
    repeats it is still known for that. */
function namedPin({title,...pin}:{id:string;text:string;title:string|null}){
  const called=quotedText(pin.text,title);
  return called===pin.text?pin:{...pin,called};
}
/**
 * The keep a conversation is being pointed at must exist AND be this
 * profile's. Checked here rather than left to the composite FK not because the
 * FK is unreliable — it is the thing that makes cross-profile pinning
 * impossible to store — but because its refusal arrives as SQLSTATE 23503,
 * which this route's `onError` does not translate and would therefore report
 * as a 500 "could not be updated". A person picking a keep that was deleted in
 * another tab has made an ordinary mistake and deserves the same 404 the
 * principle start already gives them, not a server error. Belt and braces, in
 * that order: the FK is the invariant, this is the sentence.
 */
async function requireOwnedInspiration(db:Reader,profileId:string,inspirationId:string){
  const [source]=await db.select({id:inspirations.id}).from(inspirations).where(and(eq(inspirations.profileId,profileId),eq(inspirations.id,inspirationId)));
  if(!source)throw new ConversationError('This inspiration is not available.',404);
}

/** What the person said first in a chat, which is what its row is called. */
const firstSaid=(profileId:string)=>sql<string>`coalesce((SELECT left(trim(m.content),120) FROM conversation_messages m
  WHERE m.profile_id=${profileId}::uuid AND m.conversation_id=conversations.id AND m.role='user' AND length(trim(m.content))>0
  ORDER BY CASE WHEN trim(m.content) IN (${sql.join(CONVERSATION_STARTERS.map(value=>sql`${value}`),sql`, `)}) THEN 1 ELSE 0 END,m.position LIMIT 1),'')`;

export const CONVERSATION_SEARCH_LIMIT = 30;
export const CONVERSATION_SEARCH_WINDOW_MS = 60_000;
const SEARCH_LIMITER_MAX_KEYS = 1_000;

interface SearchRateLimitOptions {
  max?: number;
  windowMs?: number;
  now?: () => number;
}

function createSearchRateLimiter(options: SearchRateLimitOptions = {}) {
  const max = options.max ?? CONVERSATION_SEARCH_LIMIT;
  const windowMs = options.windowMs ?? CONVERSATION_SEARCH_WINDOW_MS;
  const now = options.now ?? Date.now;
  const hitsByProfile = new Map<string, number[]>();
  return (profileId: string): { allowed: true } | { allowed: false; retryAfterSeconds: number } => {
    const current = now();
    const cutoff = current - windowMs;
    if (hitsByProfile.size > SEARCH_LIMITER_MAX_KEYS) {
      for (const [key, timestamps] of hitsByProfile) {
        const fresh = timestamps.filter((ts) => ts > cutoff);
        if (fresh.length === 0) hitsByProfile.delete(key);
        else hitsByProfile.set(key, fresh);
      }
    }
    const recent = (hitsByProfile.get(profileId) ?? []).filter((ts) => ts > cutoff);
    if (recent.length >= max) {
      const oldest = recent[0] ?? current;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - current) / 1000));
      hitsByProfile.set(profileId, recent);
      return { allowed: false, retryAfterSeconds };
    }
    recent.push(current);
    hitsByProfile.set(profileId, recent);
    return { allowed: true };
  };
}

export function createConversationRoutes(deps:{getDatabase?:typeof getDb;authMiddleware?:typeof requireAuth;deleteAttachmentObjects?:DeleteAttachmentObjects;searchRateLimit?:SearchRateLimitOptions}={}){
  const checkSearchRate = createSearchRateLimiter(deps.searchRateLimit);
  /* SAID, SET GOING, THEN SHOWN (founder, 2026-12-28: "답변 속도도 너무너무너무
     느리고"). What the person sent is committed; whoever answers it is woken
     at once, and the chat is read for this response beside that, not before
     it. Nothing about the send waits on the read, and a read that fails is a
     lost answer to a kept message: the same id sent again gets it. */
  const answerAccepted=async(profileId:string,id:string,window:MessageWindow|undefined,anchorId:string|undefined,wake:boolean)=>{
    const [,row]=await together(()=>wake?wakeCommittedBackgroundJobs():undefined,()=>database().transaction(tx=>readConversation(tx,profileId,id,undefined,true),{isolationLevel:'repeatable read',accessMode:'read only'}));
    return windowedConversation(row,window,anchorId);
  };
  const routes=new Hono<ConversationEnv>(),database=deps.getDatabase??getDb,sweep=deps.deleteAttachmentObjects??sweepAttachmentObjects;
  routes.use('*',async(c,next)=>{c.header('Cache-Control','private, no-store');await next();});
  routes.use('*',deps.authMiddleware??requireAuth,humanSessionsOnly);
  routes.onError((error,c)=>{
    if(error instanceof ChatRateLimitError){c.header('Retry-After',String(error.retryAfterSeconds));return c.json({error:error.message,code:error.code,retryAfterSeconds:error.retryAfterSeconds},429);}
    if(error instanceof ConversationError)return c.json({error:error.message,...(error.code?{code:error.code}:{})},error.status);
    if(error instanceof ConversationReplyError)return c.json({error:error.message},error.status);
    if(error instanceof ConversationAttachmentError)return c.json(error.body(),error.status);
    const code=databaseSqlState(error);
    if(['23505','40001','40P01','55P03'].includes(code??''))return c.json({error:'The conversation changed. Check your saved messages before retrying.'},409);
    console.error('[conversations]',safeErrorDiagnostic(error));
    return c.json({error:'The conversation could not be updated.'},500);
  });
  routes.use('*',async(c,next)=>{
    const query=profileQuerySchema.extend({from:z.string().optional(),limit:z.string().optional(),after:z.string().optional(),before:z.string().optional(),q:z.string().max(200).optional()}).safeParse(c.req.query());if(!query.success)return c.json({error:'Invalid profile'},400);
    const target=await resolveTargetProfile(database(),c.get('session'),query.data.profile,c.req.method==='GET'?'read':'write');
    if(!target.ok)return c.json(target.body,target.status);c.set('conversationProfileId',target.profileId);await next();
  });
  routes.get('/',async c=>{
    const profileId=c.get('conversationProfileId');
    /* A PAGE AT A TIME (2026-12-28): `limit` rows, then the ones after `before`,
       the last chat already listed. It is looked up as this person's own, so
       another's id lists nothing. Search pages follow the same phrase-first order. */
    const limit=Number(c.req.query('limit')??CONVERSATION_LIMITS.conversations),before=c.req.query('before');
    if(!Number.isInteger(limit)||limit<1||limit>CONVERSATION_LIMITS.conversations||before!==undefined&&!uuid.safeParse(before).success)return c.json({error:'Invalid page'},400);
    const after=before?sql`EXISTS(SELECT 1 FROM conversations last WHERE last.id=${before}::uuid AND last.profile_id=${profileId}::uuid
      AND (${conversations.updatedAt}<last.updated_at OR ${conversations.updatedAt}=last.updated_at AND ${conversations.id}>last.id))`:undefined;
    /* THE PHRASE, THEN EVERY WORD OF IT ANYWHERE IN THE CHAT (2026-12-29): "가게 언제" missed
       "가게를 언제 열까요". Words and particles as for inspirations (`find-words.ts`). `strpos`
       reads no wildcards. The row shows the message that says the most of it. */
    const query=(c.req.query('q')??'').trim().toLowerCase(),words=query?findWords(query):[];
    if (query) {
      const verdict = checkSearchRate(profileId);
      if (!verdict.allowed) {
        c.header('Retry-After', String(verdict.retryAfterSeconds));
        return c.json({ error: 'Too many searches. Try again shortly.', code: 'conversation_search_rate_limited', retryAfterSeconds: verdict.retryAfterSeconds }, 429);
      }
    }
    const said=(low:ReturnType<typeof sql.raw>,word:string)=>sql`strpos(${low},${word})>0`;
    const whole=sql.raw('m.phrase'),low=sql.raw('m.low');
    const hits=query?database().$with('hits').as(database().select({id:sql<string>`m.conversation_id`.as('chat_id'),phrase:sql<boolean>`bool_or(${whole})`.as('has_phrase'),
        match:sql<string>`(array_agg(m.near order by ${whole} desc, m.words desc, m.position))[1]`.as('near_words'),
        matchPosition:sql<number>`(array_agg(m.position order by ${whole} desc, m.words desc, m.position))[1]`.as('match_position')})
      .from(sql`(SELECT m.*,${said(low,query)} AS phrase,${sql.join([sql`0`,...words.map(word=>sql`(${said(low,word)})::int`)],sql`+`)} AS words,
          substring(m.content from greatest(1,coalesce(${sql.join([query,...words].map(word=>sql`nullif(strpos(${low},${word}),0)`),sql`,`)},1)-40) for 180) AS near
        FROM (SELECT conversation_id,position,content,lower(content) AS low FROM conversation_messages WHERE profile_id=${profileId}::uuid OFFSET 0) m) m`)
      .groupBy(sql`m.conversation_id`)
      .having(sql`bool_or(${whole})${words.length?sql` or (${sql.join(words.map(word=>sql`bool_or(${said(low,word)})`),sql` and `)})`:sql``}`)):null;
    const afterSearch=before&&hits?sql`EXISTS(SELECT 1 FROM conversations last INNER JOIN hits last_hit ON last_hit.chat_id=last.id
      WHERE last.id=${before}::uuid AND last.profile_id=${profileId}::uuid AND (
      hits.has_phrase<last_hit.has_phrase OR (hits.has_phrase=last_hit.has_phrase AND
        (${conversations.updatedAt}<last.updated_at OR ${conversations.updatedAt}=last.updated_at AND ${conversations.id}>last.id))))`:undefined;
    const listed=hits?database().with(hits).select({id:conversations.id,profileId:conversations.profileId,updatedAt:conversations.updatedAt,revision:conversations.revision,match:hits.match,matchPosition:hits.matchPosition,phrase:hits.phrase,preview:firstSaid(profileId)})
        .from(conversations).innerJoin(hits,eq(hits.id,conversations.id)).where(and(listedConversation(profileId),afterSearch)).orderBy(desc(hits.phrase),desc(conversations.updatedAt),asc(conversations.id))
      /* What is listed is what `profileHasStandingChat` answers for: one
         predicate, so home's Chat is never drawn onto an empty list. */
      :database().select({id:conversations.id,profileId:conversations.profileId,updatedAt:conversations.updatedAt,revision:conversations.revision,preview:firstSaid(profileId)})
        .from(conversations).where(and(listedConversation(profileId),after)).orderBy(desc(conversations.updatedAt),asc(conversations.id));
    const [found]=await Promise.all([listed.limit(limit+1),warmReplyWorker()]);
    const rows=found.slice(0,limit).map(row=>{const {phrase,...rest}=row as typeof row&{phrase?:boolean};return phrase===false?{...rest,foundBy:'words' as const}:rest;});
    return c.json({profileId,conversations:rows,more:found.length>limit,...conversationCapabilities()});
  });
  /* The one talk WAKA may ask to go on with, or none (`last-talk.ts`). */
  routes.get('/last',async c=>c.json({profileId:c.get('conversationProfileId'),last:await lastTalk(database(),c.get('conversationProfileId'))}));
  routes.post('/opening',async c=>{
    const input=z.union([openingSelectionSchema,z.object({binding:conversationOpeningSchema}).strict()]).safeParse(await c.req.json().catch(()=>null));
    if(!input.success)return c.json({error:'Invalid conversation opening'},400);
    const profileId=c.get('conversationProfileId');
    const opening=await database().transaction(async tx=>{
      const binding='binding' in input.data?input.data.binding:await prepareConversationOpening(tx,profileId,input.data);
      return binding?await projectConversationOpening(tx,profileId,binding,{oneSnapshot:true}):null;
    },{isolationLevel:'repeatable read',accessMode:'read only'});
    if(!opening?.available)return c.json({error:'This opening changed or is no longer available.',code:'conversation_opening_unavailable'},409);
    return c.json({opening});
  });
  routes.post('/',async c=>{
    const window=messageWindow(c.req.query('from'),c.req.query('limit'));
    const input=z.object({id:uuid,principleId:uuid.optional(),inspirationId:uuid.optional(),perspective:z.enum(conversationPerspectiveValues).optional(),agentId:uuid.optional(),firstMessage:firstMessageInput.optional(),opening:conversationOpeningSchema.optional(),requestOpener:z.boolean().optional()}).strict().refine(row=>!row.opening||Boolean(row.firstMessage)||row.requestOpener===true).refine(row=>!row.requestOpener||!row.firstMessage&&Boolean(row.opening||row.principleId||row.inspirationId)).safeParse(await c.req.json().catch(()=>null));if(!input.success)return c.json({error:'Invalid conversation'},400);
    const profileId=c.get('conversationProfileId');let dropped:string[]=[],asked=false;
    const timing=createConversationApiTiming('create',input.data.firstMessage?.requestReply===true&&conversationRepliesEnabled());
    timing.mark('transaction');try{
    const replayed=await database().transaction(async tx=>{try{
      /* The lock, then all that a new chat stands on, in one journey. */
      const [,[existing],[count],bound]=await together(()=>tx.select({id:profiles.id}).from(profiles).where(eq(profiles.id,profileId)).for('update'),
        ()=>tx.select().from(conversations).where(and(eq(conversations.profileId,profileId),eq(conversations.id,input.data.id))),
        ()=>tx.select({n:sql<number>`count(*)::int`}).from(conversations).where(and(eq(conversations.profileId,profileId),isNull(conversations.deletedAt))),
        ()=>input.data.opening?resolveConversationOpening(tx,profileId,input.data.opening,{display:false}):null);
      if(existing){
        if(existing.deletedAt)throw new ConversationError('This conversation was deleted.',410);
        /* A retry is the same create only if it asks for the same memory:
           joining an agent chat from a create that asked for your own (or
           the other way round) would quietly discard what the caller chose. */
        /* Compared as the memory each one means, not column for column: an
           agent id only matters when the perspective is not 'mine', and a
           chat whose agent has since been removed reads as 'mine'. */
        if(openingIdentity(existing.opening)!==openingIdentity(input.data.opening))throw new ConversationError('This conversation already began with a different opening.',409);
        const stored=await conversationMemory(tx,profileId,existing);
        const asked=input.data.perspective&&input.data.perspective!=='mine'&&input.data.agentId?{perspective:input.data.perspective,agentId:input.data.agentId}:{perspective:'mine' as const,agentId:null};
        const removed=existing.perspective!=='mine'&&stored.perspective==='mine';
        if(!removed&&(stored.perspective!==asked.perspective||stored.agentId!==asked.agentId))
          throw new ConversationError('This conversation already began with a different memory.',409);
        const current=await readConversation(tx,profileId,input.data.id);
        if(input.data.firstMessage){
          const first=current.messages[0];
          // Source deletion clears its FK, but cannot make a committed first
          // message impossible to recover. A replay never restores that source.
          //
          // The keep is compared on exactly the same terms as the principle,
          // for exactly the same reason: a create whose words match but whose
          // declared starting point does not is a different create wearing the
          // same id, and joining it would silently discard the caller's
          // intent. The asymmetry both share — a conversation that started
          // from nothing accepts a replay that names a source, but one that
          // started from a source rejects a replay naming another — is
          // deliberate: `null` is "unstated", not "stated as none".
          //
          // ONE KNOWN INTERACTION, recorded because it is not a bug to fix
          // here: a PATCH that re-points the keep makes a later replay of the
          // original create conflict, since the stored value is now the
          // current pick rather than the created one. That window needs a
          // first-send retry to arrive after a switch, and the person cannot
          // switch until the conversation exists — and a 409 here is
          // recoverable by re-reading, whereas storing a created-with value
          // purely to answer replays would add a column nothing else reads.
          if(current.initialPrincipleId!==null&&current.initialPrincipleId!==(input.data.principleId??null)||current.initialInspirationId!==null&&current.initialInspirationId!==(input.data.inspirationId??null)||!first||first.role!=='user'||first.id!==input.data.firstMessage.id||first.content!==storedContent(input.data.firstMessage.content)||!sameAttachments(first.attachments,input.data.firstMessage.attachmentIds))
            throw new ConversationError('This conversation already began with different words.',409);
        }
        timing.observe({requestId:null,revision:current.revision,admission:'replay'});
        return windowedConversation(current,window,input.data.firstMessage?.id);
      }
      /* OPENED AGAIN FROM THE SAME THING, NOT YET ANSWERED: the same chat,
         and the question it already has (founder, 2026-12-26). Nothing new
         is made and nothing is asked for twice; the answer names the chat
         it is, which may not be the id that was sent. */
      if(input.data.requestOpener){
        const waiting=await tx.select().from(conversations).where(and(eq(conversations.profileId,profileId),isNull(conversations.deletedAt),sql`${conversations.revision}<=1`,
          sql`NOT EXISTS(SELECT 1 FROM conversation_messages m WHERE m.profile_id=${profileId}::uuid AND m.conversation_id=${conversations.id} AND m.role='user')`,
          sql`EXISTS(SELECT 1 FROM conversation_reply_requests r WHERE r.profile_id=${profileId}::uuid AND r.conversation_id=${conversations.id} AND r.user_message_id IS NULL)`))
          .orderBy(desc(conversations.updatedAt),asc(conversations.id)).limit(20);
        const again=waiting.find(row=>openingIdentity(row.opening)===openingIdentity(input.data.opening)&&row.initialPrincipleId===(input.data.principleId??null)&&row.initialInspirationId===(input.data.inspirationId??null));
        if(again){timing.observe({requestId:null,revision:again.revision,admission:'replay'});return windowedConversation(await readConversation(tx,profileId,again.id),window);}
      }
      if(count.n>=CONVERSATION_LIMITS.conversations)throw new ConversationError('Conversation limit reached. Delete an old conversation first.',429,'conversation_limit_reached');
      if(input.data.principleId){const [source]=await tx.select({id:principles.id}).from(principles).where(and(eq(principles.profileId,profileId),eq(principles.id,input.data.principleId),personalPrincipleReadable(profileId,PRINCIPLE_MIN_SIGNALS)));if(!source)throw new ConversationError('This principle is not available.',404);}
      if(input.data.inspirationId)await requireOwnedInspiration(tx,profileId,input.data.inspirationId);
      if(input.data.opening&&!bound?.available)throw new ConversationError('This opening changed or is no longer available.',409,'conversation_opening_unavailable');
      const first=input.data.firstMessage;
      // Existing conversations above retain their original binding and idempotent replay.
      // A new conversation always uses its owning profile's memory.
      if ((input.data.perspective && input.data.perspective !== 'mine') || input.data.agentId)
        throw new ConversationError('New conversations use your own memory with WAKA.', 400);
      const perspective = 'mine' as const, agentProfileId = null;
      /* WHAT IT STANDS ON, kept so the same line pressed again finds this chat. */
      const subject=bound?.available&&bound.binding.kind==='source'?bound.context[0]:undefined;
      const subjectHash=bound?.available&&bound.binding.kind==='source'&&bound.binding.hunch?openingSubjectHash('hunch','',bound.ask??''):subject?openingSubjectHash(subject.kind,subject.id,subject.text):input.data.inspirationId?openingSubjectHash('inspiration',input.data.inspirationId,''):null;
      const make=()=>tx.insert(conversations).values({id:input.data.id,profileId,initialPrincipleId:input.data.principleId??null,initialInspirationId:input.data.inspirationId??null,perspective,agentProfileId,opening:input.data.opening??null,subjectHash,revision:first?1:0});
      let charged=false;
      if(first){
        [,,dropped]=await together(make,()=>tx.insert(conversationMessages).values({id:first.id,profileId,conversationId:input.data.id,position:1,role:'user',content:storedContent(first.content)}),
          ()=>linkMessageAttachments(tx,{profileId,conversationId:input.data.id,messageId:first.id,attachmentIds:first.attachmentIds??[]}));
        if(first.requestReply&&conversationRepliesEnabled()){charged=true;await requestConversationReplyInTransaction(tx,profileId,input.data.id,{messageId:first.id,afterRequestId:null},c.get('session').account.id,timing.observe);}
      }
      else await make();
      if(!first&&input.data.requestOpener){const [made]=await tx.select().from(conversations).where(and(eq(conversations.profileId,profileId),eq(conversations.id,input.data.id)));if(made)asked=await requestConversationOpenerInTransaction(tx,profileId,made);
        /* Nothing to ask from (or replies are off): no chat is made, so
           opening and closing a line never fills the list with empty ones.
           The person speaks first, and the chat is made when they do. */
        if(!asked)throw new ConversationError('There is nothing to open this chat with yet.',409,'conversation_opener_unavailable');}
      if(window)messageWindowStart(first?1:0,window);
      if(!charged)await chargeChatRequest(tx,c.get('session').account.id);
      return null;
    }finally{timing.bodyFinished();}});
    timing.mark('resolved');timing.mark('sweep');await sweep(dropped);
    const wake=Boolean(input.data.firstMessage?.requestReply||asked)&&conversationRepliesEnabled();if(wake)timing.mark('wake');
    if(replayed&&wake)await wakeCommittedBackgroundJobs();
    const row=replayed??await answerAccepted(profileId,input.data.id,window,input.data.firstMessage?.id,wake);
    timing.finish(true);return c.json({conversation:row,...conversationCapabilities()});
    }finally{timing.finish();}
  });
  routes.use('/:id/*',async(c,next)=>{if(!uuid.safeParse(c.req.param('id')).success)return c.json({error:'Invalid conversation'},400);await next();});
  routes.get('/:id',async c=>{
    const id=uuid.safeParse(c.req.param('id'));if(!id.success)return c.json({error:'Invalid conversation'},400);
    const window=messageWindow(c.req.query('from'),c.req.query('limit'));
    const [row]=await Promise.all([database().transaction(tx=>readConversation(tx,c.get('conversationProfileId'),id.data,window,true),{isolationLevel:'repeatable read',accessMode:'read only'}),warmReplyWorker()]);
    return c.json({conversation:row,...conversationCapabilities()});
  });
  /**
   * RE-POINT THE CONVERSATION AT A DIFFERENT KEEP, MID-THREAD.
   *
   * Founder: "user can pick an inspiration on the right and then like chat
   * about it" — the rail stays on screen while they talk, so the pick is
   * something they change, not something they declared once at create.
   *
   * PATCH `/:id` and not `POST /:id/inspiration`, because PATCH on the
   * resource is what this codebase already does for a small scoped field
   * change (`principles.ts`, `signals.ts`, `top-of-mind.ts`,
   * `inspirations-editing.ts`, `attachment-transcripts.ts`), and because the
   * field belongs to the conversation rather than being a sub-resource of it.
   * It returns the identical `{conversation, ...capabilities}` envelope that
   * GET and POST return, so the client re-renders from one shape instead of
   * learning a second one for this one write.
   *
   * `inspirationId: null` CLEARS IT, and the schema is `.nullable()` rather
   * than `.optional()` on purpose: an absent key and an explicit null would
   * otherwise be indistinguishable, and "stop talking about this" is a real
   * thing the person does. A strict body with exactly one required key means
   * an empty `{}` is a 400 — it cannot be read as either intent.
   *
   * NO REVISION BUMP. `conversations.revision` is the message count that every
   * concurrent writer compares against (`CONVERSATION_LIMITS.messages`, the
   * position bound, the reply's staleness check); moving it because the rail
   * changed would invalidate an in-flight send that is perfectly valid.
   * `updatedAt` does move, because the thread list is ordered by it and the
   * person did act on this conversation.
   *
   * NOTHING IS RE-GENERATED HERE. Switching the pick changes what the NEXT
   * reply reads; it does not rewrite replies already given, which were
   * grounded in what was pinned at the time and whose citations still prove
   * it. A conversation whose history silently re-interpreted itself when the
   * rail moved would be the world moving without the user moving it.
   */
  routes.patch('/:id',async c=>{
    const id=uuid.safeParse(c.req.param('id'));if(!id.success)return c.json({error:'Invalid conversation'},400);
    const window=messageWindow(c.req.query('from'),c.req.query('limit'));
    const input=z.object({inspirationId:uuid.nullable()}).strict().safeParse(await c.req.json().catch(()=>null));
    // Terse, like this route's sibling 400s ('Invalid conversation', 'Invalid
    // reply request'): a malformed body is unreachable from the interface, so
    // the reader is a client author, not the person. The 404 below is the one
    // a person can actually cause and it is written for them.
    if(!input.success)return c.json({error:'Invalid inspiration choice'},400);
    const profileId=c.get('conversationProfileId');
    const row=await database().transaction(async tx=>{
      // Locked before reading for the same reason Send locks: two rails
      // clicked in two tabs must land in an order, and the one that returns
      // last must return what is actually stored.
      await tx.select({id:conversations.id}).from(conversations).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id.data))).for('update');
      const current=await readConversation(tx,profileId,id.data);
      if(current.initialInspirationId===input.data.inspirationId)return windowedConversation(current,window);
      if(input.data.inspirationId&&current.perspective==='agent')throw new ConversationError('A chat with your agent alone cannot point at your own keep.',400);
      if(input.data.inspirationId)await requireOwnedInspiration(tx,profileId,input.data.inspirationId);
      await tx.update(conversations).set({initialInspirationId:input.data.inspirationId,updatedAt:new Date()})
        .where(and(eq(conversations.profileId,profileId),eq(conversations.id,id.data)));
      return windowedConversation(await readConversation(tx,profileId,id.data),window);
    });
    return c.json({conversation:row,...conversationCapabilities()});
  });
  routes.get('/:id/context',async c=>c.json(await database().transaction(async tx=>{
    const profileId=c.get('conversationProfileId'),row=await readConversation(tx,profileId,c.req.param('id'));
    const lastUser=[...row.messages].reverse().find(message=>message.role==='user');
    const [request]=lastUser?await tx.select({sources:conversationReplyRequests.contextSources}).from(conversationReplyRequests)
      .where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,row.id),eq(conversationReplyRequests.userMessageId,lastUser.id)))
      .orderBy(desc(conversationReplyRequests.createdAt),desc(conversationReplyRequests.id)).limit(1):[];
    if(request?.sources){
      const memory=await conversationMemory(tx,profileId,row);
      const sources=(await currentConversationReferences(tx,memory,request.sources)).filter((source):source is ConversationSource=>source!==null);
      const bound=(kind:ConversationSource['kind'],remaining:number)=>sources.filter(source=>source.kind===kind).flatMap(source=>{
        if(remaining<=0)return [];const text=source.text.slice(0,remaining);remaining-=text.length;
        return [{...source,text,truncated:source.truncated||text.length<source.text.length}];
      });
      return {profileId,principles:bound('principle',8000),reading:bound('top_of_mind_entry',4000),inspirations:bound('inspiration',4000),...conversationCapabilities()};
    }
    // The words the reply would search with — its own selection of the
    // transcript, not every message this read happens to hold.
    return readPerspectiveContext(tx,await conversationMemory(tx,profileId,row),conversationReplyWindow(row.messages).searchQuery,row.initialPrincipleId,row.initialInspirationId);
  },{isolationLevel:'repeatable read',accessMode:'read only'})));
  routes.post('/:id/messages',async c=>{
    const window=messageWindow(c.req.query('from'),c.req.query('limit'));
    const input=messageInput.safeParse(await c.req.json().catch(()=>null));if(!input.success)return c.json({error:'Write a message of up to 4,000 characters, or add a photo or file.'},400);
    const profileId=c.get('conversationProfileId'),id=c.req.param('id'),content=storedContent(input.data.content);let dropped:string[]=[];
    const timing=createConversationApiTiming('message',input.data.requestReply===true&&conversationRepliesEnabled());
    timing.mark('transaction');try{
    const replayed=await database().transaction(async tx=>{try{
      const [[current],[existing]]=await together(()=>tx.select().from(conversations).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id))).for('update'),
        ()=>tx.select().from(conversationMessages).where(and(eq(conversationMessages.profileId,profileId),eq(conversationMessages.conversationId,id),eq(conversationMessages.id,input.data.id))));
      if(!current)throw new ConversationError('Conversation not found.',404);
      if(current.deletedAt)throw new ConversationError('This conversation was deleted.',410);
      // New IDs need validation, not an already-projected transcript. A replay
      // still compares the exact stored words/correction/attachments and returns
      // the same current projection, without charging or creating another turn.
      if(existing){
        const linked=await readMessageAttachments(tx,profileId,id,[existing.id]);
        if(existing.role!=='user'||existing.content!==content||existing.correctsMessageId!==(input.data.correctsMessageId??null)||!sameAttachments(linked.get(existing.id)??[],input.data.attachmentIds))throw new ConversationError('This message id already holds different words.',409);
        timing.observe({requestId:null,revision:current.revision,admission:'replay'});
        return windowedConversation(await readConversation(tx,profileId,id),window,input.data.id);
      }
      if(current.revision!==input.data.revision)throw new ConversationError('New messages arrived. Check the conversation before sending.',409,'conversation_moved');
      if(current.revision>=(input.data.requestReply&&conversationRepliesEnabled()?CONVERSATION_LIMITS.messages-1:CONVERSATION_LIMITS.messages))throw new ConversationError('This conversation is full. Start another one.',429,'conversation_full');
      if(input.data.correctsMessageId){
        const [corrected]=await tx.select({id:conversationMessages.id}).from(conversationMessages).where(and(eq(conversationMessages.profileId,profileId),eq(conversationMessages.conversationId,id),eq(conversationMessages.id,input.data.correctsMessageId),eq(conversationMessages.role,'assistant')));
        if(!corrected)throw new ConversationError('Choose a reply in this conversation to correct.',409);
      }
      [,dropped]=await together(()=>tx.insert(conversationMessages).values({id:input.data.id,profileId,conversationId:id,position:current.revision+1,role:'user',content,correctsMessageId:input.data.correctsMessageId??null}),
        ()=>linkMessageAttachments(tx,{profileId,conversationId:id,messageId:input.data.id,attachmentIds:input.data.attachmentIds??[]}),
        ()=>tx.update(conversations).set({revision:current.revision+1,updatedAt:new Date()}).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id))));
      if(window)messageWindowStart(current.revision+1,window); // a window that cannot be answered is refused before anything is kept
      /* Counted once, with the request it makes where it makes one. */
      if(input.data.requestReply&&conversationRepliesEnabled())await requestConversationReplyInTransaction(tx,profileId,id,{messageId:input.data.id,afterRequestId:null},c.get('session').account.id,timing.observe);
      else await chargeChatRequest(tx,c.get('session').account.id);
      return null;
    }finally{timing.bodyFinished();}});timing.mark('resolved');timing.mark('sweep');await sweep(dropped);
    const wake=input.data.requestReply===true&&conversationRepliesEnabled();if(wake)timing.mark('wake');
    if(replayed&&wake)await wakeCommittedBackgroundJobs();
    const row=replayed??await answerAccepted(profileId,id,window,input.data.id,wake);
    timing.finish(true);return c.json({conversation:row,...conversationCapabilities()});
    }finally{timing.finish();}
  });
  /* THE REPLY COMES WITH THE NEWS OF IT. `after` is the revision on screen:
     when the chat has moved past it, the chat itself is in this answer, so the
     words do not wait for a second journey. Read after the state, so it is
     never older than what the state says. */
  routes.get('/:id/reply',async c=>{
    const profileId=c.get('conversationProfileId'),id=c.req.param('id'),after=c.req.query('after');
    if(after!==undefined&&!/^\d{1,9}$/.test(after))return c.json({error:'Invalid revision'},400);
    const state=await readConversationReplyState(database(),profileId,id);
    if(after===undefined||state.revision<=Number(after))return c.json(state);
    const window=messageWindow(c.req.query('from'),c.req.query('limit'));
    return c.json({...state,conversation:await database().transaction(tx=>readConversation(tx,profileId,id,window,true),{isolationLevel:'repeatable read',accessMode:'read only'})});
  });
  routes.post('/:id/replies',async c=>{
    const input=z.object({messageId:uuid,afterRequestId:uuid.nullable()}).strict().safeParse(await c.req.json().catch(()=>null));
    if(!input.success)return c.json({error:'Invalid reply request'},400);
    return c.json(await requestConversationReply(database(),c.get('conversationProfileId'),c.req.param('id'),input.data,c.get('session').account.id));
  });
  routes.post('/:id/replies/:requestId/stop',async c=>{
    const requestId=uuid.safeParse(c.req.param('requestId'));if(!requestId.success)return c.json({error:'Invalid reply request'},400);
    return c.json(await stopConversationReply(database(),c.get('conversationProfileId'),c.req.param('id'),requestId.data));
  });
  routes.get('/:id/replies/:requestId/references/:index',async c=>{
    const requestId=uuid.safeParse(c.req.param('requestId')),index=Number(c.req.param('index'));
    if(!requestId.success||!Number.isInteger(index)||index<0||index>2)return c.json({error:'Invalid reference'},400);
    return c.json(await readConversationReference(database(),c.get('conversationProfileId'),c.req.param('id'),requestId.data,index));
  });
  routes.delete('/:id',async c=>{
    const id=uuid.safeParse(c.req.param('id'));if(!id.success)return c.json({error:'Invalid conversation'},400);
    const profileId=c.get('conversationProfileId');let keys:string[]=[];
    await database().transaction(async tx=>{
      const [row]=await tx.select().from(conversations).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id.data))).for('update');
      if(!row)throw new ConversationError('Conversation not found.',404);
      /* The chat's photos and files go with it. Linked rows cascade with
         their messages below; staged ones (uploaded, never sent) have no
         message to cascade from, so they are removed here. The bytes of
         both are swept after commit. */
      keys=await conversationAttachmentKeys(tx,profileId,id.data);
      await tx.delete(attachments).where(and(eq(attachments.profileId,profileId),eq(attachments.conversationId,id.data),isNotNull(attachments.stagedMessageId)));
      await tx.update(conversationReplyRequests).set({status:'stopped',userMessageId:null,assistantMessageId:null,references:[],contextSources:[],followUpQuestion:null,nextAsks:null,contextHash:'',failureCode:null,finishedAt:new Date()})
        .where(and(eq(conversationReplyRequests.profileId,profileId),eq(conversationReplyRequests.conversationId,id.data)));
      await tx.delete(conversationMessages).where(and(eq(conversationMessages.profileId,profileId),eq(conversationMessages.conversationId,id.data)));
      await tx.update(conversations).set({opening:null,deletedAt:row.deletedAt??new Date(),updatedAt:new Date()}).where(and(eq(conversations.profileId,profileId),eq(conversations.id,id.data)));
    });await sweep(keys);
    /* WHETHER ANY CHAT STILL STANDS, answered with the delete: home draws
       its round Chat by this with nothing saved, and must not ask again. */
    return c.json({deleted:true,hasChat:await profileHasStandingChat(database(),profileId)});
  });
  /* DRAWINGS ARE GONE (founder, 2026-12-29). A chat left open since before then may still ask to
     see a reply as a picture, and knows this answer: there is none, and none is coming. */
  routes.on(['GET','POST'],'/:id/messages/:messageId/drawing',c=>c.json({phase:'none' as const},200,{'Cache-Control':'private, no-store'}));
  routes.post('/:id/messages/:messageId/drawing/seen',c=>c.json({seen:false},200));
  return routes;
}
