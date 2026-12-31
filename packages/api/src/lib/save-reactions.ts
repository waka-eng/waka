/**
 * ═══ THE CREATURE REACTS TO WHAT YOU JUST SAVED (founder, 2026-11-28) ═══
 *
 * "when I save something this is so generic I think it should have like a
 * reaction to what I saved and prompt me to chat about it."
 *
 * The bubble says "Saved" at once. Right after the save commits, one
 * background job asks the reflect route for ONE line back about this save,
 * in its own nouns, and may notice a grounded connection with the person's
 * last eight saves (up to three of them nearer ones from earlier in the last
 * weeks), or with an older save that sits near it by meaning and
 * came back after going quiet (`save-echoes.ts`). The line passes `gateSaveReaction` or is not kept.
 *
 * THE THOUGHT FIRST (founder, 2026-12-28), replacing "the link, or nothing"
 * of 2026-12-26: a line that passed its gates and the line bar and joins this
 * save to an earlier one is stored and shown over that earlier save. The rest
 * of this paragraph is what happens when there is none.
 *
 * THE LINK (founder, 2026-12-26; `save-link.ts`).
 * The same call may offer up to two earlier saves that connect with this
 * one, each with one line saying what the two hold in common. Code decides
 * whether one stands (`chooseSaveLink`). When one does, the stored line IS
 * that line and `connectsTo` is that one save: the web shows the earlier save
 * itself under it. When none does, the reaction's own line is kept for the
 * row (the question's gate and the readings rest on it) and is not shown as
 * it is: the read (`readSaveLink`) holds whatever is stored to the link's
 * checks against the first save it cites, so a line from before links, or one
 * that happens to be held to both saves, shows as a link and any other shows
 * nothing. The bubble then stays "Saved", with the one question when one may
 * be asked. A question never stands beside a link.
 *
 * A SAVE WITH NO WORDS (a screenshot, a link) asks once what was read off
 * it has landed (`enqueueSaveReactionAfterRead`, from the enrichment
 * commit), and the web keeps looking for up to fifteen seconds for those.
 *
 * BUDGET: one model call per save, never retried (the job has a
 * single attempt; a failure is logged and leaves no line). The input is at
 * most ~2.4k characters of the save plus ten 160-character excerpts (eight
 * recent, two echoes); the echo search reuses the save's stored vector; the
 * output is capped at 1500 tokens (three thoughts read back and marked, readings, at most one
 * question with its options, and at most two links).
 */
import { databaseSqlState } from './error-diagnostics.js';
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm';
import { attachments, inspirations, profiles, reflections, chatOpenings, saveReactions, signalEvidence } from '../db/index.js';
import type { getDb } from './db.js';
import { isSupportedLocale } from './locales.js';
import type { ModelProvider, SaveReactionInput, SaveReactionResult } from './model-provider.js';
import { together } from './together.js';
import { loadSaveMaterials, renderSaveMaterial, type SaveMaterial } from './save-material.js';
import { keptLineWords, readLineWords, storeLineWords } from './line-words.js';
import { lineWordsAvailable } from './line-words-flag.js';
import { saveExcerpt, saveGround, saveVoice, saysNothing, shownExcerpt, SHOWN_SAVE_CHARS } from './save-reaction-material.js';
import { saidNo, saysItAgain } from './said-no.js';
import { wasStillAt } from './still-days.js';
import { gateStance } from './save-stance.js';
import { gateSaveReactionAsk, judgeSaveReaction, TIME_APART, type GatedSaveReaction, type SaveReactionRefusal } from './save-reaction-gates.js';
import { readInspirationRevision } from './inspiration-processing.js';
import { acquireSignalDerivationLock } from './signal-match-or-mint.js';
import { beingRead, isTender, holdSaves, keepTender, listsSayTender, notForNow, notTender, reactionSayable } from './tender.js';
import { withdrawFromSignals } from './withdraw-from-signals.js';
import { asksOrOffers } from '../../../web/src/lib/line-asks.js';
import { onlyAlike, pointsAtText } from './borrowed-feeling.js';
import { lineBarIssue } from './line-bar.js';
import { askWithheld, ASK } from './save-ask-budget.js';
import { chooseSaveLink, FIRST_SAVES_TOGETHER, type SaveLinkCandidate } from './save-link.js';
import { isShown } from './save-thought.js';
import { gateOpeningAsks } from './chat-opening-gates.js';
import { openingSubjectHash } from './chat-openings.js';
import { seasonWords } from './seasons.js';
import { agoWords, cameBack, ECHO_MIN_AGE_DAYS, echoCutoff, pickEchoes, type FindEchoes } from './save-echoes.js';
import { OpenRouterHttpError } from './openrouter-http.js';
import { OpenAiHttpError } from './openai-http.js';
import { AnthropicHttpError } from './anthropic-http.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'select' | 'selectDistinct'>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Enough of the saves between an echo and now to tell a return. */
const SAVE_ECHO_BETWEEN_READ = 40;

/** How many earlier saves a reaction may notice a connection with. */
export const SAVE_REACTION_RECENT = 8;
/** Of those, how many may be older than the newest eight because they sit
    nearest this save by meaning. In a busy week the eight are only today's
    and yesterday's, and an echo is three weeks old at least, so what was
    saved on the first day could never be noticed on the fifth. */
const SAVE_REACTION_NEAR = 3;

