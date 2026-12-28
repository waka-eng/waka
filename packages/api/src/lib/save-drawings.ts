/**
 * ═══ AN OPENED INSPIRATION, DRAWN ONCE (founder, 2026-12-28) ═══
 *
 * The first time a person opens something they saved, one small call composes
 * a spec from it and from what WAKA already holds of theirs: the earlier
 * inspiration it is joined to, the nearest others, WAKA's live lines and the
 * principles they said yes to. What passes `save-drawing-gates.ts` is stored
 * and drawn on the device from then on. Nothing is asked for at save time, so
 * nothing is paid for an inspiration nobody opens, and the line after a save
 * arrives as soon as it did.
 *
 * Own human profile only. Every read here is by profile, so another person's
 * things can be neither offered to the writer nor shown.
 */
import { and, asc, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import { attachments, feedback, inspirations, principles, profiles, reflections, saveDrawings, type StoredDrawingSource } from '../db/index.js';
import { liveLinesHome, OPENING_LINES } from './chat-openings.js';
import type { getDb } from './db.js';
import { isSupportedLocale } from './locales.js';
import type { ModelProvider, SaveDrawingInput, SaveDrawingResult } from './model-provider.js';
import { personalPrincipleReadable } from './personal-output.js';
import { PRINCIPLE_MIN_SIGNALS } from './principle-generation.js';
import { readLinkCandidates } from './save-close.js';
import { drawingLocale, judgeDrawing, worthWeaving, type DrawingKnown, type GatedDrawing } from './save-drawing-gates.js';
import { loadSaveMaterials, renderSaveMaterial, type SaveMaterial } from './save-material.js';
import { saveExcerpt, saveExcerptSource, saveGround, saveVoice } from './save-reaction-material.js';
import { readSaveReaction, transientReactionFailure } from './save-reactions.js';
import { usableDrawingSpec } from './save-drawing-spec.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Drawings one person may have made in a day. Past it an inspiration opens as it does without one, and may be drawn another day. */
export const SAVE_DRAWINGS_PER_DAY = 20;
/** How much of the opened inspiration the writer reads. */
export const SAVE_DRAWING_MATERIAL_CHARS = 1_600;
/** How much of each earlier inspiration it reads, and so may use. */
export const SAVE_DRAWING_KNOWN_CHARS = 200;
/** The most principles it is offered, in the person's own order. */
export const SAVE_DRAWING_PRINCIPLES = 5;

/** On unless it is turned off: it costs nothing until something is opened. */
export function picturesAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_PICTURES !== '0';
}

/** A principle the person has said yes to: declared, put in their own words, or answered Yes; still standing and not disputed. */
const saidYesTo = (profileId: string) => and(eq(principles.profileId, profileId), personalPrincipleReadable(profileId, PRINCIPLE_MIN_SIGNALS),
  isNull(principles.unsupportedAt), eq(principles.state, 'held'),
  or(sql`${principles.lockedAt} IS NOT NULL`, eq(principles.origin, 'declared'),
    sql`EXISTS (SELECT 1 FROM ${feedback} yes WHERE yes.profile_id = "principles"."profile_id" AND yes.target_type = 'principle' AND yes.target_id = "principles"."id" AND yes.value = 'true')`));

export async function loadSaveDrawingInput(db: Db, profileId: string, inspirationId: string) {
  const [[profile], [own]] = await Promise.all([
    db.select({ locale: profiles.preferredLocale }).from(profiles).where(and(eq(profiles.id, profileId), eq(profiles.type, 'human'))).limit(1),
    db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, inspirationId),
      eq(inspirations.source, 'app'), isNull(inspirations.memoryExcludedAt))).limit(1),
  ]);
  if (!profile || !own) return null;
  const [reaction, near, lines, held] = await Promise.all([
    readSaveReaction(db, profileId, inspirationId), readLinkCandidates(db, profileId, inspirationId), liveLinesHome(db, profileId, OPENING_LINES),
    db.select({ id: principles.id, statement: principles.statement }).from(principles).where(saidYesTo(profileId)).orderBy(asc(principles.rank), asc(principles.id)).limit(SAVE_DRAWING_PRINCIPLES),
  ]);
  /* The one its stored line joins it to first, then the nearest by meaning. */
  const earlierIds = [...new Set([...reaction?.connectsTo ?? [], ...(near ?? []).map(row => row.id)])].filter(id => id !== inspirationId).slice(0, 4);
  const materials = await loadSaveMaterials(db, profileId, [inspirationId, ...earlierIds]), save = materials.get(inspirationId);
  if (!save) return null;
  const ground = saveGround(save);
  if (!ground.trim()) return null;
  const offered: Array<Omit<DrawingKnown, 'n'>> = [
    ...earlierIds.flatMap(id => { const row = materials.get(id), words = row && saveExcerptSource(row) !== 'scene' ? saveExcerpt(row, SAVE_DRAWING_KNOWN_CHARS) : '';
      return words && worthWeaving(words) ? [{ kind: 'inspiration' as const, id, ground: words }] : []; }),
    ...lines.filter(line => line.text.trim()).map(line => ({ kind: 'line' as const, id: line.id, ground: line.text.trim() })),
    ...held.map(row => ({ kind: 'principle' as const, id: row.id, ground: row.statement.trim() })),
  ];
  const known: DrawingKnown[] = offered.map((row, at) => ({ n: at + 1, ...row }));
  const voice = saveVoice(save), locale = drawingLocale(voice, isSupportedLocale(profile.locale) ? profile.locale : 'en-US');
  const input: SaveDrawingInput = { preferredLocale: locale, material: renderSaveMaterial(save, SAVE_DRAWING_MATERIAL_CHARS), known: known.map(row => ({ n: row.n, kind: row.kind, words: row.ground })) };
  return { input, materials, context: { ground, voice, locale, known } };
}

