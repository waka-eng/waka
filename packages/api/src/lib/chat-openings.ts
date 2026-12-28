/**
 * ═══ THE NEXT QUESTIONS, WRITTEN AHEAD AND READ AT ONCE (founder, 2026-12-28)
 *
 * "이거 누르면 대화 이어가는줄 알았는데 아니라 좀 놀랐도 / 체팅 경험 너무
 * 느리고 / its not like ur initiating the convo so idk what to do".
 *
 * Pressing "Chat about this" made the chat and THEN asked a model for the
 * creature's first words, so the page sat on three lights. A chat from a
 * line now opens on the line itself, and what the person might ask next is
 * written when the reading is, kept in `chat_openings`, and served with the
 * line. A press costs no model call.
 *
 * FEW CALLS: the first `OPENING_LINES` lines in home's order; a line that has
 * its row is left alone; one call each and at most one repair. They go
 * through the provider like every other, so the spending ceilings count
 * them. Never fails the job it runs in.
 *
 * NEVER A GENERIC FALLBACK: questions refused twice (`gateOpeningAsks`) are
 * not stored, and nothing stands in for them.
 */
import { and, asc, desc, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import { chatOpenings, conversations, profiles, topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { conversationHash, type ConversationSource } from './conversation-context.js';
import { prepareConversationOpening, resolveConversationOpening } from './conversation-opening.js';
import { asksAreTheirs, ASKS_REPAIR, gateOpeningAsks } from './chat-opening-gates.js';
import type { ConversationOpenerInput, ModelProvider } from './model-provider.js';
import { hiddenLiveLines } from './hidden-lines.js';
import { personalEntryReadable } from './personal-output.js';
import { listedConversation } from './conversation-stands.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'select' | 'execute'>;

/** How many lines of the reading get their next questions: the ones home may say. */
export const OPENING_LINES = 3;

/** What a chat, and a line's stored questions, are filed under: the line's words, or the save's id. */
export const openingSubjectHash = (kind: 'top_of_mind_entry' | 'inspiration', id: string, text: string) =>
  conversationHash(['chat_opening', kind, kind === 'inspiration' ? id : text.trim()]);

/** The live lines home says, in home's order: pinned, else first. */
export const liveLinesHome = async (db: Reader, profileId: string, limit: number) => { const hidden = (await hiddenLiveLines(db, profileId)).map(line => line.id); return db.select({ id: topOfMindEntries.id, text: topOfMindEntries.body }).from(topOfMindEntries)
  .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
  .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'), isNull(topOfMindEntries.dismissedAt), personalEntryReadable(profileId), hidden.length ? notInArray(topOfMindEntries.id, hidden) : undefined))
  .orderBy(sql`${topOfMindEntries.pinnedAt} IS NULL`, asc(topOfMindEntries.sortOrder), asc(topOfMindEntries.id)).limit(limit); };

export interface ServedOpening { id: string; asks: string[] }
export interface StandingOpening extends ServedOpening { subjectHash: string; line: string }
/** The stored questions whose saves are all still in memory. Reads only. */
export async function readStandingOpenings(db: Reader, profileId: string, hashes?: readonly string[]): Promise<StandingOpening[]> {
  if (hashes && !hashes.length) return [];
  const out = (id: typeof chatOpenings.inspirationId | typeof chatOpenings.otherInspirationId) => sql`NOT EXISTS(SELECT 1 FROM inspirations i WHERE i.profile_id=${chatOpenings.profileId} AND i.id=${id} AND i.memory_excluded_at IS NOT NULL)`;
  /* Questions that sound like WAKA asking them are written again, not offered. */
  return (await db.select({ id: chatOpenings.id, asks: chatOpenings.asks, subjectHash: chatOpenings.subjectHash, line: chatOpenings.line })
    .from(chatOpenings).where(and(eq(chatOpenings.profileId, profileId), hashes ? inArray(chatOpenings.subjectHash, [...hashes]) : undefined, out(chatOpenings.inspirationId), out(chatOpenings.otherInspirationId)))).filter(row => asksAreTheirs(row.asks));
}

/** The next questions written with a save's reaction, while that same line stands
    and every save it rests on is in memory. */
export async function readReactionAsks(db: Reader, profileId: string, inspirationId: string, line: string): Promise<string[] | null> {
  const [found] = await readStandingOpenings(db, profileId, [openingSubjectHash('inspiration', inspirationId, '')]);
  return found?.line === line ? found.asks : null;
}

type OpenerSaves = (db: Reader, profileId: string, pinned: ConversationSource, bound: ConversationSource[]) => Promise<ConversationSource[]>;
type OpenerWork = (pinned: ConversationSource, found: ConversationSource[], at: number, locale: string | null | undefined, asks?: true) =>
  { input: ConversationOpenerInput; saves: ConversationSource[] } | null;

/**
 * Run after a reading publishes and after a save is read, by those jobs; with
 * every line written it asks nothing. Returns how many were written.
 */
export async function writeChatOpenings(db: Db, profileId: string, deps: { provider: Pick<ModelProvider, 'askNextQuestions'>; openerSavesFor: OpenerSaves; openerWork: OpenerWork; now?: Date }): Promise<number> {
  const ask = deps.provider.askNextQuestions?.bind(deps.provider);
  if (!ask) return 0;
  const [owner] = await db.select({ locale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, profileId));
  if (!owner) return 0;
  const locale = owner.locale === 'ko-KR' ? 'ko-KR' as const : 'en-US' as const;
  const lines = await liveLinesHome(db, profileId, OPENING_LINES), hashOf = (line: { id: string; text: string }) => openingSubjectHash('top_of_mind_entry', line.id, line.text);
  /* A line no longer said takes its questions with it. */
  const said = lines.map(hashOf), standing = new Set((await readStandingOpenings(db, profileId, said)).map(row => row.subjectHash));
  const stored = await db.select({ id: chatOpenings.id, subjectHash: chatOpenings.subjectHash, saveId: chatOpenings.inspirationId }).from(chatOpenings).where(eq(chatOpenings.profileId, profileId));
  /* A save's own (`readReactionAsks`) goes with the save, not with the reading. */
  const gone = stored.filter(row => !standing.has(row.subjectHash) && row.subjectHash !== openingSubjectHash('inspiration', row.saveId, '')).map(row => row.id);
  if (gone.length) await db.delete(chatOpenings).where(and(eq(chatOpenings.profileId, profileId), inArray(chatOpenings.id, gone)));
  let written = 0;
  for (const line of lines) {
    if (!line.text.trim() || standing.has(hashOf(line))) continue;
    try {
      const binding = await prepareConversationOpening(db, profileId, { locale, text: line.text, source: { kind: 'top_of_mind_entry', id: line.id, why: true } });
      const resolved = binding ? await resolveConversationOpening(db, profileId, binding, { display: false }) : null;
      if (!resolved?.available) continue;
      const pinned = resolved.context[0]!;
      const work = deps.openerWork(pinned, await deps.openerSavesFor(db, profileId, pinned, resolved.context), (deps.now ?? new Date()).getTime(), locale, true);
      if (!work) continue;
      const first = (await ask(work.input)).asks;
      const asks = gateOpeningAsks(first, line.text) ?? gateOpeningAsks((await ask({ ...work.input, repair: { question: first.join(' '), problems: ASKS_REPAIR } })).asks, line.text);
      if (!asks) { console.info('[chat-opening-gate]', JSON.stringify({ refused: 'asks' })); continue; }
      await db.insert(chatOpenings).values({ profileId, subjectHash: hashOf(line), line: line.text.trim(), asks, inspirationId: work.saves[0]!.id, otherInspirationId: work.saves[1]?.id ?? null }).onConflictDoNothing();
      written += 1;
    } catch { /* A model that did not answer writes nothing: the line stands alone. */ }
  }
  return written;
}

/**
 * ═══ THE CHAT THAT ALREADY STANDS ON A LINE OR A SAVE (founder, 2026-12-28) ═
 * "이거 누르면 대화 이어가는줄 알았는데 아니라 좀 놀랐도": pressing "Chat
 * about this" on a sentence already talked about opened a new, empty chat.
 * This finds the newest chat the person has spoken in that was opened on the
 * same thing: by `subject_hash` (the line's words, so it survives a new
 * reading), or, for chats made before that column, by the id the opening
 * named. Keyed by the id asked for. Only chats "Past chats" lists.
 */
export async function standingChatFor(db: Pick<Db, 'select'>, profileId: string, subjects: ReadonlyArray<{ kind: 'top_of_mind_entry' | 'inspiration'; id: string; text?: string }>): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (!subjects.length) return found;
  const hashes = subjects.map(subject => openingSubjectHash(subject.kind, subject.id, subject.text ?? ''));
  const ids = subjects.map(subject => subject.id);
  const rows = await db.select({ id: conversations.id, subjectHash: conversations.subjectHash, source: sql<string | null>`${conversations.opening}->'source'->>'id'`, inspirationId: conversations.initialInspirationId })
    .from(conversations).where(and(listedConversation(profileId),
      sql`EXISTS(SELECT 1 FROM conversation_messages m WHERE m.profile_id=${profileId}::uuid AND m.conversation_id=${conversations.id} AND m.role='user')`,
      or(inArray(conversations.subjectHash, hashes), inArray(sql`${conversations.opening}->'source'->>'id'`, ids), inArray(conversations.initialInspirationId, ids))))
    .orderBy(desc(conversations.updatedAt), asc(conversations.id)).limit(50);
  for (const [index, subject] of subjects.entries()) {
    const row = rows.find(row => row.subjectHash === hashes[index] || row.source === subject.id || subject.kind === 'inspiration' && row.inspirationId === subject.id);
    if (row) found.set(subject.id, row.id);
  }
  return found;
}
