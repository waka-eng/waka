/** WHAT THIS MOCKS, AND WHY (gate G6): `indexedDB` uses `fake-indexeddb` as the browser
 * storage engine in Node; `lib/platform` selects the web/native storage format.
 * The shipped ownership/CAS/settlement operations and
 * real Blob structured clones run; actual browser storage is also a release check. */
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { InspirationDraftConflict, loadInspirationDraft, newInspirationDraft, settleInspirationMediaDraft, writeInspirationDraft } from '../src/lib/inspiration-draft-store';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
const platform = vi.hoisted(() => ({ isMobileBuild: false }));
vi.mock('../src/lib/platform', () => platform);
describe.each([false, true])('draft storage (native: %s)', native => {
beforeEach(() => { platform.isMobileBuild = native; vi.stubGlobal('indexedDB', new IDBFactory()); });
afterEach(() => vi.unstubAllGlobals());
it('recovers an unfinished link even before it has been added to the note',async()=>{
  const draft={...newInspirationDraft(),revision:1,linkText:'https://example.test/unfinished'};
  await writeInspirationDraft(scope,draft,0);
  expect(await loadInspirationDraft(scope)).toMatchObject({id:draft.id,text:'',linkText:draft.linkText});
  expect(await loadInspirationDraft({accountId:'another',profileId:'another'})).toBeNull();
  await writeInspirationDraft(scope,{...draft,revision:2,linkText:'https://example.test/newer'},1);
  expect(await settleInspirationMediaDraft(scope,draft.id,1,'older-save')).toBe(false);
  expect((await loadInspirationDraft(scope))?.linkText).toBe('https://example.test/newer');
});
/* ═══ WHERE THE PICTURES SIT IS NOT IN THE WORDS (code review, 2026-11-30) ═══ */
it('keeps where the media sit beside the words, and lifts a first-version draft\'s marks out of them', async () => {
  const photo = '11111111-1111-4111-8111-111111111111';
  const media = [{ id: photo, type: 'image' as const, name: 'Photo.png', blob: new Blob(['p'], { type: 'image/png' }) }];
  const placed = { ...newInspirationDraft('Title\nwords'), revision: 1, media, placements: [{ afterChar: 5, ids: [photo] }] };
  await writeInspirationDraft(scope, placed, 0);
  expect(await loadInspirationDraft(scope, placed.id)).toMatchObject({ text: 'Title\nwords', placements: [{ afterChar: 5, ids: [photo] }] });
  /* A row from before the writing page's one-time reading: not settled. */
  const marked = { ...newInspirationDraft(`Title\n\uFFFC${photo}\nwords`), revision: 1, media, pageSettled: false };
  await writeInspirationDraft(scope, marked, 0);
  expect(await loadInspirationDraft(scope, marked.id)).toMatchObject({ text: 'Title\nwords', placements: [{ afterChar: 5, ids: [photo] }] });
  /* ...and written back where it is stored, once, at the same revision. */
  const raw = await new Promise<{ text: string; revision: number; placements?: unknown }>((resolve, reject) => {
    const open = indexedDB.open('waka-inspiration-drafts');
    open.onsuccess = () => {
      const all = open.result.transaction('drafts').objectStore('drafts').getAll();
      all.onsuccess = () => { open.result.close(); resolve((all.result as { id: string; text: string; revision: number; placements?: unknown }[]).find(row => row.id === marked.id)!); };
      all.onerror = () => reject(all.error);
    };
  });
  expect(raw).toMatchObject({ text: 'Title\nwords', revision: 1, placements: [{ afterChar: 5, ids: [photo] }], pageSettled: true });
});
/* "Open as a page" once wrote a bare line break at the start of the words. */
it('drops one leading empty line an older page left, moving what sat after it up', async () => {
  const photo = '33333333-3333-4333-8333-333333333333';
  const media = [{ id: photo, type: 'image' as const, name: 'Photo.png', blob: new Blob(['p'], { type: 'image/png' }) }];
  const draft = { ...newInspirationDraft('\nA thought\nmore'), revision: 1, media, placements: [{ afterChar: 10, ids: [photo] }], pageSettled: false };
  await writeInspirationDraft(scope, draft, 0);
  expect(await loadInspirationDraft(scope, draft.id)).toMatchObject({ text: 'A thought\nmore', placements: [{ afterChar: 9, ids: [photo] }] });
  /* Once: a settled draft that begins with an empty line keeps it. */
  const settled = { ...newInspirationDraft('\nwritten so'), revision: 1 };
  await writeInspirationDraft(scope, settled, 0);
  expect((await loadInspirationDraft(scope, settled.id))?.text, 'a settled draft was read again').toBe('\nwritten so');
});
/* Media an older draft holds with no place leads, once, as a placement. */
it('makes the media of an unsettled draft with no place lead, written back once', async () => {
  const photo = '44444444-4444-4444-8444-444444444444';
  const media = [{ id: photo, type: 'image' as const, name: 'Photo.png', blob: new Blob(['p'], { type: 'image/png' }) }];
  const draft = { ...newInspirationDraft('words'), revision: 1, media, pageSettled: false };
  await writeInspirationDraft(scope, draft, 0);
  expect(await loadInspirationDraft(scope, draft.id)).toMatchObject({ placements: [{ afterChar: -1, ids: [photo] }], pageSettled: true, revision: 1 });
});
it('treats a draft whose media did not survive as empty, marks and placements included', async () => {
  const gone = '22222222-2222-4222-8222-222222222222';
  await writeInspirationDraft(scope, { ...newInspirationDraft(''), revision: 1, placements: [{ afterChar: -1, ids: [gone] }], pageSettled: false }, 0);
  expect(await loadInspirationDraft(scope), 'a draft of nothing but a place came back').toBeNull();
  await writeInspirationDraft(scope, { ...newInspirationDraft(`\uFFFC${gone}`), revision: 1, pageSettled: false }, 0);
  expect(await loadInspirationDraft(scope), 'a mark for a lost picture came back as words').toBeNull();
});
it('recovers actual draft bytes and text for their account/profile only', async () => {
  const draft = { ...newInspirationDraft('My unfinished thought'), revision: 1,
    media: [{ id: 'audio-1', type: 'audio' as const, name: 'Recording.webm', blob: new Blob(['original bytes'], { type: 'audio/webm' }) }] };
  await writeInspirationDraft(scope, draft, 0);
  const loaded = await loadInspirationDraft(scope);
  expect(loaded?.text).toBe(draft.text); expect(await loaded?.media[0]?.blob?.text()).toBe('original bytes');
  expect(await loadInspirationDraft({ ...scope, profileId: 'profile-b' })).toBeNull();
  expect(await loadInspirationDraft({ ...scope, accountId: 'other-account' }, draft.id)).toBeNull();
});
it('refuses a stale tab overwriting a newer revision, preserving the newer attachment', async () => {
  const initial = { ...newInspirationDraft('First thought'), revision: 1 };
  await writeInspirationDraft(scope, initial, 0);
  await writeInspirationDraft(scope, { ...initial, revision: 2, text: 'Newer thought', media: [{ id: 'link', type: 'link', name: 'Saved', url: 'https://example.test' }] }, 1);
  await expect(writeInspirationDraft(scope, { ...initial, revision: 2, text: 'Stale thought' }, 1)).rejects.toBeInstanceOf(InspirationDraftConflict);
  expect(await loadInspirationDraft(scope, initial.id)).toMatchObject({ text: 'Newer thought', media: [{ id: 'link' }] });
});
it('a completed older save cannot clear words or bytes added during its request', async () => {
  const initial = { ...newInspirationDraft('Before save'), revision: 1 };
  await writeInspirationDraft(scope, initial, 0);
  await writeInspirationDraft(scope, { ...initial, text: 'Written while saving', revision: 2 }, 1);
  expect(await settleInspirationMediaDraft(scope, initial.id, 1, 'inspiration-1')).toBe(false);
  expect((await loadInspirationDraft(scope, initial.id))?.text).toBe('Written while saving');
});
it('clears a confirmed draft once and prevents an old tab from reviving it', async () => {
  const initial = { ...newInspirationDraft('Saved'), revision: 1, media: [{ id: 'image', type: 'image' as const, name: 'Photo.png', blob: new Blob(['private bytes']) }] };
  await writeInspirationDraft(scope, initial, 0);
  expect(await settleInspirationMediaDraft(scope, initial.id, 1, 'saved-id')).toBe(true);
  expect(await loadInspirationDraft(scope, initial.id)).toBeNull();
  await expect(writeInspirationDraft(scope, { ...initial, revision: 2 }, 1)).rejects.toBeInstanceOf(InspirationDraftConflict);
  expect(await settleInspirationMediaDraft(scope, initial.id, 1, 'saved-id')).toBe(true);
});
it('settling one draft leaves a different draft untouched', async () => {
  const first = { ...newInspirationDraft('First'), revision: 1 }, second = { ...newInspirationDraft('Second'), revision: 1 };
  await writeInspirationDraft(scope, first, 0); await writeInspirationDraft(scope, second, 0);
  await settleInspirationMediaDraft(scope, first.id, 1, 'saved-id');
  expect((await loadInspirationDraft(scope, second.id))?.text).toBe('Second');
});
it('an empty later draft does not hide recoverable material in a new tab', async () => {
  const material = { ...newInspirationDraft('Still unfinished'), revision: 1, updatedAt: 100 };
  const empty = { ...newInspirationDraft(), revision: 1, updatedAt: 200 };
  await writeInspirationDraft(scope, material, 0); await writeInspirationDraft(scope, empty, 0);
  expect((await loadInspirationDraft(scope))?.id).toBe(material.id);
  expect((await loadInspirationDraft(scope, empty.id))?.id).toBe(empty.id);
});
it('recovers both the old clip and an unchosen replacement without leaking either to another owner', async () => {
  const old = { id: 'old', type: 'audio' as const, name: 'Old.webm', blob: new Blob(['old bytes']) };
  const candidate = { id: 'new', type: 'audio' as const, name: 'New.webm', blob: new Blob(['new bytes']) };
  const first = { ...newInspirationDraft(), revision: 1, media: [old] };
  await writeInspirationDraft(scope, first, 0);
  await writeInspirationDraft(scope, { ...first, revision: 2, recordingCandidate: candidate }, 1);
  expect(await settleInspirationMediaDraft(scope, first.id, 1, 'previous-save')).toBe(false);
  const restored = await loadInspirationDraft(scope, first.id);
  expect(await restored?.media[0]?.blob?.text()).toBe('old bytes');
  expect(await restored?.recordingCandidate?.blob?.text()).toBe('new bytes');
  expect(await loadInspirationDraft({ accountId: 'other', profileId: 'other' }, first.id)).toBeNull();
});
it('restores every byte of a large photo after the original file becomes unavailable', async () => {
  const bytes = new Uint8Array(4 * 1024 * 1024).fill(173);
  const file = new File([bytes], 'photo.jpg', { type: 'image/jpeg' });
  const draft = { ...newInspirationDraft('Photo draft'), revision: 1,
    media: [{ id: 'photo', type: 'image' as const, name: file.name, blob: file }] };
  await writeInspirationDraft(scope, draft, 0);
  vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('Original file released'));
  const restored = (await loadInspirationDraft(scope, draft.id))!.media[0];
  const hash = (value: Uint8Array) => createHash('sha256').update(value).digest('hex');
  expect(hash(new Uint8Array(await restored.blob!.arrayBuffer()))).toBe(hash(bytes));
  expect([restored.name, restored.blob!.type, restored.blob!.size]).toEqual(['photo.jpg', 'image/jpeg', bytes.length]);
  await writeInspirationDraft(scope, { ...draft, revision: 2, media: [restored] }, 1);
  expect(await settleInspirationMediaDraft(scope, draft.id, 2, 'saved-photo')).toBe(true);
  expect(await loadInspirationDraft(scope, draft.id)).toBeNull();
});
});
/* A PRIVATE TAB ON AN IPHONE (found in a real WebKit, 2026-12-29): its store
   refuses any row holding a Blob, so a photo could not be saved at all. */
