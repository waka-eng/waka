/** AN OLD-RULE LINE IS NO LONGER SAID, AND ITS REWRITE IS ASKED FOR ONCE
 * (founder, 2026-12-28; `lib/hidden-lines.ts`, `lib/hidden-line-rewrite.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the moment the bar began, so both
 * sides of it can be stood on whatever day this runs; `authMiddleware`,
 * which supplies owned sessions; and, for the two real refreshes, the model
 * provider with recorded replies. The routes, the readers, the queue row,
 * the locks and the versioned write are real, on disposable SQL. No live
 * model is called. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const bar = vi.hoisted(() => ({ since: new Date(0) }));
vi.mock('../lib/line-bar.js', async original => {
  const actual = await original<typeof import('../lib/line-bar.js')>();
  return { ...actual, get LINE_BAR_SINCE() { return bar.since; },
    beforeLineBar: (at: Date | null, now: Date) => at !== null && now >= bar.since && at < bar.since };
});

import { approveReadingReview } from '../../test/helpers/top-of-mind-review.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { liveLinesHome } from '../lib/chat-openings.js';
import { prepareConversationOpening } from '../lib/conversation-opening.js';
import { readConversationReadings } from '../lib/conversation-readings.js';
import { getDb } from '../lib/db.js';
import { askForHiddenLineRewrite } from '../lib/hidden-line-rewrite.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { ModelProvider } from '../lib/model-provider.js';
import { refreshTopOfMindForProfile } from '../lib/top-of-mind-synthesis.js';
import { createFeedbackForProfile } from './feedback.js';
import { createPublicProfileRoutes } from './public-profiles.js';
import { createTopOfMindRoutes } from './top-of-mind.js';

let t: TestDatabase;
const connection = process.env.DB_CONNECTION_URL!;
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR);
const OLD = 'The kettle you never fix and the garden you always water pull in two ways.';
const NEW = 'What if the kettle waits because the garden answers you?';

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(connection); url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0');
});
beforeEach(async () => { await t.truncateAll(); bar.since = ago(1); });
afterAll(async () => { await getDb().$client.end(); vi.unstubAllEnvs(); await t?.cleanup(); process.env.DB_CONNECTION_URL = connection; });

type Session = AuthEnv['Variables']['session'];
async function person(options: { guest?: boolean } = {}) {
  const [account] = await t.sql`INSERT INTO accounts(email, guest_expires_at) VALUES(${randomUUID() + '@example.test'}, ${options.guest ? new Date(Date.now() + 24 * HOUR).toISOString() : null}) RETURNING id`;
  const handle = `h${randomUUID().slice(0, 8)}`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,public_handle,public_profile_enabled,public_top_of_mind_enabled)
    VALUES(${account.id},'human','Fixture',${handle},true,true) RETURNING id`;
  const profileId = profile.id as string, signalIds: string[] = [];
  for (const [text, days] of [['The kettle clicks twice before it works.', 9], ['Watered the garden before breakfast again.', 3]] as const) {
    const [save] = await t.sql`INSERT INTO inspirations(profile_id,text,kind,created_at) VALUES(${profileId},${text},'note',now()-${`${days} days`}::interval) RETURNING id`;
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES(${profileId},${`Attention to: ${text}`}) RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision)
      SELECT ${profileId},${profileId},${signal.id},${save.id},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${save.id}`;
    signalIds.push(signal.id as string);
  }
  const session = (over: Partial<Session> = {}) => ({ sessionId: `fixture:${randomUUID()}`, account: { id: account.id, email: 'fixture@example.test' },
    profile: { id: profileId, accountId: account.id, type: 'human', name: 'Fixture', preferredLocale: 'en-US' }, ...over }) as Session;
  return { accountId: account.id as string, profileId, signalIds, handle, session };
}
type Person = Awaited<ReturnType<typeof person>>;
/** One more version of the reading, one line, resting on both signals. */
async function reading(who: Person, body: string, at: Date, reason = 'regenerated') {
  await t.sql`UPDATE top_of_minds SET status='superseded' WHERE profile_id=${who.profileId}`;
  const [version] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason,created_at)
    SELECT ${who.profileId}, coalesce(max(version),0)+1, 'live', ${reason}, ${at.toISOString()} FROM top_of_minds WHERE profile_id=${who.profileId} RETURNING id`;
  const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body) VALUES(${version.id},'pattern',${body}) RETURNING id`;
  for (const id of who.signalIds) await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,statement_revision,entry_body_revision) VALUES(${entry.id},${id},1,1)`;
  return entry.id as string;
}
const app = (session: Session, deps: Parameters<typeof createTopOfMindRoutes>[0] = {}) => new Hono<AuthEnv>().route('/top-of-mind', createTopOfMindRoutes({
  getDatabase: () => t.db as never, authMiddleware: async (c, next) => { c.set('session', session); await next(); }, ...deps }));
const home = async (session: Session, query = '', deps = {}) => {
  const response = await app(session, deps).request(`/top-of-mind${query}`);
  return { status: response.status, lines: ((await response.json() as any).topOfMind?.entries ?? []).map((row: any) => row.body) as string[] };
};
const publicPage = async (who: Person) => {
  const response = await new Hono().route('/p', createPublicProfileRoutes({ getDatabase: () => t.db as never })).request(`/p/${who.handle}`);
  expect(response.status).toBe(200);
  return JSON.stringify(await response.json());
};
const jobs = (who: Person) => t.sql`SELECT id,status,payload,run_after,request_version::int AS version FROM background_jobs WHERE profile_id=${who.profileId} AND type='refresh_top_of_mind'`;

it('says the old line until the bar begins and nowhere after, and keeps it stored', async () => {
  const who = await person(), id = await reading(who, OLD, ago(2));
  const everywhere = async () => ({ home: (await home(who.session())).lines.includes(OLD), page: (await publicPage(who)).includes(OLD),
    chat: (await readConversationReadings(t.db as never, who.profileId, 'A choice.')).some(row => row.text === OLD),
    ahead: (await liveLinesHome(t.db as never, who.profileId, 3)).some(row => row.text === OLD),
    opens: (await prepareConversationOpening(t.db as never, who.profileId, { locale: 'en-US', text: OLD, source: { kind: 'top_of_mind_entry', id } })) !== null });
  bar.since = new Date(Date.now() + HOUR);
  expect(await everywhere()).toEqual({ home: true, page: true, chat: true, ahead: true, opens: true });
  expect(await jobs(who)).toHaveLength(0);
  bar.since = ago(1);
  expect(await everywhere()).toEqual({ home: false, page: false, chat: false, ahead: false, opens: false });
  expect(await t.sql`SELECT body FROM top_of_mind_entries WHERE id=${id}`).toEqual([{ body: OLD }]);
  /* A chat already begun on it still finds its words. */
  expect((await readConversationReadings(t.db as never, who.profileId, '', [id]))[0]?.text).toBe(OLD);
});

it('says a line they put right to nobody else, and gives home their words for it', async () => {
  bar.since = new Date(Date.now() + HOUR);
  const who = await person(), id = await reading(who, NEW, ago(2));
  const elsewhere = async () => ({ page: (await publicPage(who)).includes(NEW), chat: (await readConversationReadings(t.db as never, who.profileId, 'A choice.')).some(row => row.text === NEW),
    ahead: (await liveLinesHome(t.db as never, who.profileId, 3)).some(row => row.text === NEW) });
  expect(await elsewhere()).toEqual({ page: true, chat: true, ahead: true });
  await createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: id, value: 'partly', correctionText: 'The garden is the part I choose.' } as never);
  expect(await elsewhere()).toEqual({ page: false, chat: false, ahead: false });
  const sent = await (await app(who.session()).request('/top-of-mind')).json() as any;
  expect(sent.topOfMind.entries).toMatchObject([{ body: NEW, closer: 'The garden is the part I choose.' }]);
});

it('stops saying a standing line that is the pattern they said no to, at once and everywhere, until a yes', async () => {
  bar.since = new Date(Date.now() + HOUR);
  const who = await person(), LINE = 'Your attention to the watered garden, before breakfast again.';
  const id = await reading(who, LINE, ago(2));
  const said = async () => ({ home: (await home(who.session())).lines.includes(LINE), page: (await publicPage(who)).includes(LINE),
    ahead: (await liveLinesHome(t.db as never, who.profileId, 3)).some(row => row.text === LINE) });
  const answer = (value: 'true' | 'not_true') => createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'signal', targetId: who.signalIds[1]!, value });
  const EVERYWHERE = { home: true, page: true, ahead: true };
  expect(await said()).toEqual(EVERYWHERE);
  await answer('not_true');
  expect(await said()).toEqual({ home: false, page: false, ahead: false });
  expect(await t.sql`SELECT 1 FROM top_of_mind_entries WHERE id=${id}`, 'it was deleted').toHaveLength(1);
  await answer('true');
  expect(await said()).toEqual(EVERYWHERE);
  /* One they kept is theirs. */
  await answer('not_true');
  await t.sql`UPDATE top_of_mind_entries SET pinned_at=now() WHERE id=${id}`;
  expect(await said()).toEqual(EVERYWHERE);
});

it('does not say a line that points at what it never named, whenever it was written', async () => {
  const who = await person(); await reading(who, '코딩 스터디보다 여기 그 방을 여는 게 먼저일지도 몰라요.', new Date());
  expect((await home(who.session())).lines).toEqual([]);
});

it('stays hidden when a run that wrote nothing carried it into a newer version, and a new line is said', async () => {
  const who = await person();
  await reading(who, OLD, ago(2)); await reading(who, OLD, ago(0.5), 'no_change');
  expect((await home(who.session())).lines).toEqual([]);
  await reading(who, NEW, ago(0.1));
  expect((await home(who.session())).lines).toEqual([NEW]);
  expect(await publicPage(who)).toContain(NEW);
});

it.each(['locked_at', 'pinned_at'])('keeps a line the person touched (%s)', async column => {
  const who = await person(), id = await reading(who, OLD, ago(2));
  await t.sql`UPDATE top_of_mind_entries SET ${t.sql(column)}=now() WHERE id=${id}`;
  expect((await home(who.session())).lines).toEqual([OLD]);
  expect(await publicPage(who)).toContain(OLD);
  expect(await jobs(who)).toHaveLength(0);
});

it('still shows a dismissed line where dismissed lines are asked for', async () => {
  const who = await person(), id = await reading(who, OLD, ago(2));
  await t.sql`UPDATE top_of_mind_entries SET dismissed_at=now() WHERE id=${id}`;
  expect((await home(who.session(), '?includeDismissed=true')).lines).toEqual([OLD]);
  expect(await jobs(who)).toHaveLength(0);
});

it('keeps a line whose latest answer is yes, however long ago, and not one later refused', async () => {
  const who = await person(), id = await reading(who, OLD, ago(2));
  const answer = (value: 'true' | 'not_true') => createFeedbackForProfile(t.db as never, { profileId: who.profileId, targetType: 'top_of_mind_entry', targetId: id, value } as never);
  await answer('true');
  await t.sql`UPDATE feedback SET created_at=now()-interval '60 days' WHERE profile_id=${who.profileId}`;
  await t.sql`DELETE FROM background_jobs`;
  expect((await home(who.session())).lines).toEqual([OLD]);
  expect(await jobs(who)).toHaveLength(0);
  await answer('not_true');
  expect((await home(who.session())).lines).toEqual([]);
});

it('does not let another person\'s old words or yes decide', async () => {
  const mine = await person(), theirs = await person();
  await reading(theirs, OLD, ago(2)); await reading(mine, OLD, ago(0.5));
  expect((await home(mine.session())).lines).toEqual([OLD]);
  const id = await reading(mine, NEW, ago(2));
  await createFeedbackForProfile(t.db as never, { profileId: mine.profileId, targetType: 'top_of_mind_entry', targetId: id, value: 'true' } as never);
  await reading(theirs, NEW, ago(2));
  expect((await home(theirs.session())).lines).toEqual([]);
  expect((await home(mine.session())).lines).toEqual([NEW]);
});

it('asks for one rewrite over many reads, at once and in turn, and none after it settled', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  await Promise.all(Array.from({ length: 6 }, () => askForHiddenLineRewrite(t.db as never, who.profileId)));
  for (let n = 0; n < 3; n++) await home(who.session());
  let rows = await jobs(who);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: 'pending', version: 1, payload: { reason: 'signals_changed' } });
  for (const status of ['running', 'failed', 'succeeded']) {
    await t.sql`UPDATE background_jobs SET status=${status}::background_job_status WHERE profile_id=${who.profileId}`;
    await home(who.session());
    rows = await jobs(who);
    expect(rows).toHaveLength(1); expect(rows[0]!.version).toBe(1);
  }
});

it('asks nothing when a refresh made before the bar settled after it, or a version was written since', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,created_at,updated_at) VALUES(${who.profileId},'refresh_top_of_mind','{"reason":"signals_changed"}','succeeded',${ago(3).toISOString()},now())`;
  await home(who.session());
  expect(await jobs(who)).toHaveLength(1);
  await t.sql`DELETE FROM background_jobs`;
  await reading(who, OLD, ago(0.5), 'no_change');
  await home(who.session());
  expect(await jobs(who)).toHaveLength(0);
  /* A run finished before the bar is not the ask. */
  const other = await person(); await reading(other, OLD, ago(2));
  await t.sql`INSERT INTO background_jobs(profile_id,type,payload,status,created_at,updated_at) VALUES(${other.profileId},'refresh_top_of_mind','{"reason":"signals_changed"}','succeeded',${ago(3).toISOString()},${ago(2).toISOString()})`;
  await home(other.session());
  expect(await jobs(other)).toHaveLength(2);
});

