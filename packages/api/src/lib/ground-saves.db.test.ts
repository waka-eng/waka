/** THE SAVES A TOP-OF-MIND ENTRY RESTS ON (founder, 2026-12-26: "this current
 * top of mind feels so complex and not wow"; the lead is one sentence over
 * the person's own saves).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real rows in a disposable
 * local database (saves, signals, evidence, a live reading), read through
 * the same `getLiveTopOfMind` the route serves. Where the reading itself
 * already withholds the whole entry (a cited signal with a save taken out of
 * memory, or with support that changed), the loader is called directly so
 * its own scoping is what is tested. The pure choice is also called with
 * plain values.
 *
 * WHAT IS LIT IN THEM (lead, 2026-12-27; `shared-words.ts`): each save may
 * carry `lit`, spans of its `preview`: its own quoted words when they stand
 * verbatim there, and the words it shares with another save under the entry. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { getLiveTopOfMind, updateLiveEntry } from '../routes/top-of-mind.js';
import { chooseGroundSaves, GROUND_SAVES_MAX, loadGroundSaves } from './ground-saves.js';

let t: TestDatabase;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });

const HOUR = 3_600_000;
const now = new Date('2026-12-26T12:00:00Z');
const ago = (hours: number) => new Date(now.getTime() - hours * HOUR).toISOString();

type Save = { text: string; hoursAgo: number; quote?: string };
/** One person, one live reading with one entry citing each signal in order. */
async function person(label: string, signalSaves: Save[][]) {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`ground-${label}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human',${label}) RETURNING id`;
  const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${profile.id},1,'live','initial') RETURNING id`;
  const [entry] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order)
    VALUES (${reading.id},'tension','You want the city and the quiet at once.',0) RETURNING id`;
  const ids: string[][] = [], signalIds: string[] = [];
  for (const [index, saves] of signalSaves.entries()) {
    const [signal] = await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profile.id},${`Signal ${index} of ${label}`}) RETURNING id`;
    signalIds.push(signal.id as string);
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${entry.id},${signal.id},${profile.id})`;
    const made: string[] = [];
    for (const save of saves) {
      const [row] = await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profile.id},${save.text},${ago(save.hoursAgo)}) RETURNING id`;
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id,quote,quote_source)
        VALUES (${profile.id},${profile.id},${signal.id},${row.id},${save.quote ?? null},${save.quote ? 'own' : null})`;
      made.push(row.id as string);
    }
    ids.push(made);
  }
  return { profileId: profile.id as string, entryId: entry.id as string, ids, signalIds };
}
const grounds = async (profileId: string) =>
  (await getLiveTopOfMind(t.db as never, { profileId }))?.entries[0]?.groundSaves ?? null;
/** The loader alone, for the entry as it cites its signals. */
const direct = async (p: { profileId: string; entryId: string; signalIds: string[]; storedSaveIds?: string[] }) =>
  (await loadGroundSaves(t.db as never, p.profileId, [{ id: p.entryId, signalIds: p.signalIds, storedSaveIds: p.storedSaveIds }])).get(p.entryId);

