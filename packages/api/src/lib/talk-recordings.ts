/**
 * THE SPEAKER'S WORDS FOR A MARK (goal `the-week-comes-home`, plan F3).
 *
 * After a talk the organizer uploads the program's recording and the time the
 * recorder was started. Each student's marks then get what was being said
 * around the second they pressed, in the language spoken and in Korean.
 *
 * THE SECOND IS ARITHMETIC, NOT A MODEL'S GUESS. The recording is stored as
 * plain 16 kHz sound (the organizer's browser converts it), so the half minute
 * around a mark is a byte range, read and heard on its own. An hour is never
 * sent anywhere whole.
 *
 * A quote sits on the mark's origin row: only the student who marked it reads
 * it, and it goes when their save goes. Taking the recording down takes every
 * quote made from it. A transcript in place of the sound: `talk-transcript.ts`.
 */
import { randomUUID } from 'node:crypto';
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { and, asc, eq, gt, isNull, sql } from 'drizzle-orm';

import { attachmentObjects, groupMembers, groupMoments, inspirationNoteOrigins, notes, talkPassages, talkRecordings } from '../db/index.js';
import { attachmentKeyPrefix, getAttachmentsBucket } from './attachment-storage.js';
import { attachmentKeyHash, attachmentStorageScope } from './attachment-sweep.js';
import type { getDb } from './db.js';
import { NO_LINE } from './moment-notes.js';
import { makeAttachmentsS3Client } from './s3-client.js';
import type { HearPassage } from './talk-passage.js';

type Db = ReturnType<typeof getDb>;

/** 16 kHz, 16 bits, one channel, after a 44-byte WAV header: what `lib/talk-sound.ts` on the web makes. */
export const TALK_BYTES_PER_SECOND = 32_000;
export const TALK_HEADER_BYTES = 44;
export const TALK_MAX_SECONDS = 3 * 60 * 60;
/** The sound itself goes after this, by the ordinary object sweep; a transcript by `sweepTalkTranscripts`. */
export const TALK_KEPT_MS = 7 * 24 * 60 * 60 * 1000;
const TICKET_SECONDS = 60 * 60;
/** How far either side of a mark its words reach (plan F3). */
const REACH_SECONDS = 15;
/** Passages begin on this grid, so marks seconds apart share one hearing. */
const GRID_SECONDS = 5;

/** The store did not give up the sound. Nothing has been paid for yet, so the queue may simply try again. */
export class TalkSoundUnavailableError extends Error {
  constructor(options?: ErrorOptions) { super('talk_sound_unavailable', options); this.name = 'TalkSoundUnavailableError'; }
}

export interface TalkStore {
  ticket(key: string, size: number): Promise<{ uploadUrl: string; headers: Record<string, string> }>;
  size(key: string): Promise<number | null>;
  read(key: string, from: number, to: number): Promise<Uint8Array>;
}

const CONTENT_TYPE = 'audio/wav';
const withClient = async <T>(work: (client: ReturnType<typeof makeAttachmentsS3Client>) => Promise<T>) => {
  const client = makeAttachmentsS3Client();
  try { return await work(client); } finally { client.destroy(); }
};
export const talkStore: TalkStore = {
  ticket: (key, size) => withClient(async (client) => ({
    uploadUrl: await getSignedUrl(client, new PutObjectCommand({ Bucket: getAttachmentsBucket(), Key: key, ContentType: CONTENT_TYPE, ContentLength: size }),
      { expiresIn: TICKET_SECONDS, signableHeaders: new Set(['content-type', 'content-length']) }),
    headers: { 'Content-Type': CONTENT_TYPE },
  })),
  size: (key) => withClient(async (client) => {
    try { return (await client.send(new HeadObjectCommand({ Bucket: getAttachmentsBucket(), Key: key }), { abortSignal: AbortSignal.timeout(8_000) })).ContentLength ?? null; }
    catch (error) {
      const value = error as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (value.$metadata?.httpStatusCode === 404 || value.name === 'NotFound' || value.name === 'NoSuchKey') return null;
      throw error;
    }
  }),
  read: (key, from, to) => withClient(async (client) => {
    const object = await client.send(new GetObjectCommand({ Bucket: getAttachmentsBucket(), Key: key, Range: `bytes=${from}-${to - 1}` }), { abortSignal: AbortSignal.timeout(20_000) });
    if (!object.Body) throw new TalkSoundUnavailableError();
    return object.Body.transformToByteArray();
  }).catch((error: unknown) => { throw error instanceof TalkSoundUnavailableError ? error : new TalkSoundUnavailableError({ cause: error }); }),
};

