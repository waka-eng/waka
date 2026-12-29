/**
 * WHAT THE PHONE'S SHARE SHEET SENT (goal `the-week-comes-home`, plan G2).
 *
 * The iOS Shortcut "Save to WAKA" makes one request whose body is the thing
 * shared: a picture, or words with or without a link. Shortcuts does not
 * promise a content type, so the bytes say what they are.
 */
import { createHash, randomBytes } from 'node:crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { and, desc, eq, gte, like, sql } from 'drizzle-orm';

import { attachments, inspirations } from '../db/index.js';
import { attachmentKeyPrefix } from './attachment-storage.js';
import type { getDb } from './db.js';
import { makeAttachmentsS3Client } from './s3-client.js';

type Db = ReturnType<typeof getDb>;
export type SharedPicture = { contentType: string; extension: string };
export type PutPicture = (input: { bucket: string; key: string; contentType: string; bytes: Uint8Array }) => Promise<void>;

/** The most one request may carry; the function's own payload limit is 6 MB after base64. The Shortcut makes a picture smaller first. */
export const SHARE_DOOR_MAX_BYTES = 4 * 1024 * 1024;
export const SHARED_WORDS_MAX = 8_000;
const SAME_SHARE_MS = 24 * 60 * 60 * 1000;
/** As on the web (`lib/week-moment.ts`): a talk holds this long after it ends, if nothing has begun since. */
const MOMENT_AFTERGLOW_MS = 90 * 60 * 1000;

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

export function readPictureKind(bytes: Uint8Array): SharedPicture | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { contentType: 'image/jpeg', extension: 'jpg' };
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === 'PNG') return { contentType: 'image/png', extension: 'png' };
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return { contentType: 'image/webp', extension: 'webp' };
  return null;
}

/** Words, or null when the bytes are not text (a film, a PDF). How long they may be is the door's to say. */
export function readSharedWords(bytes: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim();
    return text && !text.includes('\u0000') ? text : null;
  } catch { return null; }
}

/** The pages named in the words, so each is fetched as it is from the week's own field. */
export function linksIn(text: string): string[] {
  const found = (text.match(/https?:\/\/[^\s<>"']+/gi) ?? []).flatMap((raw) => {
    try { return [new URL(raw.replace(/[.,!?:;)\]]+$/, '')).toString()]; } catch { return []; }
  });
  return [...new Set(found)].filter((url) => url.length <= 2048).slice(0, 5);
}

/** The talk on now, or the one that ended last if nothing has begun since. */
export function talkAt(moments: ReadonlyArray<{ id: string; startsAt: string; endsAt: string }>, now: number): string | null {
  const begun = moments.filter((moment) => Date.parse(moment.startsAt) <= now)
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));
  const on = begun.find((moment) => now < Date.parse(moment.endsAt)) ?? begun[0];
  return on && now - Date.parse(on.endsAt) <= MOMENT_AFTERGLOW_MS ? on.id : null;
}

const marker = (bytes: Uint8Array) => `share-${createHash('sha256').update(bytes).digest('hex').slice(0, 32)}-`;

export function sharedPictureKey(profileId: string, bytes: Uint8Array, picture: SharedPicture): string {
  return `${attachmentKeyPrefix(profileId)}${marker(bytes)}${randomBytes(4).toString('hex')}.${picture.extension}`;
}

/** Pressed twice, or sent again after the network dropped the answer: the save made the first time. */
export async function sameShareAlready(db: Db, profileId: string, shared: { bytes: Uint8Array } | { text: string }, now = Date.now()): Promise<string | null> {
  const recent = and(eq(inspirations.profileId, profileId), eq(inspirations.arrivedVia, 'share'), gte(inspirations.createdAt, new Date(now - SAME_SHARE_MS)));
  const [row] = 'text' in shared
    ? await db.select({ id: inspirations.id }).from(inspirations).where(and(recent, sql`${inspirations.text} = ${shared.text}`)).orderBy(desc(inspirations.createdAt)).limit(1)
    : await db.select({ id: inspirations.id }).from(attachments).innerJoin(inspirations, eq(inspirations.id, attachments.inspirationId))
      .where(and(recent, eq(attachments.profileId, profileId), like(attachments.s3Key, `${attachmentKeyPrefix(profileId)}${marker(shared.bytes)}%`)))
      .orderBy(desc(inspirations.createdAt)).limit(1);
  return row?.id ?? null;
}

export const putPicture: PutPicture = async ({ bucket, key, contentType, bytes }) => {
  const client = makeAttachmentsS3Client();
  try { await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: bytes.byteLength, Body: bytes }), { abortSignal: AbortSignal.timeout(20_000) }); }
  finally { client.destroy(); }
};