describe('the saves a top-of-mind entry rests on', () => {
  it('takes a save from each cited signal before a second from one, quoted first', async () => {
    const p = await person('collide', [
      [{ text: 'The city never stops and I love it.', hoursAgo: 2 }, { text: 'Crowds give me energy, honestly.', hoursAgo: 30, quote: 'Crowds give me energy' },
        { text: 'Another city thought.', hoursAgo: 60 }],
      [{ text: 'A cabin with no signal sounds perfect.', hoursAgo: 50, quote: 'no signal sounds perfect' }],
    ]);
    const saves = await grounds(p.profileId);
    /* each signal's best first (the quoted one), then the first signal's next */
    expect(saves?.map((save) => save.inspirationId)).toEqual([p.ids[0][1], p.ids[1][0], p.ids[0][0]]);
    expect(saves?.[0]).toEqual({ inspirationId: p.ids[0][1], preview: 'Crowds give me energy, honestly.', quote: 'Crowds give me energy',
      attachments: [], savedAt: ago(30), lit: [{ start: 0, end: 21, text: 'Crowds give me energy' }], litFrom: 'quote' });
    expect(saves?.[2].quote).toBeNull();
    expect(saves).toHaveLength(GROUND_SAVES_MAX);
    /* stable: the same rows give the same order */
    expect((await grounds(p.profileId))?.map((save) => save.inspirationId)).toEqual(saves?.map((save) => save.inspirationId));
  });

  it("never carries another profile's save, even when its evidence points at this signal", async () => {
    const mine = await person('mine', [[{ text: 'Mine, one.', hoursAgo: 5 }], [{ text: 'Mine, two.', hoursAgo: 50 }]]);
    const theirs = await person('theirs', [[{ text: 'Theirs, private.', hoursAgo: 9 }], [{ text: 'Theirs, also private.', hoursAgo: 70 }]]);
    expect((await grounds(mine.profileId))?.map((save) => save.inspirationId)).toEqual([mine.ids[0][0], mine.ids[1][0]]);
    /* a stray row: their save, filed as evidence under MY signal */
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id)
      VALUES (${mine.profileId},${theirs.profileId},${mine.signalIds[0]},${theirs.ids[0][0]})`;
    expect((await direct(mine))?.map((save) => save.inspirationId)).toEqual([mine.ids[0][0], mine.ids[1][0]]);
    /* asking for THEIR signals as me gives nothing at all */
    expect(await direct({ ...mine, signalIds: theirs.signalIds })).toEqual([]);
    expect(JSON.stringify(await getLiveTopOfMind(t.db as never, { profileId: mine.profileId }))).not.toContain('Theirs');
    expect((await grounds(theirs.profileId))?.map((save) => save.preview)).toEqual(['Theirs, private.', 'Theirs, also private.']);
  });

  it('lights each save\'s own quoted words where they stand in its preview, and the words two of them share', async () => {
    const p = await person('lit', [
      [{ text: '새벽 두 시에 답장하던 창업자들을 나는 제일 믿었다', hoursAgo: 2_400, quote: '새벽 두 시에 답장하던 창업자들' }],
      [{ text: '밤새 고친 사람의 말은\n다르게 들린다', hoursAgo: 3, quote: '고친 사람의 말은 다르게' }],
    ]);
    const saves = (await grounds(p.profileId))!;
    expect(saves.map((save) => [save.preview, save.lit, save.litFrom])).toEqual([
      ['새벽 두 시에 답장하던 창업자들을 나는 제일 믿었다', [{ start: 0, end: 17, text: '새벽 두 시에 답장하던 창업자들' }], 'quote'],
      ['밤새 고친 사람의 말은 다르게 들린다', [{ start: 3, end: 16, text: '고친 사람의 말은 다르게' }], 'quote'],
    ]);
    for (const save of saves) for (const one of save.lit!) expect(save.preview.slice(one.start, one.end)).toBe(one.text);

    /* A quote that is not in the preview word for word (it came from an
       answer, or the save was edited since) lights nothing; a quote lifted
       from a link's page is not the person's words and is never used. */
    await t.sql`UPDATE signal_evidence SET quote='새벽 두 시의 창업자들' WHERE inspiration_id=${p.ids[0][0]}`;
    await t.sql`UPDATE signal_evidence SET quote_source='enrichment' WHERE inspiration_id=${p.ids[1][0]}`;
    const after = (await grounds(p.profileId))!;
    expect(after.map((save) => 'lit' in save || 'litFrom' in save)).toEqual([false, false]);

    /* No quotes at all: the content word both saves hold, in both. */
    const shared = await person('lit-shared', [
      [{ text: '도서관 구석 자리가 제일 좋다', hoursAgo: 900 }],
      [{ text: '비 오는 날의 도서관', hoursAgo: 4 }],
    ]);
    expect((await grounds(shared.profileId))!.map((save) => [save.lit, save.litFrom])).toEqual([
      [[{ start: 0, end: 3, text: '도서관' }], 'overlap'], [[{ start: 8, end: 11, text: '도서관' }], 'overlap']]);
  });

  it('never lights a word shared only with a save that is gone, hidden or another person\'s', async () => {
    const p = await person('lit-private', [
      [{ text: '도서관 구석 자리가 제일 좋다', hoursAgo: 900 }, { text: '혼자 걷는 밤 산책', hoursAgo: 400 }],
      [{ text: '비 오는 날의 도서관', hoursAgo: 4 }],
    ]);
    const other = await person('lit-other', [[{ text: '밤 산책은 혼자가 좋다', hoursAgo: 9 }], [{ text: '도서관 구석 이야기', hoursAgo: 70 }]]);
    /* their saves, filed as evidence under MY signals by mistake */
    for (const [at, id] of [other.ids[0][0], other.ids[1][0]].entries()) await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id)
      VALUES (${p.profileId},${other.profileId},${p.signalIds[at]},${id})`;
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${p.ids[1][0]}`;
    const left = (await direct(p))!;
    /* The library save's only partner left memory: what remains shares no word. */
    expect(left.map((save) => save.preview)).toEqual(['혼자 걷는 밤 산책', '도서관 구석 자리가 제일 좋다']);
    expect(left.map((save) => save.lit ?? null)).toEqual([null, null]);
    expect(JSON.stringify(left)).not.toMatch(/비 오는|이야기|혼자가/u);
  });

  /* 2026-12-28: a pasted address stood there as the person's words. */
  it('says a save that is only a link by its title, and never quotes the address', async () => {
    const at = 'https://example.test/a/b', p = await person('link', [[{ text: at, hoursAgo: 3, quote: at }], [{ text: 'A cabin with no signal.', hoursAgo: 50 }]]);
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,title,hostname) VALUES (${p.profileId},${p.ids[0][0]},'link',${at},'A page about cabins','example.test')`;
    await t.sql`UPDATE signal_evidence e SET material_revision=r.personal_revision FROM inspiration_revisions r
      WHERE e.inspiration_id=${p.ids[0][0]} AND r.inspiration_id=e.inspiration_id AND r.profile_id=e.owner_profile_id`;
    const [link] = (await direct(p))!.filter((save) => save.inspirationId === p.ids[0][0]);
    expect([link!.preview, link!.quote]).toEqual(['A page about cabins', null]);
  });

  it('says their words, and the quote lit in them, without the address pasted beside them', async () => {
    const said = '종이 넘기는 소리가 제일 좋았다', at = `${said}\nhttps://example.test/a/b`;
    const p = await person('beside', [[{ text: at, hoursAgo: 3, quote: at }], [{ text: 'A cabin with no signal.', hoursAgo: 50 }]]);
    const [save] = (await direct(p))!.filter((one) => one.inspirationId === p.ids[0][0]);
    expect(save).toMatchObject({ preview: said, quote: said, lit: [{ start: 0, end: said.length }], litFrom: 'quote' });
    expect((await t.sql`SELECT text FROM inspirations WHERE id=${p.ids[0][0]}`)[0]!.text, 'what is kept is as they wrote it').toBe(at);
  });

  it('keeps them under the line when it is put in their own words, and still drops one that is deleted', async () => {
    const p = await person('reworded', [[{ text: 'Reworded, one.', hoursAgo: 5 }, { text: 'Reworded, three.', hoursAgo: 90 }], [{ text: 'Reworded, two.', hoursAgo: 50 }]]);
    const before = await grounds(p.profileId);
    expect(before).toHaveLength(3);
    const saved = await updateLiveEntry(t.db as never, { profileId: p.profileId, entryId: p.entryId, patch: { body: 'City by day, quiet by night.', lockedAt: new Date() } });
    expect(saved?.groundSaves, 'what it came from went with its old words').toEqual(before);
    expect(await grounds(p.profileId)).toEqual(before);
    await t.sql`DELETE FROM inspirations WHERE id = ${p.ids[0]![1]!}`;
    expect((await grounds(p.profileId))?.map(save => save.inspirationId)).toEqual([p.ids[0]![0], p.ids[1]![0]]);
  });

  it('drops a deleted save', async () => {
    const p = await person('gone', [
      [{ text: 'Deleted later.', hoursAgo: 2, quote: 'Deleted later' }, { text: 'Stays, one.', hoursAgo: 20 }],
      [{ text: 'Stays, two.', hoursAgo: 80 }],
    ]);
    expect((await grounds(p.profileId))?.map((save) => save.preview)).toEqual(['Deleted later.', 'Stays, two.', 'Stays, one.']);
    await t.sql`DELETE FROM inspirations WHERE id=${p.ids[0][0]}`;
    expect((await grounds(p.profileId))?.map((save) => save.preview)).toEqual(['Stays, one.', 'Stays, two.']);
  });

  it('drops a save taken out of memory', async () => {
    const p = await person('hidden', [
      [{ text: 'Hidden later.', hoursAgo: 2, quote: 'Hidden later' }, { text: 'Stays, one.', hoursAgo: 20 }],
      [{ text: 'Stays, two.', hoursAgo: 80 }],
    ]);
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${p.ids[0][0]}`;
    expect((await direct(p))?.map((save) => save.preview)).toEqual(['Stays, one.', 'Stays, two.']);
    expect(JSON.stringify(await getLiveTopOfMind(t.db as never, { profileId: p.profileId }))).not.toContain('Hidden later');
  });

  it('gives none when fewer than two stand, so the sentence is shown alone', async () => {
    const one = await person('one', [[{ text: 'The only save.', hoursAgo: 3 }]]);
    expect(await grounds(one.profileId)).toEqual([]);
    /* two saves of one sitting are one moment */
    const sitting = await person('sitting', [[{ text: 'At dinner, first.', hoursAgo: 3 }], [{ text: 'At dinner, second.', hoursAgo: 3.25 }]]);
    expect(await grounds(sitting.profileId)).toEqual([]);
  });

  it('carries a picture save as the saves list does', async () => {
    const p = await person('picture', [[{ text: '', hoursAgo: 4 }], [{ text: 'Words beside it.', hoursAgo: 40 }]]);
    const [photo] = await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,name) VALUES (${p.profileId},${p.ids[0][0]},'image','https://example.test/a.jpg','a.jpg') RETURNING id`;
    /* adding a picture moves the save's material on; the evidence is read
       again for it, as the support pass does */
    await t.sql`UPDATE signal_evidence e SET material_revision=r.personal_revision FROM inspiration_revisions r
      WHERE e.inspiration_id=${p.ids[0][0]} AND r.inspiration_id=e.inspiration_id AND r.profile_id=e.owner_profile_id`;
    const saves = await direct(p);
    expect(saves?.find((save) => save.inspirationId === p.ids[0][0])).toMatchObject({ preview: '', quote: null, attachments: [{ id: photo.id, type: 'image', label: 'a.jpg' }] });
  });
});