/** What the drawing rests on, as it reads now. */
const fingerprint = (materials: Map<string, SaveMaterial>, id: string, shown: readonly string[]) => {
  const save = materials.get(id);
  return save && shown.every(one => materials.has(one)) ? JSON.stringify([renderSaveMaterial(save, SAVE_DRAWING_MATERIAL_CHARS), saveGround(save), shown.map(one => saveExcerpt(materials.get(one)!, SAVE_DRAWING_KNOWN_CHARS))]) : null;
};

/** Drawings begun for this person in the last day, counted from the job ledger, which outlives a row that was forgotten. */
export async function drawingsBegun(db: Pick<Db, 'execute'>, profileId: string): Promise<number> {
  const [row] = await db.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM background_job_runs run JOIN background_jobs job ON job.id = run.job_id
    WHERE job.profile_id = ${profileId}::uuid AND job.type = 'draw_save'::background_job_type AND run.started_at > now() - interval '1 day'`);
  return row?.n ?? 0;
}

export type SaveDrawingOutcome = 'drawn' | 'none' | 'refused' | 'skipped' | 'failed';

/** Draws one inspiration, or records that there is no drawing. Never throws for the model: it is asked for again when they next open it. */
export async function writeSaveDrawing(db: Db, provider: Pick<ModelProvider, 'drawSave'>, input: { profileId: string; inspirationId: string; beforeCommit?: (tx: Tx) => Promise<void> }): Promise<SaveDrawingOutcome> {
  if (!provider.drawSave || !picturesAvailable()) return 'skipped';
  const { profileId, inspirationId } = input;
  if (await storedDrawing(db, profileId, inspirationId)) return 'skipped';
  if (await drawingsBegun(db, profileId) > SAVE_DRAWINGS_PER_DAY) return 'skipped';
  const loaded = await loadSaveDrawingInput(db, profileId, inspirationId);
  if (!loaded) return 'skipped';
  const judge = (answer: SaveDrawingResult): GatedDrawing | { refused: string } | null => answer.malformed ? { refused: 'shape' } : answer.drawing ? judgeDrawing(answer.drawing, loaded.context) : null;
  let settled: ReturnType<typeof judge>;
  try {
    let answer: SaveDrawingResult;
    try { answer = await provider.drawSave(loaded.input); }
    catch (error) { if (!transientReactionFailure(error)) throw error; answer = await provider.drawSave(loaded.input); }
    settled = judge(answer);
    if (settled && 'refused' in settled) {
      /* The reason only, never the words. */
      console.info('[save-drawing] refused; asking once more', { reason: settled.refused });
      settled = judge(await provider.drawSave({ ...loaded.input, refused: settled.refused }));
      if (settled && 'refused' in settled) console.info('[save-drawing] refused; no drawing', { reason: settled.refused });
    }
  } catch (error) {
    console.warn('[save-drawing] no drawing', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'failed';
  }
  const drawn = settled && !('refused' in settled) ? settled : null, outcome = drawn ? 'drawn' as const : settled ? 'refused' as const : 'none' as const;
  const of = (kind: StoredDrawingSource['kind']) => drawn?.from.filter(row => row.kind === kind).map(row => row.id) ?? [];
  const shows = of('inspiration'), showsPrinciples = of('principle');
  return db.transaction(async tx => {
    await input.beforeCommit?.(tx);
    /* Everything it rests on still reads the same, under locks an edit waits for. */
    const ids = [inspirationId, ...shows];
    const held = await tx.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, ids), isNull(inspirations.memoryExcludedAt))).for('share');
    if (held.length !== ids.length) return 'skipped';
    await tx.select({ id: attachments.id }).from(attachments).where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, ids))).for('share');
    await tx.select({ id: reflections.id }).from(reflections).where(and(eq(reflections.profileId, profileId), inArray(reflections.inspirationId, ids))).for('share');
    const before = fingerprint(loaded.materials, inspirationId, shows);
    if (!before || before !== fingerprint(await loadSaveMaterials(tx, profileId, ids), inspirationId, shows)) return 'skipped';
    if (showsPrinciples.length) {
      await tx.select({ id: principles.id }).from(principles).where(and(eq(principles.profileId, profileId), inArray(principles.id, showsPrinciples))).for('share');
      const standing = await standingPrinciples(tx, profileId, showsPrinciples);
      if (drawn!.from.some(row => row.kind === 'principle' && standing.get(row.id) !== row.words)) return 'skipped';
    }
    const written = await tx.insert(saveDrawings).values({ profileId, inspirationId, outcome, shows, showsPrinciples,
      ...(drawn ? { spec: drawn.spec as unknown as Record<string, unknown>, sentence: drawn.sentence, question: drawn.question, sources: drawn.from } : {}) })
      .onConflictDoNothing().returning({ id: saveDrawings.inspirationId });
    return written.length ? outcome : 'skipped';
  });
}

type Reader = Pick<Db, 'select'>;
async function standingPrinciples(db: Reader, profileId: string, ids: readonly string[]) {
  if (!ids.length) return new Map<string, string>();
  return new Map((await db.select({ id: principles.id, statement: principles.statement }).from(principles).where(and(saidYesTo(profileId), inArray(principles.id, [...ids])))).map(row => [row.id, row.statement.trim()]));
}
async function storedDrawing(db: Reader, profileId: string, inspirationId: string) {
  const [row] = await db.select().from(saveDrawings).where(and(eq(saveDrawings.profileId, profileId), eq(saveDrawings.inspirationId, inspirationId))).limit(1);
  return row ?? null;
}

export interface ServedDrawing { spec: unknown; sentence: string; question: string; first: boolean; from: Array<{ thing: string; kind: StoredDrawingSource['kind']; id: string; opens: boolean }> }
/**
 * The stored drawing as it may be shown now. `gone`: something it shows is no
 * longer what it was, so it is not shown and may be drawn again. A line says
 * what it said when it was drawn, and opens only while home still says it.
 */
export async function readSaveDrawing(db: Db, profileId: string, inspirationId: string): Promise<{ state: 'absent' | 'nothing' | 'gone' } | { state: 'ready'; drawing: ServedDrawing }> {
  const row = await storedDrawing(db, profileId, inspirationId);
  if (!row) return { state: 'absent' };
  const spec = row.outcome === 'drawn' ? usableDrawingSpec(row.spec, row.sources) : null;
  if (row.outcome === 'drawn' && !spec) return { state: 'nothing' };
  if (!spec) return { state: 'nothing' };
  const [standing, held, lines] = await Promise.all([standingPrinciples(db, profileId, row.showsPrinciples),
    row.shows.length ? db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, row.shows), isNull(inspirations.memoryExcludedAt))) : [],
    row.sources.some(one => one.kind === 'line') ? liveLinesHome(db, profileId, OPENING_LINES) : []]);
  if (row.sources.some(one => one.kind === 'principle' && standing.get(one.id) !== one.words) || held.length !== row.shows.length) return { state: 'gone' };
  return { state: 'ready', drawing: { spec, sentence: row.sentence!, question: row.question!, first: !row.seenAt,
    from: row.sources.map(one => ({ thing: one.thing, kind: one.kind, id: one.id, opens: one.kind !== 'line' || lines.some(line => line.id === one.id && line.text.trim() === one.words) })) } };
}

export async function forgetSaveDrawing(db: Pick<Db, 'delete'>, profileId: string, inspirationId: string): Promise<void> {
  await db.delete(saveDrawings).where(and(eq(saveDrawings.profileId, profileId), eq(saveDrawings.inspirationId, inspirationId)));
}
/** They have seen it draw itself; from now on it stands. */
export async function markDrawingSeen(db: Pick<Db, 'update'>, profileId: string, inspirationId: string): Promise<boolean> {
  return (await db.update(saveDrawings).set({ seenAt: sql`now()` }).where(and(eq(saveDrawings.profileId, profileId), eq(saveDrawings.inspirationId, inspirationId), eq(saveDrawings.outcome, 'drawn'), isNull(saveDrawings.seenAt)))
    .returning({ id: saveDrawings.inspirationId })).length > 0;
}