const day = (at: Date) => at.toISOString().slice(0, 10);
/** The save as the model sees it, through the shared renderer. */
export const SAVE_REACTION_MATERIAL_CHARS = 2_400;

/** Every save made before this one, in memory or not. */
export const countEarlierSaves = async (db: Reader, profileId: string, inspirationId: string): Promise<number> => (await earlierSaves(db, profileId, inspirationId)).all;
/** All the saves before this one, and how many of them its line may be written beside: in memory, not left alone, judged. */
export async function earlierSaves(db: Reader, profileId: string, inspirationId: string): Promise<{ all: number; held: number }> {
  const [row] = await db.select({ all: sql<number>`count(*)::int`, held: sql<number>`(count(*) FILTER (WHERE ${inspirations.memoryExcludedAt} IS NULL AND ${notTender()} AND NOT ${beingRead()}))::int` }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), madeBefore(db, profileId, inspirationId)));
  return row ?? { all: 0, held: 0 };
}
/* Asked of the save itself, so it needs no earlier answer. Their order is the order they were made in, and by id at the same instant. */
const madeBefore = (db: Reader, profileId: string, inspirationId: string) => sql`(${inspirations.createdAt}, ${inspirations.id}) < (${db.select({ at: sql`made.created_at`, id: sql`made.id` })
  .from(sql`${inspirations} AS made`).where(sql`made.profile_id = ${profileId}::uuid AND made.id = ${inspirationId}::uuid`)})`;

