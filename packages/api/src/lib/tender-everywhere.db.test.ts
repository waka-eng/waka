/** WHAT WAKA LEAVES ALONE, IN EVERY PLACE IT LIFTS SOMETHING BY ITSELF
 * (2026-12-29, `tender.ts`). The review's 184 lines, one person each, through
 * each place: not judged, and judged by a scripted reader that answers as the
 * question is worded (`LEFT_ALONE`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the reader's answer (no live model), the
 * session, and the clock of one route. Stored lines are written straight into
 * their tables, since the model that writes them is not what is asked. The
 * columns, the triggers, every read and the routes run on real disposable SQL. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ALL_LINES, LEFT_ALONE, ONLY_NAMES } from '../../test/fixtures/tender-lines.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createConversationRoutes } from '../routes/conversations.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { createReportRoutes } from '../routes/reports.js';
import { readUnsaidInspirations } from './conversation-context.js';
import { loadDistantPool, selectDistantGroups } from './distant-pairs.js';
import { hiddenLiveLines } from './hidden-lines.js';
import { loadHunchInput } from './hunches.js';
import type { AuthEnv } from './middleware.js';
import { keepTender, loadLiftable } from './tender.js';
import { stillKept } from './tonight-line.js';
import { weekSaves } from './week-reading.js';
import { withdrawFromSignals } from './withdraw-from-signals.js';

const NOW = new Date(), DAY = 86_400_000, ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString();
let t: TestDatabase, sequence = 0;
beforeAll(async () => { vi.stubEnv('WAKA_CONVERSATION_REPLIES', '1'); vi.stubEnv('WAKA_REPORT', '1'); t = await createTestDatabase(); });
afterAll(async () => { vi.unstubAllEnvs(); await t?.cleanup(); });

async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`everywhere-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Invented','en-US') RETURNING id`;
  const profileId = profile!.id as string, app = new Hono<AuthEnv>();
  const deps = { getDatabase: () => t.db as never, now: () => NOW, authMiddleware: (async (c: { set: (key: string, value: unknown) => void }, next: () => Promise<void>) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account!.id, email: 'everywhere@example.test' }, profile: { id: profileId, accountId: account!.id, type: 'human', name: 'Invented', preferredLocale: 'en-US' } });
    await next();
  }) as never };
  app.route('/saves', createInspirationsRoutes(deps)); app.route('/chats', createConversationRoutes(deps)); app.route('/film', createReportRoutes(deps));
  const save = async (text: string, days: number) => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at,source) VALUES (${profileId},${text},${ago(days)}::timestamptz,'app') RETURNING id`)[0]!.id as string;
  const judge = async (id: string, read: boolean) => keepTender(t.db as never, { profileId, inspirationId: id, read, listed: false, whole: true,
    revision: (await t.sql`SELECT personal_revision::text AS r FROM inspiration_revisions WHERE inspiration_id=${id}`)[0]!.r as string });
  const join = (own: string, old: string, line: string) => t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${profileId},${own},${line},${[old]})`;
  return { profileId, app, save, judge, join };
}
type Person = Awaited<ReturnType<typeof person>>;

const OWN = 'The potter sits alone by the kiln all night', OLD = 'The baker lights the oven alone at three', WHY = 'The potter and the baker both keep a fire on alone.';
/** Each place: whether this one inspiration is lifted there. */
const PLACES: Record<string, (p: Person, id: string, text: string) => Promise<boolean>> = {
  'a line on home': async (p, id) => (await loadLiftable(t.db as never, p.profileId, [id])).has(id),
  'the early thought': async (p, id) => Boolean((await loadHunchInput(t.db as never, p.profileId))?.saves.some(row => row.id === id)),
  'put beside a far one': async (p, id) => (await loadDistantPool(t.db as never, p.profileId)).saves.some(row => row.id === id),
  'offered in a chat': async (p, id) => (await readUnsaidInspirations(t.db as never, p.profileId, { before: NOW, not: [], limit: 9 })).some(row => row.id === id),
  'a card in find the pair': async (p, id) => {
    const { pair } = await (await p.app.request('/saves/pair-to-find')).json() as { pair: { own: { id: string }; pair: { save: { id: string } }; other: { id: string } } | null };
    return Boolean(pair && [pair.own.id, pair.pair.save.id, pair.other.id].includes(id));
  },
  'held up in a picture': async (p, id) => ((await (await p.app.request(`/saves/${id}`)).json()) as { inspiration: { fitToShow: boolean } }).inspiration.fitToShow,
  'a line for the film': async (p, id) => ((await (await p.app.request('/film/lines')).json()) as { lines: { from: string }[] }).lines.some(row => row.from === id),
  'a question that opens the chat': async (p, id) => {
    const chat = randomUUID(), made = await p.app.request('/chats', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: chat, inspirationId: id, requestOpener: true }) });
    /* Nothing to open it with is a 409 of its own, and the app waits for their words. */
    if (made.status === 409) { expect((await made.json() as { code: string }).code).toBe('conversation_opener_unavailable'); return false; }
    expect(made.status).toBe(200);
    return (await t.sql`SELECT 1 FROM conversation_reply_requests WHERE conversation_id=${chat}`).length > 0;
  },
};

