/** WHAT A SAVE IS CLOSE TO, right after it is made (founder, 2026-12-26).
 *
 * On the fifth day of a busy week, a save from the first day is out of the
 * newest eight and too recent to be an echo: it is now among what the line may
 * notice, in the same eight excerpts. And the save itself names the earlier
 * ones it is close to: those its line cited first, then the nearest by
 * meaning, three at most, never one saved later, left out of memory, or
 * somebody else's.
 *
 * THE MOMENT AFTER A SAVE HAS THREE ENDINGS (founder, 2026-12-26: "Light
 * while it looks, but also if it found nothing, make clear what happened"):
 * the cheap check by stored vectors says at once whether there is anything
 * to look through; the looking ends in the earlier save with its line, in
 * the nearest earlier save alone, or in "nothing like this yet".
 *
 * THE WORDS THE TWO SAVES SHARE ARE LIT, AND THE PAIR COMES FIRST (lead,
 * 2026-12-27; `shared-words.ts`): each earlier save carries everything its
 * card needs (what it is, its picture or its link's title and host, its
 * day), the spans to light in it and in the save it is shown beside, as
 * JavaScript string indices into the words served, and the pair is served
 * while the line is still being written. Spans are made only from the
 * signed-in person's own saves in memory, and only when the words are there.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the vectors are synthetic unit axes
 * put through the real indexer with a fixture client and policy (no live
 * embedding model), the search handed to the reaction names what is near for
 * the same reason, and the route's `authMiddleware` is a fixture owner. The
 * scan, the reads, the routes and the SQL are real. Words mix Korean and English.
 */
import { Hono, type MiddlewareHandler } from 'hono';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { enableFixtureEmbedding2 } from '../../test/helpers/embedding2.js';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createInspirationsRoutes } from '../routes/inspirations.js';
import { EMBEDDING_2_SPACE } from './embedding-2-space.js';
import { ensureInspirationEmbedding } from './inspiration-embeddings.js';
import type { AuthEnv } from './middleware.js';
import { enqueueSaveReaction } from './queue.js';
import { CLOSE_SAVES_SHOWN, readSaveMoment } from './save-close.js';
import { loadSaveReactionInput, SAVE_REACTION_RECENT } from './save-reactions.js';

type Span = { start: number; end: number; text: string };
/** Every span is exactly the slice of the served words it names. */
const texts = (words: string, spans: Span[] | undefined) => (spans ?? []).map((one) => { expect(words.slice(one.start, one.end)).toBe(one.text); return one.text; });

let t: TestDatabase, seq = 0;
/** One that got its attachment after it was made was judged with it: what it holds changed. */
const readAgain = () => t.sql`UPDATE inspirations i SET tender=false, tender_revision=r.personal_revision FROM inspiration_revisions r WHERE r.inspiration_id=i.id`;
beforeAll(async () => { t = await createTestDatabase(); });
beforeEach(async () => { await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });

