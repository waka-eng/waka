/**
 * ONE WAY TO SHOW A MODEL WHAT SOMEONE SAVED.
 *
 * The reading writer used to receive only signal statements: a sentence the
 * extractor wrote about a save, never the save. So the one call whose whole
 * job is to see what someone's saves share could not see a single quoted
 * line, image, link or voice note, and only the reviewer (which may only say
 * no) saw the originals. Every reader of saved material now renders it here,
 * in one bounded shape: the reading writer, its judges, the publication
 * reviewer and the hunch.
 *
 * A rendering is prompt-internal and always fenced by its caller. Labels are
 * English on purpose (metadata, like a signal's time line); the person's own
 * words are passed through as they wrote them.
 */
import { and, asc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { attachments, broadcastItemSaves, inspirations, reflections, type AttachmentType, type InspirationKind } from '../db/index.js';
import type { getDb } from './db.js';
import { phraseStands } from './pressed-phrase.js';
import { wearyAmong, type Weary } from './weary-words.js';
import { effectiveAttachmentStatus, effectiveAttachmentText } from './attachment-material.js';

type Db = Pick<ReturnType<typeof getDb>, 'select'>;

export interface SaveMaterial {
  id: string;
  createdAt: Date;
  /** It was brought in from another app: when it was saved is not when it was written. */
  broughtIn?: true;
  /** Judged to speak of something WAKA leaves alone (`tender.ts`), or not; absent: not judged. Never rendered. */
  tender?: boolean;
  kind: InspirationKind | null;
  /** What the person typed. Empty for an image, link or recording saved alone. */
  text: string;
  /** The words of a program's line that reached them, while they still stand in the save. Read first. */
  pressed?: string;
  /** The question this save answered (onboarding), if it was an answer. */
  prompt: string | null;
  /** Their answered reflections, oldest first. */
  reflections: Array<{ question: string; answer: string }>;
  attachments: Array<{
    type: AttachmentType;
    /** The effective reading (owner corrections win), only when ready. */
    text: string | null;
    title: string | null;
    hostname: string | null;
    name: string | null;
  }>;
}

const theirWords = (save: Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>): string[] =>
  [save.text, ...save.reflections.map(row => row.answer), ...save.attachments.map(row => row.type === 'audio' ? row.text : null)].flatMap(text => text ?? []);
/** Their own words in it say they may not want to live, or are worn out by everything: what they typed,
    answered or said aloud. A picture's words and a page's are somebody else's. */
const wornLevel = (save: Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>): Weary | null =>
  wearyAmong(theirWords(save));
export const wornSave = (save: Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>): boolean => wornLevel(save) !== null;

/** Owned, memory-included saves with their reflections and ready attachment readings. One that says such a
    thing is not among them, so nobody who writes lines from saves argues with it, cheers it up, asks about it
    or stands it beside another: each of them already goes on without a save that is not there. The save itself
    is kept, and shown to them, as any other. */
export async function loadSaveMaterials(db: Db, profileId: string, ids: readonly string[]): Promise<Map<string, SaveMaterial>> {
  const out = await readMaterials(db, profileId, ids);
  for (const [id, save] of out) if (wornSave(save)) out.delete(id);
  return out;
}
/** It says plainly that they do not want to live. */
export const plainlyWorn = (save: SaveMaterial): boolean => wornLevel(save) === 'plain';
/** Every one of them as it is kept, also the ones no reader is handed: for our own lists alone, never for a writer. */
export const materialsForLists = (db: Db, profileId: string, ids: readonly string[]): Promise<Map<string, SaveMaterial>> => readMaterials(db, profileId, ids);
/** Whether any of these says so, and how plainly: the ones that nobody who writes is handed. */
export async function wornAmong(db: Db, profileId: string, ids: readonly string[]): Promise<Weary | null> {
  const levels = [...(await readMaterials(db, profileId, ids)).values()].map(wornLevel);
  return levels.includes('plain') ? 'plain' : levels.includes('unsure') ? 'unsure' : null;
}
/** Home, and a talk opened from what such words are behind, mind them for this long. */
export const MINDED_HOURS = 48;
/**
 * What the saves BEHIND a thing say of not going on. Only words of their own, as recent as for home:
 * one old line about a novel among sixty saves would ask after them in every chat. Words that only our
 * question can tell count where the thing rests on that save alone.
 */
export async function wornBehind(db: Db, profileId: string, ids: readonly string[], now = new Date()): Promise<Weary | null> {
  if (!ids.length) return null;
  const level = wearyAmong(await ownWordsSince(db, profileId, new Date(now.getTime() - MINDED_HOURS * 3_600_000), ids));
  return level === 'plain' || new Set(ids).size === 1 ? level : null;
}
/** Their own words in each of these saves, as they stand: typed, answered or said aloud. */
export async function ownWordsOf(db: Db, profileId: string, ids: readonly string[]): Promise<Map<string, string[]>> {
  return new Map([...await readMaterials(db, profileId, ids)].map(([id, save]) => [id, theirWords(save)]));
}
export const ownWordsIn = async (db: Db, profileId: string, id: string): Promise<string[]> => (await ownWordsOf(db, profileId, [id])).get(id) ?? [];
/** What they wrote or said in WAKA itself since then: never what was brought in or shared in from
    elsewhere, what an agent saved, or what a picture or a link says. All of it, however much came after.
    `ids`: in these saves only. `not`: this one left out. */
export const ownWordsSince = async (db: Db, profileId: string, since: Date, ids?: readonly string[], not?: string): Promise<string[]> =>
  (await ownWordsDated(db, profileId, since, ids, not)).map(row => row.text);
/** The same, each with when it was written. */
export async function ownWordsDated(db: Db, profileId: string, since: Date, ids?: readonly string[], not?: string): Promise<Array<{ text: string; at: Date }>> {
  const inWaka = and(ids ? inArray(inspirations.id, [...ids]) : undefined, not ? ne(inspirations.id, not) : undefined, eq(inspirations.profileId, profileId), eq(inspirations.source, 'app'), isNull(inspirations.memoryExcludedAt)), typed = or(isNull(inspirations.arrivedVia), eq(inspirations.arrivedVia, 'chat'));
  /* One question for the three: home asks this at every opening (2026-12-30). */
  const rows = await db.select({ text: sql<string | null>`${inspirations.text}`, at: inspirations.createdAt }).from(inspirations).where(and(inWaka, typed, gt(inspirations.createdAt, since)))
    .unionAll(db.select({ text: sql<string | null>`${reflections.answer}`, at: reflections.createdAt }).from(reflections).innerJoin(inspirations, eq(inspirations.id, reflections.inspirationId))
      .where(and(inWaka, eq(reflections.profileId, profileId), eq(reflections.skipped, false), gt(reflections.createdAt, since))))
    .unionAll(db.select({ text: effectiveAttachmentText, at: attachments.createdAt }).from(attachments).innerJoin(inspirations, eq(inspirations.id, attachments.inspirationId))
      .where(and(inWaka, typed, eq(attachments.profileId, profileId), eq(attachments.type, 'audio'), gt(attachments.createdAt, since), sql`${effectiveAttachmentStatus} = 'ready'`)));
  return rows.flatMap(row => row.text ? [{ text: row.text, at: row.at }] : []);
}
async function readMaterials(db: Db, profileId: string, ids: readonly string[]): Promise<Map<string, SaveMaterial>> {
  const unique = [...new Set(ids)];
  const out = new Map<string, SaveMaterial>();
  if (!unique.length) return out;
  const [saves, answers, media] = await Promise.all([
    db.select({ id: inspirations.id, text: inspirations.text, kind: inspirations.kind, prompt: inspirations.prompt, createdAt: inspirations.createdAt, via: inspirations.arrivedVia, tender: inspirations.tender, pressed: broadcastItemSaves.pressedPhrase })
      .from(inspirations)
      .leftJoin(broadcastItemSaves, and(eq(broadcastItemSaves.profileId, inspirations.profileId), eq(broadcastItemSaves.inspirationId, inspirations.id)))
      .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, unique), isNull(inspirations.memoryExcludedAt))),
    db.select({ id: reflections.inspirationId, question: reflections.question, answer: reflections.answer }).from(reflections)
      .where(and(eq(reflections.profileId, profileId), inArray(reflections.inspirationId, unique), eq(reflections.skipped, false)))
      .orderBy(asc(reflections.createdAt), asc(reflections.id)),
    db.select({ id: attachments.inspirationId, type: attachments.type, text: effectiveAttachmentText, status: effectiveAttachmentStatus,
      title: attachments.title, hostname: attachments.hostname, name: attachments.name }).from(attachments)
      .where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, unique)))
      .orderBy(asc(attachments.id)),
  ]);
  for (const row of saves) out.set(row.id, { id: row.id, createdAt: row.createdAt, ...(row.via === 'import' ? { broughtIn: true as const } : {}), ...(row.tender === null ? {} : { tender: row.tender }), kind: row.kind, text: row.text, ...(row.pressed && phraseStands(row.pressed, row.text) ? { pressed: row.pressed } : {}), prompt: row.prompt, reflections: [], attachments: [] });
  for (const row of answers) {
    if (row.id && row.answer) out.get(row.id)?.reflections.push({ question: row.question, answer: row.answer });
  }
  for (const row of media) {
    if (!row.id) continue;
    out.get(row.id)?.attachments.push({ type: row.type, text: row.status === 'ready' && row.text ? row.text : null,
      title: row.title, hostname: row.hostname, name: row.name });
  }
  return out;
}

