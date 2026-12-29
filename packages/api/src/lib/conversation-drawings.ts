/**
 * ═══ A WAKA REPLY, SEEN AS A PICTURE (founder, 2026-12-28) ═══
 *
 * "I feel like Claude does a really good job of using visuals to really help
 * me think better, help me visualize my thoughts, ask the next questions
 * better", "generated upon demand", "I do want to be cautious about the model
 * cost".
 *
 * The drawing of an opened inspiration (`save-drawings.ts`), of a thought in
 * a chat: the same grammar, writer, gates, layout, switch, day limit and
 * rules for forgetting. What differs is what it is made from: what the person
 * said in THIS talk, the reply, and the inspirations that reply and the ones
 * before it stood on, beside the lines home says now and the principles they
 * said yes to.
 *
 * NOTHING IS ASKED FOR UNTIL THE PERSON ASKS. The reply is written, shown and
 * finished first and never waits for this. `worthDrawing` decides in code
 * whether the act stands under the newest reply; pressing it, or having typed
 * "그려 줘", is what puts the one job on the queue.
 *
 * Own human profile only, a chat over their own memory only, and every read
 * by profile, so another person's things can be neither drawn nor shown.
 */
import { and, asc, eq, isNull, lte, sql } from 'drizzle-orm';
import { backgroundJobs, conversationDrawings, conversationMessages, conversations, principles, profiles } from '../db/index.js';
import { liveLinesHome } from './chat-openings.js';
import { conversationMemory } from './conversation-context.js';
import { projectConversationMessages } from './conversation-replies.js';
import { asksForPicture } from './conversation-turn.js';
import type { getDb } from './db.js';
import { isSupportedLocale } from './locales.js';
import type { ModelProvider, SaveDrawingInput } from './model-provider.js';
import { talkDrawingJobKey } from './queue.js';
import { drawingLocale, worthWeaving, type DrawingGateContext, type DrawingKnown } from './save-drawing-gates.js';
import { askForDrawing, drawingsBegun, holdStill, picturesAvailable, SAVE_DRAWING_KNOWN_CHARS, SAVE_DRAWINGS_PER_DAY, saidYesTo, serveDrawing, serveDrawings, sourcesAsDrawn, type SaveDrawingOutcome, type ServedDrawing } from './save-drawings.js';
import { loadSaveMaterials } from './save-material.js';
import { saveExcerpt, saveExcerptSource } from './save-reaction-material.js';
import { worthDrawing } from './talk-drawing-worth.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Reader = Pick<Db, 'select' | 'execute'>;
type Told = Awaited<ReturnType<typeof projectConversationMessages>>[number];

/** The newest things the person said that the writer reads. */
export const TALK_DRAWING_SAID = 4;
/** How much of each of them. */
export const TALK_DRAWING_SAID_CHARS = 400;
/** How much of the reply. */
export const TALK_DRAWING_THOUGHT_CHARS = 700;
/** Inspirations it is offered: the ones this reply stood on, then the ones before. */
export const TALK_DRAWING_INSPIRATIONS = 5;
/** Lines home says now that it is offered. */
export const TALK_DRAWING_LINES = 2;
/** Principles they said yes to that it is offered. */
export const TALK_DRAWING_PRINCIPLES = 3;
/** How far back in a chat a picture reads. */
export const TALK_DRAWING_MESSAGES = 24;

/** What stands under one message: the picture; one on its way; or the act that asks for one, `asked` when they typed it. */
export type TalkPicture = { phase: 'ready'; drawing: ServedDrawing } | { phase: 'drawing' } | { phase: 'offered'; asked: boolean };

