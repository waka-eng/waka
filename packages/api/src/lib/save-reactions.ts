/**
 * ═══ THE CREATURE REACTS TO WHAT YOU JUST SAVED (founder, 2026-11-28) ═══
 *
 * "when I save something this is so generic I think it should have like a
 * reaction to what I saved and prompt me to chat about it."
 *
 * The bubble says "Saved" at once. Right after the save commits, one
 * background job asks the reflect route for ONE line back about this save,
 * in its own nouns, and may notice a grounded connection with the person's
 * last eight saves. The line passes `gateSaveReaction` or is not kept. The
 * web polls for about three seconds and swaps the line in; when nothing
 * lands in time the bubble stays "Saved". A late line is still stored, so a
 * chat opened on the save later binds to it.
 *
 * A SAVE WITH NO WORDS (a screenshot, a link) asks once what was read off
 * it has landed (`enqueueSaveReactionAfterRead`, from the enrichment
 * commit), and the web keeps looking for up to fifteen seconds for those.
 *
 * BUDGET: one model call per save, never retried (the job has a
 * single attempt; a failure is logged and leaves no line). The input is at
 * most ~2.4k characters of the save plus eight 160-character excerpts; the
 * output is capped at 200 tokens.
 */
import { and, desc, eq, inArray, isNull, lt, ne, or, asc, sql } from 'drizzle-orm';
import { attachments, inspirations, profiles, reflections, saveReactions } from '../db/index.js';
import type { getDb } from './db.js';
import { isSupportedLocale } from './locales.js';
import type { ModelProvider, SaveReactionInput } from './model-provider.js';
import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';
import { renderSaveMaterial, saveExcerpt, saveGround, saveVoice, type SaveMaterialAttachment } from './save-reaction-material.js';
import { gateSaveReaction } from './save-reaction-gates.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'select'>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** How many earlier saves a reaction may notice a connection with. */
export const SAVE_REACTION_RECENT = 8;

const day = (at: Date) => at.toISOString().slice(0, 10);

async function attachmentsOf(db: Reader, profileId: string, ids: string[]) {
  if (!ids.length) return new Map<string, SaveMaterialAttachment[]>();
  const rows = await db.select({ inspirationId: attachments.inspirationId, type: attachments.type, status: effectiveAttachmentStatus,
    text: effectiveAttachmentText, title: attachments.title, description: attachments.description, siteName: attachments.siteName,
    hostname: attachments.hostname, name: attachments.name })
    .from(attachments).where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, ids)))
    .orderBy(asc(attachments.createdAt), asc(attachments.id));
  const byId = new Map<string, SaveMaterialAttachment[]>();
  for (const row of rows) if (row.inspirationId) byId.set(row.inspirationId, [...(byId.get(row.inspirationId) ?? []), row]);
  return byId;
}

/** What a reaction is written from, or null for a save it cannot speak about. */
export async function loadSaveReactionInput(db: Reader, profileId: string, inspirationId: string) {
  const [[profile], [save]] = await Promise.all([
    db.select({ preferredLocale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, profileId)).limit(1),
    db.select({ id: inspirations.id, text: inspirations.text, prompt: inspirations.prompt, createdAt: inspirations.createdAt }).from(inspirations)
      .where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, inspirationId), isNull(inspirations.memoryExcludedAt))).limit(1),
  ]);
  if (!profile || !save) return null;
  const [answers, recent] = await Promise.all([
    db.select({ question: reflections.question, answer: reflections.answer }).from(reflections)
      .where(and(eq(reflections.profileId, profileId), eq(reflections.inspirationId, inspirationId), eq(reflections.skipped, false)))
      .orderBy(asc(reflections.createdAt), asc(reflections.id)),
    db.select({ id: inspirations.id, text: inspirations.text, createdAt: inspirations.createdAt }).from(inspirations)
      .where(and(eq(inspirations.profileId, profileId), ne(inspirations.id, inspirationId), isNull(inspirations.memoryExcludedAt),
        or(lt(inspirations.createdAt, save.createdAt), and(eq(inspirations.createdAt, save.createdAt), lt(inspirations.id, save.id)))))
      .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(SAVE_REACTION_RECENT),
  ]);
  const media = await attachmentsOf(db, profileId, [save.id, ...recent.map(row => row.id)]);
  const material = { text: save.text, prompt: save.prompt, reflections: answers, attachments: media.get(save.id) ?? [] };
  /* A screenshot or a link with nothing read off it yet has nothing to
     react to; its line is asked for again once the read lands. */
  const ground = saveGround(material);
  if (!ground.trim()) return null;
  const input: SaveReactionInput = {
    preferredLocale: isSupportedLocale(profile.preferredLocale) ? profile.preferredLocale : 'en-US',
    save: { id: save.id, savedOn: day(save.createdAt), material: renderSaveMaterial(material) },
    recent: recent.flatMap(row => {
      const excerpt = saveExcerpt({ text: row.text, attachments: media.get(row.id) ?? [] });
      return excerpt ? [{ id: row.id, savedOn: day(row.createdAt), excerpt }] : [];
    }),
  };
  return { input, ground, voice: saveVoice(material), text: save.text };
}

