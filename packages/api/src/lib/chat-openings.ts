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
 * FEW CALLS: the first `OPENING_LINES` lines in home's order, then at most
 * `OPENING_PRINCIPLES_PER_RUN` held principles; one that has its row is left alone; one call each and at most one repair. They go
 * through the provider like every other, so the spending ceilings count
 * them. Never fails the job it runs in.
 *
 * THE ANSWERS COME IN THE SAME CALL (founder, 2026-12-28: "답변 속도도
 * 너무너무너무 느리고"): a pressed question is answered by the press itself
 * (`readyAnswerFor`), with no job and no second call.
 *
 * NEVER A GENERIC FALLBACK: questions refused twice (`gateOpeningAsks`) are
 * not stored, and nothing stands in for them.
 */
import { and, asc, desc, eq, inArray, isNull, ne, notInArray, or, sql } from 'drizzle-orm';
import { notForNow } from './tender.js';
import { chatOpenings, conversations, principles, profiles, topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { conversationHash, readConversationContext, type ConversationSource } from './conversation-context.js';
import { prepareConversationOpening, resolveConversationOpening } from './conversation-opening.js';
import { asksAreTheirs, ASKS_REPAIR, askWords, gateOpeningAsks, offered } from './chat-opening-gates.js';
import { hardProblems, judgeConversationReply, settleConversationReply } from './conversation-reply-gates.js';
import { lineIsKorean } from './save-reaction-gates.js';
import type { ConversationReference } from '../db/index.js';
import type { ReadyAnswers } from '../db/schema-chat-openings.js';
import type { ConversationOpenerInput, ConversationReplyInput, ModelProvider, NextQuestionsResult } from './model-provider.js';
import { unshownLiveLines } from './unshown-lines.js';
import { theirWordsFor } from './person-answers.js';
import { personalEntryReadable, personalPrincipleReadable } from './personal-output.js';
import { PRINCIPLE_MIN_SIGNALS } from './principle-generation.js';
import { principleProposed } from './principle-proposal.js';
import { listedConversation } from './conversation-stands.js';
import { together } from './together.js';
import { weary } from './weary-words.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'select' | 'execute'>;

/** How many lines of the reading get their next questions: the ones home may say. */
export const OPENING_LINES = 3;
/** How many held principles may get theirs in one run of a job. */
export const OPENING_PRINCIPLES_PER_RUN = 2;

type OpeningKind = 'top_of_mind_entry' | 'inspiration' | 'hunch' | 'principle';
/** What a chat, and a line's stored questions, are filed under: the line's words (or the early guess's), the save's id, or a principle's id AND its words. */
export const openingSubjectHash = (kind: OpeningKind, id: string, text: string) =>
  conversationHash(['chat_opening', kind, kind === 'inspiration' ? id : text.trim(), ...(kind === 'principle' ? [id] : [])]);

/** The live lines home says, in home's order: pinned, else first. Never one they put right: home says their words there, and nothing is drawn or asked on the old one. */
export const liveLinesHome = async (db: Reader, profileId: string, limit: number) => { const hidden = (await unshownLiveLines(db, profileId)).map(line => line.id); const rows = await db.select({ id: topOfMindEntries.id, text: topOfMindEntries.body, lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt }).from(topOfMindEntries)
  .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
  .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'), isNull(topOfMindEntries.dismissedAt), personalEntryReadable(profileId), hidden.length ? notInArray(topOfMindEntries.id, hidden) : undefined))
  .orderBy(sql`${topOfMindEntries.pinnedAt} IS NULL`, asc(topOfMindEntries.sortOrder), asc(topOfMindEntries.id));
  const theirs = await theirWordsFor(db, profileId, rows.map(row => ({ ...row, body: row.text })));
  return rows.filter(row => row.lockedAt || row.pinnedAt || !theirs.has(row.text)).slice(0, limit).map(({ id, text }) => ({ id, text })); };

/** The principles a person HOLDS, in their order: never one still asked about, refused, disputed or no longer supported. A person's own only. */
const heldPrinciples = (db: Reader, profileId: string) => db.select({ id: principles.id, text: principles.statement }).from(principles)
  .innerJoin(profiles, eq(profiles.id, principles.profileId))
  .where(and(eq(principles.profileId, profileId), eq(profiles.type, 'human'), isNull(profiles.groupId), personalPrincipleReadable(profileId, PRINCIPLE_MIN_SIGNALS),
    sql`NOT ${principleProposed()}`, isNull(principles.unsupportedAt), ne(principles.state, 'contested')))
  .orderBy(asc(principles.rank), asc(principles.id));

export interface ServedOpening { id: string; asks: string[] }
export interface StandingOpening extends ServedOpening { subjectHash: string; line: string; answers: ReadyAnswers | null }
/** The stored questions whose saves are all still in memory. Reads only. */
export async function readStandingOpenings(db: Reader, profileId: string, hashes?: readonly string[]): Promise<StandingOpening[]> {
  if (hashes && !hashes.length) return [];
  const out = (id: typeof chatOpenings.inspirationId | typeof chatOpenings.otherInspirationId) => sql`NOT EXISTS(SELECT 1 FROM inspirations i WHERE i.profile_id=${chatOpenings.profileId} AND i.id=${id} AND (i.memory_excluded_at IS NOT NULL OR i.tender IS TRUE))`;
  /* Questions that sound like WAKA asking them are written again, not offered. */
  /* One of loss or illness from before that was checked is left out, and the rest stand: nothing is written again for it. */
  return (await db.select({ id: chatOpenings.id, asks: chatOpenings.asks, subjectHash: chatOpenings.subjectHash, line: chatOpenings.line, answers: chatOpenings.answers })
    .from(chatOpenings).where(and(eq(chatOpenings.profileId, profileId), hashes ? inArray(chatOpenings.subjectHash, [...hashes]) : undefined, out(chatOpenings.inspirationId), out(chatOpenings.otherInspirationId)))).filter(row => asksAreTheirs(row.asks)).map(row => ({ ...row, asks: offered(row.asks) }));
}

/** The next questions written with a save's reaction, while that same line stands
    and every save it rests on is in memory. */
export async function readReactionAsks(db: Reader, profileId: string, inspirationId: string, line: string): Promise<string[] | null> {
  const [found] = await readStandingOpenings(db, profileId, [openingSubjectHash('inspiration', inspirationId, '')]);
  return found?.line === line && found.asks.length ? found.asks : null;
}

/**
 * The answers that may be said, each held to every rule a written reply is
 * (`judgeConversationReply`): it rests on a save, quotes only what is there,
 * is short, asks nothing back and is in the line's language. One that is not
 * is left out, and pressing its question asks the writer as before.
 */
export function gateReadyAnswers(asks: readonly string[], written: NextQuestionsResult, line: string, saves: ReadonlyArray<Pick<ConversationSource, 'id' | 'hash' | 'text'>>, locale: ConversationReplyInput['preferredLocale']): ReadyAnswers {
  /* Two can be pressed one after the other, under the line: none says the line, or another answer, again. */
  const said = [line];
  const rows = asks.flatMap(ask => {
    /* By its question: one before it may have been left out. */
    const found = written.answers?.[written.asks.findIndex(row => askWords(row) === ask)];
    if (!found?.answer) return [];
    const input: ConversationReplyInput = { preferredLocale: locale, history: [...said.map(content => ({ role: 'assistant' as const, content })), { role: 'user', content: ask }], groundingExpected: true, sources: saves.map(save => ({ kind: 'inspiration', text: save.text, truncated: false })) };
    const reply = settleConversationReply({ kind: 'reply', answer: found.answer, followUpQuestion: null, citations: found.citations.map(row => ({ sourceNumber: row.saveNumber, quote: row.quote })) }, input);
    if (!reply || /[?？]/u.test(reply.answer) || lineIsKorean(reply.answer) !== lineIsKorean(line) || reply.answer.length * 2 < found.answer.length || hardProblems(judgeConversationReply(reply, input).problems).length) return [];
    said.push(reply.answer);
    return [{ ask, answer: reply.answer, citations: reply.citations.map(row => ({ inspirationId: saves[row.sourceNumber - 1]!.id, quote: row.quote })) }];
  });
  return { grounds: saves.map(({ id, hash }) => ({ id, hash })), rows };
}

/**
 * The answer written ahead for what was just said, or null: ask the writer.
 * Only while everything the person has said in this chat was one of the
 * offered questions (their own words need an answer to THEM), and every save
 * the answers were written from is still in memory and unchanged.
 */
export async function readyAnswerFor(standing: StandingOpening | undefined, history: ConversationReplyInput['history'], current: (references: ConversationReference[]) => Promise<Array<ConversationSource | null>>): Promise<{ answer: string; references: ConversationReference[]; nextAsks: string[] } | null> {
  if (!history.length || !standing?.answers?.rows.length) return null;
  const said = history.filter(row => row.role === 'user');
  if (said.some(row => row.correction || !standing.asks.includes(row.content.trim()))) return null;
  const latest = said.at(-1)!.content.trim(), row = standing.answers.rows.find(row => row.ask === latest);
  if (!row || said.filter(turn => turn.content.trim() === latest).length > 1) return null;
  const saves = await current(standing.answers.grounds.map(ground => ({ kind: 'inspiration' as const, ...ground })));
  /* Nothing written ahead is said over words like these (`weary-words.ts`). */
  if (!saves.length || saves.some(source => !source || weary(source.text))) return null;
  const save = (id: string) => saves.find(source => source!.id === id);
  const references = row.citations.map(({ inspirationId, quote }) => { const source = save(inspirationId), at = source?.text.indexOf(quote) ?? -1;
    return source && at >= 0 ? { kind: source.kind, id: source.id, hash: source.hash, quoteStart: at, quoteLength: quote.length } : null; }).filter(row => row !== null);
  if (!references.length || references.length !== row.citations.length) return null;
  return { answer: row.answer, references, nextAsks: standing.asks.filter(ask => !said.some(turn => turn.content.trim() === ask)).slice(0, 2) };
}

type OpenerSaves = (db: Reader, profileId: string, pinned: ConversationSource, bound: ConversationSource[]) => Promise<ConversationSource[]>;
export type OpenerWork = (pinned: ConversationSource, found: ConversationSource[], at: number, locale: string | null | undefined, asks?: true) =>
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
  const held = await heldPrinciples(db, profileId), heldHash = (row: { id: string; text: string }) => openingSubjectHash('principle', row.id, row.text);
  /* A principle's stand while it is held in these words: edited, disputed or gone, its old ones are among `gone` below. */
  const said = [...lines.map(hashOf), ...held.map(heldHash)], rows = await readStandingOpenings(db, profileId, said), standing = new Set(rows.map(row => row.subjectHash));
  /* Questions from before answers were written with them are written once more. */
  const complete = new Set(rows.filter(row => row.answers).map(row => row.subjectHash));
  const stored = await db.select({ id: chatOpenings.id, subjectHash: chatOpenings.subjectHash, line: chatOpenings.line, saveId: chatOpenings.inspirationId }).from(chatOpenings).where(eq(chatOpenings.profileId, profileId));
  /* A save's own (`readReactionAsks`) goes with the save, not with the reading. */
  /* An early guess's go when the next guess is written (`writeHunchOpening`). */
  const gone = stored.filter(row => !standing.has(row.subjectHash) && row.subjectHash !== openingSubjectHash('inspiration', row.saveId, '') && row.subjectHash !== openingSubjectHash('hunch', '', row.line)).map(row => row.id);
  if (gone.length) await db.delete(chatOpenings).where(and(eq(chatOpenings.profileId, profileId), inArray(chatOpenings.id, gone)));
  /** One subject: one call, at most one repair. Whether the writer was asked, and whether what it wrote stands. */
  const write = async (subject: { text: string; hash: string; source: { kind: 'top_of_mind_entry' | 'principle'; id: string; why?: true } }, stillStands?: () => Promise<boolean>) => {
    let asked = false;
    try {
      const binding = await prepareConversationOpening(db, profileId, { locale, text: subject.text, source: subject.source });
      const resolved = binding ? await resolveConversationOpening(db, profileId, binding, { display: false }) : null;
      if (!resolved?.available) return { asked, written: false };
      const pinned = resolved.context[0]!;
      const work = deps.openerWork(pinned, await deps.openerSavesFor(db, profileId, pinned, resolved.context), (deps.now ?? new Date()).getTime(), locale, true);
      if (!work) return { asked, written: false };
      asked = true;
      let reply = await ask(work.input), asks = gateOpeningAsks(reply.asks, subject.text);
      if (!asks) { reply = await ask({ ...work.input, repair: { question: reply.asks.join(' '), problems: ASKS_REPAIR } }); asks = gateOpeningAsks(reply.asks, subject.text); }
      if (!asks) { console.info('[chat-opening-gate]', JSON.stringify({ refused: 'asks' })); return { asked, written: false }; }
      if (stillStands && !await stillStands()) return { asked, written: false };
      const answers = gateReadyAnswers(asks, reply, subject.text, work.saves, locale), row = { line: subject.text.trim(), asks, answers, inspirationId: work.saves[0]!.id, otherInspirationId: work.saves[1]?.id ?? null };
      await db.insert(chatOpenings).values({ profileId, subjectHash: subject.hash, ...row }).onConflictDoUpdate({ target: [chatOpenings.profileId, chatOpenings.subjectHash], set: row });
      return { asked, written: true };
    } catch { return { asked, written: false }; /* A model that did not answer writes nothing: the line stands alone. */ }
  };
  let written = 0;
  for (const line of lines) {
    if (!line.text.trim() || complete.has(hashOf(line))) continue;
    if ((await write({ text: line.text, hash: hashOf(line), source: { kind: 'top_of_mind_entry', id: line.id, why: true } })).written) written += 1;
  }
  /* A PRINCIPLE THEY HOLD LEADS ON TOO (2026-12-28): a few at a time, once for
     its words. One already talked about goes on with its chat, so it needs none. */
  const waiting = held.filter(row => row.text.trim() && !standing.has(heldHash(row)));
  const talked = await standingChatFor(db, profileId, waiting.map(row => ({ kind: 'principle' as const, ...row })));
  let turns = OPENING_PRINCIPLES_PER_RUN;
  for (const row of waiting) {
    if (!turns) break;
    if (talked.has(row.id)) continue;
    /* Edited, disputed or deleted while it was being written: those words are not kept. */
    const done = await write({ text: row.text, hash: heldHash(row), source: { kind: 'principle', id: row.id } },
      async () => (await heldPrinciples(db, profileId)).some(now => now.id === row.id && now.text === row.text));
    if (done.asked) turns -= 1;
    if (done.written) written += 1;
  }
  return written;
}

/** Its words changed, or it is no longer theirs to hold: what was written under it goes at once, whichever wording it was for. */
export async function forgetPrincipleOpenings(tx: Pick<Db, 'select' | 'delete'>, profileId: string, principleId: string): Promise<void> {
  const stored = await tx.select({ id: chatOpenings.id, subjectHash: chatOpenings.subjectHash, line: chatOpenings.line }).from(chatOpenings).where(eq(chatOpenings.profileId, profileId));
  const old = stored.filter(row => row.subjectHash === openingSubjectHash('principle', principleId, row.line)).map(row => row.id);
  if (old.length) await tx.delete(chatOpenings).where(and(eq(chatOpenings.profileId, profileId), inArray(chatOpenings.id, old)));
}

/**
 * What a principle's own page leads on with: its next questions, and the chat
 * that already stands on it. FOR THE PERSON'S OWN READ ONLY: the route asks for
 * it on the owner's human session and nowhere else, and it is no part of
 * `loadPrincipleViews`, which the context pack and every other reader share.
 */
export async function principleOpenings(db: Reader, profileId: string, shown: ReadonlyArray<{ id: string; statement: string }>): Promise<Map<string, { asks?: string[]; chatId?: string }>> {
  if (!shown.length) return new Map();
  const [held, stored, chats] = await together(() => heldPrinciples(db, profileId), () => readStandingOpenings(db, profileId, shown.map(row => openingSubjectHash('principle', row.id, row.statement))),
    () => standingChatFor(db, profileId, shown.map(row => ({ kind: 'principle' as const, id: row.id, text: row.statement }))));
  return new Map(shown.map(row => {
    const found = held.some(own => own.id === row.id) ? stored.find(one => one.subjectHash === openingSubjectHash('principle', row.id, row.statement)) : undefined, chatId = chats.get(row.id);
    return [row.id, { ...(found?.asks.length ? { asks: found.asks } : {}), ...(chatId ? { chatId } : {}) }];
  }));
}

/**
 * THE SAME FOR A SAVE'S OWN QUESTIONS (2026-12-28). They are written with the
 * save's reaction, which someone is watching for, so nothing is added to that
 * call. Once the reaction is stored and on the screen, one small call answers
 * the questions it offered, and pressing one waits for nothing either. Asked
 * once: what cannot be answered well is left for the writer at the press.
 */
export async function answerReactionAsks(db: Db, profileId: string, inspirationId: string, deps: { provider: Pick<ModelProvider, 'askNextQuestions'>; openerWork: OpenerWork; now?: Date }): Promise<boolean> {
  const ask = deps.provider.askNextQuestions?.bind(deps.provider);
  const [standing] = ask ? await readStandingOpenings(db, profileId, [openingSubjectHash('inspiration', inspirationId, '')]) : [];
  if (!ask || !standing?.asks.length || standing.answers) return false;
  const [row] = await db.select({ other: chatOpenings.otherInspirationId, asks: chatOpenings.asks, locale: profiles.preferredLocale }).from(chatOpenings)
    .innerJoin(profiles, eq(profiles.id, chatOpenings.profileId)).where(and(eq(chatOpenings.id, standing.id), eq(chatOpenings.profileId, profileId)));
  if (!row) return false;
  const ids = [inspirationId, ...(row.other ? [row.other] : [])], locale = row.locale === 'ko-KR' ? 'ko-KR' as const : 'en-US' as const;
  const read = (await readConversationContext(db, profileId, '', ids.map(id => ({ kind: 'inspiration' as const, id, hash: 'answers' })))).inspirations;
  const saves = ids.flatMap(id => read.find(source => source.id === id) ?? []);
  /* Changed since the line was said, and not judged for the words it has: nothing is written from it, and nothing kept (`beingRead`). */
  if (saves.length !== ids.length || (await notForNow(db, profileId, ids)).size) return false;
  const work = deps.openerWork({ ...saves[0]!, text: standing.line }, saves, (deps.now ?? new Date()).getTime(), locale, true);
  if (!work) return false;
  const said = await ask({ ...work.input, given: standing.asks });
  /* Matched by its question, never by its place: an answer under the wrong question is worse than a wait. */
  const answers = gateReadyAnswers(standing.asks, { asks: standing.asks, answers: standing.asks.map(asked => said.answers?.[said.asks.findIndex(back => back.trim() === asked)] ?? { answer: '', citations: [] }) }, standing.line, work.saves, locale);
  if ((await notForNow(db, profileId, ids)).size) return false;
  const kept = await db.update(chatOpenings).set({ answers }).where(and(eq(chatOpenings.id, standing.id), eq(chatOpenings.profileId, profileId), eq(chatOpenings.line, standing.line), eq(chatOpenings.asks, row.asks), isNull(chatOpenings.answers))).returning({ id: chatOpenings.id });
  return kept.length > 0;
}

/**
 * THE FIRST THING WAKA SAYS TO SOMEONE NEW LEADS SOMEWHERE TOO (2026-12-28).
 * Until there is a reading, home says one early guess, and all it offered was
 * "Yes" and "Not quite": a task, in the week that decides whether they stay.
 * Its next questions and their answers are written before the guess is shown,
 * in one call and without a second try, so the bubble arrives whole. Null, or a
 * model that does not answer, leaves the guess to stand alone.
 */
export async function draftHunchOpening(db: Db, profileId: string, guess: { body: string; inspirationIds: string[] }, deps: { provider: Pick<ModelProvider, 'askNextQuestions'>; openerWork: OpenerWork; now?: Date }) {
  const ask = deps.provider.askNextQuestions?.bind(deps.provider);
  if (!ask || !guess.inspirationIds.length || guess.inspirationIds.length > 2) return null;
  const [owner] = await db.select({ locale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, profileId));
  const read = (await readConversationContext(db, profileId, '', guess.inspirationIds.map(id => ({ kind: 'inspiration' as const, id, hash: 'answers' })))).inspirations;
  const saves = guess.inspirationIds.flatMap(id => read.find(source => source.id === id) ?? []);
  if (!owner || saves.length !== guess.inspirationIds.length) return null;
  const locale = owner.locale === 'ko-KR' ? 'ko-KR' as const : 'en-US' as const;
  const work = deps.openerWork({ ...saves[0]!, text: guess.body }, saves, (deps.now ?? new Date()).getTime(), locale, true);
  if (!work) return null;
  try {
    const reply = await ask(work.input), asks = gateOpeningAsks(reply.asks, guess.body);
    if (!asks) { console.info('[chat-opening-gate]', JSON.stringify({ refused: 'hunch_asks' })); return null; }
    return { line: guess.body.trim(), asks, answers: gateReadyAnswers(asks, reply, guess.body, work.saves, locale), inspirationId: work.saves[0]!.id, otherInspirationId: work.saves[1]?.id ?? null };
  } catch { return null; }
}
/** With the guess, in its own transaction: the last guess's questions go, this one's stand. */
export async function writeHunchOpening(tx: Pick<Db, 'select' | 'delete' | 'insert'>, profileId: string, row: { line: string; asks: string[]; answers: ReadyAnswers | null; inspirationId: string; otherInspirationId: string | null } | null): Promise<void> {
  const stored = await tx.select({ id: chatOpenings.id, subjectHash: chatOpenings.subjectHash, line: chatOpenings.line }).from(chatOpenings).where(eq(chatOpenings.profileId, profileId));
  const old = stored.filter(found => found.subjectHash === openingSubjectHash('hunch', '', found.line)).map(found => found.id);
  if (old.length) await tx.delete(chatOpenings).where(and(eq(chatOpenings.profileId, profileId), inArray(chatOpenings.id, old)));
  if (row) await tx.insert(chatOpenings).values({ profileId, subjectHash: openingSubjectHash('hunch', '', row.line), ...row });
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
export async function standingChatFor(db: Pick<Db, 'select'>, profileId: string, subjects: ReadonlyArray<{ kind: OpeningKind; id: string; text?: string }>): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  if (!subjects.length) return found;
  const hashes = subjects.map(subject => openingSubjectHash(subject.kind, subject.id, subject.text ?? ''));
  const ids = subjects.map(subject => subject.id);
  /* A chat on an early guess names the guess's first save as its source: it is not the chat about that save. */
  const ownSubject = sql`CASE WHEN ${conversations.opening}->'hunch' IS NULL THEN ${conversations.opening}->'source'->>'id' END`;
  const rows = await db.select({ id: conversations.id, subjectHash: conversations.subjectHash, source: sql<string | null>`${ownSubject}`, inspirationId: conversations.initialInspirationId, principleId: conversations.initialPrincipleId })
    .from(conversations).where(and(listedConversation(profileId),
      sql`EXISTS(SELECT 1 FROM conversation_messages m WHERE m.profile_id=${profileId}::uuid AND m.conversation_id=${conversations.id} AND m.role='user')`,
      or(inArray(conversations.subjectHash, hashes), inArray(ownSubject, ids), inArray(conversations.initialInspirationId, ids), inArray(conversations.initialPrincipleId, ids))))
    .orderBy(desc(conversations.updatedAt), asc(conversations.id)).limit(50);
  for (const [index, subject] of subjects.entries()) {
    const row = rows.find(row => row.subjectHash === hashes[index] || row.source === subject.id || subject.kind === 'inspiration' && row.inspirationId === subject.id || subject.kind === 'principle' && row.principleId === subject.id);
    if (row) found.set(subject.id, row.id);
  }
  return found;
}
