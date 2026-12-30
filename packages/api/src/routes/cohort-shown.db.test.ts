/**
 * WHAT IS PRIVATE ABOUT A PUBLIC SAVE STAYS PRIVATE (review, 2026-12-29). A
 * student puts a save in the cohort. Its words are shown, and that it is a
 * photo, a link or a voice note. The answer under it, the question it
 * answered, what the picture says, what was said in the recording, the page
 * behind the link, WAKA's own line about it and everything else they keep
 * reach nobody.
 *
 * A word is put in every private column there is and looked for:
 *   - in what the writer of the pod's step is given, the one model whose
 *     sentence other people read (`lib/cohort-shown-scope.test.ts`);
 *   - in every answer a classmate and the organizer can ask a cohort for;
 * and the names a classmate is given do not change because of a private
 * answer. A column added to a save or an attachment later fails here until
 * somebody says whether it is shown.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the session is injected through the
 * routes' `authMiddleware`, the flag through `available`, the organizer list
 * through `mayOrganize`, and the queue through `askPodSteps`, which runs the
 * drain's writer in place with a stub that says back everything it was given:
 * no model is called. The database and the routes are real.
 */
import { getTableColumns } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { attachments, inspirations } from '../db/index.js';
import { COHORT_NOTICE_VERSION } from '../lib/cohort-notice.js';
import type { AuthEnv } from '../lib/middleware.js';
import type { PodStepInput } from '../lib/model-provider.js';
import { podStepInput, writePodSteps } from '../lib/pod-steps.js';
import type { AuthenticatedSession } from '../lib/session.js';
import { createCohortPlacementRoutes, createCohortRoutes } from './cohorts.js';

const HIDDEN = 'mulberry-77';
const ORGANIZER = 'organizer@example.test';
/** Every column of words, and whether the cohort shows it. */
const SAVE_COLUMNS = { shown: ['text'], hidden: ['prompt', 'category'],
  machinery: ['evidenceTextHash', 'tenderTextHash', 'textSearchVector', 'kind', 'source', 'visibility', 'arrivedVia', 'reviewChoice'] };
const ATTACHMENT_COLUMNS = { shown: ['type'], hidden: ['url', 'name', 's3Key', 'contentType', 'enrichmentText', 'enrichmentErrorReason', 'transcriptCorrection', 'finalUrl', 'hostname', 'title', 'description', 'siteName', 'previewImageUrl', 'smallPicture'],
  machinery: ['enrichmentStatus', 'enrichmentKind'] };

let t: TestDatabase, seq = 0;
const given: PodStepInput[] = [];
/** The writer at its worst: it says everything it was given. */
const parrot = { writePodStep: async (input: PodStepInput) => {
  given.push(input);
  const one = input.saves[0]!, two = input.saves.find((save) => save.member !== one.member)!;
  return { step: input.saves.map((save) => save.material).join(' '), inspirationIds: [one.id, two.id] };
} };