it('wakes a refresh asleep since before the bar, once, instead of joining it on every read', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  await t.sql`INSERT INTO background_jobs(profile_id,type,payload,created_at,updated_at,run_after) VALUES(${who.profileId},'refresh_top_of_mind','{"reason":"signals_changed"}',${ago(2).toISOString()},${ago(2).toISOString()},now()+interval '20 hours')`;
  await home(who.session());
  let [job] = await jobs(who);
  expect(new Date(job!.run_after as string).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  expect(job!.version).toBe(1);
  await t.sql`UPDATE background_jobs SET run_after=now()+interval '20 hours'`;
  await home(who.session());
  [job] = await jobs(who);
  expect(new Date(job!.run_after as string).getTime()).toBeGreaterThan(Date.now() + HOUR);
});

it('wakes a refresh a save queued after the bar and before home was opened, once', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  await t.sql`INSERT INTO background_jobs(profile_id,type,payload,run_after) VALUES(${who.profileId},'refresh_top_of_mind','{"reason":"signals_changed"}',now()+interval '20 hours')`;
  await home(who.session());
  expect(new Date((await jobs(who))[0]!.run_after as string).getTime()).toBeLessThanOrEqual(Date.now() + 1000);
  await t.sql`UPDATE background_jobs SET run_after=now()+interval '20 hours'`;
  await home(who.session());
  expect(await jobs(who)).toHaveLength(1);
  expect(new Date((await jobs(who))[0]!.run_after as string).getTime()).toBeGreaterThan(Date.now() + HOUR);
});