/* What they said that still counts: words they took back are not theirs any more. */
const saidIn = (told: readonly Told[]) => { const corrected = new Set(told.map(row => row.correctsMessageId).filter(Boolean)); return told.filter(row => row.role === 'user' && row.content.trim() && !corrected.has(row.id)); };
const citedBy = (row: Told) => row.memoryChanged ? [] : [...new Set(row.citations.filter(one => one.kind === 'inspiration' && one.available && !one.historical).map(one => one.id))];
/** Whether the last of these messages, a reply, may be drawn. */
function worthOf(told: readonly Told[]) {
  const reply = told.at(-1);
  if (reply?.role !== 'assistant' || reply.memoryChanged || told.at(-2)?.role !== 'user') return null;
  const cited = new Set(citedBy(reply)), before = new Set(told.slice(0, -1).filter(row => row.role === 'assistant').flatMap(citedBy).filter(id => !cited.has(id)));
  return told.at(-2)!.content.trim() ? worthDrawing({ said: saidIn(told).map(row => row.content), reply: reply.content, cited: cited.size, citedBefore: before.size }) : null;
}
const oneMessage = (profileId: string, conversationId: string, messageId: string) => and(eq(conversationDrawings.profileId, profileId), eq(conversationDrawings.conversationId, conversationId), eq(conversationDrawings.messageId, messageId));

/** Every picture kept in a chat, and every answer that there is none. */
export const drawingsOf = async (db: Reader, profileId: string, conversationId: string) => db.select().from(conversationDrawings).where(and(eq(conversationDrawings.profileId, profileId), eq(conversationDrawings.conversationId, conversationId)));

/** What stands under each message of a chat being read. Two small reads; no model. */
export async function talkPictures(db: Reader, profileId: string, conversation: { id: string; perspective: string; revision: number }, told: readonly Told[], drawings?: readonly (typeof conversationDrawings.$inferSelect)[]): Promise<Map<string, TalkPicture>> {
  const found = new Map<string, TalkPicture>();
  if (!picturesAvailable() || conversation.perspective !== 'mine' || !told.some(row => row.role === 'assistant')) return found;
  const rows = new Map((drawings ?? await drawingsOf(db, profileId, conversation.id)).map(row => [row.messageId, row]));
  const drawn = told.flatMap(message => { const row = message.role === 'assistant' && !message.memoryChanged ? rows.get(message.id) : undefined; return row?.outcome === 'drawn' ? [row] : []; });
  const reads = await serveDrawings(db, profileId, drawn), gone = new Set<string>();
  reads.forEach((read, at) => { if (read.state === 'ready') found.set(drawn[at]!.messageId, { phase: 'ready', drawing: read.drawing }); else if (read.state === 'gone') gone.add(drawn[at]!.messageId); });
  /* The act stands under the newest reply only, and not right after a reply that has a picture: one at a time. */
  const last = told.at(-1);
  if (last?.role !== 'assistant' || last.position !== conversation.revision || found.has(last.id) || rows.has(last.id) && !gone.has(last.id)) return found;
  const worth = worthOf(told.slice(-TALK_DRAWING_MESSAGES)), before = told.slice(0, -1).filter(row => row.role === 'assistant').at(-1);
  if (!worth || worth === 'likely' && before && found.has(before.id)) return found;
  const [[person], [job]] = await Promise.all([
    db.select({ type: profiles.type }).from(profiles).where(eq(profiles.id, profileId)).limit(1),
    db.select({ status: backgroundJobs.status }).from(backgroundJobs).where(and(eq(backgroundJobs.profileId, profileId), eq(backgroundJobs.idempotencyKey, talkDrawingJobKey(profileId, last.id)))).limit(1)]);
  if (person?.type !== 'human') return found;
  if (job?.status === 'pending' || job?.status === 'running') found.set(last.id, { phase: 'drawing' });
  /* Past the day's limit nothing is offered: an act that cannot be answered is not shown. */
  else if (await drawingsBegun(db, profileId) < SAVE_DRAWINGS_PER_DAY) found.set(last.id, { phase: 'offered', asked: worth === 'asked' });
  return found;
}

