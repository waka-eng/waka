/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The real app, its session check
 * and its SQL answer over a real local database; no provider is set, and the
 * worker is never woken.
 *
 * HOME ASKS THE DATABASE LESS, AND SAYS THE SAME (2026-12-30). A hall of people
 * open WAKA in the same minute, and one return asked about a hundred and fifty
 * questions. What was read twice for one answer is read once. The answers here,
 * for somebody with three inspirations and somebody with two hundred, were
 * written down before that (`home-asks-less.answers.txt`), and are held to it
 * byte for byte. Only a time is written as its distance from now.
 *
 * When an answer of home is changed on purpose, look at the difference and write
 * them down again: `npx vitest run src/routes/home-asks-less.db.test.ts -u`. */
import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { signSessionToken } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { createSessionRow } from '../lib/session.js';

const connection = process.env.DB_CONNECTION_URL!, MINUTE = 60_000, HOUR = 60 * MINUTE, base = Date.now();
const LINES = ['사람이 적은 자리에서 더 오래 이야기하게 되는 것 같아요.', '먼저 만들어 보고 나서야 이름을 붙이는 편이에요.', '밤에 걷고 나면 결정이 쉬워지는 것 같아요.'];
const WORDS = ['오래된 문구점에서 종이를 골랐다. 고르는 데 한 시간이 걸렸다.', '저녁에 강을 따라 걸으니 낮에 못 정한 일이 정해졌다.', '네 명이 앉은 상에서 처음으로 끝까지 이야기했다.', '의자를 먼저 만들고 이름은 나중에 지었다.', '비 오는 날 창가 자리는 생각보다 시끄럽다.', '큰 모임에서는 말을 반쯤 하다가 만다.'];
/** The same id at every run. */
const idOf = (name: string) => createHash('md5').update(name).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, '$1-$2-4$3-8$4-$5');
const ago = (hours: number) => new Date(base - hours * HOUR).toISOString();
let t: TestDatabase, app: typeof import('../index.js')['app'], asked = 0;
const keys = new Map<number, string>();

async function person(n: number) {
  const account = idOf(`${n} account`), profile = idOf(`${n} profile`), email = `asks-less-${n}@example.test`, q = t.sql;
  await q`INSERT INTO accounts(id,email,onboarding_completed_at) VALUES(${account},${email},${ago(2160)})`;
  await q`INSERT INTO profiles(id,account_id,type,name,preferred_locale) VALUES(${profile},${account},'human','시험','ko-KR')`;
  const save = (i: number) => idOf(`${n} save ${i}`), signal = (i: number) => idOf(`${n} signal ${i}`);
  for (let i = 0; i < n; i++) await q`INSERT INTO inspirations(id,profile_id,text,tender,created_at,updated_at) VALUES(${save(i)},${profile},${WORDS[i % 6]! + (i > 5 ? ` (${i})` : '')},false,${ago(i * 7 + 30)},${ago(i * 7 + 30)})`;
  for (let i = 0; i < (n > 9 ? 14 : 3); i++) {
    await q`INSERT INTO signals(id,profile_id,statement,status,confidence,created_at,last_evidence_at) VALUES(${signal(i)},${profile},${i < 3 ? LINES[i]! : `지어낸 결 ${i}번, 천천히 고르는 쪽이 편해요.`},'emerging',${90 - i},${ago(480 + i)},${ago(24 + i)})`;
    for (let k = 0; k < 3; k++) await q`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${profile},${profile},${signal(i)},${save(k)},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${save(k)}`;
  }
  await q`UPDATE signals SET status='active' WHERE profile_id=${profile}`;
  /* Two hundred: an earlier reading too, one line of this one refused and one that is not said (an English word left in it). */
  const readings: Array<[number, string[]]> = n > 9 ? [[30, ['종이를 고르는 시간이 제일 오래 걸리는 편이에요.', '이름은 다 만든 다음에 붙는 것 같아요.']], [20, [...LINES, '요즘은 focus를 먼저 정하고 시작하는 것 같아요.']]] : [[20, LINES]];
  for (const [at, [hours, lines]] of readings.entries()) {
    const reading = idOf(`${n} reading ${at}`), last = at === readings.length - 1;
    await q`INSERT INTO top_of_minds(id,profile_id,version,status,created_at) VALUES(${reading},${profile},${at + 1},${last ? 'live' : 'superseded'},${ago(hours)})`;
    for (const [i, body] of lines.entries()) {
      const entry = idOf(`${n} line ${at} ${i}`);
      await q`INSERT INTO top_of_mind_entries(id,top_of_mind_id,type,body,sort_order,ground_save_ids,created_at,updated_at) VALUES(${entry},${reading},'pattern',${body},${i},${JSON.stringify([save(0), save(1)])}::text::jsonb,${ago(hours)},${ago(hours)})`;
      await q`INSERT INTO top_of_mind_entry_signals(id,entry_id,signal_id,owner_profile_id,statement_revision,entry_body_revision) VALUES(${idOf(`${n} cited ${at} ${i}`)},${entry},${signal(i)},${profile},1,1)`;
    }
  }
  if (n > 9) await q`INSERT INTO feedback(profile_id,target_type,target_id,value,target_revision,created_at) VALUES(${profile},'top_of_mind_entry',${idOf(`${n} line 1 2`)},'not_true',1,${ago(5)})`;
  const token = await signSessionToken({ profileId: profile, email });
  await createSessionRow({ profileId: profile, token });
  keys.set(n, token);
}

beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(connection); url.searchParams.set('options', `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = url.toString();
  for (const [k, v] of Object.entries({ WAKA_BACKGROUND_JOB_AUTODRAIN: '0', WAKA_COHORTS: '1' })) vi.stubEnv(k, v);
  ({ app } = await import('../index.js'));
  await person(3); await person(200);
  (getDb() as unknown as { $client: { options: { debug: () => void } } }).$client.options.debug = () => { asked++; };
}, 120_000);
afterAll(async () => { await getDb().$client.end(); vi.unstubAllEnvs(); await t?.cleanup(); process.env.DB_CONNECTION_URL = connection; });

const send = async (n: number, path: string) => {
  const answer = await app.request(`/api${path}`, { headers: { Authorization: `Bearer ${keys.get(n)}` } });
  return `${answer.status} ${await answer.text()}`;
};
const pages = (n: number): Array<[string, string]> => {
  const of = `profile=${idOf(`${n} profile`)}`;
  return [['the reading', `/top-of-mind?${of}`], ['the reading, with the line that stands', `/top-of-mind?${of}&stands=${idOf(`${n} line ${n > 9 ? '0 0' : '0 1'}`)}`], ['every line of it', `/top-of-mind?${of}&includeDismissed=true`],
    ['the patterns', `/signals?${of}&limit=200&include=inspirations`], ['whether home is still', `/inspirations/still?${of}`], ['a pair to find', `/inspirations/pair-to-find?day=2026-12-30&${of}`]];
};
const timeless = (body: string) => body.replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::\d\d)?)/g, (at) => `${Math.round((base - new Date(at).getTime()) / (10 * MINUTE))} tens of minutes ago`);

it('answers byte for byte as it did when it asked for everything twice', async () => {
  const said: string[] = [];
  for (const n of [3, 200]) for (const [name, path] of pages(n)) {
    const body = timeless(await send(n, path));
    expect(body, name).toMatch(/^200 /); expect(timeless(await send(n, path)), name).toBe(body);
    said.push(`# ${name}, ${n} inspirations\n${body}`);
  }
  expect(said.join('\n')).toContain(LINES[0]);
  await expect(`${said.join('\n\n')}\n`).toMatchFileSnapshot('./home-asks-less.answers.txt');
});

it('and tells nobody else', async () => {
  for (const [name, path] of pages(200)) {
    const other = await send(3, path);
    for (const hers of [...LINES, idOf('200 save 0')]) expect(other, name).not.toContain(hers);
  }
  for (const stranger of [randomUUID(), idOf('200 profile')]) expect(await send(3, `/top-of-mind?profile=${stranger}`)).toMatch(/^404 /);
});

/* The number of questions, not of waits (`pages-sooner.db.test.ts` holds those): what a hall costs the database. */
it('asks no more than it needs', async () => {
  /* For three, and for two hundred with an earlier reading and a line that is not said. They were 29 and 43, 29 and 45, 7, 12 and 6.
     Since 2026-12-31 the reading also asks which lines stand only in the first place (`unshown-lines.ts`): 30 and 45, 30 and 47 without this.
     Whether home is still is one more since the same day: when the newest was saved, and whether it is hard (`newestHardAt`). */
  const most: Record<string, [number, number]> = { 'the reading': [25, 39], 'the reading, with the line that stands': [25, 41], 'the patterns': [6, 6], 'whether home is still': [10, 10], 'a pair to find': [4, 4] };
  for (const n of [3, 200]) for (const [name, path] of pages(n)) {
    if (!most[name]) continue;
    await send(n, path); asked = 0; expect(await send(n, path)).toMatch(/^200 /);
    expect(asked, `${name}, ${n} inspirations`).toBeLessThanOrEqual(most[name]![n > 9 ? 1 : 0]);
  }
});