interface Person { id: string; name: string; session: AuthenticatedSession }
async function person(name: string, email = `shown-${++seq}@example.test`): Promise<Person> {
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  return { id: profile!.id, name, session: { sessionId: profile!.id, account: { id: account!.id, email }, profile: { id: profile!.id, accountId: account!.id, type: 'human', name, preferredLocale: 'ko-KR' } } };
}
function as(who: Person) {
  const deps = { getDatabase: () => t.db as never, available: () => true, sharedPrinciples: () => true, mayOrganize: (email: string) => email === ORGANIZER,
    askPodSteps: async (_: string, groupId: string) => { await writePodSteps(t.db as never, parrot, groupId); },
    authMiddleware: (async (c: { set: (key: 'session', value: AuthenticatedSession) => void }, next: () => Promise<void>) => { c.set('session', who.session); await next(); }) as never };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createCohortPlacementRoutes(deps));
  app.route('/api/groups', createCohortRoutes(deps));
  return async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, { method, ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    return { status: res.status, text: await res.text() };
  };
}
const save = async (who: Person, text: string) => (await t.sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.id}, ${text}) RETURNING id`)[0]!.id as string;
const vector = (who: Person, id: string, embedding: number[]) => t.sql`INSERT INTO inspiration_embeddings (profile_id, inspiration_id, model, input_scope, dimensions, input_hash, embedding)
  VALUES (${who.id}, ${id}, 'test-embed', 'personal', ${embedding.length}, ${id}, ${JSON.stringify(embedding)}::jsonb)`;
const answerUnder = (who: Person, id: string, answer: string) => t.sql`INSERT INTO reflections (profile_id, inspiration_id, question, answer, skipped) VALUES (${who.id}, ${id}, ${`${HIDDEN} asked`}, ${answer}, false)`;

/** Everything about this save and its owner that nobody else is shown. */
async function hide(who: Person, id: string, type: 'image' | 'link' | 'audio') {
  await t.sql`UPDATE inspirations SET prompt = ${`${HIDDEN} prompt`}, category = ${HIDDEN} WHERE id = ${id}`;
  await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, name, s3_key, content_type, enrichment_status, enrichment_kind, enrichment_text, enrichment_error_reason, transcript_correction, transcript_revision,
      final_url, hostname, title, description, site_name, preview_image_url, small_picture)
    VALUES (${who.id}, ${id}, ${type}, ${`https://${HIDDEN}.example.test/${id}`}, ${`${HIDDEN}.jpg`}, ${`${HIDDEN}/${id}`}, ${`${HIDDEN}/x`}, 'ready', NULL,
      ${`Words: ${HIDDEN} read\nImage: ${HIDDEN} seen`}, ${HIDDEN}, ${type === 'audio' ? `${HIDDEN} said` : null}, 0,
      ${`https://${HIDDEN}.example.test/final/${id}`}, ${`${HIDDEN}.example.test`}, ${`${HIDDEN} title`}, ${`${HIDDEN} description`}, ${`${HIDDEN} site`}, ${`https://${HIDDEN}.example.test/p`}, ${`data:image/jpeg;base64,${HIDDEN}`})`;
  await answerUnder(who, id, `${HIDDEN} is why I stopped`);
  await t.sql`INSERT INTO save_reactions (profile_id, inspiration_id, line, question, options, why) VALUES (${who.id}, ${id}, ${`${HIDDEN} line`}, ${`${HIDDEN} question`}, ${[HIDDEN, `${HIDDEN} two`]}, ${`${HIDDEN} was the reason`})`;
}

async function seated() {
  const organizer = await person('Organizer', ORGANIZER);
  const { cohort } = JSON.parse((await as(organizer)('POST', '/api/groups', { name: 'Winter week', timezone: 'Asia/Seoul' })).text) as { cohort: { id: string; joinCode: string } };
  const at = `/api/groups/${cohort.id}`;
  const { moments } = JSON.parse((await as(organizer)('PUT', `${at}/moments`, { moments: [{ title: 'First talk', speaker: 'Host', startsAt: '2026-11-24T10:00:00+09:00', endsAt: '2026-11-24T11:00:00+09:00' }] })).text) as { moments: { id: string }[] };
  const names = ['민서 Minseo', 'Sam 샘', '하린 Harin', 'Dana 다나'], people: Person[] = [], placed: string[] = [];
  for (const [index, name] of names.entries()) {
    const who = await person(name);
    people.push(who);
    expect((await as(who)('POST', '/api/groups/join', { code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION })).status).toBe(200);
    const id = await save(who, `작은 팀 small teams ${index}`);
    await hide(who, id, (['image', 'link', 'audio', 'image'] as const)[index]!);
    await vector(who, id, [1, index / 10, 0]);
    expect((await as(who)('PUT', `/api/inspirations/${id}/groups/${cohort.id}`, { momentId: moments[0]!.id })).status).toBe(200);
    expect((await as(who)('PUT', `${at}/pod-yes`, { city: '서울' })).status).toBe(200);
    placed.push(id);
    /* and a life of their own beside it */
    await save(who, `${HIDDEN} never placed`);
    await t.sql`INSERT INTO signals (profile_id, statement, status, confidence) VALUES (${who.id}, ${`${HIDDEN} signal`}, 'emerging', 0)`;
    await t.sql`INSERT INTO hunches (profile_id, body, inspiration_ids) VALUES (${who.id}, ${`${HIDDEN} thought`}, ${[id]})`;
    await t.sql`INSERT INTO notes (profile_id, group_moment_id, text) VALUES (${who.id}, ${moments[0]!.id}, ${`${HIDDEN} note`})`;
    await t.sql`INSERT INTO week_readings (group_id, profile_id, body, inspiration_ids, saves_read, locale) VALUES (${cohort.id}, ${who.id}, ${`${HIDDEN} week`}, ${[id]}, 3, 'ko-KR')`;
    await t.sql`INSERT INTO tonight_lines (group_id, profile_id, evening, body, inspiration_ids, trace, locale) VALUES (${cohort.id}, ${who.id}, '2026-11-24', ${`${HIDDEN} evening`}, ${[id]}, ${JSON.stringify({ rule: 'x', writer: 'stub', read: [], refused: [] })}::jsonb, 'ko-KR')`;
  }
  const { proposals } = JSON.parse((await as(organizer)('POST', `${at}/pod-proposals`, {})).text) as { proposals: Array<{ id: string }> };
  expect((await as(organizer)('POST', `${at}/pod-proposals/${proposals[0]!.id}/decision`, { approve: true, members: people.map((one) => one.id) })).status).toBe(200);
  return { organizer, at, cohortId: cohort.id, momentId: moments[0]!.id, people, placed };
}

beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
beforeEach(async () => { await t.truncateAll(); given.length = 0; });

it('every column of words on a save and an attachment is said to be shown or not', () => {
  for (const [table, said] of [[inspirations, SAVE_COLUMNS], [attachments, ATTACHMENT_COLUMNS]] as const) {
    const words = Object.entries(getTableColumns(table)).filter(([, column]) => !/uuid|timestamp|integer|bigint|boolean/i.test(column.getSQLType())).map(([name]) => name);
    expect(words.sort()).toEqual([...said.shown, ...said.hidden, ...said.machinery].sort());
  }
});

it('the writer whose sentence a pod reads is given what the cohort shows, and nothing private', async () => {
  const w = await seated();
  const input = (await podStepInput(t.db as never, w.cohortId, w.people.map((one) => one.id)))!;
  expect(input.saves.map((one) => one.id).sort()).toEqual([...w.placed].sort());
  expect(JSON.stringify(input)).not.toContain(HIDDEN);
  /* exactly the words and the kind the field gives a classmate */
  const field = JSON.parse((await as(w.people[1]!)('GET', `${w.at}/field`)).text) as { saves: Array<{ inspirationId: string; text: string; kind: string }> };
  for (const one of field.saves) {
    const material = input.saves.find((given) => given.id === one.inspirationId)!.material;
    expect(material).toMatch(new RegExp(`^saved \\d{4}-\\d{2}-\\d{2} · a (photo|link|voice note)\\ntheir words: ${one.text}$`));
  }
  /* a photo with nothing typed is shown as a photo: there is nothing in it to write from */
  await t.sql`UPDATE inspirations SET text = '' WHERE id = ${w.placed[0]!}`;
  expect((await podStepInput(t.db as never, w.cohortId, w.people.map((one) => one.id)))!.saves.map((one) => one.id)).not.toContain(w.placed[0]);
  /* nor what they left out of WAKA's memory, or a save taken back */
  await t.sql`UPDATE inspirations SET memory_excluded_at = now() WHERE id = ${w.placed[1]!}`;
  await as(w.people[2]!)('DELETE', `/api/inspirations/${w.placed[2]!}/groups/${w.cohortId}`);
  expect(await podStepInput(t.db as never, w.cohortId, w.people.map((one) => one.id))).toBeNull();
});

it('one member with a long week does not take every place', async () => {
  const w = await seated();
  for (let n = 0; n < 40; n += 1) { const id = await save(w.people[0]!, `long week ${n}`); await as(w.people[0]!)('PUT', `/api/inspirations/${id}/groups/${w.cohortId}`, {}); }
  const input = (await podStepInput(t.db as never, w.cohortId, w.people.map((one) => one.id)))!;
  expect(new Set(input.saves.slice(0, 4).map((one) => one.member)).size).toBe(4);
});

it('no answer of the cohort to a classmate or to the organizer holds a private word', async () => {
  const w = await seated();
  expect((await as(w.organizer)('POST', `${w.at}/pod-steps`, {})).status).toBe(202);
  await as(w.organizer)('POST', `${w.at}/meetings`, {});
  const [meeting] = await t.sql`SELECT id FROM cohort_meetings LIMIT 1`;
  const doors: Array<[string, string]> = [['GET', ''], ...['/moments', '/people', '/field', '/pod', '/meetings', '/principles', '/roster', '/reading-totals', '/meeting-totals', '/outcomes', '/pod-proposals', `/moments/${w.momentId}/after`].map((path): [string, string] => ['GET', w.at + path])];
  /* asked by somebody with nothing hidden of their own, so any hidden word is another person's */
  const asker = await person('준 Jun');
  await t.sql`INSERT INTO group_members (group_id, profile_id, role) VALUES (${w.cohortId}, ${asker.id}, 'member')`;
  const theirs = await save(asker, '작은 팀 small teams');
  await as(asker)('PUT', `/api/inspirations/${theirs}/groups/${w.cohortId}`, { momentId: w.momentId });
  doors[0] = ['GET', '/api/groups'];
  for (const who of [asker, w.organizer]) {
    for (const [method, path] of [...doors, ['GET', `/api/inspirations/${theirs}/who-else`] as [string, string]]) {
      const res = await as(who)(method, path);
      expect(res.text, `${path} for ${who.name}`).not.toContain(HIDDEN);
    }
  }
  /* a podmate reads the step: the writer repeated all it was given, and nothing in it was private */
  const standing = JSON.parse((await as(w.people[3]!)('GET', `${w.at}/pod`)).text) as { pod: { step: { body: string } } };
  expect(standing.pod.step.body).toContain('작은 팀');
  expect(standing.pod.step.body).not.toContain(HIDDEN);
  expect(JSON.stringify(given)).not.toContain(HIDDEN);
  expect(meeting === undefined || typeof meeting.id === 'string').toBe(true);
});

it('a private answer under a save never puts its owner\'s name in front of a classmate', async () => {
  const organizer = await person('Organizer', ORGANIZER);
  const { cohort } = JSON.parse((await as(organizer)('POST', '/api/groups', { name: 'Winter week', timezone: 'Asia/Seoul' })).text) as { cohort: { id: string; joinCode: string } };
  const people: Person[] = [], placed: string[] = [];
  const said = ['학교를 그만둘까 leaving school', '바닷가 사진 seaside', '점심 메뉴 lunch', '버스 시간 bus times', '비 오는 날 rainy'];
  for (const [index, words] of said.entries()) {
    const who = await person(`학생 ${index}`); people.push(who);
    await as(who)('POST', '/api/groups/join', { code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION });
    const id = await save(who, words); placed.push(id);
    /* the second one's vector is the first one's thought: what they answered privately, not what they typed */
    await vector(who, id, index < 2 ? [1, 0, 0] : [0, index, 1]);
    await as(who)('PUT', `/api/inspirations/${id}/groups/${cohort.id}`, {});
  }
  const names = async () => (await as(people[0]!)('GET', `/api/inspirations/${placed[0]}/who-else`)).text;
  expect(await names(), 'the same closeness with nothing private in it does name them').toContain('학생 1');
  await answerUnder(people[1]!, placed[1]!, 'I am leaving school');
  expect(await names()).not.toContain('학생 1');
  const { readCohortAffinity } = await import('../lib/cohort-affinity.js');
  expect((await readCohortAffinity(t.db as never, cohort.id, people.map((one) => one.id))).between(people[0]!.id, people[1]!.id)).toBe(0);
});

it('a step stored before this is served to nobody, counts as none, and goes when the next is written', async () => {
  const w = await seated();
  const [pod] = await t.sql`SELECT id FROM groups WHERE kind = 'pod'`;
  await t.sql`INSERT INTO pod_steps (pod_group_id, body, inspiration_ids) VALUES (${pod!.id}, ${`An older step about ${HIDDEN}`}, ${w.placed.slice(0, 2)})`;
  const seen = await as(w.people[1]!)('GET', `${w.at}/pod`);
  expect(seen.text).not.toContain(HIDDEN);
  expect((JSON.parse(seen.text) as { pod: { step: unknown } }).pod.step).toBeNull();
  expect((await as(w.people[1]!)('PUT', `${w.at}/pod-step/answer`, { answer: 'done' })).status).toBe(404);
  expect(JSON.parse((await as(w.organizer)('POST', `${w.at}/pod-steps`, {})).text)).toEqual({ asked: 1 });
  const rows = await t.sql`SELECT body, from_shown FROM pod_steps`;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ from_shown: true });
  expect(rows[0]!.body).not.toContain(HIDDEN);
});
