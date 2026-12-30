/** WHAT THIS MOCKS, AND WHY (gate G6): stored bytes come from memory and the
 * provider answers from `fetch`, so nothing leaves the machine. The counter,
 * the queue, the hold and the recording's row are the real ones on Postgres. */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';

const fake = vi.hoisted(() => ({ db: null as unknown, bytes: new Uint8Array(), sent: 0, status: 200 }));
vi.mock('./db.js', async (original) => ({ ...await original<object>(), getDb: () => fake.db }));
vi.mock('./s3-client.js', async (original) => ({ ...await original<object>(), makeAttachmentsS3Client: () => ({
  send: async () => ({ Body: [fake.bytes] }), destroy: () => undefined }) }));

import { attachmentAnalysisState } from './attachment-analysis-retry.js';
import { TRANSCRIPTION_SECONDS_PER_ACCOUNT as DAY } from './model-budget.js';
import { drainBackgroundJobs, enqueueEnrichAttachment } from './queue.js';
import { reserveTranscription, TranscriptionAllowanceSpent } from './transcription-allowance.js';

function wave(seconds: number) {
  const bytes = Buffer.alloc(44 + seconds * 32000);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22); bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}
let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); fake.db = t.db; });
beforeEach(async () => {
  await t.truncateAll(); fake.sent = 0; fake.status = 200; fake.bytes = wave(2);
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('ATTACHMENTS_BUCKET', 'test-bucket'); vi.stubEnv('OPENROUTER_API_KEY', 'SYNTHETIC');
  vi.stubGlobal('fetch', async (url: string | URL) => {
    expect(String(url)).toBe('https://openrouter.ai/api/v1/audio/transcriptions'); fake.sent += 1;
    return new Response(JSON.stringify({ text: '여백을 남기자.', usage: { cost: 0.0001 } }), { status: fake.status });
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
afterAll(async () => { await t.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`${randomUUID()}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','Fixture') RETURNING id`;
  return { accountId: account!.id as string, profileId: profile!.id as string };
}
const take = (profileId: string, seconds: number) => reserveTranscription(t.db, profileId)(seconds);
const spent = async (accountId: string) => (await t.sql`SELECT seconds FROM account_transcription_limits WHERE account_id=${accountId}`)[0]?.seconds;
const passes = (accountId: string) => t.sql`UPDATE account_transcription_limits SET window_started_at=now()-interval '24 hours 1 second' WHERE account_id=${accountId}`;
async function recording(profileId: string) {
  const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind) VALUES (${profileId},'','audio') RETURNING id`;
  const [row] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status)
    VALUES (${profileId},${save!.id},'audio','',${`profiles/${profileId}/attachments/${randomUUID()}.wav`},'audio/wav','pending') RETURNING id`;
  await enqueueEnrichAttachment(profileId, row!.id as string, save!.id as string);
  return { id: row!.id as string, saveId: save!.id as string };
}
const rowOf = async (id: string) => (await t.sql`SELECT enrichment_status AS status, enrichment_text AS text, enrichment_error_reason AS reason FROM attachments WHERE id=${id}`)[0];
const jobOf = async (id: string) => (await t.sql`SELECT status, attempts, run_after, last_error FROM background_jobs WHERE payload->>'attachmentId'=${id}`)[0];

it('never lets recordings sent together pass the day, and counts each person alone', async () => {
  const a = await person(), b = await person();
  const asked = await Promise.allSettled(Array.from({ length: 20 }, () => take(a.profileId, 300)));
  expect(asked.filter((one) => one.status === 'fulfilled')).toHaveLength(DAY / 300);
  for (const one of asked) if (one.status === 'rejected') expect(one.reason).toBeInstanceOf(TranscriptionAllowanceSpent);
  expect(await spent(a.accountId)).toBe(DAY);
  await take(b.profileId, 0.2); expect(await spent(b.accountId)).toBe(1);
});

it('opens again a day after the first recording, and gives time back only to the window it came from', async () => {
  const a = await person(), giveBack = await take(a.profileId, 3000);
  const held = await take(a.profileId, 601).catch((error: unknown) => error) as TranscriptionAllowanceSpent;
  const wait = held.heldUntil.getTime() - Date.now();
  expect(wait).toBeGreaterThan(23.9 * 3_600_000); expect(wait).toBeLessThan(24.1 * 3_600_000);
  await take(a.profileId, 600); expect(await spent(a.accountId)).toBe(3600);
  await giveBack(); expect(await spent(a.accountId)).toBe(600);
  await passes(a.accountId); await take(a.profileId, 100);
  expect(await spent(a.accountId)).toBe(100);
  await giveBack(); expect(await spent(a.accountId)).toBe(100);
});

it('holds a recording past the day without failing it, says so, and writes it out when the window opens', async () => {
  const a = await person(); await take(a.profileId, DAY - 1);
  const { id } = await recording(a.profileId);
  await drainBackgroundJobs({ now: new Date(Date.now() + 1000) } as never);
  expect(fake.sent).toBe(0);
  expect(await rowOf(id)).toEqual({ status: 'pending', text: null, reason: 'audio_daily_limit' });
  const job = await jobOf(id);
  expect(job).toMatchObject({ status: 'pending', attempts: 0, last_error: null });
  expect(new Date(job!.run_after as string).getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  const [row] = await t.db.query.attachments.findMany({ where: (at, { eq }) => eq(at.id, id) });
  expect(await attachmentAnalysisState(t.db as never, row!, true)).toMatchObject({ status: 'pending', canRetry: false });

  await passes(a.accountId); await t.sql`UPDATE background_jobs SET run_after=now()-interval '1 second' WHERE payload->>'attachmentId'=${id}`;
  await drainBackgroundJobs({ now: new Date(Date.now() + 1000) } as never);
  expect(fake.sent).toBe(1);
  expect(await rowOf(id)).toEqual({ status: 'ready', text: '여백을 남기자.', reason: null });
  expect(await spent(a.accountId)).toBe(2);
});

it('keeps the count when the recording is deleted, and gives it back when the provider was down', async () => {
  const a = await person(), { saveId } = await recording(a.profileId);
  await drainBackgroundJobs({ now: new Date(Date.now() + 1000) } as never);
  await t.sql`DELETE FROM inspirations WHERE id=${saveId}`;
  expect(await spent(a.accountId)).toBe(2);
  fake.status = 503; const { id } = await recording(a.profileId);
  await drainBackgroundJobs({ now: new Date(Date.now() + 1000) } as never);
  expect(fake.sent).toBeGreaterThan(1); expect((await rowOf(id))!.status).toBe('failed');
  expect(await spent(a.accountId)).toBe(2);
  await t.sql`DELETE FROM accounts WHERE id=${a.accountId}`;
  expect(await spent(a.accountId)).toBeUndefined();
});