export type SaveReactionOutcome = 'written' | 'skipped' | 'refused' | 'failed';

/**
 * Writes one reaction for a save, or nothing. Never throws for the model:
 * a reaction is a nicety, and a failed one must leave "Saved", not a retry
 * storm or a failure notice.
 */
export async function writeSaveReaction(db: Db, provider: Pick<ModelProvider, 'reactToSave'>, input: {
  profileId: string; inspirationId: string; beforeCommit?: (tx: Tx) => Promise<void>;
}): Promise<SaveReactionOutcome> {
  if (!provider.reactToSave) return 'skipped';
  /* One line per save: a second read landing never buys a second call. */
  if (await readSaveReaction(db, input.profileId, input.inspirationId)) return 'skipped';
  const loaded = await loadSaveReactionInput(db, input.profileId, input.inspirationId);
  if (!loaded) return 'skipped';
  let result;
  try { result = await provider.reactToSave(loaded.input); }
  catch (error) {
    console.warn('[save-reaction] no line; the bubble keeps "Saved"', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'failed';
  }
  const gated = gateSaveReaction(result, { ground: loaded.ground, voice: loaded.voice, recent: loaded.input.recent });
  if (!gated) return 'refused';
  return db.transaction(async (tx) => {
    await input.beforeCommit?.(tx);
    /* The words it reacted to are still the save's, and what it cites is
       still there and in memory; otherwise the line is about something gone. */
    const [still] = await tx.select({ text: inspirations.text }).from(inspirations)
      .where(and(eq(inspirations.profileId, input.profileId), eq(inspirations.id, input.inspirationId), isNull(inspirations.memoryExcludedAt))).for('share');
    if (!still || still.text !== loaded.text) return 'skipped';
    if (gated.connectsTo.length) {
      const cited = await tx.select({ id: inspirations.id }).from(inspirations)
        .where(and(eq(inspirations.profileId, input.profileId), inArray(inspirations.id, gated.connectsTo), isNull(inspirations.memoryExcludedAt))).for('share');
      if (cited.length !== gated.connectsTo.length) return 'skipped';
    }
    await tx.insert(saveReactions).values({ profileId: input.profileId, inspirationId: input.inspirationId, line: gated.line, connectsTo: gated.connectsTo })
      .onConflictDoUpdate({ target: [saveReactions.profileId, saveReactions.inspirationId], set: { line: gated.line, connectsTo: gated.connectsTo, createdAt: new Date() } });
    return 'written';
  });
}

export async function readSaveReaction(db: Reader, profileId: string, inspirationId: string) {
  const [row] = await db.select({ line: saveReactions.line, connectsTo: saveReactions.connectsTo }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, inspirationId))).limit(1);
  return row ?? null;
}

/**
 * ═══ A LINE THAT LANDED AFTER THEY MOVED ON (founder, 2026-11-28) ═══════
 * Said once, the next time they are home, with "Chat about this": only the
 * newest one not yet said, and only while its save is still in memory.
 */
export async function readUnsaidReaction(db: Reader, profileId: string) {
  const [row] = await db.select({ inspirationId: saveReactions.inspirationId, line: saveReactions.line, text: inspirations.text })
    .from(saveReactions)
    .innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
    .where(and(eq(saveReactions.profileId, profileId), isNull(saveReactions.shownAt), isNull(inspirations.memoryExcludedAt)))
    .orderBy(desc(saveReactions.createdAt), desc(saveReactions.inspirationId)).limit(1);
  return row ?? null;
}

/** It has been said: this line, and every older one not yet said, which is
    never said now that a newer one stood in its place. */
export async function markReactionSaid(db: Pick<Db, 'execute'>, profileId: string, inspirationId: string): Promise<boolean> {
  const rows = await db.execute(sql`
    UPDATE save_reactions AS r SET shown_at = now()
    FROM save_reactions AS said
    WHERE said.profile_id = ${profileId}::uuid AND said.inspiration_id = ${inspirationId}::uuid
      AND r.profile_id = said.profile_id AND r.shown_at IS NULL
      AND (r.inspiration_id = said.inspiration_id OR r.created_at <= said.created_at)
    RETURNING r.inspiration_id`);
  return (rows as unknown as unknown[]).length > 0;
}
