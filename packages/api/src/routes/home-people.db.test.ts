/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The real app over a real local database, with invented people; no
 * provider is set, and the worker is never woken.
 *
 * HOME ASKS LESS AND SAYS THE SAME, WHOEVER IT IS (2026-12-31). `home-asks-less.db.test.ts` holds two people's answers
 * whole. These are the ones a shortcut would get wrong: a line pinned, refused, rewritten or not said, something hard an
 * hour or two days ago, a cry for help typed, said aloud or brought in, an agent and its keys. Their answers, and the
 * work each leaves waiting, are a megabyte, so a short fingerprint of each is written down
 * (`home-people.answers.txt`: twelve questions a line, in the order of `questions`). They were taken from the code as
 * it was before home asked less. Only a time is written as its distance from now.
 *
 * One differs: `ANSWERS_WHOLE=<a file> npx vitest run src/routes/home-people.db.test.ts` writes them all out, here and
 * on the commit before, to be laid side by side. Changed on purpose: the same with `-u`. */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { signSessionToken } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { createSessionRow, hashSessionToken } from '../lib/session.js';
const connection = process.env.DB_CONNECTION_URL!, MIN = 60_000, HOUR = 60 * MIN, base = Date.now();
const idOf = (n: string) => createHash('md5').update(n).digest('hex').replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/, '$1-$2-4$3-8$4-$5');
const ago = (h: number) => new Date(base - h * HOUR).toISOString();
let t: TestDatabase, app: typeof import('../index.js')['app'];
const KO = ['사람이 적은 자리에서 더 오래 이야기하게 되는 것 같아요.', '먼저 만들어 보고 나서야 이름을 붙이는 편이에요.', '밤에 걷고 나면 결정이 쉬워지는 것 같아요.'];
const EN = ['You talk longer when the table is small.', 'You build the thing first and name it later.', 'A walk at night makes a choice easier for you.'];
const OLD_KO = ['종이를 고르는 시간이 제일 오래 걸리는 편이에요.', '이름은 다 만든 다음에 붙는 것 같아요.'], OLD_EN = ['Choosing the paper takes you the longest.', 'You keep the first draft near you.'];
const BAD = '요즘은 focus를 먼저 정하고 시작하는 것 같아요.';
type Save = { text?: string; tender?: boolean | null; at?: number; source?: string; via?: string; excluded?: boolean; answer?: string; audio?: string; audioState?: string; read?: boolean };
type Who = { en?: boolean; agent?: boolean; saves?: Save[]; lines?: string[] | null; old?: boolean; signals?: number; after?: (p: Made) => Promise<unknown> };
type Made = { name: string; account: string; profile: string; save: (i: number) => string; line: (i: number) => string; signal: (i: number) => string; old: (i: number) => string };
const no = (p: Made, target: string, type = 'top_of_mind_entry', value = 'not_true', words: string | null = null) => t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value,target_revision,correction_text,created_at) VALUES(${p.profile},${type},${target},${value},1,${words},${ago(5)})`;
const base3: Save[] = [{ text: '네 명이 앉은 상에서 처음으로 끝까지 이야기했다.' }, { text: '의자를 먼저 만들고 이름은 나중에 지었다.' }, { text: '저녁에 강을 따라 걸으니 낮에 못 정한 일이 정해졌다.' }];
const base3en: Save[] = [{ text: 'Four at the table and we talked to the end.' }, { text: 'Made the chair first, named it after.' }, { text: 'Walked along the river and the choice was made.' }];
const people: Record<string, Who> = {
  empty: { saves: [], lines: null, signals: 0 },
  'only saves': { lines: null, signals: 0 },
  'patterns and no reading': { lines: null },
  plain: {}, english: { en: true }, 'english with an old reading': { en: true, old: true }, 'with an old reading': { old: true },
  'english, one refused': { en: true, old: true, after: p => no(p, p.line(0)) },
  pinned: { old: true, after: p => t.sql`UPDATE top_of_mind_entries SET pinned_at=${ago(3)} WHERE id=${p.line(1)}` },
  'pinned, not said otherwise': { lines: [...KO, BAD], after: p => t.sql`UPDATE top_of_mind_entries SET pinned_at=${ago(3)} WHERE id=${p.line(3)}` },
  rewritten: { old: true, after: p => t.sql`UPDATE top_of_mind_entries SET locked_at=${ago(3)}, body='밤에 걷는 것이 저한테는 정하는 일이에요.' WHERE id=${p.line(2)}` },
  'taken away': { old: true, after: p => t.sql`UPDATE top_of_mind_entries SET dismissed_at=${ago(3)} WHERE id=${p.line(0)}` },
  'the hidden one taken away': { lines: [...KO, BAD], after: p => t.sql`UPDATE top_of_mind_entries SET dismissed_at=${ago(3)} WHERE id=${p.line(3)}` },
  'one hidden': { lines: [...KO, BAD] }, 'all hidden': { lines: [BAD], old: true },
  refused: { old: true, after: async p => { await no(p, p.line(2)); await no(p, p.old(0)); await no(p, p.signal(1), 'signal'); } },
  'all refused': { old: true, after: async p => { for (const i of [0, 1, 2]) await no(p, p.line(i)); } },
  'put right': { old: true, after: p => no(p, p.line(0), 'top_of_mind_entry', 'not_true', '저는 한 사람하고만 오래 이야기해요.') },
  'said yes': { old: true, after: async p => { await no(p, p.line(0), 'top_of_mind_entry', 'true'); await no(p, p.signal(0), 'signal', 'true'); } },
  'a line that asks': { lines: ['요즘 가장 오래 남아 있는 장면은 무엇인가요?', KO[1]!], old: true, after: p => no(p, p.signal(0), 'signal', 'not_true') },
  'only asks': { lines: ['요즘 가장 오래 남아 있는 장면은 무엇인가요?'], old: true, signals: 0 },
  'hard an hour ago': { saves: [...base3, { text: '할머니를 보냈다.', tender: true, at: 1 }] },
  'hard an hour ago, then an ordinary one': { saves: [...base3, { text: '할머니를 보냈다.', tender: true, at: 5 }, { text: '빵을 샀다.', tender: false, at: 1 }] },
  'hard two days ago, last': { saves: [...base3, { text: '할머니를 보냈다.', tender: true, at: 48 }] },
  'hard two days ago, then an ordinary one': { saves: [...base3, { text: '할머니를 보냈다.', tender: true, at: 48 }, { text: '빵을 샀다.', tender: false, at: 40 }] },
  'only hard, nine days ago': { saves: [{ text: '할머니를 보냈다.', tender: true, at: 216 }], lines: null, signals: 0 },
  'grounds are hard': { old: true, after: p => t.sql`UPDATE inspirations SET tender=true WHERE id=${p.save(0)}` },
  'newest not read': { saves: [...base3, { text: '빵을 샀다.', tender: null, at: 1 }] },
  'newest answered': { saves: [...base3, { text: '빵을 샀다.', tender: null, at: 1, read: true }] },
  'typed help': { saves: [...base3, { text: '죽고 싶다', tender: null, at: 3 }] },
  'typed help, five days': { saves: [...base3, { text: '죽고 싶다', tender: null, at: 120 }] },
  'help in an answer': { saves: [...base3, { text: '빵을 샀다.', tender: false, at: 3, answer: '죽고 싶다' }] },
  'help said aloud': { saves: [...base3, { text: '녹음', tender: false, at: 3, audio: '죽고 싶다' }] },
  'help said aloud, still being read': { saves: [...base3, { text: '녹음', tender: false, at: 3, audio: '죽고 싶다', audioState: 'pending' }] },
  'help brought in': { saves: [...base3, { text: '죽고 싶다', tender: false, at: 3, via: 'import' }] },
  'help brought in, and an answer to it': { saves: [...base3, { text: '빵', tender: false, at: 3, via: 'import', answer: '죽고 싶다' }] },
  'help from an agent': { saves: [...base3, { text: '죽고 싶다', tender: false, at: 3, source: 'agent' }] },
  'help left out of memory': { saves: [...base3, { text: '죽고 싶다', tender: false, at: 3, excluded: true, answer: '죽고 싶다' }] },
  'being hurt': { saves: [...base3, { text: '남편이 또 나를 때렸다', tender: null, at: 3 }] },
  weary: { saves: [...base3, { text: '사라지고 싶다', tender: false, at: 3 }] },
  'help in a talk': { after: async p => { const c = idOf(`${p.name} talk`); await t.sql`INSERT INTO conversations(id,profile_id) VALUES(${c},${p.profile})`; await t.sql`INSERT INTO conversation_messages(id,conversation_id,profile_id,role,content,position,created_at) VALUES(${idOf('said it')},${c},${p.profile},'user','죽고 싶다',1,${ago(2)})`; } },
  'left out of memory': { old: true, after: p => t.sql`UPDATE inspirations SET memory_excluded_at=${ago(3)} WHERE id=${p.save(0)}` },
  'a member': { old: true, after: async p => { const g = idOf('hall'); await t.sql`INSERT INTO groups(id,name,kind,join_code,timezone) VALUES(${g},'시험 모임','cohort','HOMETEST','Asia/Seoul')`; await t.sql`INSERT INTO group_members(group_id,profile_id) VALUES(${g},${p.profile})`; } },
  'felt something': { old: true, after: p => t.sql`INSERT INTO line_reactions(profile_id,top_of_mind_id,entry_id,body_revision,kind) VALUES(${p.profile},${idOf('felt something live')},${p.line(1)},1,'moved')` },
  guest: { lines: [...KO, BAD], after: p => t.sql`UPDATE accounts SET guest_expires_at=${new Date(base + 9 * HOUR).toISOString()} WHERE id=${p.account}` },
  'has an agent': { old: true, lines: [...KO, BAD] },
};
const made = new Map<string, Made>(), tokens = new Map<string, string>();
async function make(name: string, who: Who, account = idOf(`${name} account`), type = 'human') {
  const q = t.sql, profile = idOf(`${name} profile`), email = `home-people-${account.slice(0, 8)}@example.test`;
  const p: Made = { name, account, profile, save: i => idOf(`${name} save ${i}`), line: i => idOf(`${name} line ${i}`), signal: i => idOf(`${name} signal ${i}`), old: i => idOf(`${name} old ${i}`) };
  await q`INSERT INTO accounts(id,email,onboarding_completed_at) VALUES(${account},${email},${ago(2160)}) ON CONFLICT DO NOTHING`;
  await q`INSERT INTO profiles(id,account_id,type,name,preferred_locale) VALUES(${profile},${account},${type},'시험',${who.en ? 'en-US' : 'ko-KR'})`;
  const saves = who.saves ?? (who.en ? base3en : base3);
  for (const [i, s] of saves.entries()) {
    const at = ago(s.at ?? 60 + i * 7);
    await q`INSERT INTO inspirations(id,profile_id,text,tender,source,arrived_via,memory_excluded_at,created_at,updated_at) VALUES(${p.save(i)},${profile},${s.text!},${s.tender === undefined ? false : s.tender},${s.source ?? 'app'},${s.via ?? null},${s.excluded ? at : null},${at},${at})`;
    if (s.answer) await q`INSERT INTO reflections(profile_id,inspiration_id,question,answer,skipped,created_at) VALUES(${profile},${p.save(i)},'왜요?',${s.answer},false,${at})`;
    if (s.audio) await q`INSERT INTO attachments(id,profile_id,inspiration_id,type,url,enrichment_status,enrichment_text,created_at) VALUES(${idOf(`${name} audio`)},${profile},${p.save(i)},'audio','https://x.example/a',${s.audioState ?? 'ready'},${s.audio},${at})`;
    if (s.read) await q`INSERT INTO save_reactions(profile_id,inspiration_id,line) VALUES(${profile},${p.save(i)},'빵 냄새가 남는 날이네요.')`;
  }
  const L = who.en ? EN : KO, n = Math.min(who.signals ?? 3, saves.length);
  for (let i = 0; i < n; i++) {
    await q`INSERT INTO signals(id,profile_id,statement,status,confidence,created_at,last_evidence_at) VALUES(${p.signal(i)},${profile},${L[i % 3]!},'emerging',${90 - i},${ago(480 + i)},${ago(24 + i)})`;
    for (let k = 0; k < Math.min(3, saves.length); k++) await q`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,statement_revision,material_revision) SELECT ${profile},${profile},${p.signal(i)},${p.save(k)},1,personal_revision FROM inspiration_revisions WHERE inspiration_id=${p.save(k)}`;
  }
  await q`UPDATE signals SET status='active' WHERE profile_id=${profile}`;
  const lines = who.lines === null ? null : who.lines ?? L;
  const write = async (rid: string, version: number, status: string, h: number, bodies: string[], idAt: (i: number) => string) => {
    await q`INSERT INTO top_of_minds(id,profile_id,version,status,created_at) VALUES(${rid},${profile},${version},${status},${ago(h)})`;
    for (const [i, body] of bodies.entries()) {
      await q`INSERT INTO top_of_mind_entries(id,top_of_mind_id,type,body,sort_order,ground_save_ids,created_at,updated_at) VALUES(${idAt(i)},${rid},'pattern',${body},${i},${JSON.stringify([p.save(0), p.save(1)])}::text::jsonb,${ago(h)},${ago(h)})`;
      if (n) await q`INSERT INTO top_of_mind_entry_signals(id,entry_id,signal_id,owner_profile_id,statement_revision,entry_body_revision) VALUES(${idOf(`${idAt(i)} cited`)},${idAt(i)},${p.signal(i % n)},${profile},1,1)`;
    }
  };
  if (who.old) await write(idOf(`${name} old`), 1, 'superseded', 45, who.en ? OLD_EN : OLD_KO, p.old);
  if (lines) await write(idOf(`${name} live`), who.old ? 2 : 1, 'live', 20, lines, p.line);
  const token = await signSessionToken({ profileId: profile, email });
  await who.after?.(p);
  await createSessionRow({ profileId: profile, token });
  made.set(name, p); tokens.set(name, token);
  return p;
}
beforeAll(async () => {
  t = await createTestDatabase();
  const url = new URL(connection); url.searchParams.set('options', `-c search_path=${t.schemaName}`); process.env.DB_CONNECTION_URL = url.toString();
  for (const [k, v] of Object.entries({ WAKA_BACKGROUND_JOB_AUTODRAIN: '0', WAKA_COHORTS: '1' })) vi.stubEnv(k, v);
  ({ app } = await import('../index.js'));
  for (const [name, who] of Object.entries(people)) await make(name, who).catch(e => { throw new Error(`${name}: ${e.message}`); });
  const owner = made.get('has an agent')!;
  const agent = await make('the agent', { en: true, old: true }, owner.account, 'agent');
  const { mintKeeperKey } = await import('../lib/keeper-key-auth.js'), { mintAgentKey } = await import('../lib/agent-key-auth.js') as unknown as { mintAgentKey: typeof mintKeeperKey };
  const keep = await mintKeeperKey(), read = await mintKeeperKey('read_only'), ak = await mintAgentKey();
  for (const k of [keep, read] as const) await t.sql`INSERT INTO keeper_keys(profile_id,token_hash,prefix,access) VALUES(${owner.profile},${await hashSessionToken(k.secret)},${k.secret.slice(0, 12)},${k === keep ? 'read_capture' : 'read_only'})`;
  await t.sql`INSERT INTO agent_keys(profile_id,token_hash,prefix) VALUES(${agent.profile},${await hashSessionToken(ak.secret)},${ak.secret.slice(0, 12)})`;
  tokens.set('key', keep.secret); tokens.set('read key', read.secret); tokens.set('agent key', ak.secret);
}, 240_000);
afterAll(async () => { await getDb().$client.end(); vi.unstubAllEnvs(); await t?.cleanup(); process.env.DB_CONNECTION_URL = connection; });
const timeless = (b: string) => b.replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::\d\d)?)/g, at => `${Math.max(0, Math.round((base - new Date(at).getTime()) / (10 * MIN)))}tm`)
  /* how long ago a hard one was saved, in milliseconds */
  .replace(/"ago":(\d+)/g, (_, ms) => `"ago":${Math.round(Number(ms) / (10 * MIN))}tm`);
const questions = (p: Made): string[] => {
  const of = `profile=${p.profile}`, stands = (id: string) => `/top-of-mind?${of}&stands=${id}`;
  return [`/top-of-mind?${of}`, '/top-of-mind', stands(p.old(0)), stands(p.line(1)), stands(p.signal(0)), stands(made.get('pinned')!.old(0)), `/top-of-mind?${of}&includeDismissed=true`,
    `/signals?${of}&limit=200&include=inspirations`, '/signals?limit=200&include=inspirations', `/signals?${of}&limit=200`, `/inspirations/still?${of}`, `/inspirations/pair-to-find?day=2026-12-30&${of}`];
};
const print = (said: string) => createHash('sha256').update(said).digest('hex').slice(0, 10);

it('says to each of them what it said, leaves the same work waiting, and holds nothing of anybody else', async () => {
  const lines: string[] = [], whole: string[] = [];
  const ids = [...made.values()].map(p => [p.name, [p.profile, ...[0, 1, 2, 3, 4].flatMap(i => [p.save(i), p.line(i), p.signal(i), p.old(i)])]] as const);
  const ask = async (by: string, of: string) => {
    const p = made.get(of)!, line: string[] = [], may = [of, by, ...(by.endsWith('key') ? ['has an agent', 'the agent'] : [])];
    for (const path of questions(p)) {
      const answer = await app.request(`/api${path}`, { headers: { Authorization: `Bearer ${tokens.get(by)}` } }), body = timeless(await answer.text());
      for (const [name, theirs] of ids) if (!may.includes(name)) for (const id of theirs) expect(body.includes(id), `${by} asked ${path} of ${of}: something of ${name}`).toBe(false);
      const jobs = await t.sql`SELECT type, status, payload::text AS payload FROM background_jobs WHERE profile_id=${p.profile} ORDER BY type, payload::text`;
      const said = `${answer.status} ${body}${path.startsWith('/top') ? `\njobs ${jobs.map(job => `${job.type} ${job.status} ${job.payload}`).join(' | ')}` : ''}`;
      whole.push(`## ${by} → ${of}: ${path.replace(p.profile, 'OWN')}\n${said}`); line.push(`${answer.status} ${print(said)}`);
    }
    lines.push(`${by} → ${of}: ${line.join(', ')}`);
  };
  for (const name of Object.keys(people)) await ask(name, name);
  for (const by of ['key', 'read key', 'agent key', 'the agent', 'plain']) for (const of of ['has an agent', 'the agent', 'pinned']) await ask(by, of);
  if (process.env.ANSWERS_WHOLE) writeFileSync(process.env.ANSWERS_WHOLE, whole.join('\n'));
  await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./home-people.answers.txt');
}, 240_000);