/** What a reaction is written from, or null for a save it cannot speak about. */
export async function loadSaveReactionInput(db: Reader, profileId: string, inspirationId: string, findEchoes?: FindEchoes) {
  /* "One of their first saves" is decided from every earlier save, read or
     not, never from the excerpts that happened to be offered. */
  const [revision, [profile], [own], earlierCount, newest] = await together(
    () => readInspirationRevision(db, profileId, inspirationId, 'personal'),
    () => db.select({ preferredLocale: profiles.preferredLocale, seasonZone: profiles.seasonZone }).from(profiles).where(eq(profiles.id, profileId)).limit(1),
    () => db.select({ id: inspirations.id, createdAt: inspirations.createdAt }).from(inspirations)
      .where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, inspirationId), isNull(inspirations.memoryExcludedAt))).limit(1),
    () => countEarlierSaves(db, profileId, inspirationId),
    () => db.select({ id: inspirations.id }).from(inspirations)
      .where(and(eq(inspirations.profileId, profileId), ne(inspirations.id, inspirationId), isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`, madeBefore(db, profileId, inspirationId)))
      .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(SAVE_REACTION_RECENT));
  if (!profile || !own || revision === null) return null;
  /* Older saves nearest this one by meaning, from across the whole history
     (`save-echoes.ts`); never one already among the recent ones. */
  const found = findEchoes ? await findEchoes({ profileId, inspirationId, savedBefore: echoCutoff(own.createdAt) }) : { older: [], near: [] };
  const between = found.near.filter(row => row.createdAt < own.createdAt && row.createdAt >= echoCutoff(own.createdAt)
    && row.id !== own.id && !newest.some(one => one.id === row.id)).slice(0, SAVE_REACTION_NEAR)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  /* The same eight excerpts in all. One of the eight that is itself near is
     never the one given up. */
  const nearIds = new Set(found.near.map(row => row.id)), kept = [...newest];
  for (let over = kept.length + between.length - SAVE_REACTION_RECENT; over > 0; over -= 1) {
    const at = kept.map(row => nearIds.has(row.id)).lastIndexOf(false);
    if (at < 0) { between.pop(); continue; }
    kept.splice(at, 1);
  }
  const recent = [...kept, ...between.map(row => ({ id: row.id }))];
  const echoIds = pickEchoes(found.older, own.createdAt, new Set([own.id, ...recent.map(row => row.id)]));
  /* Whether each echo CAME BACK (`cameBack`): the person's saves between
     it and this one, dates only, at most a few dozen. */
  const returned = new Map<string, boolean>();
  for (const id of echoIds) {
    const echoAt = found.older.find(row => row.id === id)!.createdAt;
    const between = await db.select({ at: inspirations.createdAt }).from(inspirations)
      .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt),
        gt(inspirations.createdAt, echoAt), lt(inspirations.createdAt, own.createdAt)))
      .orderBy(desc(inspirations.createdAt)).limit(SAVE_ECHO_BETWEEN_READ);
    returned.set(id, cameBack(echoAt, own.createdAt, found.near.filter(row => row.id !== own.id), between.map(row => row.at)));
  }
  const wanted = [own.id, ...recent.map(row => row.id), ...echoIds];
  const [materials, held] = await together(() => loadSaveMaterials(db, profileId, wanted),
    () => db.select({ inspirationId: signalEvidence.inspirationId, signalId: signalEvidence.signalId }).from(signalEvidence)
      .where(and(eq(signalEvidence.ownerProfileId, profileId), inArray(signalEvidence.inspirationId, wanted))));
  const save = materials.get(own.id);
  if (!save) return null;
  /* An earlier one of those is not lifted back beside this one, nor one a reader still has. */
  const waits = await notForNow(db, profileId, [...materials.keys()].filter(id => id !== own.id));
  for (const [id, earlier] of materials) if (id !== own.id && (isTender(earlier) || waits.has(id))) materials.delete(id);
  /* A screenshot or a link with nothing read off it yet has nothing to
     react to; its line is asked for again once the read lands. An emoji or
     a lone letter never will have. */
  if (saysNothing(save)) return null;
  const ground = saveGround(save);
  const input: SaveReactionInput = {
    preferredLocale: isSupportedLocale(profile.preferredLocale) ? profile.preferredLocale : 'en-US',
    save: { id: save.id, savedOn: day(save.createdAt), material: renderSaveMaterial(save, SAVE_REACTION_MATERIAL_CHARS) },
    earlierCount,
    recent: recent.flatMap(row => {
      const earlier = materials.get(row.id);
      const excerpt = earlier ? saveExcerpt(earlier) : '';
      if (!earlier || !excerpt) return [];
      /* One old enough to have been forgotten may be said to have come
         back, in the same words an echo gets. */
      const days = (save.createdAt.getTime() - earlier.createdAt.getTime()) / 86_400_000;
      const season = days >= ECHO_MIN_AGE_DAYS ? seasonWords(earlier.createdAt, save.createdAt, profile.seasonZone) : null;
      return [{ id: row.id, savedOn: day(earlier.createdAt), excerpt, ...(days >= ECHO_MIN_AGE_DAYS ? { ago: agoWords(days) } : {}), ...(season ? { season } : {}) }];
    }),
    echoes: echoIds.flatMap(id => {
      const older = materials.get(id);
      const excerpt = older ? saveExcerpt(older) : '';
      /* Its age is read from the row as loaded now, not from the search. */
      return older && excerpt && older.createdAt.getTime() < save.createdAt.getTime()
        ? [{ id, ago: agoWords((save.createdAt.getTime() - older.createdAt.getTime()) / 86_400_000), excerpt, cameBack: returned.get(id) ?? false,
          ...withSeason(seasonWords(older.createdAt, save.createdAt, profile.seasonZone)) }] : [];
    }),
  };
  /* Every earlier save offered, as a link may be judged against it
     (`save-link.ts`): its own ground, whether it cleared the closeness bar,
     and whether a signal already holds it together with this save. */
  const offered = [...input.recent, ...input.echoes ?? []].map(row => row.id);
  const evidence = offered.length ? held : [];
  const mine = new Set(evidence.filter(row => row.inspirationId === own.id).map(row => row.signalId));
  const closeIds = new Set([...found.near, ...found.older].map(row => row.id));
  const candidates: SaveLinkCandidate[] = offered.map(id => {
    const earlier = materials.get(id)!;
    return { id, savedAt: earlier.createdAt, ground: saveGround(earlier), near: closeIds.has(id), ...(earlier.broughtIn ? { broughtIn: true } : {}),
      sharesSignal: mine.size ? evidence.some(row => row.inspirationId === id && mine.has(row.signalId)) : null };
  });
  return { input, ground, tender: save.tender === true, listed: listsSayTender(save), revision: revision.toString(),
    whole: save.attachments.every(row => row.type === 'file' || row.text !== null),
    voice: saveVoice(save), text: save.text, materials, savedAt: save.createdAt, candidates, broughtIn: Boolean(save.broughtIn) };
}

/** A dropped connection (Node's fetch reports it as a TypeError, usually
    before the provider did any work) or a provider saying come back. At
    worst one extra call is paid for. */
export function transientReactionFailure(error: unknown): boolean {
  if (error instanceof OpenRouterHttpError || error instanceof OpenAiHttpError || error instanceof AnthropicHttpError) {
    return error.status === 429 || (error.status >= 500 && error.status <= 599);
  }
  return error instanceof TypeError && /fetch failed|network|ECONNRESET|socket/i.test(`${error.message} ${String((error as { cause?: unknown }).cause ?? '')}`);
}

const withSeason = (season: { en: string; ko: string } | null) => (season ? { season } : {});

/** Everything a line rests on: the save's own material, and the excerpt of
    each save it cites. */
function fingerprint(materials: Map<string, SaveMaterial>, inspirationId: string, cited: readonly string[]): string | null {
  const save = materials.get(inspirationId);
  if (!save || cited.some(id => !materials.has(id))) return null;
  return JSON.stringify([renderSaveMaterial(save, SAVE_REACTION_MATERIAL_CHARS), saveGround(save), saveVoice(save), save.text,
    cited.map(id => [saveExcerpt(materials.get(id)!), saveGround(materials.get(id)!)])]);
}

/** `left_alone`: it speaks of something WAKA leaves alone (`tender.ts`). The bubble says "Saved" and is quiet. */
export type SaveReactionOutcome = 'written' | 'skipped' | 'refused' | 'failed' | 'left_alone';

/**
 * Writes one reaction for a save, or nothing. Never throws for the model:
 * a reaction is a nicety, and a failed one must leave "Saved", not a retry
 * storm or a failure notice.
 */
export async function writeSaveReaction(db: Db, provider: Pick<ModelProvider, 'reactToSave'>, input: {
  profileId: string; inspirationId: string; beforeCommit?: (tx: Tx) => Promise<void>; findEchoes?: FindEchoes;
}): Promise<SaveReactionOutcome> {
  if (!provider.reactToSave) return 'skipped';
  /* One line per save: a second read landing never buys a second call. */
  if ((await db.select({ id: saveReactions.inspirationId }).from(saveReactions).where(and(eq(saveReactions.profileId, input.profileId), eq(saveReactions.inspirationId, input.inspirationId))).limit(1)).length) return 'skipped';
  const [loaded, no] = await together(() => loadSaveReactionInput(db, input.profileId, input.inspirationId, input.findEchoes), () => saidNo(db, input.profileId));
  if (!loaded) return 'skipped';
  /* SOMETHING WAKA LEAVES ALONE (2026-12-29, `tender.ts`): the call says so in
     the answer that would have carried the line, and then there is no line and
     no question. Our own lists stand in front, and a yes there costs no call.
     Kept at once, on its own, so a line refused later does not lose it. */
  const keep = async (read: boolean | null) => {
    if (read === null && !loaded.listed) return false;
    const yes = read === true || loaded.listed;
    try {
      return await whenFree(() => db.transaction(async (tx) => {
        if (yes) await acquireSignalDerivationLock(tx, input.profileId);
        await holdSaves(tx, input.profileId, [input.inspirationId]);
        await input.beforeCommit?.(tx);
        const kept = await keepTender(tx, { profileId: input.profileId, inspirationId: input.inspirationId, read, listed: loaded.listed, revision: loaded.revision, whole: loaded.whole });
        if (kept.yes) await withdrawFromSignals(tx, input.profileId, input.inspirationId, 'if_it_stood');
        return kept.yes;
      }));
    } catch (error) {
      /* Reading it for patterns judges it again. A yes is still quiet now. */
      console.warn('[save-reaction] the judgement was not kept', { reason: error instanceof Error ? error.name : 'unknown' });
      return yes;
    }
  };
  if (loaded.tender || loaded.listed && await keep(null)) return 'left_alone';
  let result: SaveReactionResult;
  const asked = lineWordsAvailable() ? { ...loaded.input, namesWords: true as const } : loaded.input;
  /* A dropped connection or a provider's 429/5xx is asked once more, at
     once: the line is the moment right after a save, and without this a
     network blip loses it for good. A timeout is not asked again (the
     person has already waited, and the paid work may have run). */
  for (let attempt = 1; ; attempt += 1) {
    try { result = await provider.reactToSave(asked); break; }
    catch (error) {
      if (attempt === 1 && transientReactionFailure(error)) continue;
      console.warn('[save-reaction] no line; the bubble keeps "Saved"', { reason: error instanceof Error ? error.name : 'unknown', attempts: attempt });
      return 'failed';
    }
  }
  if (await keep(result.tender ?? null)) return 'left_alone';
  const amongFirst = loaded.input.earlierCount < FIRST_SAVES_TOGETHER;
  type Thought = Pick<SaveReactionResult, 'line' | 'anchor' | 'connectsTo'>;
  const judge = (answer: Thought): GatedSaveReaction | { refused: SaveReactionRefusal | 'weak_line' | 'borrowed_feeling' | 'only_alike' | 'points_at_text' | 'below_bar' | 'not_shown' | 'said_no' } => {
    const gated = judgeOwnRules(answer);
    if ('refused' in gated) return gated;
    /* Every save it named, also one the gates let go: it may still be what the line leans on. */
    const cited = [...new Set(answer.connectsTo.map(id => id.toLowerCase()))].flatMap(id => loaded.materials.get(id) ?? []);
    /* AND THE BAR EVERY LINE IS HELD TO (`line-bar.ts`, founder,
       2026-12-28): how it was saved, a chat offered in place of a thought,
       a sentence for anyone's saves, a verdict. Its anchor already proves it
       names something of this save. */
    const issue = lineBarIssue(gated.line, [{ id: input.inspirationId, texts: [loaded.ground] }, ...cited.map(save => ({ id: save.id, texts: [saveGround(save)] }))]);
    if (TIME_APART.test(gated.line) && !TIME_APART.test(loaded.ground)) return { refused: 'weak_line' };
    /* Nor what they said no to, or put right, wherever they said it. */
    if (saysItAgain(gated.line, no)) return { refused: 'said_no' };
    if (issue === 'borrowed_feeling') return { refused: issue };
    if (onlyAlike(gated.line)) return { refused: 'only_alike' };
    if (pointsAtText(gated.line)) return { refused: 'points_at_text' };
    return issue && ['surface', 'invitation', 'template', 'verdict', 'foreign_word', 'made_up_address'].includes(issue) ? { refused: 'weak_line' } : gated;
  };
  const judgeOwnRules = (answer: Thought) => judgeSaveReaction(answer, { ground: loaded.ground, voice: loaded.voice, preferredLocale: loaded.input.preferredLocale, recent: loaded.input.recent, echoes: loaded.input.echoes, earlierCount: loaded.input.earlierCount });
  /* THE LINK IS CHOSEN IN CODE (`save-link.ts`): every one offered is held
     to both saves' own words, and the best placed that stands is the one. */
  const choose = (answer: typeof result) => chooseSaveLink(answer.links?.filter(row => !saysItAgain(row.line, no) && !onlyAlike(row.line) && !pointsAtText(row.line)), { ground: loaded.ground, voice: loaded.voice,
    preferredLocale: loaded.input.preferredLocale, savedAt: loaded.savedAt, amongFirst, broughtIn: loaded.broughtIn, candidates: loaded.candidates });
  /* THE BEST OF THREE THOUGHTS (2026-12-28): one call writes them, reads each
     back and marks it, and they arrive best first (`parseSaveReaction`). The
     first that passes the checks here, was not marked under the bar, and will
     be shown when it is read back (`save-thought.ts`, the read's own rule) is
     said. With none, the link's line, which only names what two saves share.
     With no link either, a thought that is only not shown is still stored, as
     it was before: a chat on the save opens on it. */
  const own = loaded.materials.get(input.inspirationId)!;
  const settle = (answer: typeof result) => {
    const judged = [answer, ...(answer.others ?? [])].map(draft => {
      const passed = judge(draft);
      return { anchor: draft.anchor, asks: draft.next ?? [], on: draft.on, does: draft.does, gated: !('refused' in passed) && draft.belowBar ? { refused: 'below_bar' as const } : passed };
    });
    const passed = judged.filter(draft => !('refused' in draft.gated));
    const shown = passed.find(({ gated }) => !('refused' in gated) && isShown(own, gated.connectsTo.map(id => loaded.materials.get(id)!), gated.line, amongFirst));
    if (shown) return { ...shown, link: null };
    const link = choose(answer);
    /* The refusal named is the nearest miss: a draft under the bar passed
       every other check, which is why nothing more is asked for. */
    const missed = judged.find(draft => 'refused' in draft.gated && draft.gated.refused === 'below_bar') ?? judged[0]!;
    if (link) return { ...missed, gated: 'refused' in missed.gated ? missed.gated : { refused: 'not_shown' as const }, link };
    return { ...(passed[0] ?? missed), link };
  };
  let { link, gated, anchor, asks, on, does } = settle(result);
  /* A REFUSED LINE IS ASKED FOR ONCE MORE, told which check it failed
     (founder, 2026-12-15: replies "often" missing). One refusal used to cost
     the save its line for good, and the checks are strict on purpose; the
     second answer is held to the same checks, and its question rides with
     it. Never a third ask, and never a stock line in its place. */
  /* A link that stands needs no second ask: its line is what is said. Nor
     does a thought that passed the checks and is only under the bar: before the
     drafts were marked that save cost one call, and it still does. */
  /* And one they have already refused is let go: another is not bought. */
  if ('refused' in gated && !link && gated.refused !== 'below_bar' && gated.refused !== 'said_no') {
    console.warn('[save-reaction] refused; asking once more', { reason: gated.refused });
    try {
      const second = await provider.reactToSave({ ...asked, refused: gated.refused });
      if (second.tender && await keep(true)) return 'left_alone';
      const settled = settle(second);
      if (!('refused' in settled.gated) || settled.link) result = second;
      ({ link, gated, anchor, asks, on, does } = settled);
    } catch (error) {
      console.warn('[save-reaction] no second line', { reason: error instanceof Error ? error.name : 'unknown' });
    }
  }
  if ('refused' in gated && !link) {
    /* The reason only, never the line: which check costs a save its line. */
    console.warn('[save-reaction] refused; the bubble keeps "Saved"', { reason: gated.refused });
    return 'refused';
  }
  /* Where it stood and whether it was near by meaning, never which save. */
  if (link) console.info('[save-reaction] a link stands', { tier: link.tier, near: link.near });
  /* THE THOUGHT COMES FIRST (founder, 2026-12-28, of a bubble that said only
     "Saved": WAKA has to bring the thought). One that passed is what is said,
     whether it joins an earlier save or not; the line that only names what two
     saves have in common is for when no thought stands. */
  const thought = 'refused' in gated ? null : gated;
  const thoughtJoins = Boolean(thought?.connectsTo.length);
  /* ONE THING: an earlier save, or the question, never both. A question rides
     on a line that stands, or is not asked at all. */
  const gatedAsk = link || thoughtJoins || 'refused' in gated ? null : gateSaveReactionAsk(result.ask, { ground: loaded.ground, line: gated.line, anchor });
  /* And only as often as code allows (`save-ask-budget.ts`). */
  const withheld = gatedAsk ? askWithheld(input.inspirationId, loaded.savedAt, await readAskHistory(db, input.profileId, input.inspirationId, loaded.savedAt)) : null;
  const ask = withheld ? null : gatedAsk;
  /* The readings are kept every time, asked or not: the save's why guesses. */
  const readings = (result.readings ?? []).map(reading => reading.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 4);
  /* And its why with the domain taken out, for the hidden-twin search in
     shadow (`save-twins.ts`): only a sentence, never a lone word. */
  const why = result.why && result.why.length >= 8 && result.why.length <= 200 && result.why.trim().split(/\s+/).length >= 4 ? result.why.trim() : null;
  /* What the save is to them, held to their own words (`save-stance.ts`). */
  const stance = gateStance(result.stance, loaded.voice);
  /* What is stored: the thought with the saves it joins, else the link's
     line and the one save it is about, else the thought about this save
     alone. The read judges it again (`readSaveLink`, `standingThought`). */
  const line = link && !thoughtJoins ? link.line : thought!.line, cites = link && !thoughtJoins ? [link.to] : thought!.connectsTo;
  /* The words its writer said it stands on, if they really stand in both. */
  const other = cites[0] ? loaded.materials.get(cites[0]) : undefined;
  const offeredOn = link && !thoughtJoins ? result.links?.find(row => row.to.trim().toLowerCase() === link!.to.toLowerCase())?.on : on;
  const standsOn = asked !== loaded.input && other ? keptLineWords(offeredOn, shownExcerpt(own, SHOWN_SAVE_CHARS), shownExcerpt(other, SHOWN_SAVE_CHARS)) : null;
  /* What they might ask next, only under the thought it was written after. */
  const next = thought && line === thought.line ? gateOpeningAsks(asks, line) : null;
  return whenFree(() => db.transaction(async (tx) => {
    /* The save it reacted to is still the save (its words, question,
       answers and what was read off it) and each save it cites still reads
       the same and is in memory: a fingerprint of exactly that, read under
       share locks so an edit cannot slip between the check and the write.
       Otherwise the line is about something gone. */
    const ids = [input.inspirationId, ...cites];
    /* One trip: every lock is written before the read it is held for. */
    const [held, , , material] = await together(
      () => tx.select({ id: inspirations.id }).from(inspirations)
        .where(and(eq(inspirations.profileId, input.profileId), inArray(inspirations.id, ids), isNull(inspirations.memoryExcludedAt), notTender(), sql`(${inspirations.id} = ${input.inspirationId}::uuid OR NOT ${beingRead()})`)).for('share'),
      () => tx.select({ id: attachments.id }).from(attachments)
        .where(and(eq(attachments.profileId, input.profileId), inArray(attachments.inspirationId, ids))).for('share'),
      () => tx.select({ id: reflections.id }).from(reflections)
        .where(and(eq(reflections.profileId, input.profileId), inArray(reflections.inspirationId, ids))).for('share'),
      () => loadSaveMaterials(tx, input.profileId, ids));
    if (held.length !== ids.length) return 'skipped';
    const before = fingerprint(loaded.materials, input.inspirationId, cites);
    const now = fingerprint(material, input.inspirationId, cites);
    if (!before || before !== now) return 'skipped';
    /* Never replace a stored line: it may have been said, or bound to a chat. */
    const written = await tx.insert(saveReactions).values({ profileId: input.profileId, inspirationId: input.inspirationId, line, connectsTo: cites, does: thought && line === thought.line ? does ?? null : null,
        question: ask?.question ?? null, options: ask?.options ?? [], readings, askWithheld: withheld, why, stance, ...(standsOn ? { moment: storeLineWords(standsOn) } : {}) })
      .onConflictDoNothing().returning({ id: saveReactions.inspirationId });
    if (written.length && next) await tx.insert(chatOpenings).values({ profileId: input.profileId, subjectHash: openingSubjectHash('inspiration', input.inspirationId, ''), line, asks: next, inspirationId: input.inspirationId, otherInspirationId: cites[0] ?? null })
      .onConflictDoUpdate({ target: [chatOpenings.profileId, chatOpenings.subjectHash], set: { line, asks: next, answers: null, otherInspirationId: cites[0] ?? null } });
    await input.beforeCommit?.(tx); // last: an edit that holds one of these waits for what this holds (`holdSaves`)
    return written.length ? 'written' : 'skipped';
  }));
}

/* THE LINE WAITS A MOMENT FOR ITS TURN, NOT A QUARTER OF A MINUTE
   (2026-12-28). The other work a save starts writes this person's memory at
   the same time, and a row it holds refuses this write at once, on purpose
   (`assertBackgroundJobOwnership`). The whole job was then put off for fifteen
   seconds or more, its finished line thrown away and paid for again. The write
   alone is tried again: a refused one holds nothing and wrote nothing, and
   every lock and check in it is taken afresh. Reading a save for patterns can
   hold the memory for five seconds across a slow wire; past eight this is put
   off as before. */
const TURNS_MS = [100, 200, 400, 800, 1_500, 2_500, 2_500];
async function whenFree<T>(write: () => Promise<T>): Promise<T> {
  for (const wait of TURNS_MS) {
    try { return await write(); }
    catch (error) { if (databaseSqlState(error) !== '55P03') throw error; }
    await new Promise(done => setTimeout(done, wait));
  }
  return write();
}

/** What `askWithheld` decides from: the earlier questions, the saves since
    the newest, and the saves just before this one. */
async function readAskHistory(db: Reader, profileId: string, inspirationId: string, savedAt: Date) {
  const asks = await db.select({ askedAt: saveReactions.createdAt, answeredAt: saveReactions.answeredAt, savedAt: inspirations.createdAt })
    .from(saveReactions).innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
    .where(and(eq(saveReactions.profileId, profileId), ne(saveReactions.inspirationId, inspirationId), sql`${saveReactions.question} IS NOT NULL`))
    .orderBy(desc(saveReactions.createdAt)).limit(ASK.maxBackoffDoublings + ASK.perDay + 2);
  const lastAskedSave = asks[0]?.savedAt;
  const [{ since }] = lastAskedSave ? await db.select({ since: sql<number>`count(*)::int` }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), gt(inspirations.createdAt, lastAskedSave), lt(inspirations.createdAt, savedAt))) as [{ since: number }]
    : [{ since: 0 }];
  const before = await db.select({ at: inspirations.createdAt }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), ne(inspirations.id, inspirationId), lt(inspirations.createdAt, savedAt),
      gt(inspirations.createdAt, new Date(savedAt.getTime() - ASK.burstMinutes * 60_000))))
    .orderBy(desc(inspirations.createdAt)).limit(ASK.burstSaves);
  return { asks: asks.map(row => ({ askedAt: row.askedAt, answered: row.answeredAt !== null })), savesSinceLastAsk: since + 1, savesBefore: before.map(row => row.at) };
}

export async function readSaveReaction(db: Reader, profileId: string, inspirationId: string) {
  const [row] = await db.select({ line: saveReactions.line, does: saveReactions.does, connectsTo: saveReactions.connectsTo, held: heldOf(profileId), moment: saveReactions.moment, question: saveReactions.question,
    closer: saveReactions.closer, closerTo: saveReactions.closerTo,
    options: saveReactions.options, answeredAt: saveReactions.answeredAt }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, inspirationId), reactionSayable(profileId))).limit(1);
  if (!row) return null;
  const { question, options, answeredAt, held, closer, closerTo, moment, ...rest } = row;
  const standsOn = lineWordsAvailable() ? readLineWords(moment) : null;
  return { ...rest, ...(standsOn ? { standsOn } : {}), ...(closer && closerTo ? { closer, closerTo } : {}), connectsTo: row.connectsTo.filter(id => held.includes(id)), ask: openAsk({ question, options, answeredAt }) };
}

/**
 * ═══ A CITED SAVE IS SHOWN ONLY WHILE IT IS STILL THERE (code review,
 * 2026-11-30) ═══ Home shows the first cited save as "Close to" and opens it
 * on a press. A save deleted, or taken out of memory, since the line was
 * written is not offered: the line keeps its words, the citation goes.
 * Read in the order the line cited them.
 */
const heldOf = (profileId: string) => sql<string[]>`coalesce((SELECT jsonb_agg(kept.id) FROM ${inspirations} AS kept
  WHERE kept.profile_id = ${profileId}::uuid AND kept.id = ANY(${sql`${sql.identifier('save_reactions')}.${sql.identifier('connects_to')}`}) AND kept.memory_excluded_at IS NULL AND ${notTender('kept')}), '[]'::jsonb)`;

/**
 * ═══ A LINE THAT LANDED AFTER THEY MOVED ON (founder, 2026-11-28) ═══════
 * Said once, the next time they are home, with "Chat about this": only the
 * newest one not yet said, and only while its save is still in memory.
 */
/** A late line is offered only for a save from about the last day: a day
    on, "said back to what you just saved" is no longer what it would be. */
export const LATE_LINE_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * A THOUGHT TOO LATE TO BE WATCHED FOR IS STILL WRITTEN (2026-12-31). A hall of 150 saved three
 * things each in one minute: ten minutes later the rest were settled with no thought, ever, 342 of
 * the 450, and 42 people had none at all. Now each still gets its own while it is no more than an
 * hour late, quietly, for the next visit: home says the newest then, and opens a later day on one of
 * the others (`readUnsaidReactions`). Nobody gets a second before everybody has one, for the queue
 * serves whoever was served longest ago (`rankedRunnableJobs`). Later than that, after an outage, only
 * the last thing they saved does, within its day. It is the one call this save would have had on
 * time, from the same job, which is tried once: it is never paid for twice.
 */
export const LATE_THOUGHT_MS = 60 * 60 * 1000;
export async function lateThoughtIsDue(db: Pick<Db, 'execute'>, profileId: string, inspirationId: string, lateMs: number): Promise<boolean> {
  const rows = await db.execute(sql`SELECT 1 FROM inspirations own WHERE own.id = ${inspirationId}::uuid AND own.profile_id = ${profileId}::uuid
    AND own.created_at > now() - ${LATE_LINE_WINDOW_MS / 1000} * interval '1 second'
    AND (${lateMs <= LATE_THOUGHT_MS} OR NOT EXISTS (SELECT 1 FROM inspirations newer WHERE newer.profile_id = own.profile_id AND (newer.created_at, newer.id) > (own.created_at, own.id)))`);
  return rows.length > 0;
}

/**
 * ═══ THE NEXT DAY IS NOT YESTERDAY (2026-12-28, walking a new student's first
 * days) ═══ A thought is written for every save, and with several saves in a
 * row only the last is ever said; the others were marked as said and lost,
 * while home opened the next morning on the line it had closed on. They wait
 * now, and on the first return of a later day home may open on the newest one
 * nobody has seen: one a day, a week at most, a thought and never a question
 * (`before`). `today` is the start of the person's own day, from their clock;
 * without it, only the newest save's own line is offered, as before.
 */
export const EARLIER_LINE_WINDOW_MS = 7 * LATE_LINE_WINDOW_MS;
const EARLIER_LINES_TRIED = 5;
/** Read to find those: a week of someone who saves all day. */
const EARLIER_LINES_READ = 200;

export async function readUnsaidReactions(db: Reader, profileId: string, now = new Date(), today?: Date) {
  const mine = eq(saveReactions.profileId, profileId);
  const [said] = await db.select({ newest: sql<string | null>`max(${saveReactions.createdAt})::text`, last: sql<string | null>`max(${saveReactions.shownAt})::text` })
    .from(saveReactions).where(and(mine, isNotNull(saveReactions.shownAt)));
  const later = Boolean(today && (!said?.last || new Date(said.last) < today));
  const rows = await db.select({ savedAt: inspirations.createdAt, inspirationId: saveReactions.inspirationId, line: saveReactions.line, does: saveReactions.does, connectsTo: saveReactions.connectsTo, held: heldOf(profileId), moment: saveReactions.moment, text: inspirations.text,
    question: saveReactions.question, options: saveReactions.options, answeredAt: saveReactions.answeredAt })
    .from(saveReactions)
    .innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
    .where(and(eq(saveReactions.profileId, profileId), isNull(saveReactions.shownAt), isNull(saveReactions.closerAt), isNull(inspirations.memoryExcludedAt), reactionSayable(profileId),
      gt(inspirations.createdAt, new Date(now.getTime() - (later ? EARLIER_LINE_WINDOW_MS : LATE_LINE_WINDOW_MS))),
      /* What was passed over for a newer line stays passed over for the day. */
      later || !said?.newest ? undefined : sql`${saveReactions.createdAt} > ${said.newest}::timestamptz`))
    /* By when they saved it, not by when it was written: a late thought about an older one is written after the newest's. */
    .orderBy(desc(inspirations.createdAt), desc(saveReactions.inspirationId)).limit(later ? EARLIER_LINES_READ : 1);
  /* A DAY OPENS ON WHAT IS STATED (review, 2026-12-28): a newest thought that
     asks stood in front of every older statement for up to a week. It keeps its
     place only when there is no statement to open on. Today's own go first. */
  /* Saved in the still days, it was answered with "Saved" alone: its line is on its own page and does not come after. */
  const still = await wasStillAt(db, profileId, rows.map(row => row.savedAt));
  const asks = (row: { line: string; savedAt: Date }) => Number(later && row.savedAt < today! && asksOrOffers(row.line));
  return rows.filter(row => !still(row.savedAt)).sort((a, b) => asks(a) - asks(b)).slice(0, EARLIER_LINES_TRIED).map(({ question, options, answeredAt, held, savedAt, moment, ...rest }) => {
    const before = later && savedAt < today!;
    const standsOn = lineWordsAvailable() ? readLineWords(moment) : null;
    return { ...rest, ...(standsOn ? { standsOn } : {}), connectsTo: rest.connectsTo.filter(id => held.includes(id)), ask: before ? null : openAsk({ question, options, answeredAt }), before };
  });
}

/**
 * THEY SAID WHAT IS CLOSER (first-week audit, 2026-12-28). Kept beside the
 * line it answers, which must be one they were shown for this save: its stored
 * line, or the sentence that stood under its drawing (none is made since
 * 2026-12-29; a page left open may still answer one). Said again, the newest stands. It
 * asks for nothing: the next reading is told (`loadSaveCorrections`).
 */
export async function correctSaveReaction(db: Pick<ReturnType<typeof getDb>, 'update'>, profileId: string, inspirationId: string, input: { line: string; closer: string }): Promise<boolean> {
  return (await db.update(saveReactions).set({ closer: input.closer, closerTo: input.line, closerAt: sql`clock_timestamp()`, shownAt: sql`coalesce(${saveReactions.shownAt}, now())` })
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, inspirationId), or(eq(saveReactions.line, input.line),
      sql`EXISTS (SELECT 1 FROM save_drawings drawn WHERE drawn.profile_id = ${profileId}::uuid AND drawn.inspiration_id = ${inspirationId}::uuid AND drawn.sentence = ${input.line})`)))
    .returning({ id: saveReactions.inspirationId })).length > 0;
}

/** The question still open on a reaction: asked, and not yet answered. */
function openAsk(row: { question: string | null; options: string[]; answeredAt: Date | null }) {
  return row.question && row.options.length >= 2 && !row.answeredAt ? { question: row.question, options: row.options } : null;
}

/**
 * ═══ ONE PRESS ANSWERS IT (founder, 2026-12-06) ══════════════════════════
 * The picked option is kept as the save's reflection, the same layer-1
 * detail a typed answer is, so the reading runs again with it. Its question
 * keeps the options that were offered in brackets: a pick among suggested
 * readings is the person's nod, weaker than their own words (choice
 * blindness: people readily defend choices they were handed), and the
 * extraction prompt reads it that way. Answered once: the question is then
 * closed. Returns the reflection's question and answer to write, or null
 * when there is nothing open to answer or the pick is not one offered.
 */
export function pickedAnswer(ask: { question: string; options: string[] } | null, pick: number) {
  if (!ask || !Number.isInteger(pick) || pick < 0 || pick >= ask.options.length) return null;
  return { question: `${ask.question} [${ask.options.join(' / ')}]`, answer: ask.options[pick]! };
}

export async function markReactionAnswered(db: Pick<Db, 'update'> | Tx, profileId: string, inspirationId: string): Promise<boolean> {
  const rows = await db.update(saveReactions).set({ answeredAt: new Date() })
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, inspirationId), isNull(saveReactions.answeredAt), sql`${saveReactions.question} IS NOT NULL`))
    .returning({ id: saveReactions.inspirationId });
  return rows.length > 0;
}

/** It has been said: this line, and only this one (2026-12-28). It used to
    mark every older one too, which nobody had seen (`readUnsaidReactions`). */
export async function markReactionSaid(db: Pick<Db, 'update'>, profileId: string, inspirationId: string, /** The line as it was read: one rewritten since was not on the screen. */ line?: string): Promise<boolean> {
  const rows = await db.update(saveReactions).set({ shownAt: sql`now()` })
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, inspirationId), isNull(saveReactions.shownAt), line === undefined ? undefined : eq(saveReactions.line, line)))
    .returning({ id: saveReactions.inspirationId });
  return rows.length > 0;
}