/** The texts a save contributes to copy and duplicate checks: exactly the
 * person's words, their answers and ready attachment readings. */
export function saveSourceTexts(save: SaveMaterial): string[] {
  return [
    ...(save.text ? [save.text] : []),
    ...save.reflections.map(row => row.answer),
    ...save.attachments.flatMap(row => row.text ? [row.text] : []),
  ];
}

/* The two parts of a stored image reading ("Words: …" / "Image: …"), in either
   order, tolerant of markdown around the labels, as the SQL composition is. */
const IMAGE_LABEL = /(?:^|\n)[ \t>#*_]*(words|image)[ \t*_]*:[ \t*_]*/giu;
export function splitImageReading(text: string): { words: string | null; scene: string | null } {
  const marks = [...text.matchAll(IMAGE_LABEL)];
  if (!marks.length) return { words: null, scene: text.trim() || null };
  const parts: { words: string | null; scene: string | null } = { words: null, scene: null };
  marks.forEach((mark, index) => {
    const start = mark.index! + mark[0].length;
    const end = marks[index + 1]?.index ?? text.length;
    const value = text.slice(start, end).replace(/^[\s*_]+|[\s*_]+$/gu, '');
    const key = mark[1]!.toLowerCase() === 'words' ? 'words' : 'scene';
    if (value && parts[key] === null) parts[key] = value;
  });
  return parts;
}

const oneLine = (value: string) => value.replace(/\s+/gu, ' ').trim();
const clipTo = (value: string, max: number) => value.length <= max ? value : `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;

/**
 * A bounded text block for one save: its date and kind, the question it
 * answered, the person's words, their reflections, an image's words and
 * scene, a link's title and page, the start of a recording. Never longer than
 * `budget` characters. The person's own words are spent first; machine
 * readings of attachments fill what is left.
 */
export function renderSaveMaterial(save: SaveMaterial, budget: number): string {
  const header = `saved ${save.createdAt.toISOString().slice(0, 10)} · ${save.kind ?? 'note'}`;
  const lines = [header];
  let remaining = budget - header.length;
  for (const part of saveMaterialParts(save)) {
    const space = Math.min(Math.floor(budget * part.share), remaining - part.label.length - 3);
    if (space < 12) continue;
    const line = `${part.label}: ${clipTo(part.text, space)}`;
    lines.push(line);
    remaining -= line.length + 1;
  }
  return clipTo(lines.join('\n'), budget);
}

/** The labelled parts a rendering of one save is made of, in order: the one
 * predicate both `renderSaveMaterial` and `hasSaveMaterial` read. */
function saveMaterialParts(save: SaveMaterial): Array<{ label: string; text: string; share: number }> {
  const parts: Array<{ label: string; text: string; share: number }> = [];
  const add = (label: string, text: string | null | undefined, share: number) => {
    const value = text ? oneLine(text) : '';
    if (value) parts.push({ label, text: value, share });
  };
  add('asked', save.prompt, 0.3);
  add('the words in it that reached them, pressed by them', save.pressed, 0.3);
  add('their words', save.text, 0.6);
  // A reflection is its answer: a blank one is not a part, whatever it asked.
  for (const row of save.reflections) if (oneLine(row.answer)) add('their reflection', `${oneLine(row.answer)} (answering: ${clipTo(oneLine(row.question), 80)})`, 0.4);
  for (const row of save.attachments) {
    if (row.type === 'image') {
      const { words, scene } = row.text ? splitImageReading(row.text) : { words: null, scene: null };
      add('image words', words, 0.4);
      add('image shows', scene, 0.35);
    } else if (row.type === 'link') {
      add('link', [row.title, row.hostname ? `(${row.hostname})` : null].filter(Boolean).join(' '), 0.25);
      add('page', row.text, 0.4);
    } else if (row.type === 'audio') {
      add('recording', row.text, 0.55);
    } else {
      add('file', [row.name, row.text].filter(Boolean).join(': '), 0.3);
    }
  }
  return parts;
}

/** True when a rendering carries something besides its date line. */
export function hasSaveMaterial(save: SaveMaterial): boolean {
  return saveMaterialParts(save).length > 0;
}