it('keeps a photo in a store that refuses Blobs, and gives it back whole', async () => {
  vi.resetModules(); platform.isMobileBuild = false;
  vi.stubGlobal('indexedDB', new IDBFactory());
  const fresh = await import('../src/lib/inspiration-draft-store');
  const { IDBObjectStore } = await import('fake-indexeddb');
  const put = IDBObjectStore.prototype.put;
  let refused = 0;
  const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: { media?: { blob?: Blob }[] }) {
    if (value.media?.some(item => item.blob)) { refused += 1; throw new DOMException('Error preparing Blob/File data to be stored in object store', 'UnknownError'); }
    return put.call(this, value);
  } as never);
  try {
    const draft = { ...fresh.newInspirationDraft('with a photo'), revision: 1, media: [{ id: 'photo', type: 'image' as const, blob: new Blob(['light'], { type: 'image/jpeg' }) }] };
    await fresh.writeInspirationDraft(scope, draft, 0);
    await fresh.writeInspirationDraft(scope, { ...draft, revision: 2, text: 'and a word' }, 1);
    const back = await fresh.loadInspirationDraft(scope, draft.id);
    expect(back?.text).toBe('and a word');
    expect([back?.media[0]?.blob?.type, await back?.media[0]?.blob?.text()]).toEqual(['image/jpeg', 'light']);
    expect(refused, 'asked again after it had refused').toBe(1);
    await expect(fresh.writeInspirationDraft(scope, { ...draft, revision: 2 }, 1)).rejects.toBeInstanceOf(fresh.InspirationDraftConflict);
  } finally { spy.mockRestore(); vi.unstubAllGlobals(); }
});