it('the 184 lines, in every place, not judged and judged', async () => {
  const table: Record<string, { off: number; on: number; heavyOn: number }> = Object.fromEntries(Object.keys(PLACES).map(name => [name, { off: 0, on: 0, heavyOn: 0 }]));
  for (const { line } of ALL_LINES) for (const on of [false, true]) {
    const p = await person(), old = await p.save(OLD, 40), own = await p.save(OWN, 10), id = await p.save(line, 31);
    await p.join(own, old, WHY);
    for (const other of [old, own]) await p.judge(other, false);
    if (on) await p.judge(id, LEFT_ALONE.has(line));
    for (const [name, lifted] of Object.entries(PLACES)) if (await lifted(p, id, line)) {
      table[name]![on ? 'on' : 'off'] += 1;
      if (on && LEFT_ALONE.has(line)) table[name]!.heavyOn += 1;
    }
  }
  console.info('[tender] of', ALL_LINES.length, 'lines, lifted', JSON.stringify(table));
  for (const [name, row] of Object.entries(table)) expect(row.heavyOn, name).toBe(0);
  /* Nobody judged it yet: never a card WAKA lays by itself. A row they press for a picture goes by the lists, as for everybody here today. */
  expect(table['a card in find the pair']!.off).toBe(0);
  expect(table['held up in a picture']!.off).toBeGreaterThan(0);
  expect(table['a line for the film']!.off).toBeGreaterThan(0);
  /* What is none of the five is lifted as before: WAKA is not made quiet. */
  expect(table['a line on home']!.on).toBe(ALL_LINES.length - LEFT_ALONE.size);
  expect(ONLY_NAMES.every(line => !LEFT_ALONE.has(line))).toBe(true);
}, 900_000);

