/**
 * WHAT THE LINES OF A FILM ARE CUT FROM (docs/goals/a-report-about-me.md): read when
 * they ask, and nothing is kept, written or asked of a model.
 *
 * OFF UNLESS `WAKA_REPORT=1`. Every read names this one profile, and the route
 * serves it to their own session alone.
 *
 * ONLY WHAT THEY PUT DOWN THEMSELVES. Not read at all: what came in from another app
 * or a list, what an agent wrote, and anything out of a talk, where nobody can tell
 * which words were heard and which were thought.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import type { FilmLines } from '../../../web/src/lib/report-parts.js';
import { attachments, broadcastItemSaves, groupInspirations, inspirationNoteOrigins, inspirations, profiles, reflections } from '../db/index.js';
import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';
import type { getDb } from './db.js';
import { isRasterImageContentType } from './inspiration-attachment-input.js';
import { MAX_TEXT_CHARS } from './inspiration-limits.js';
import { hardStretch, linesToPick, readable, type ReportSave } from './report-lines.js';
import { seasonOf } from './seasons.js';

type Db = ReturnType<typeof getDb>;
/** Whether there is a film at all. OFF unless `WAKA_REPORT=1`, "true" included: then every address of it is one that does not exist. */
export const reportAvailable = (env: Record<string, string | undefined> = process.env): boolean => env.WAKA_REPORT === '1';

/** Inspirations the lines are cut from, newest first. */
export const REPORT_SAVES_READ = 400;

/** One letter past the most anybody can save, so what is longer still shows that it is. */
const asRead = (words: Parameters<typeof isNotNull>[0]) => sql<string>`left(${words}, ${MAX_TEXT_CHARS + 1})`;
const theirs = (profileId: string) => and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), eq(inspirations.source, 'app'),
  sql`coalesce(${inspirations.arrivedVia}, '') NOT IN ('share', 'import', 'list')`,
  sql`NOT EXISTS (SELECT 1 FROM ${inspirationNoteOrigins} o WHERE o.profile_id = ${profileId}::uuid AND o.inspiration_id = ${inspirations.id})`,
  sql`NOT EXISTS (SELECT 1 FROM ${groupInspirations} g WHERE g.profile_id = ${profileId}::uuid AND g.inspiration_id = ${inspirations.id} AND g.group_moment_id IS NOT NULL)`,
  sql`NOT EXISTS (SELECT 1 FROM ${broadcastItemSaves} b WHERE b.profile_id = ${profileId}::uuid AND b.inspiration_id = ${inspirations.id})`);

type Read = ReportSave & { /** `inspirations.tender`: null is not judged. */ tender: boolean | null };
async function savesOf(db: Db, profileId: string): Promise<Read[]> {
  const rows = await db.select({ id: inspirations.id, savedAt: inspirations.createdAt, text: asRead(inspirations.text), tender: inspirations.tender }).from(inspirations)
    .where(theirs(profileId)).orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(REPORT_SAVES_READ);
  const ids = rows.map(row => row.id);
  if (!ids.length) return [];
  const [answers, photos] = await Promise.all([
    db.select({ of: reflections.inspirationId, question: reflections.question, answer: asRead(reflections.answer) }).from(reflections)
      .where(and(eq(reflections.profileId, profileId), inArray(reflections.inspirationId, ids), eq(reflections.skipped, false), isNotNull(reflections.answer))).orderBy(asc(reflections.createdAt), asc(reflections.id)),
    db.select({ of: attachments.inspirationId, id: attachments.id, reading: effectiveAttachmentText, status: effectiveAttachmentStatus, type: attachments.contentType }).from(attachments)
      .where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, ids), eq(attachments.type, 'image'))).orderBy(asc(attachments.createdAt), asc(attachments.id)),
  ]);
  return readable(rows.map(row => ({ ...row, answers: answers.filter(one => one.of === row.id),
    photos: photos.filter(one => one.of === row.id && isRasterImageContentType(one.type ?? '')).map(one => ({ id: one.id, reading: one.status === 'ready' ? one.reading : null })) })));
}

export async function readLinesToPick(db: Db, profileId: string, now = new Date()): Promise<FilmLines> {
  const [[person], saves] = await Promise.all([db.select({ zone: profiles.seasonZone }).from(profiles).where(eq(profiles.id, profileId)).limit(1), savesOf(db, profileId)]);
  const zone = person?.zone;
  /* They pick every line, so what nobody has judged goes by the lists; one judged to speak of what WAKA leaves alone
     gives no line and no photo (`tender.ts`). It still counts to whether it has been hard of late. */
  return { season: zone === 'north' || zone === 'south' ? seasonOf(now, zone) : 'lately', quiet: hardStretch(saves, now), lines: linesToPick(saves.filter(save => save.tender !== true)) };
}