const axis = (n: number) => Array.from({ length: 768 }, (_, i) => (i === n ? 1 : 0));
async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`close-${++seq}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account!.id},'human','지민') RETURNING id`;
  const profileId = profile!.id as string;
  await enableFixtureEmbedding2(t, profileId);
  const authMiddleware: MiddlewareHandler<AuthEnv> = async (c, next) => {
    c.set('session', { sessionId: randomUUID(), account: { id: account!.id as string, email: 'close@example.test' },
      profile: { id: profileId, accountId: account!.id as string, type: 'human', name: '지민', preferredLocale: 'ko-KR' } });
    await next();
  };
  const app = new Hono<AuthEnv>();
  app.route('/api/inspirations', createInspirationsRoutes({ getDatabase: () => t.db as never, authMiddleware }));
  const save = async (text: string, at: string, about?: number) => {
    const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profileId},${text},${at}::timestamptz) RETURNING id`;
    /* Judged by a reader as nothing to leave alone, as one is once its line is written. */
    await t.sql`UPDATE inspirations SET tender=false, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${row!.id}) WHERE id=${row!.id}`;
    if (about !== undefined) await ensureInspirationEmbedding({ db: t.db as never, profileId, inspirationId: row!.id as string, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(about) } });
    return row!.id as string;
  };
  type Shown = { id: string; words: string; photoId: string | null; savedAt: string; kind: string; wordsAre?: string; link?: { title: string | null; host: string | null }; lit?: Span[]; ownLit?: Span[]; litFrom?: string };
  const close = async (id: string) => { const res = await app.request(`/api/inspirations/${id}/close`); const body = (await res.json()) as { saves?: Shown[]; own?: { words: string } }; return { status: res.status, saves: body.saves, ...(body.own ? { own: body.own } : {}) }; };
  const moment = async (id: string) => (await app.request(`/api/inspirations/${id}/reaction`)).json() as Promise<{ phase: string; candidates?: Shown[]; outcome?: string | null; link?: { save: Shown; why: string | null; keptPromise?: true } | null; ask?: unknown; own?: { words: string } }>;
  const post = async (id: string, act: 'said' | 'opened') => (await app.request(`/api/inspirations/${id}/reaction/${act}`, { method: 'POST' })).json();
  return { profileId, save, close, moment, post };
}

it('on the fifth day, what was saved on the first is offered to the line, in the same eight', async () => {
  const p = await person();
  const first = await p.save('작은 팀이 더 빨리 배운다', '2027-01-23T02:00:00Z');
  const later: string[] = [];
  for (let i = 0; i < 12; i += 1) later.push(await p.save(`다른 얘기 other ${i}`, `2027-01-${24 + Math.floor(i / 4)}T0${1 + (i % 4)}:00:00Z`));
  const now = await p.save('Three people shipped this', '2027-01-27T02:00:00Z');
  const near = [{ id: later[11]!, createdAt: new Date('2027-01-26T04:00:00Z') }, { id: first, createdAt: new Date('2027-01-23T02:00:00Z') }];
  const read = async (found: typeof near) => (await loadSaveReactionInput(t.db as never, p.profileId, now, async () => ({ older: [], near: found })))!.input.recent.map((row) => row.id);
  expect(await read([])).not.toContain(first);
  const offered = await read(near);
  expect(offered).toHaveLength(SAVE_REACTION_RECENT);
  expect(offered).toEqual([...later.slice(5).reverse(), first]);
});

it('names what its line cited, then the nearest by meaning; three at most, earlier, in memory and mine', async () => {
  const p = await person(), other = await person();
  const cited = await p.save('할머니의 장보기 메모', '2027-01-20T00:00:00Z', 5);
  const near: string[] = [];
  for (let i = 0; i < 3; i += 1) near.push(await p.save(`small team ${i} 작은 팀`, `2027-01-2${1 + i}T00:00:00Z`, 0));
  await p.save('전혀 다른 얘기', '2027-01-24T00:00:00Z', 1);
  const now = await p.save('Three people shipped this', '2027-01-25T00:00:00Z', 0);
  const after = await p.save('later, 같은 얘기', '2027-01-26T00:00:00Z', 0);
  await other.save('someone else, 작은 팀', '2027-01-22T00:00:00Z', 0);

  const byMeaning = (await p.close(now)).saves!;
  expect(byMeaning.map((row) => row.id).sort()).toEqual([...near].sort());
  expect(byMeaning.map((row) => row.words)).toContain('small team 0 작은 팀');
  expect(byMeaning.map((row) => row.id)).not.toContain(after);

  await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},'셋이서 만들었네요',${[cited]})`;
  const withLine = (await p.close(now)).saves!;
  expect(withLine).toHaveLength(CLOSE_SAVES_SHOWN);
  expect(withLine[0]!.id).toBe(cited);

  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${near[1]!}`;
  expect((await p.close(now)).saves!.map((row) => row.id)).not.toContain(near[1]);
  expect((await other.close(now)).saves, "another person's save names nothing").toEqual([]);
});

it('the same words on three days take one of the places, never all three', async () => {
  const p = await person();
  const other = await p.save('작은 팀이 더 빨리 배운다', '2027-01-20T00:00:00Z', 0);
  for (let day = 1; day < 4; day += 1) await p.save('첫차 기사님', `2027-01-2${day}T00:00:00Z`, 0);
  const now = await p.save('Three people shipped this', '2027-01-26T00:00:00Z', 0);
  const words = (await p.close(now)).saves!.map((row) => row.words);
  expect([...words].sort()).toEqual(['작은 팀이 더 빨리 배운다', '첫차 기사님']);
  expect((await p.close(now)).saves!.map((row) => row.id)).toContain(other);
  await enqueueSaveReaction(p.profileId, now, t.db as never);
  expect((await p.moment(now)).candidates!.map((row) => row.words).sort()).toEqual([...words].sort());
});

it('a save whose meaning is not read yet names nothing, and does not fail', async () => {
  const p = await person();
  await p.save('작은 팀', '2027-01-20T00:00:00Z', 0);
  expect(await p.close(await p.save('방금 저장', '2027-01-25T00:00:00Z'))).toEqual({ status: 200, saves: [] });
});

describe('the words two saves share are lit, in both (lead, 2026-12-27)', () => {
  const NEW = '밤새 고친 사람의 말은 다르게 들린다';
  const EARLIER = '새벽 두 시에 답장하던 창업자들을 나는 제일 믿었다';
  const waiting = (p: Awaited<ReturnType<typeof person>>, id: string) => enqueueSaveReaction(p.profileId, id, t.db as never);

  it('the pair first, while the line is written: the earlier save, the new one, and the words both hold', async () => {
    const p = await person();
    const earlier = await p.save('끝까지 남는 사람을 믿는다', '2026-09-15T03:00:00Z', 0);
    const now = await p.save(NEW, '2027-01-26T12:00:00Z', 0);
    await waiting(p, now);
    const looking = await p.moment(now);
    const shown = { id: earlier, words: '끝까지 남는 사람을 믿는다', photoId: null, savedAt: '2026-09-15T03:00:00.000Z', kind: 'note', wordsAre: 'own', litFrom: 'overlap',
      lit: [{ start: 7, end: 9, text: '사람' }], ownLit: [{ start: 6, end: 8, text: '사람' }] };
    expect(looking).toEqual({ phase: 'pending', comparing: true, candidates: [shown], link: { save: shown, why: null }, own: { words: NEW } });
    expect(texts(looking.own!.words, looking.link!.save.ownLit)).toEqual(['사람']);
    /* The line never lands (no row, the job over): the same pair is where it ends. */
    await t.sql`UPDATE background_jobs SET status='succeeded' WHERE profile_id=${p.profileId}`;
    expect(await p.moment(now)).toEqual({ phase: 'none', outcome: 'link_only', link: { save: shown, why: null }, own: { words: NEW } });
  });

  it('with its line: what the line names in each save, and nothing when the line no longer stands', async () => {
    const p = await person();
    const earlier = await p.save(EARLIER, '2026-09-15T03:00:00Z', 0);
    const now = await p.save(NEW, '2027-01-26T12:00:00Z', 0);
    const WHY = '밤새 고친 사람과 새벽의 창업자, 닮았어요';
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},${WHY},${[earlier]})`;
    const ready = await p.moment(now);
    expect(ready).toMatchObject({ phase: 'ready', outcome: 'link_with_why', own: { words: NEW }, link: { why: WHY, save: { id: earlier, savedAt: '2026-09-15T03:00:00.000Z', litFrom: 'line' } } });
    expect(texts(NEW, ready.link!.save.ownLit)).toEqual(['밤새 고친 사람']);
    expect(texts(EARLIER, ready.link!.save.lit)).toEqual(['새벽', '창업자']);
    /* An opened save shows the same pair, lit the same way. */
    const opened = await p.close(now);
    expect(opened.own).toEqual({ words: NEW });
    expect(texts(EARLIER, opened.saves![0]!.lit)).toEqual(['새벽', '창업자']);
    expect(texts(NEW, opened.saves![0]!.ownLit)).toEqual(['밤새 고친 사람']);

    /* A stored line that names nothing in the earlier save does not stand:
       it is not sent, the two share no word, so the pair is shown and
       nothing in it is lit. Never a span from a line that is not shown. */
    await t.sql`UPDATE save_reactions SET line='밤새 고친 사람 이야기네요' WHERE inspiration_id=${now}`;
    const after = await p.moment(now);
    expect(after.outcome).toBe('link_only');
    expect(after.link!.save).toEqual({ id: earlier, words: EARLIER, photoId: null, savedAt: '2026-09-15T03:00:00.000Z', kind: 'note', wordsAre: 'own' });
    expect((await p.close(now)).saves![0]).toEqual(after.link!.save);
  });

  it('emoji in the saves: the spans index the served words as JavaScript strings', async () => {
    const p = await person();
    const earlier = await p.save('🌙🌙 도서관 구석 자리 👩‍💻', '2026-09-15T03:00:00Z', 0);
    const now = await p.save('🫶🏽 오늘도 도서관에서 버텼다', '2027-01-26T12:00:00Z', 0);
    const sent = await p.moment(now);
    expect(sent.link!.save.id).toBe(earlier);
    expect(texts(sent.link!.save.words, sent.link!.save.lit)).toEqual(['도서관']);
    expect(texts(sent.own!.words, sent.link!.save.ownLit)).toEqual(['도서관']);
    expect(sent.link!.save.lit![0]!.start).toBe(5);
  });

  it('the earlier save comes as the save it is: a picture, a link with its title and host, a recording, each with its day', async () => {
    const p = await person();
    const attach = async (at: string, about: number, type: string, more: { title?: string; hostname?: string; text?: string }) => {
      const [made] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${p.profileId},'',${at}::timestamptz) RETURNING id`;
      const id = made!.id as string;
      const [row] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,title,hostname,enrichment_status,enrichment_text)
        VALUES (${p.profileId},${id},${type}::attachment_type,${type === 'link' ? 'https://brunch.example/@jimin/12' : `s3://fixture/${id}`},${type === 'link' ? null : `fixture/${id}`},
          ${more.title ?? null},${more.hostname ?? null},'ready',${more.text ?? null}) RETURNING id`;
      await ensureInspirationEmbedding({ db: t.db as never, profileId: p.profileId, inspirationId: id, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(about) } });
      return { id, attachmentId: row!.id as string };
    };
    const picture = await attach('2026-09-15T03:00:00Z', 1, 'image', { text: 'Words: 도서관은 밤에 더 조용하다\nImage: A reading room at night with one lamp on.' });
    const scene = await attach('2026-09-16T03:00:00Z', 2, 'image', { text: 'Words: none\nImage: A lamp in a library at night.' });
    const link = await attach('2026-09-17T03:00:00Z', 3, 'link', { title: '도서관에서  보낸 일 년', hostname: 'brunch.example', text: '본문은 길다.' });
    const voice = await attach('2026-09-18T03:00:00Z', 4, 'audio', { text: '도서관 가는 길에 생각났는데' });

    await readAgain();
    const beside = async (about: number, words: string) => (await p.moment(await p.save(words, `2027-01-2${about}T12:00:00Z`, about))).link!.save;
    const asPicture = await beside(1, '도서관 구석 자리가 좋다');
    expect(asPicture).toMatchObject({ id: picture.id, kind: 'image', wordsAre: 'read', photoId: picture.attachmentId, words: '도서관은 밤에 더 조용하다', savedAt: '2026-09-15T03:00:00.000Z', litFrom: 'overlap' });
    expect(texts(asPicture.words, asPicture.lit), 'words really in the picture may be lit').toEqual(['도서관']);
    expect(asPicture.link).toBeUndefined();

    /* A picture with no words is shown by a machine's description: nobody's
       words, so code lights nothing in it even though "library" is in both. */
    const asScene = await beside(2, 'The library lamp at night');
    expect(asScene).toEqual({ id: scene.id, kind: 'image', wordsAre: 'scene', photoId: scene.attachmentId, words: 'A lamp in a library at night.', savedAt: '2026-09-16T03:00:00.000Z' });

    const asLink = await beside(3, '도서관에서 버틴 겨울');
    expect(asLink).toMatchObject({ id: link.id, kind: 'link', wordsAre: 'read', photoId: null, words: '도서관에서 보낸 일 년', link: { title: '도서관에서 보낸 일 년', host: 'brunch.example' }, savedAt: '2026-09-17T03:00:00.000Z' });
    expect(texts(asLink.words, asLink.lit), 'the title is what is shown, so the title is what is lit').toEqual(['도서관']);

    const asVoice = await beside(4, '도서관 가는 길');
    expect(asVoice).toMatchObject({ id: voice.id, kind: 'audio', wordsAre: 'read', photoId: null, words: '도서관 가는 길에 생각났는데', savedAt: '2026-09-18T03:00:00.000Z' });
    /* 가는 is in any two sentences, and is thin as well as going. */
    expect(texts(asVoice.words, asVoice.lit)).toEqual(['도서관']);
  });

  it('privacy: spans come only from the signed-in person\'s own saves in memory; a left-out, deleted or another person\'s save is never shown or lit', async () => {
    const p = await person(), other = await person();
    const SECRET = '비밀스러운 도서관 구석 자리';
    const leftOut = await p.save(SECRET, '2026-09-14T03:00:00Z', 0);
    const deleted = await p.save('지워진 도서관 구석 이야기', '2026-09-15T03:00:00Z', 0);
    const theirs = await other.save('남의 도서관 구석 자리 얘기', '2026-09-16T03:00:00Z', 0);
    const kept = await p.save('도서관 문 닫을 때까지', '2026-09-17T03:00:00Z', 0);
    const now = await p.save('도서관 구석 자리가 좋다', '2027-01-26T12:00:00Z', 0);
    /* A line stored while the left-out save was still in memory, about it. */
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},'도서관 구석 자리, 비밀스러운 자리와 닮았어요',${[leftOut]})`;
    await t.sql`ALTER TABLE inspirations DISABLE TRIGGER USER`;
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${leftOut}`;
    await t.sql`ALTER TABLE inspirations ENABLE TRIGGER USER`;
    await t.sql`DELETE FROM inspirations WHERE id=${deleted}`;
    await waiting(p, now);

    const mine = [await p.moment(now), await p.close(now)];
    await t.sql`DELETE FROM save_reactions WHERE profile_id=${p.profileId}`;
    mine.push(await p.moment(now), await p.close(now));
    for (const sent of mine) {
      const body = JSON.stringify(sent);
      for (const hidden of [leftOut, deleted, theirs, '비밀스러운', '지워진', '남의']) expect(body, hidden).not.toContain(hidden);
      expect(body).toContain(kept);
    }
    /* What is lit is the word the two saves in memory share, and only that. */
    const pair = (mine[2] as Awaited<ReturnType<typeof p.moment>>).link!.save;
    expect(pair.id).toBe(kept);
    expect(texts(pair.words, pair.lit)).toEqual(['도서관']);
    expect(pair.lit!.concat(pair.ownLit!).map((one) => one.text).join(' ')).not.toMatch(/구석|자리|비밀/u);

    /* Another person asking for this save by id gets no pair and no words. */
    expect(await other.moment(now)).toEqual({ error: 'Inspiration not found' });
    expect(await other.close(now)).toEqual({ status: 200, saves: [] });
    /* And the save left out of memory, asked about itself, is beside nothing. */
    expect(await p.close(leftOut)).toEqual({ status: 200, saves: [] });
    expect(await p.moment(leftOut)).toEqual({ phase: 'none' });
  });
});

describe('the moment after a save: a cheap check first, and three endings', () => {
  const POTTER = 'A potter in Icheon who fires her kiln only at night, alone.';
  const BAKER = 'The baker on our street starts the ovens before anyone is awake.';
  const WHY = 'The potter at her kiln and the baker at the ovens both work while others sleep.';
  const waiting = (p: Awaited<ReturnType<typeof person>>, id: string) => enqueueSaveReaction(p.profileId, id, t.db as never);

  it('while the line is written: not known, nothing like it, or the saves it is looking through', async () => {
    const p = await person();
    const unread = await p.save(POTTER, '2027-01-25T12:00:00Z');
    await waiting(p, unread);
    expect(await p.moment(unread), 'its meaning is not read yet').toEqual({ phase: 'pending' });

    const alone = await p.save('전혀 다른 얘기', '2027-01-25T13:00:00Z', 7);
    await waiting(p, alone);
    expect(await p.moment(alone), 'nothing like it by meaning, and their second: it is looked at with the first (2026-12-29)').toEqual({ phase: 'pending', comparing: true, candidates: [] });

    const old = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const today = await p.save('The baker, ovens lit at three.', '2027-01-26T08:00:00Z', 0);
    const sitting = await p.save('A baker and the ovens, once more.', '2027-01-26T11:45:00Z', 0);
    const now = await p.save(POTTER, '2027-01-26T12:00:00Z', 0);
    await p.save('나중에 저장한 가마', '2027-01-27T12:00:00Z', 0);
    await waiting(p, now);
    const looking = await p.moment(now);
    expect(looking.phase).toBe('pending');
    expect(looking.candidates!.map((row) => row.id), 'the old one first, never the same sitting or a later save').toEqual([old, today]);
    expect(looking.candidates!.map((row) => row.id)).not.toContain(sitting);
  });

  it('ends in the earlier save with its line when the line is held to both saves', async () => {
    const p = await person();
    const baker = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const now = await p.save(POTTER, '2027-01-26T12:00:00Z', 0);
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to,question,options) VALUES (${p.profileId},${now},${WHY},${[baker]},'The potter alone, or the kiln at night?',${['Working alone', 'The night hours']})`;
    /* The line names the potter and her kiln in one, the baker and the ovens
       in the other: those words are what is lit, in each. */
    expect(await p.moment(now)).toEqual({ phase: 'ready', outcome: 'link_with_why', ask: null, own: { words: POTTER },
      link: { why: WHY, save: { id: baker, words: BAKER, photoId: null, savedAt: '2026-12-01T12:00:00.000Z', kind: 'note', wordsAre: 'own', litFrom: 'line',
        lit: [{ start: 4, end: 9, text: 'baker' }, { start: 35, end: 40, text: 'ovens' }],
        ownLit: [{ start: 2, end: 8, text: 'potter' }, { start: 33, end: 37, text: 'kiln' }] } } });
  });

  it('ends in the nearest earlier save alone when no line stood, or no line was ever written', async () => {
    const p = await person();
    const baker = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const refused = await p.save(POTTER, '2027-01-26T12:00:00Z', 0);
    /* The reaction's own line, with nothing of the baker in it: not a why. */
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${p.profileId},${refused},'A potter firing her kiln at night.','The potter alone, or the kiln at night?',${['Working alone', 'The night hours']})`;
    const sent = await p.moment(refused);
    /* No line stands and the two share no content word: the pair is shown,
       and nothing in it is lit. */
    /* NEW RULING (founder, 2026-12-28): WAKA brings the thought, so the
       reaction's own line is sent as `thought` when no line why stands. */
    expect(sent).toEqual({ phase: 'ready', outcome: 'link_only', thought: 'A potter firing her kiln at night.', ask: null, own: { words: POTTER }, link: { why: null, save: { id: baker, words: BAKER, photoId: null, savedAt: '2026-12-01T12:00:00.000Z', kind: 'note', wordsAre: 'own' } } });
    expect(JSON.stringify(sent.link), 'the unheld line is never the why').not.toContain('firing');
    /* The model failed or timed out: no row at all, and the job is over. */
    const failed = await p.save(POTTER, '2027-01-27T12:00:00Z', 0);
    expect(await p.moment(failed)).toMatchObject({ phase: 'none', outcome: 'link_only', link: { why: null, save: { id: baker } } });
  });

  /* NEW RULING (2026-12-28, a new student's first minutes): "when the one
     candidate is from this sitting" was `first_of_kind`, which was not true. */
  it('says it is the first of its kind only when nothing is near, this sitting included, or the one candidate is gone', async () => {
    const p = await person();
    const first = await p.save(POTTER, '2027-01-26T12:00:00Z', 3);
    expect(await p.moment(first)).toEqual({ phase: 'none', outcome: 'first_of_kind', link: null });
    const ask = { question: 'The potter alone, or the kiln at night?', options: ['Working alone', 'The night hours'] };
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,question,options) VALUES (${p.profileId},${first},'A potter firing her kiln at night.',${ask.question},${ask.options})`;
    expect(await p.moment(first), 'with no earlier save, the question may stand').toEqual({ phase: 'ready', outcome: 'first_of_kind', link: null, thought: 'A potter firing her kiln at night.', ask }); // the thought too, 2026-12-28

    const sitting = await p.save('도예가의 가마', '2027-01-26T12:10:00Z', 3);
    const beside = await p.moment(sitting);
    expect(beside.outcome ?? null, 'one from this sitting is near, so it is not the first').toBeNull();
    expect(beside.link ?? null, 'and this sitting is never linked').toBeNull();
    expect((await p.moment(await p.save('빗물 저금통', '2027-01-26T12:12:00Z', 6))).outcome, 'really new, in the same sitting').toBe('first_of_kind');
    /* One look through the vectors answers both (review, 2026-12-28). */
    let scans = 0;
    const counted = new Proxy(t.db as object, { get: (db, name) => { const held = Reflect.get(db, name) as unknown;
      return name === 'select' ? (fields?: object) => { if (fields && 'inputHash' in fields) scans += 1; return (held as (f?: object) => unknown).call(db, fields); } : typeof held === 'function' ? held.bind(db) : held; } });
    expect((await readSaveMoment(counted as never, p.profileId, sitting, null)).outcome).toBeNull();
    expect(scans, 'the vectors were read twice for one answer').toBe(1);
    /* Somebody else's near save makes nobody's save less new. */
    const other = await person();
    expect((await other.moment(await other.save(POTTER, '2027-01-26T12:11:00Z', 3))).outcome).toBe('first_of_kind');
    const later = await p.save('도예가 이야기 하나 더', '2027-01-28T12:00:00Z', 3);
    expect([first, sitting], 'two days on, either is an earlier save').toContain((await p.moment(later)).link?.save.id);
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id IN (${first},${sitting})`;
    expect(await p.moment(later), 'the candidates left memory meanwhile').toEqual({ phase: 'none', outcome: 'first_of_kind', link: null });
  });

  /* 2026-12-28: the page of what a line came from showed the pasted address as their words. */
  it('shows a save that is only a link by its title, and words written beside a link without its address', async () => {
    const p = await person(), address = 'https://example.test/a/long/path';
    const linkOf = (id: string) => t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,title,hostname) VALUES (${p.profileId},${id},'link',${address},'가마를 지키는 밤','example.test')`;
    const only = await p.save(address, '2027-01-20T12:00:00Z', 3); await linkOf(only);
    const now = await p.save(POTTER, '2027-01-26T12:00:00Z', 3); await readAgain();
    expect((await p.moment(now)).link?.save).toMatchObject({ id: only, words: '가마를 지키는 밤', wordsAre: 'read', kind: 'link' });
    const beside = await p.save(`${address} 다시 읽기`, '2027-01-21T12:00:00Z', 5); await linkOf(beside); await readAgain();
    expect((await p.moment(await p.save('밤에 읽는 사람', '2027-01-27T12:00:00Z', 5))).link?.save).toMatchObject({ id: beside, words: '다시 읽기', wordsAre: 'own', kind: 'note' });
  });

  it('promises nothing about a save that says nothing', async () => {
    const p = await person();
    for (const words of ['ㅋㅋㅋ', '음', '?!'])
      expect(await p.moment(await p.save(words, '2027-01-26T12:00:00Z', 3)), words).toEqual({ phase: 'none' });
  });

  /* NEW RULING (2026-12-28, the January rehearsal): one bare word used to be
     enough for the promise. It is not: "Nothing like this yet" fits any word.
     A word may still meet an earlier save, which is particular to it. */
  it('one bare word is only saved, unless an earlier save is really near it', async () => {
    const p = await person();
    for (const words of ['바다', '커피!', 'coffee', '🌊 바다'])
      expect(await p.moment(await p.save(words, '2027-01-26T12:00:00Z', 3)), words).toEqual({ phase: 'none' });
    /* written without spaces, as people do: still a thought */
    expect((await p.moment(await p.save('오늘은바람이달다', '2027-01-26T12:00:00Z', 4))).outcome).toBe('first_of_kind');
    const later = await p.save('바다', '2027-01-29T12:00:00Z', 4);
    expect((await p.moment(later)).link?.save.words).toBe('오늘은바람이달다');
  });

  it('an emoji, a letter or a picture nothing was read from is only saved: no lights, no promise, and nothing "came to mind"', async () => {
    const p = await person();
    await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const picture = async (reading: string | null) => {
      const id = await p.save('', '2027-01-26T12:00:00Z');
      await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, content_type, enrichment_status, enrichment_text)
        VALUES (${p.profileId}, ${id}, 'image', 'https://files.example/p.jpg', 'image/jpeg', ${reading === null ? 'unavailable' : 'ready'}, ${reading})`;
      await ensureInspirationEmbedding({ db: t.db as never, profileId: p.profileId, inspirationId: id, client: { model: EMBEDDING_2_SPACE.id, embed: async () => axis(0) } });
      await readAgain();
      return id;
    };
    for (const id of [await p.save('🌊', '2027-01-26T12:00:00Z', 0), await p.save('ㅇ', '2027-01-26T12:00:00Z', 0), await picture(null), await picture('Words: none')]) {
      expect(await loadSaveReactionInput(t.db as never, p.profileId, id), 'no model is asked about it').toBeNull();
      expect(await p.moment(id)).toEqual({ phase: 'none' });
      await waiting(p, id);
      expect(await p.moment(id)).toEqual({ phase: 'pending' });
    }
    expect((await p.moment(await picture('Words: none\nImage: A loaf on a windowsill.'))).link?.save.words, 'a picture that was read is something').toBe(BAKER);
  });

  it('one syllable that is a word is asked about; a letter is not', async () => {
    const p = await person();
    expect(await loadSaveReactionInput(t.db as never, p.profileId, await p.save('꿈', '2027-01-26T12:00:00Z', 0))).not.toBeNull();
    for (const letter of ['k', 'ㅇ', 'ㅋㅋ']) expect(await loadSaveReactionInput(t.db as never, p.profileId, await p.save(letter, '2027-01-26T12:00:00Z', 0)), letter).toBeNull();
  });

  it('says nothing at all when the save itself was never read by meaning', async () => {
    const p = await person();
    await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    expect(await p.moment(await p.save(POTTER, '2027-01-26T12:00:00Z'))).toEqual({ phase: 'none' });
  });

  it('counts each ending as it is shown, and the press on the earlier save, with no id', async () => {
    const p = await person();
    const baker = await p.save(BAKER, '2026-12-01T12:00:00Z', 0);
    const only = await p.save(POTTER, '2027-01-26T12:00:00Z', 0), first = await p.save('전혀 다른 얘기', '2027-01-27T12:00:00Z', 5);
    const wrote = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      expect(await p.post(only, 'said')).toEqual({ said: false });
      expect(await p.post(only, 'opened')).toEqual({ opened: true });
      expect(await p.post(first, 'said')).toEqual({ said: false });
      expect(await p.post(first, 'opened')).toEqual({ opened: false });
      const lines = wrote.mock.calls.map((call) => String(call[0])).filter((text) => text.includes('"save_moment"'));
      expect(lines.map((text) => { const { act, outcome } = JSON.parse(text) as { act: string; outcome: string }; return `${act} ${outcome}`; }))
        .toEqual(['shown link_only', 'opened link_only', 'shown first_of_kind']);
      for (const id of [baker, only, first, p.profileId]) expect(lines.join('')).not.toContain(id);
    } finally { wrote.mockRestore(); }
  });
});

/* 2026-12-30: with the reader down, a line of loss in words no list knows was joined to another inspiration, and named on its page. */
describe('one save goes with another only once a reader has said no', () => {
  const judge = (id: string, as: boolean | null) => as === null ? t.sql`UPDATE inspirations SET tender=NULL, tender_revision=NULL WHERE id=${id}`
    : t.sql`UPDATE inspirations SET tender=${as}, tender_revision=(SELECT personal_revision FROM inspiration_revisions WHERE inspiration_id=${id}) WHERE id=${id}`;
  const pair = async () => { const p = await person(); const earlier = await p.save('할머니 방 시계 이야기', '2026-09-15T03:00:00Z', 0); const now = await p.save('시계가 멈춰 있었다', '2027-01-26T12:00:00Z', 0); return { p, earlier, now }; };

  it('names none while the new one, or an earlier one alone, is not judged', async () => {
    const { p, earlier, now } = await pair();
    await enqueueSaveReaction(p.profileId, now, t.db as never);
    expect((await p.moment(now)).link?.save.id).toBe(earlier);
    for (const id of [now, earlier]) {
      await judge(id, null);
      const looking = await p.moment(now);
      expect(looking).toMatchObject({ phase: 'pending', comparing: true }); expect(looking.link).toBeUndefined();
      await judge(id, false);
    }
  });

  it('in a line a writer wrote, an earlier one nobody has judged may be named, and one judged to be left alone may not', async () => {
    const { p, earlier, now } = await pair(), why = '할머니 방 시계와 멈춰 있던 시계, 같은 시계네요';
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},${why},${[earlier]})`;
    await judge(earlier, null); expect((await p.moment(now)).link?.why).toBe(why);
    await judge(earlier, true); expect((await p.moment(now)).link ?? null).toBeNull();
    await judge(earlier, false); await judge(now, null); expect((await p.moment(now)).link ?? null).toBeNull();
  });

  it('two from before anybody was asked keep their line and its light; one made since does not, as a thought either', async () => {
    const p = await person(), old = await p.save('할머니 방 시계 이야기', '2026-09-15T03:00:00Z', 0), then = await p.save('시계가 멈춰 있었다', '2026-10-20T12:00:00Z', 0), why = '할머니 방 시계와 멈춰 있던 시계, 같은 시계네요';
    const line = (id: string, to: string) => t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${id},${why},${[to]})`;
    await line(then, old); await judge(old, null); await judge(then, null);
    const kept = await p.moment(then);
    expect(kept.link).toMatchObject({ why, save: { id: old, litFrom: 'line' } }); expect(texts(kept.own!.words, kept.link!.save.ownLit)).toContain('시계');
    await judge(old, true); expect(await p.moment(then)).not.toHaveProperty('thought'); expect((await p.moment(then)).link ?? null).toBeNull(); await judge(old, null);
    const now = await p.save('멈춰 있던 시계를 오늘 고쳤다', '2027-01-26T12:00:00Z', 0); await line(now, old);
    expect((await p.moment(now)).link?.why).toBe(why);
    await judge(now, null);
    const said = await p.moment(now);
    expect(said.link ?? null).toBeNull(); expect(JSON.stringify(said), 'the pair was hidden and its sentence said').not.toContain(why);
    /* Nor where the earlier one is the one made since. */
    const later = await p.save('할머니 방 시계 소리', '2027-01-28T12:00:00Z', 0); await line(later, now);
    expect(JSON.stringify(await p.moment(later))).not.toContain(why);
  });

  it('of one judged to be left alone it says that it is saved and nothing else, and it is near nothing', async () => {
    const { p, earlier, now } = await pair();
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p.profileId},${now},'시계 이야기네요',${[earlier]})`;
    expect((await p.close(now)).saves!.map((row) => row.id)).toEqual([earlier]);
    await judge(now, true);
    expect(await p.moment(now)).toEqual({ phase: 'none', still: true });
    expect(await p.close(now)).toEqual({ status: 200, saves: [] });
    await judge(now, false); await judge(earlier, true);
    expect((await p.close(now)).saves, 'on the page of another, cited or near').toEqual([]);
  });

  it('waits for the reader that still has it when no line came', async () => {
    const { p, now } = await pair(); await judge(now, null);
    await t.sql`INSERT INTO background_jobs(profile_id,type,idempotency_key,payload,status) VALUES (${p.profileId},'derive_signals',${`derive_signals:${now}`},'{}'::jsonb,'pending')`;
    expect(await p.moment(now)).toEqual({ phase: 'pending', saved: true });
    await t.sql`UPDATE background_jobs SET run_after=now() + interval '1 hour' WHERE profile_id=${p.profileId}`;
    expect((await p.moment(now)).phase, 'one that comes much later is not waited for').toBe('none');
    await t.sql`UPDATE background_jobs SET status='succeeded' WHERE profile_id=${p.profileId}`;
    expect((await p.moment(now)).link ?? null).toBeNull();
  });
});
