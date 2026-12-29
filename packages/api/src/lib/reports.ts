/**
 * ═══ A REPORT ABOUT SOMEBODY, WHEN THEY ASK (docs/goals/a-report-about-me.md) ═══
 *
 * MADE AT ONCE, FROM THEIR OWN PHRASES, WITH NO MODEL. That is the report.
 * With `WAKA_REPORT_WRITER=1` one queued call may then give it a better title
 * and more pages; if it never comes, what stands is already whole.
 *
 * ASKED AGAIN WITH NOTHING NEW IT IS THE SAME REPORT (`made_from`): nothing is
 * read twice, written or paid for.
 *
 * EVERY LINE IS HELD TO ITS INSPIRATION TWICE. The database takes a line when
 * its inspiration is deleted, changed or left out of memory (0158); and each
 * read asks the rules again (`report-pages.ts`), so a rule that gets stricter
 * reaches a report already made.
 *
 * ONLY THIS PERSON'S. Every read names their profile, and the route serves it
 * to their own session alone.
 */
import { createHash } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { HOLDS_UP, MAY_BE_POSTED, type ReportPage, type ReportPageShown, type ReportPhotoChoice, type ReportSeason, type ReportShown, type ReportSlot } from '../../../web/src/lib/report-parts.js';
import { attachments, backgroundJobs, inspirations, profiles, reflections, reportLines, reportPhotos, reportRefusals, reports } from '../db/index.js';
import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';
import type { getDb } from './db.js';
import { MAX_TEXT_CHARS } from './inspiration-limits.js';
import { isRasterImageContentType } from './inspiration-attachment-input.js';
import { isSupportedLocale } from './locales.js';
import type { ModelProvider } from './model-provider.js';
import { filmOf } from './report-film.js';
import { askOf, hardStretch, lineIssue, namesSomeone, otherTitles, ownPieces, photoIssue, readable, settleReport, titleIssue, untouchable, type ReportDraft, type ReportSave } from './report-pages.js';
import { reportAvailable, reportWriterAvailable } from './report-writer-request.js';
import { isSeasonZone, seasonOf } from './seasons.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Inspirations a report is made from, newest first. */
export const REPORT_SAVES_READ = 400;
/** Of those, how many the one call reads, and how much of each. */
export const REPORT_WRITER_SAVES = 200, REPORT_WRITER_CHARS = 220;
/** Calls one person may cause in a day. A new one needs something new saved. */
export const REPORT_CALLS_PER_DAY = 2;
/** Photos offered to put on a page. */
export const REPORT_PHOTOS_OFFERED = 60;
/** What a person may put on a page in place of a line of theirs. */
export const REPORT_WORDS_MAX = 120;

/** Theirs: not left out of memory, and not put there from a list somebody else sent. */
const theirs = (profileId: string) => and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), sql`${inspirations.arrivedVia} IS DISTINCT FROM 'list'`);
const cameBy = (via: string | null): ReportSave['arrivedVia'] => via === 'share' || via === 'import' || via === 'chat' ? via : null;

/** One letter past the most anybody can save, so what is longer still shows that it is. */
const asRead = (words: Parameters<typeof isNotNull>[0]) => sql<string>`left(${words}, ${MAX_TEXT_CHARS + 1})`;

interface Material { saves: ReportSave[]; name: string; locale: 'en-US' | 'ko-KR'; season: string; called: ReportSeason; madeFrom: string }

/** The first day of the season a moment is in: Decembers, Marches, Junes and Septembers, in UTC (`seasons.ts` says why that is near enough). */
export function seasonStart(now: Date): string {
  const month = now.getUTCMonth(), first = Math.floor(((month + 1) % 12) / 3) * 3 - 1;
  const year = now.getUTCFullYear() - (month < 2 ? 1 : 0);
  return `${year}-${String((first + 12) % 12 + 1).padStart(2, '0')}-01`;
}