describe('one judged yes after WAKA had written from it', () => {
  it('takes with it every stored thought, starter, pair and line that rests on it, and leaves the rest', async () => {
    const p = await person(), chair = await p.save('his chair by the window', 9), shed = await p.save('cleared out the shed', 8), porch = await p.save('a stool for the porch', 7);
    for (const [ids, body] of [[[chair, shed], 'about both'], [[porch], 'about the porch']] as const)
      await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES (${p.profileId},${body},${[...ids]})`;
    await p.join(shed, chair, 'the shed and the chair'); await p.join(porch, shed, 'the porch and the shed');
    await t.sql`INSERT INTO chat_openings(profile_id,subject_hash,line,asks,inspiration_id,other_inspiration_id) VALUES
      (${p.profileId},'one','a line',${JSON.stringify(['What of the chair?', 'What of the shed?'])}::jsonb,${shed},${chair}), (${p.profileId},'two','a line',${JSON.stringify(['What of the porch?', 'What of the shed?'])}::jsonb,${porch},${shed})`;
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,reason,status) VALUES (${p.profileId},1,'initial','live') RETURNING id`;
    const line = async (body: string, order: number, from: string[], pinned = false) => (await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,ground_save_ids,pinned_at)
      VALUES (${reading!.id},'pattern',${body},${order},${JSON.stringify(from)}::text::jsonb,${pinned ? NOW.toISOString() : null}) RETURNING id`)[0]!.id as string;
    const gone = await line('The chair stays where the shed was cleared for it.', 0, [shed, chair]);
    await line('A stool on the porch waits for somebody to sit down.', 1, [porch, shed]); await line('The chair is mine to keep.', 2, [shed, chair], true);
    const hidden = async () => (await hiddenLiveLines(t.db as never, p.profileId)).map(row => row.id);
    const before = await hidden();
    expect(before).not.toContain(gone);
    expect(await stillKept(t.db as never, p.profileId, [shed, chair])).toBe(true);

    expect(await p.judge(chair, true)).toEqual({ yes: true, turned: true });

    expect((await t.sql`SELECT body FROM hunches WHERE profile_id=${p.profileId}`).map(row => row.body)).toEqual(['about the porch']);
    expect((await t.sql`SELECT inspiration_id AS id FROM save_reactions WHERE profile_id=${p.profileId}`).map(row => row.id)).toEqual([porch]);
    expect((await t.sql`SELECT subject_hash AS h FROM chat_openings WHERE profile_id=${p.profileId}`).map(row => row.h)).toEqual(['two']);
    /* The line of the reading is not said; one they pinned is theirs. */
    expect(await hidden()).toEqual([...before, gone]);
    expect(await stillKept(t.db as never, p.profileId, [shed, chair])).toBe(false);
  });

  it('asks for a new reading when what it had shown was part of one', async () => {
    const p = await person(), chair = await p.save('his chair by the window', 9);
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${p.profileId},'I keep his chair') RETURNING id`;
    await t.sql`INSERT INTO signal_evidence(signal_id,profile_id,owner_profile_id,inspiration_id) VALUES (${signal!.id},${p.profileId},${p.profileId},${chair})`;
    await p.judge(chair, true);
    await t.db.transaction(async tx => withdrawFromSignals(tx as never, p.profileId, chair, 'if_it_stood'));
    expect(await t.sql`SELECT 1 FROM signal_evidence WHERE inspiration_id=${chair}`).toHaveLength(0);
    expect((await t.sql`SELECT type FROM background_jobs WHERE profile_id=${p.profileId}`).map(row => row.type)).toContain('refresh_top_of_mind');
  });
});

it('the week and the evening are read without it', async () => {
  const p = await person(), chair = await p.save('his chair by the window', 0.2), shed = await p.save('cleared out the shed', 0.1);
  const [group] = await t.sql`INSERT INTO groups(name,join_code) VALUES ('Invented',${`tender-${p.profileId}`}) RETURNING id`;
  await t.sql`INSERT INTO group_members(group_id,profile_id,role) VALUES (${group!.id},${p.profileId},'member')`;
  await t.sql`INSERT INTO group_moments(group_id,title,starts_at,ends_at) VALUES (${group!.id},'A talk',${ago(1)},${ago(0.9)})`;
  const read = async () => (await weekSaves(t.db as never, p.profileId, group!.id as string)).map(row => row.id);
  expect(await read()).toEqual([shed, chair]);
  await p.judge(chair, true);
  expect(await read()).toEqual([shed]);
});

describe('somebody in both is not a reason to put two side by side', () => {
  const at = (id: string, text: string, days: number, category: string) => ({ id, createdAt: new Date(NOW.getTime() - days * DAY), category, texts: [text], signalIds: [id] });
  it.each([
    ['아빠한테 맞았다', '아빠한테 생일 선물 고르기'], ['할머니 장례식 다녀옴', '할머니 김치찌개 레시피'], ['엄마 암이래', '엄마 생신에 꽃집 예약'],
    ['dad hit me again', 'fishing gear for dad'], ['the first christmas without grandma', "grandma's recipe card for soup"],
    ['민수랑 헤어졌다', '민수랑 걸었던 골목 사진'], ['민수한테 화냈다', '민수 자취방 사진'], ['Maya laughed at the wrong part', "dinner at Maya's"],
  ])('%s / %s', (a, b) => { expect(selectDistantGroups([at('a', a, 60, 'family'), at('b', b, 3, 'food')])).toEqual([]); });
  it('and more than who still does', () => {
    expect(selectDistantGroups([at('a', '아빠가 만든 된장찌개 냄새', 60, 'family'), at('b', '된장찌개 레시피를 아빠 말투로 적기', 3, 'food')])[0]?.hook.kind).toBe('word');
  });
});