describe('the pair an entry was written from, when it is stored', () => {
  const store = (entryId: string, ids: string[]) => t.sql`UPDATE top_of_mind_entries SET ground_save_ids=${JSON.stringify(ids)}::jsonb WHERE id=${entryId}`;
  const three = () => person(`stored-${Math.random().toString(36).slice(2, 8)}`, [
    [{ text: 'Newest, quoted.', hoursAgo: 2, quote: 'Newest, quoted' }, { text: 'Written from, one.', hoursAgo: 300 }],
    [{ text: 'Second signal, newest.', hoursAgo: 50, quote: 'Second signal' }, { text: 'Written from, two.', hoursAgo: 900 }],
  ]);

  it('serves exactly the stored pair, in the stored order, over what the serve-time choice would pick', async () => {
    const p = await three();
    expect((await grounds(p.profileId))?.map((save) => save.preview)).toEqual(['Newest, quoted.', 'Second signal, newest.', 'Written from, one.']);
    await store(p.entryId, [p.ids[1][1], p.ids[0][1]]);
    expect((await grounds(p.profileId))?.map((save) => save.preview)).toEqual(['Written from, two.', 'Written from, one.']);
  });

  it("never serves another profile's save whose id was stored by mistake", async () => {
    const p = await three();
    const other = await person('stored-other', [[{ text: 'Someone else, private.', hoursAgo: 9 }], [{ text: 'Someone else, too.', hoursAgo: 70 }]]);
    await store(p.entryId, [other.ids[0][0], p.ids[0][1], p.ids[1][1]]);
    expect((await grounds(p.profileId))?.map((save) => save.preview)).toEqual(['Written from, one.', 'Written from, two.']);
    /* even filed as evidence under MY signal, their save is not mine */
    await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id)
      VALUES (${p.profileId},${other.profileId},${p.signalIds[0]},${other.ids[0][0]})`;
    expect(JSON.stringify(await getLiveTopOfMind(t.db as never, { profileId: p.profileId }))).not.toContain('Someone else');
    /* and with only their ids stored, the entry falls back to its own saves */
    const saves = await direct({ ...p, storedSaveIds: [other.ids[0][0], other.ids[1][0]] });
    expect(saves?.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(saves)).not.toContain('Someone else');
  });

  it('drops a stored save that was deleted, and falls back to the serve-time choice when fewer than two are left', async () => {
    const p = await three();
    await store(p.entryId, [p.ids[0][1], p.ids[1][1]]);
    await t.sql`DELETE FROM inspirations WHERE id=${p.ids[1][1]}`;
    const saves = await grounds(p.profileId);
    expect(saves?.map((save) => save.preview)).toEqual(['Newest, quoted.', 'Second signal, newest.', 'Written from, one.']);
    expect(JSON.stringify(saves)).not.toContain('Written from, two.');
  });

  it('drops a stored save taken out of memory, and one that no longer stands under a cited signal', async () => {
    const p = await three();
    await store(p.entryId, [p.ids[0][1], p.ids[1][1], p.ids[0][0]]);
    await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${p.ids[0][0]}`;
    expect((await direct({ ...p, storedSaveIds: [p.ids[0][1], p.ids[1][1], p.ids[0][0]] }))?.map((save) => save.preview)).toEqual(['Written from, one.', 'Written from, two.']);
    /* evidence withdrawn: the save is still theirs, but the line no longer rests on it */
    await t.sql`DELETE FROM signal_evidence WHERE inspiration_id=${p.ids[1][1]}`;
    expect(JSON.stringify(await direct({ ...p, storedSaveIds: [p.ids[0][1], p.ids[1][1]] }))).not.toContain('Written from, two.');
  });

  it('gives none when the stored pair is gone and fewer than two saves stand at all', async () => {
    const p = await person('stored-last', [[{ text: 'Stored, stays.', hoursAgo: 3 }], [{ text: 'Stored, goes.', hoursAgo: 90 }]]);
    await store(p.entryId, [p.ids[0][0], p.ids[1][0]]);
    expect((await grounds(p.profileId))?.map((save) => save.preview)).toEqual(['Stored, stays.', 'Stored, goes.']);
    await t.sql`DELETE FROM inspirations WHERE id=${p.ids[1][0]}`;
    expect(await direct({ ...p, storedSaveIds: [p.ids[0][0], p.ids[1][0]] })).toEqual([]);
  });

  it('ignores a stored value that is not a list of ids', async () => {
    const p = await three();
    await t.sql`UPDATE top_of_mind_entries SET ground_save_ids='{"not":"a list"}'::jsonb WHERE id=${p.entryId}`;
    expect((await grounds(p.profileId))?.length).toBe(GROUND_SAVES_MAX);
  });
});