async function material(db: Db, profileId: string, now: Date): Promise<Material> {
  const [person] = await db.select({ name: profiles.name, locale: profiles.preferredLocale, zone: profiles.seasonZone }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
  const rows = await db.select({ id: inspirations.id, savedAt: inspirations.createdAt, text: asRead(inspirations.text), source: inspirations.source, via: inspirations.arrivedVia }).from(inspirations)
    .where(theirs(profileId)).orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(REPORT_SAVES_READ);
  const ids = rows.map(row => row.id);
  const [answers, photos] = !ids.length ? [[], []] : await Promise.all([
    db.select({ id: reflections.inspirationId, answer: asRead(reflections.answer) }).from(reflections).where(and(eq(reflections.profileId, profileId), inArray(reflections.inspirationId, ids), eq(reflections.skipped, false), isNotNull(reflections.answer)))
      .orderBy(asc(reflections.createdAt), asc(reflections.id)),
    db.select({ of: attachments.inspirationId, id: attachments.id, reading: effectiveAttachmentText, status: effectiveAttachmentStatus, type: attachments.contentType }).from(attachments)
      .where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, ids), eq(attachments.type, 'image'))).orderBy(asc(attachments.createdAt), asc(attachments.id)),
  ]);
  const saves = readable(rows.map((row): ReportSave => ({ id: row.id, savedAt: row.savedAt, text: row.text, source: row.source, arrivedVia: cameBy(row.via),
    answers: answers.filter(one => one.id === row.id).map(one => one.answer),
    photos: photos.filter(one => one.of === row.id && isRasterImageContentType(one.type ?? '')).map(one => ({ id: one.id, reading: one.status === 'ready' ? one.reading : null })) })));
  const locale = isSupportedLocale(person?.locale) ? person.locale : 'en-US', zone = person?.zone;
  const season = seasonStart(now), called: ReportSeason = isSeasonZone(zone) && zone !== 'none' ? seasonOf(now, zone) : 'lately';
  const madeFrom = createHash('sha256').update(JSON.stringify([saves.map(save => [save.id, save.text, save.answers, save.photos]), locale, reportWriterAvailable()])).digest('hex');
  return { saves, name: person?.name.trim() ?? '', locale, season, called, madeFrom };
}

const refusedBy = async (db: Pick<Db, 'select'>, profileId: string) => (await db.select({ words: reportRefusals.words }).from(reportRefusals).where(eq(reportRefusals.profileId, profileId))).map(row => row.words);

/** Writes a settled report in place of the season's earlier one, with what the person did to that one: their words over the same line, and the title they chose. */
async function keep(tx: Tx, profileId: string, from: Material, draft: ReportDraft | null): Promise<void> {
  const mine = and(eq(reportLines.profileId, profileId), eq(reportLines.season, from.season));
  await tx.insert(reports).values({ profileId, season: from.season, madeFrom: from.madeFrom, worded: Boolean(draft) })
    .onConflictDoUpdate({ target: [reports.profileId, reports.season], set: { madeFrom: from.madeFrom, worded: Boolean(draft), madeAt: sql`now()` } });
  const before = await tx.select().from(reportLines).where(mine);
  await tx.delete(reportLines).where(mine);
  await tx.delete(reportPhotos).where(and(eq(reportPhotos.profileId, profileId), eq(reportPhotos.season, from.season)));
  /* An inspiration may have gone since it was read. Held here, so none can go before this is written. */
  const held = new Set((await tx.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), inArray(inspirations.id, from.saves.map(save => save.id)))).for('share')).map(row => row.id));
  const saves = from.saves.filter(save => held.has(save.id));
  const settled = settleReport({ draft, saves, name: from.name, season: from.called, refused: await refusedBy(tx, profileId) });
  const chosen = before.find(row => row.chosen && row.slot === 'title' && held.has(row.inspirationId)), put = new Map(before.filter(row => row.shown).map(row => [`${row.inspirationId} ${row.words}`, row.shown]));
  const lines = settled.pages.flatMap((page, place) => page.lines.map(line => ({ line, place, kind: page.page.kind })));
  settled.spareTitles.forEach((spare, at) => lines.push({ line: { slot: `spare${at}` as ReportSlot, ...spare }, place: 0, kind: 'poster' }));
  const rows = lines.map(({ line, place, kind }) => {
    const words = chosen && line.slot === 'title' ? chosen.words : line.words, [inspirationId, alsoId] = chosen && line.slot === 'title' ? [chosen.inspirationId, chosen.alsoId] : [line.from[0]!, line.from[1] ?? null];
    return { profileId, season: from.season, place, kind, slot: line.slot, words, shown: put.get(`${inspirationId} ${words}`) ?? null, chosen: Boolean(chosen && line.slot === 'title'), inspirationId, alsoId: alsoId ?? null };
  });
  if (rows.length) await tx.insert(reportLines).values(rows);
  const photos = settled.pages.flatMap((page, place) => page.photo ? [{ profileId, season: from.season, place, attachmentId: page.photo }] : []);
  if (photos.length) await tx.insert(reportPhotos).values(photos);
}