/** The chat up to this reply, when the reply is one that may be drawn. */
async function talkUpTo(db: Reader, profileId: string, conversationId: string, messageId: string) {
  const [[profile], [conversation], [target]] = await Promise.all([
    db.select({ locale: profiles.preferredLocale }).from(profiles).where(and(eq(profiles.id, profileId), eq(profiles.type, 'human'))).limit(1),
    db.select().from(conversations).where(and(eq(conversations.profileId, profileId), eq(conversations.id, conversationId), isNull(conversations.deletedAt))).limit(1),
    db.select({ position: conversationMessages.position }).from(conversationMessages).where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.conversationId, conversationId), eq(conversationMessages.id, messageId), eq(conversationMessages.role, 'assistant'))).limit(1),
  ]);
  if (!profile || !conversation || !target) return null;
  const memory = await conversationMemory(db as Db, profileId, conversation);
  if (memory.perspective !== 'mine') return null;
  const messages = await db.select().from(conversationMessages).where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.conversationId, conversationId), lte(conversationMessages.position, target.position), sql`${conversationMessages.position} > ${target.position - TALK_DRAWING_MESSAGES}`)).orderBy(asc(conversationMessages.position));
  const told = await projectConversationMessages(db, profileId, conversationId, messages, memory);
  return { locale: isSupportedLocale(profile.locale) ? profile.locale : 'en-US' as const, told, worth: worthOf(told) };
}
/** Whether this reply is one the person may ask to see. Asked again at the press: what was offered a while ago may not hold now. */
export const mayDrawReply = async (db: Reader, profileId: string, conversationId: string, messageId: string) => Boolean((await talkUpTo(db, profileId, conversationId, messageId))?.worth);

export async function loadTalkDrawingInput(db: Reader, profileId: string, conversationId: string, messageId: string) {
  const talk = await talkUpTo(db, profileId, conversationId, messageId);
  if (!talk?.worth) return null;
  const reply = talk.told.at(-1)!, now = citedBy(reply);
  const before = talk.told.slice(0, -1).filter(row => row.role === 'assistant').reverse().flatMap(citedBy);
  const ids = [...new Set([...now, ...before])].slice(0, TALK_DRAWING_INSPIRATIONS);
  /* "그려 줘" is what they asked, not what is drawn. */
  const said = saidIn(talk.told).map(row => row.content.trim()).filter(text => !asksForPicture(text)).slice(-TALK_DRAWING_SAID).map(text => text.slice(0, TALK_DRAWING_SAID_CHARS));
  if (!said.length) return null;
  const [materials, lines, held] = await Promise.all([loadSaveMaterials(db, profileId, ids), liveLinesHome(db, profileId, TALK_DRAWING_LINES),
    db.select({ id: principles.id, statement: principles.statement }).from(principles).where(saidYesTo(profileId)).orderBy(asc(principles.rank), asc(principles.id)).limit(TALK_DRAWING_PRINCIPLES)]);
  if (ids.some(id => !materials.has(id))) return null;
  const offered: Array<Omit<DrawingKnown, 'n'>> = [
    ...ids.flatMap(id => { const row = materials.get(id)!, words = saveExcerptSource(row) !== 'scene' ? saveExcerpt(row, SAVE_DRAWING_KNOWN_CHARS) : ''; return words && worthWeaving(words, now.includes(id)) ? [{ kind: 'inspiration' as const, id, ground: words }] : []; }),
    ...lines.filter(line => line.text.trim()).map(line => ({ kind: 'line' as const, id: line.id, ground: line.text.trim() })),
    ...held.map(row => ({ kind: 'principle' as const, id: row.id, ground: row.statement.trim() })),
  ];
  const known: DrawingKnown[] = offered.map((row, at) => ({ n: at + 1, ...row })), ground = said.join('\n'), thought = reply.content.trim().slice(0, TALK_DRAWING_THOUGHT_CHARS), locale = drawingLocale(ground, talk.locale);
  const input: SaveDrawingInput = { preferredLocale: locale, material: ground, thought, known: known.map(row => ({ n: row.n, kind: row.kind, words: row.ground })) };
  const context: DrawingGateContext = { ground, voice: ground, locale, known, talk: { thought, stoodOn: new Set(known.filter(row => row.kind === 'inspiration' && now.includes(row.id)).map(row => row.n)) } };
  /* All it was given, as it read then: an idea in the picture may come from any of them. */
  return { input, context, ids, asRead: JSON.stringify([input.material, thought, known.filter(row => row.kind === 'inspiration').map(row => [row.id, row.ground])]) };
}