export const talkSize = (seconds: number) => TALK_HEADER_BYTES + seconds * TALK_BYTES_PER_SECOND;

/** Where a mark's passage begins and ends in the recording, or null when the recorder was not running. */
export function passageFor(recording: { startedAt: Date; seconds: number }, markedAt: Date): { from: number; to: number } | null {
  const at = Math.floor((markedAt.getTime() - recording.startedAt.getTime()) / 1000);
  if (at < 0 || at > recording.seconds) return null;
  const from = Math.max(0, Math.floor((at - REACH_SECONDS) / GRID_SECONDS) * GRID_SECONDS);
  const to = Math.min(recording.seconds, from + 2 * REACH_SECONDS + GRID_SECONDS);
  return to > from ? { from, to } : null;
}

/** Plain sound with a header that says what it is. */
export function wavOf(sound: Uint8Array): Uint8Array {
  const wav = Buffer.alloc(TALK_HEADER_BYTES + sound.byteLength);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + sound.byteLength, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(16_000, 24);
  wav.writeUInt32LE(TALK_BYTES_PER_SECOND, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(sound.byteLength, 40);
  wav.set(sound, TALK_HEADER_BYTES);
  return wav;
}

const dropObject = (db: Pick<Db, 'update'>, key: string, now: Date) =>
  db.update(attachmentObjects).set({ dueAt: now }).where(and(eq(attachmentObjects.keyHash, attachmentKeyHash(key)), isNull(attachmentObjects.completedAt)));

/** A ticket for the one recording of a moment. A second one replaces the first, words and all. */
export async function askTalkRecording(db: Db, store: TalkStore, input: { groupId: string; momentId: string; organizerProfileId: string; startedAt: Date; seconds: number; now?: Date }) {
  const now = input.now ?? new Date(), key = `${attachmentKeyPrefix(input.organizerProfileId)}talk-${randomUUID()}.wav`;
  const [moment] = await db.select({ id: groupMoments.id }).from(groupMoments).where(and(eq(groupMoments.id, input.momentId), eq(groupMoments.groupId, input.groupId), isNull(groupMoments.removedAt)));
  if (!moment) return null;
  await takeDownTalkRecording(db, input);
  const expiresAt = new Date(now.getTime() + TALK_KEPT_MS);
  await db.transaction(async (tx) => {
    /* Nothing ever refers to this object, so the ordinary sweep removes it when it falls due. */
    await tx.insert(attachmentObjects).values({ keyHash: attachmentKeyHash(key), key, storageScope: attachmentStorageScope(), issuedProfileId: input.organizerProfileId,
      uploadExpiresAt: new Date(now.getTime() + TICKET_SECONDS * 1000), dueAt: expiresAt });
    await tx.insert(talkRecordings).values({ groupMomentId: input.momentId, groupId: input.groupId, key, startedAt: input.startedAt, seconds: input.seconds, speakerSaidYesAt: now, expiresAt });
    await tx.update(groupMoments).set({ transcriptStatus: 'pending' }).where(eq(groupMoments.id, input.momentId));
  });
  return store.ticket(key, talkSize(input.seconds));
}

/** The upload finished: true when every promised byte is there. Then the students whose marks wait. */
export async function talkRecordingArrived(db: Db, store: TalkStore, input: { groupId: string; momentId: string }): Promise<string[] | null> {
  const [recording] = await db.select().from(talkRecordings).where(and(eq(talkRecordings.groupMomentId, input.momentId), eq(talkRecordings.groupId, input.groupId)));
  if (recording?.source !== 'sound' || await store.size(recording.key) !== talkSize(recording.seconds)) return null;
  await db.update(talkRecordings).set({ arrivedAt: new Date() }).where(and(eq(talkRecordings.groupMomentId, input.momentId), eq(talkRecordings.key, recording.key)));
  await db.update(groupMoments).set({ transcriptStatus: 'done' }).where(eq(groupMoments.id, input.momentId));
  const rows = await db.selectDistinct({ profileId: notes.profileId }).from(notes)
    .innerJoin(inspirationNoteOrigins, and(eq(inspirationNoteOrigins.profileId, notes.profileId), eq(inspirationNoteOrigins.noteId, notes.id)))
    .innerJoin(groupMembers, and(eq(groupMembers.groupId, input.groupId), eq(groupMembers.profileId, notes.profileId)))
    .where(eq(notes.groupMomentId, input.momentId));
  return rows.map((row) => row.profileId);
}

/** The speaker changed their mind, or it was the wrong file: the sound, the words heard and every quote go. */
export async function takeDownTalkRecording(db: Pick<Db, 'transaction'>, input: { groupId: string; momentId: string }): Promise<void> {
  await db.transaction(async (tx) => {
    const [gone] = await tx.delete(talkRecordings).where(and(eq(talkRecordings.groupMomentId, input.momentId), eq(talkRecordings.groupId, input.groupId))).returning({ key: talkRecordings.key });
    if (!gone) return;
    await dropObject(tx, gone.key, new Date());
    await tx.update(inspirationNoteOrigins).set({ quote: null, quoteKo: null })
      .where(sql`(${inspirationNoteOrigins.profileId}, ${inspirationNoteOrigins.noteId}) IN (SELECT ${notes.profileId}, ${notes.id} FROM ${notes} WHERE ${notes.groupMomentId} = ${input.momentId}::uuid)`);
    await tx.update(groupMoments).set({ transcriptStatus: 'none' }).where(eq(groupMoments.id, input.momentId));
  });
}

/** Whether a mark made now under this moment has a recording to be found in. */
export async function talkRecordingIsIn(db: Db, momentId: string): Promise<boolean> {
  const [row] = await db.select({ at: talkRecordings.arrivedAt }).from(talkRecordings).where(eq(talkRecordings.groupMomentId, momentId));
  return Boolean(row?.at);
}

/**
 * One student's marks under one talk. Each mark is written on its own: one
 * that fails does not cost the others theirs, and a second failure in a row
 * stops the run. The failure is then thrown, for the queue to try again.
 */
export async function quoteMarks(db: Db, deps: { store: TalkStore; hear: HearPassage }, input: { profileId: string; momentId: string }): Promise<number> {
  const [recording] = await db.select().from(talkRecordings).where(eq(talkRecordings.groupMomentId, input.momentId));
  if (!recording?.arrivedAt || recording.source !== 'sound') return 0;
  const marks = await db.select({ inspirationId: inspirationNoteOrigins.inspirationId, markedAt: inspirationNoteOrigins.markedAt }).from(inspirationNoteOrigins)
    .innerJoin(notes, and(eq(notes.profileId, inspirationNoteOrigins.profileId), eq(notes.id, inspirationNoteOrigins.noteId)))
    .where(and(eq(inspirationNoteOrigins.profileId, input.profileId), eq(notes.groupMomentId, input.momentId), gt(inspirationNoteOrigins.lineStart, NO_LINE), isNull(inspirationNoteOrigins.quote)))
    .orderBy(asc(inspirationNoteOrigins.markedAt));
  let quoted = 0, failed: unknown, failedLast = false;
  const one = async (mark: (typeof marks)[number]): Promise<'quoted' | 'nothing' | 'taken-down'> => {
    const span = passageFor(recording, mark.markedAt);
    if (!span) return 'nothing';
    const at = and(eq(talkPassages.groupMomentId, input.momentId), eq(talkPassages.fromSecond, span.from));
    let [heard] = await db.select({ spoken: talkPassages.spoken, korean: talkPassages.korean }).from(talkPassages).where(at);
    /* the sound has gone by itself: what was heard stays, nothing new can be */
    if (!heard && recording.expiresAt <= new Date()) return 'nothing';
    const fresh = heard ? null : await deps.hear(wavOf(await deps.store.read(recording.key,
      TALK_HEADER_BYTES + span.from * TALK_BYTES_PER_SECOND, TALK_HEADER_BYTES + span.to * TALK_BYTES_PER_SECOND)));
    heard ??= fresh!;
    const kept = await db.transaction(async (tx) => {
      /* Taken down while it was being heard: nothing of it is written. */
      const [still] = await tx.select({ key: talkRecordings.key }).from(talkRecordings).where(eq(talkRecordings.groupMomentId, input.momentId)).for('share');
      if (still?.key !== recording.key) return false;
      if (fresh) await tx.insert(talkPassages).values({ groupMomentId: input.momentId, fromSecond: span.from, ...fresh }).onConflictDoNothing();
      if (heard!.spoken) {
        await tx.update(inspirationNoteOrigins).set({ quote: heard!.spoken, quoteKo: heard!.korean })
          .where(and(eq(inspirationNoteOrigins.profileId, input.profileId), eq(inspirationNoteOrigins.inspirationId, mark.inspirationId)));
      }
      return true;
    });
    if (!kept) return 'taken-down';
    return heard.spoken ? 'quoted' : 'nothing';
  };
  for (const mark of marks) {
    try {
      const found = await one(mark);
      if (found === 'taken-down') return quoted;
      if (found === 'quoted') quoted += 1;
      failedLast = false;
    } catch (error) {
      failed ??= error;
      if (failedLast) break;
      failedLast = true;
    }
  }
  if (failed !== undefined) throw failed;
  return quoted;
}