const SLOTS_OF: Record<ReportPage['kind'], readonly ReportSlot[]> = { poster: ['title', 'things0', 'things1', 'things2'], work: ['name', 'line'], turn: ['then', 'now'], want: ['thing'], pair: ['one', 'other'] };
type Line = typeof reportLines.$inferSelect;
function pageOf(kind: ReportPage['kind'], words: (slot: ReportSlot) => string | undefined, name: string, season: ReportSeason): ReportPage {
  const line = words('line');
  switch (kind) {
    case 'poster': return { kind, title: words('title')!, name, season, things: (['things0', 'things1', 'things2'] as const).flatMap(slot => words(slot) ?? []) };
    case 'work': return { kind, name: words('name')!, ...(line ? { line } : {}) };
    case 'turn': return { kind, then: words('then')!, now: words('now')! };
    case 'want': return { kind, thing: words('thing')! };
    case 'pair': return { kind, one: words('one')!, other: words('other')! };
  }
}

export type ReportRead = ReportShown & { season: string };
/** The report as it stands today. `making` is the caller's to say: only the queue knows. */
export async function readReport(db: Db, profileId: string, now = new Date(), given?: Material): Promise<ReportRead> {
  const from = given ?? await material(db, profileId, now), here = { profileId, season: from.season };
  const [[report], stored, pictured, refused] = await Promise.all([
    db.select().from(reports).where(and(eq(reports.profileId, profileId), eq(reports.season, here.season))).limit(1),
    db.select().from(reportLines).where(and(eq(reportLines.profileId, profileId), eq(reportLines.season, here.season))).orderBy(asc(reportLines.place), asc(reportLines.slot)),
    db.select({ place: reportPhotos.place, id: attachments.id, of: attachments.inspirationId }).from(reportPhotos).innerJoin(attachments, and(eq(attachments.profileId, reportPhotos.profileId), eq(attachments.id, reportPhotos.attachmentId)))
      .where(and(eq(reportPhotos.profileId, profileId), eq(reportPhotos.season, here.season))),
    refusedBy(db, profileId),
  ]);
  const byId = new Map(from.saves.map(save => [save.id, save])), no = new Set(refused);
  const words = !from.saves.some(save => ownPieces(save).length) ? 'words' as const : null;
  if (!report) return { season: here.season, state: 'none', pages: [], titles: [], missing: words, more: false, quiet: hardStretch(from.saves, now), film: { season: from.called, credits: [], scene: null } };

  /* The rules are asked again of every line, and an inspiration older than what is read now still stands by the database's word. */
  const stands = (line: Line): boolean => {
    const save = byId.get(line.inspirationId);
    if (!save) return true;
    if (line.alsoId) return titleIssue({ title: line.words, restsOn: [line.inspirationId, line.alsoId] }, byId) === null || !byId.has(line.alsoId);
    return lineIssue({ text: line.words, from: line.inspirationId }, 'turn', byId, {}, true) !== 'not_theirs' && !untouchable(save);
  };
  const lines = stored.filter(stands), at = (place: number, slot: string) => lines.find(line => line.place === place && line.slot === slot);
  const spare = lines.filter(line => line.slot.startsWith('spare')).map(line => ({ words: line.words, from: [line.inspirationId, ...(line.alsoId ? [line.alsoId] : [])] }));
  const pages: ReportPageShown[] = [];
  const kinds = new Map(stored.filter(line => !line.slot.startsWith('spare')).map(line => [line.place, line.kind as ReportPage['kind']]));
  kinds.set(0, 'poster');
  for (const [place, kind] of [...kinds].sort((a, b) => a[0] - b[0])) {
    const own = new Map(SLOTS_OF[kind].flatMap(slot => { const line = at(place, slot); return line ? [[slot, line] as const] : []; }));
    if (place === 0 && !own.has('title')) {
      /* Its title went with an inspiration: the next one of theirs is the title now. */
      const next = otherTitles(from.saves, '', spare, refused).find(one => !one.ask);
      if (next) own.set('title', { profileId, season: here.season, place, kind, slot: 'title', words: next.words, shown: null, chosen: false, inspirationId: next.from[0]!, alsoId: next.from[1] ?? null });
    }
    if (HOLDS_UP[kind].some(slot => !own.has(slot))) continue;
    const photo = pictured.find(one => one.place === place) ?? null, photoSave = photo?.of ? byId.get(photo.of) : undefined, shownPhoto = photoSave?.photos?.find(one => one.id === photo!.id);
    const asks = [...own.values()].map(line => { const save = byId.get(line.inspirationId); const text = line.shown ?? line.words; return namesSomeone(text) ? 'someone' as const : save && !line.alsoId ? askOf({ text, from: line.inspirationId }, save) : null; });
    if (photoSave && shownPhoto) asks.push(photoAsk(photoSave, shownPhoto));
    pages.push({ place, page: pageOf(kind, slot => { const line = own.get(slot); return line ? line.shown ?? line.words : undefined; }, from.name, from.called),
      asSaved: Object.fromEntries([...own].flatMap(([slot, line]) => line.shown ? [[slot, line.words]] : [])), photo: photo?.id ?? null,
      ask: MAY_BE_POSTED[kind] ? asks.find(one => one === 'someone') ?? asks.find(Boolean) ?? null : null, out: HOLDS_UP[kind].some(slot => no.has(own.get(slot)!.words)) });
  }
  const title = at(0, 'title')?.words ?? '';
  /* Of what they had when they asked, so what they save since does not change it before they ask again. What they put right on a page is right here.
     `handed` is for what WAKA holds for them (`readHeld`, 0159), once that is here. */
  const put = new Map(stored.filter(line => line.shown).map(line => [`${line.inspirationId} ${line.words}`, line.shown]));
  const film = filmOf(from.saves.filter(save => save.savedAt <= report.madeAt), { season: from.called, refused, shown: cut => put.get(`${cut.from} ${cut.text}`) ?? null });
  return { season: here.season, state: 'ready', pages, titles: otherTitles(from.saves, title, spare, refused).map(({ words, ask }) => ({ words, ask })),
    missing: !pages.length ? 'words' : !from.saves.some(save => save.photos?.length) ? 'photo' : pages.length < 3 ? 'words' : null, more: report.madeFrom !== from.madeFrom, quiet: hardStretch(from.saves, now), film };
}