/** Draws one reply, or records that there is no picture of it. Never throws for the model: pressed again, it is asked for again. */
export async function writeTalkDrawing(db: Db, provider: Pick<ModelProvider, 'drawSave'>, input: { profileId: string; conversationId: string; messageId: string; beforeCommit?: (tx: Tx) => Promise<void> }): Promise<SaveDrawingOutcome> {
  if (!provider.drawSave || !picturesAvailable()) return 'skipped';
  const { profileId, conversationId, messageId } = input;
  const [stored] = await db.select({ id: conversationDrawings.messageId }).from(conversationDrawings).where(oneMessage(profileId, conversationId, messageId)).limit(1);
  if (stored || await drawingsBegun(db, profileId) > SAVE_DRAWINGS_PER_DAY) return 'skipped';
  const loaded = await loadTalkDrawingInput(db, profileId, conversationId, messageId);
  if (!loaded) return 'skipped';
  const settled = await askForDrawing(provider.drawSave.bind(provider), loaded.input, loaded.context);
  if (settled === 'failed') return 'failed';
  const drawn = settled && !('refused' in settled) ? settled : null, outcome = drawn ? 'drawn' as const : settled ? 'refused' as const : 'none' as const;
  return db.transaction(async tx => {
    await input.beforeCommit?.(tx);
    /* The chat still stands, and everything given to the writer still reads the same, under locks an edit waits for. */
    const [chat] = await tx.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.profileId, profileId), eq(conversations.id, conversationId), isNull(conversations.deletedAt))).for('share');
    if (!chat || !await holdStill(tx, profileId, loaded.ids)) return 'skipped';
    if ((await loadTalkDrawingInput(tx, profileId, conversationId, messageId))?.asRead !== loaded.asRead) return 'skipped';
    const sources = await sourcesAsDrawn(tx, profileId, drawn?.from ?? []);
    if (!sources) return 'skipped';
    const written = await tx.insert(conversationDrawings).values({ profileId, conversationId, messageId, outcome, shows: loaded.ids, showsPrinciples: sources.filter(row => row.kind === 'principle').map(row => row.id),
      ...(drawn ? { spec: drawn.spec as unknown as Record<string, unknown>, sentence: drawn.sentence, question: drawn.question, sources } : {}) })
      .onConflictDoNothing().returning({ id: conversationDrawings.messageId });
    return written.length ? outcome : 'skipped';
  });
}

/** One reply's picture as it may be shown now. Not shown once something its reply stood on has changed. */
export async function readTalkDrawing(db: Reader, profileId: string, conversationId: string, messageId: string) {
  const [row] = await db.select().from(conversationDrawings).where(oneMessage(profileId, conversationId, messageId)).limit(1);
  return serveDrawing(db, profileId, row ?? null);
}
export const forgetTalkDrawing = (db: Pick<Db, 'delete'>, profileId: string, conversationId: string, messageId: string) => db.delete(conversationDrawings).where(oneMessage(profileId, conversationId, messageId));
/** It has drawn itself once: from now on it simply stands there. */
export async function markTalkDrawingSeen(db: Db, profileId: string, conversationId: string, messageId: string): Promise<boolean> {
  const seen = await db.update(conversationDrawings).set({ seenAt: new Date() }).where(and(oneMessage(profileId, conversationId, messageId), eq(conversationDrawings.outcome, 'drawn'), isNull(conversationDrawings.seenAt))).returning({ id: conversationDrawings.messageId });
  return seen.length > 0;
}