describe('the choice itself', () => {
  const at = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();
  const save = (inspirationId: string, minutes: number, quote: string | null = null) => ({ inspirationId, preview: inspirationId, quote, createdAt: at(minutes) });
  it('never holds two saves made within the same half hour, nor one save twice', () => {
    const chosen = chooseGroundSaves(['s1', 's2'], new Map([
      ['s1', [save('a', 0), save('b', 10), save('c', 200)]],
      ['s2', [save('a', 0), save('d', 29), save('e', 100)]],
    ]));
    expect(chosen.map((item) => item.inspirationId)).toEqual(['a', 'e', 'c']);
  });
  it('prefers different signals over a better save from the same one', () => {
    const chosen = chooseGroundSaves(['s1', 's2', 's3'], new Map([
      ['s1', [save('a', 0, 'q'), save('b', 100, 'q'), save('c', 200, 'q')]],
      ['s2', [save('d', 300)]],
      ['s3', [save('e', 400)]],
    ]));
    expect(chosen.map((item) => item.inspirationId)).toEqual(['a', 'd', 'e']);
  });
  it('reaches for the save farthest in time from those already chosen', () => {
    const chosen = chooseGroundSaves(['s1', 's2'], new Map([
      ['s1', [save('a', 0)]],
      ['s2', [save('near', 60), save('far', 60 * 24 * 90), save('mid', 60 * 24 * 7)]],
    ]));
    expect(chosen.map((item) => item.inspirationId)).toEqual(['a', 'far', 'mid']);
  });
  it('gives none for a single ground or no cited signal', () => {
    expect(chooseGroundSaves(['s1'], new Map([['s1', [save('a', 0)]]]))).toEqual([]);
    expect(chooseGroundSaves([], new Map())).toEqual([]);
  });
});