/** Whose this photo may be, before the person puts it on something others see. */
const photoAsk = (save: ReportSave, photo: { reading: string | null }) => {
  const issue = photoIssue(save, photo);
  return issue === 'somebody' ? 'someone' as const : issue === 'from_elsewhere' || issue === 'not_a_photo' ? 'post' as const : null;
};

/** Its job, still waiting or at work. */
export const reportBeingWritten = (profileId: string) => and(eq(backgroundJobs.profileId, profileId), eq(backgroundJobs.type, 'write_report'), inArray(backgroundJobs.status, ['pending', 'running']));
/** Calls begun for this person in the last day, from the job ledger. */
export async function reportCallsBegun(db: Pick<Db, 'execute'>, profileId: string): Promise<number> {
  const [row] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM background_job_runs run JOIN background_jobs job ON job.id = run.job_id
    WHERE job.profile_id = ${profileId}::uuid AND job.type = 'write_report'::background_job_type AND run.started_at > now() - interval '1 day'`);
  return row?.n ?? 0;
}

/**
 * They asked. With nothing new, what stands is served and nothing is written.
 * Otherwise it is made now, of their own phrases; and when the writer is on,
 * `enqueue` puts its one call on the queue in the same transaction.
 */
export async function makeReport(db: Db, profileId: string, enqueue: (tx: Tx, madeFrom: string) => Promise<unknown>, now = new Date()): Promise<{ report: ReportRead; asked: boolean }> {
  const from = await material(db, profileId, now);
  const [standing] = await db.select({ madeFrom: reports.madeFrom }).from(reports).where(and(eq(reports.profileId, profileId), eq(reports.season, from.season))).limit(1);
  if (standing?.madeFrom === from.madeFrom) return { report: await readReport(db, profileId, now, from), asked: false };
  /* Nothing of theirs to print: nothing is written either, so the next press looks again. */
  if (!from.saves.some(save => ownPieces(save).length)) return { report: await readReport(db, profileId, now, from), asked: false };
  const asks = reportWriterAvailable() && from.saves.length > 2 && await reportCallsBegun(db, profileId) < REPORT_CALLS_PER_DAY;
  await db.transaction(async tx => { await keep(tx, profileId, from, null); if (asks) await enqueue(tx, from.madeFrom); });
  return { report: await readReport(db, profileId, now, from), asked: asks };
}

/** The queue's half: one call, and its report in place of the one that stands, if that is still the one it was asked for. */
export async function writeReport(db: Db, provider: Pick<ModelProvider, 'writeReport'>, input: { profileId: string; madeFrom: string; beforeCommit?: (tx: Tx) => Promise<void> }, now = new Date()): Promise<'written' | 'skipped' | 'failed'> {
  const { profileId } = input;
  if (!provider.writeReport || !reportAvailable() || !reportWriterAvailable()) return 'skipped';
  const from = await material(db, profileId, now);
  if (from.madeFrom !== input.madeFrom) return 'skipped';
  /* What no page may be cut from is not sent either. */
  const read = from.saves.filter(save => !untouchable(save) && ownPieces(save).length).slice(0, REPORT_WRITER_SAVES).reverse();
  if (read.length < 3) return 'skipped';
  let draft: ReportDraft;
  try {
    draft = await provider.writeReport({ preferredLocale: from.locale, saves: read.map(save => ({ id: save.id, words: ownPieces(save).join(' / ').slice(0, REPORT_WRITER_CHARS),
      weeksAgo: Math.floor((now.getTime() - save.savedAt.getTime()) / 604_800_000), pictured: Boolean(save.photos?.some(photo => !photoIssue(save, photo))) })) });
  } catch (error) {
    console.warn('[report] nothing written', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'failed';
  }
  return db.transaction(async tx => {
    await input.beforeCommit?.(tx);
    const [still] = await tx.select({ madeFrom: reports.madeFrom }).from(reports).where(and(eq(reports.profileId, profileId), eq(reports.season, from.season))).for('update');
    if (still?.madeFrom !== input.madeFrom) return 'skipped';
    await keep(tx, profileId, from, draft);
    return 'written';
  });
}

/* ═══ WHAT THE PERSON DOES TO A PAGE ════════════════════════════════════ */

export type ReportChange = { photo: string | null } | { title: string } | { slot: ReportSlot; words: string | null } | { out: boolean };
/** One change to one page of theirs. False: there is no such page, title or photo of theirs. */
export async function changeReport(db: Db, profileId: string, place: number, change: ReportChange, now = new Date()): Promise<boolean> {
  const from = await material(db, profileId, now), shown = await readReport(db, profileId, now, from), page = shown.pages.find(one => one.place === place), { season } = from;
  if (!page) return false;
  const here = and(eq(reportLines.profileId, profileId), eq(reportLines.season, season), eq(reportLines.place, place));
  if ('photo' in change) {
    if (page.page.kind !== 'poster' && page.page.kind !== 'work') return false;
    if (change.photo === null) { await db.delete(reportPhotos).where(and(eq(reportPhotos.profileId, profileId), eq(reportPhotos.season, season), eq(reportPhotos.place, place))); return true; }
    if (!(await photoChoices(db, profileId)).some(one => one.id === change.photo)) return false;
    await db.insert(reportPhotos).values({ profileId, season, place, attachmentId: change.photo }).onConflictDoUpdate({ target: [reportPhotos.profileId, reportPhotos.season, reportPhotos.place], set: { attachmentId: change.photo } });
    return true;
  }
  const spare = async () => (await db.select().from(reportLines).where(here)).filter(line => line.slot.startsWith('spare')).map(line => ({ words: line.words, from: [line.inspirationId, ...(line.alsoId ? [line.alsoId] : [])] }));
  /** A title that stands only because its first one went has no row yet. */
  const setTitle = async (words: string, sources: string[], chosen: boolean) => {
    const row = { words, shown: null, chosen, inspirationId: sources[0]!, alsoId: sources[1] ?? null };
    await db.insert(reportLines).values({ profileId, season, place, kind: 'poster', slot: 'title', ...row }).onConflictDoUpdate({ target: [reportLines.profileId, reportLines.season, reportLines.place, reportLines.slot], set: row });
  };
  if ('title' in change) {
    if (page.page.kind !== 'poster') return false;
    const stored = await spare(), [current] = await db.select().from(reportLines).where(and(here, eq(reportLines.slot, 'title')));
    const next = otherTitles(from.saves, current?.words ?? '', stored, await refusedBy(db, profileId)).find(one => one.words === change.title);
    if (!next) return false;
    await db.transaction(async tx => {
      await tx.delete(reportLines).where(and(here, sql`${reportLines.slot} LIKE 'spare%'`, eq(reportLines.words, next.words)));
      /* One of WAKA's goes back among the others, or it could not be chosen again. One of theirs is found again in what they saved. */
      if (current?.alsoId) {
        const taken = new Set((await tx.select({ slot: reportLines.slot }).from(reportLines).where(here)).map(row => row.slot)), slot = ['spare0', 'spare1', 'spare2', 'spare3'].find(one => !taken.has(one));
        if (slot) await tx.insert(reportLines).values({ ...current, slot, shown: null, chosen: false });
      }
    });
    await setTitle(next.words, next.from, true);
    return true;
  }
  if ('slot' in change) {
    if (!SLOTS_OF[page.page.kind].includes(change.slot)) return false;
    const words = change.words?.normalize('NFC').replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, REPORT_WORDS_MAX) || null;
    if (change.slot === 'title' && page.page.kind === 'poster' && !(await db.select({ slot: reportLines.slot }).from(reportLines).where(and(here, eq(reportLines.slot, 'title')))).length) {
      const standing = otherTitles(from.saves, '', await spare(), await refusedBy(db, profileId)).find(one => one.words === (page.page as { title: string }).title);
      if (!standing) return false;
      await setTitle(standing.words, standing.from, false);
    }
    return (await db.update(reportLines).set({ shown: sql`nullif(${words}::text, ${reportLines.words})` }).where(and(here, eq(reportLines.slot, change.slot))).returning({ slot: reportLines.slot })).length > 0;
  }
  const holding = await db.select().from(reportLines).where(and(here, inArray(reportLines.slot, [...HOLDS_UP[page.page.kind]])));
  if (!holding.length) return false;
  if (change.out) await db.insert(reportRefusals).values(holding.map(line => ({ profileId, inspirationId: line.inspirationId, words: line.words }))).onConflictDoNothing();
  else await db.delete(reportRefusals).where(and(eq(reportRefusals.profileId, profileId), inArray(reportRefusals.words, holding.map(line => line.words))));
  return true;
}

/** Every photo they saved, newest first, each saying whether it may be somebody else's. All of them are theirs to choose. */
export async function photoChoices(db: Db, profileId: string): Promise<ReportPhotoChoice[]> {
  const rows = await db.select({ id: attachments.id, reading: effectiveAttachmentText, status: effectiveAttachmentStatus, type: attachments.contentType, save: { id: inspirations.id, savedAt: inspirations.createdAt, text: inspirations.text, source: inspirations.source, arrivedVia: inspirations.arrivedVia } })
    .from(attachments).innerJoin(inspirations, and(eq(inspirations.profileId, attachments.profileId), eq(inspirations.id, attachments.inspirationId)))
    .where(and(eq(attachments.profileId, profileId), eq(attachments.type, 'image'), theirs(profileId))).orderBy(desc(inspirations.createdAt), asc(attachments.createdAt)).limit(REPORT_PHOTOS_OFFERED);
  return rows.filter(row => isRasterImageContentType(row.type ?? '')).map(row => ({ id: row.id, ask: photoAsk({ ...row.save, arrivedVia: cameBy(row.save.arrivedVia) }, { reading: row.status === 'ready' ? row.reading : null }) }));
}