it('asks for nobody but the person themselves: no guest, key, agent, public reader or other profile', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  const [agent] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${who.accountId},'agent','Synthetic agent') RETURNING id`;
  const agentSession = who.session({ profile: { ...who.session().profile, id: agent.id as string, type: 'agent' } });
  for (const keeperAccess of ['read_only', 'read_capture', 'share'] as const) expect((await home(who.session({ keyScoped: true, keeperAccess }))).lines).toEqual([]);
  await home(who.session({ guest: true }));
  await home(agentSession, `?profile=${who.profileId}`);
  await home(who.session(), `?profile=${agent.id}`);
  await publicPage(who);
  const stranger = await person();
  expect((await home(stranger.session(), `?profile=${who.profileId}`)).status).toBe(404);
  expect(await t.sql`SELECT id FROM background_jobs WHERE type='refresh_top_of_mind'`).toHaveLength(0);
  const guest = await person({ guest: true }); await reading(guest, OLD, ago(2));
  expect(await askForHiddenLineRewrite(t.db as never, guest.profileId)).toBe('skipped');
  expect(await jobs(guest)).toHaveLength(0);
});

it('answers the read when the ask fails', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect((await home(who.session(), '', { askForRewrite: async () => { throw new Error('queue away'); } })).status).toBe(200);
  expect(warn).toHaveBeenCalledTimes(1); expect(JSON.stringify(warn.mock.calls)).not.toContain(OLD);
  warn.mockRestore();
});

const scores = (n: number) => ({ next: n, stance: n, new: n, matters: n, evidenced: n, clear: n });
const provider = (who: Person, score: number) => ({ reviewTopOfMind: vi.fn((input: Parameters<ModelProvider['reviewTopOfMind']>[0]) => approveReadingReview(input)),
  synthesizeTopOfMind: vi.fn(async () => ({ entries: [{ type: 'pattern' as const, body: NEW, citedSignalIds: who.signalIds }] })),
  judgeTopOfMindCandidates: vi.fn(async (input: { candidates: unknown[] }) => ({ candidates: input.candidates.map((_, index) => ({ index, scores: scores(score), inventsFacts: false, reasons: [] })) })) });

it('does not hold the one rewrite to the daily shift, and says the new line', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  const model = provider(who, 5);
  await refreshTopOfMindForProfile({ profileId: who.profileId, reason: 'signals_changed' }, { db: t.db as never, modelProvider: model as unknown as ModelProvider });
  expect((await home(who.session())).lines).toEqual([NEW]);
  /* That was the one: the next automatic shift waits its day. */
  await expect(refreshTopOfMindForProfile({ profileId: who.profileId, reason: 'signals_changed' }, { db: t.db as never, modelProvider: model as unknown as ModelProvider })).rejects.toThrow('shift floor');
});

it('pays once when nothing clears the bar: the old line stays stored and hidden, and no read asks again', async () => {
  const who = await person(); await reading(who, OLD, ago(2));
  await home(who.session());
  expect(await jobs(who)).toHaveLength(1);
  const result = await refreshTopOfMindForProfile({ profileId: who.profileId, reason: 'signals_changed' }, { db: t.db as never, modelProvider: provider(who, 1) as unknown as ModelProvider });
  expect(result.reason).toBe('no_change');
  await t.sql`UPDATE background_jobs SET status='succeeded'`;
  for (let n = 0; n < 3; n++) expect((await home(who.session())).lines).toEqual([]);
  expect(await jobs(who)).toHaveLength(1);
  /* Even with the finished job cleared away, the version says it was tried. */
  await t.sql`DELETE FROM background_jobs`;
  await home(who.session());
  expect(await jobs(who)).toHaveLength(0);
  expect(await t.sql`SELECT e.body FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id WHERE a.profile_id=${who.profileId} AND a.status='live'`).toEqual([{ body: OLD }]);
});
