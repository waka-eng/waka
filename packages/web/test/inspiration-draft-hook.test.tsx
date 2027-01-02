// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `indexedDB` uses `fake-indexeddb`
 * for durable transactions in Node; `Blob` uses Node's cloneable bytes. The
 * shipped React hook, storage queue, CAS and settlement all run unchanged. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Blob } from 'node:buffer';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadDictationClips, putDictationClip, removeDictationClip } from '../src/lib/dictation-clip-store';
import { useInspirationDraft } from '../src/lib/use-inspiration-draft';
import { forkDraftAndClear } from '../src/lib/draft-problem';
import { loadInspirationDraft, settleInspirationMediaDraft, writeInspirationDraft } from '../src/lib/inspiration-draft-store';
import { profileStorageKey } from '../src/lib/profile-storage';
import { prunePlacements } from '../src/lib/compose-blocks';

const scope = { accountId: 'draft-owner', profileId: 'draft-profile' };
let hook: ReturnType<typeof useInspirationDraft>, root: Root, host: HTMLDivElement;
function Harness({profile = scope.profileId}: {profile?: string}) { hook = useInspirationDraft({...scope, profileId:profile}); return null; }
beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('Blob', Blob);
  localStorage.clear(); sessionStorage.clear();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<Harness />));
  await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it('serializes rapid text/media edits and settles only after durable storage', async () => {
  await act(async () => {
    hook.setText('First'); hook.setText('Second');
    hook.setMedia([{ id: 'audio', type: 'audio', name: 'Recording.webm', blob: new Blob(['audio bytes']) }]);
    await hook.flush();
  });
  const saved = { id: hook.draft.id, revision: hook.draft.revision };
  expect((await loadInspirationDraft(scope, saved.id))?.text).toBe('Second');
  expect(await (await loadInspirationDraft(scope, saved.id))?.media[0]?.blob?.text()).toBe('audio bytes');
  await act(async () => hook.settle(saved, 'inspiration'));
  expect(await loadInspirationDraft(scope, saved.id)).toBeNull();
  expect(hook.draft.text).toBe(''); expect(hook.draft.media).toEqual([]);
});
it('retains an unfinished link and atomically advances it into the authored note on Add',async()=>{
  await act(async()=>{hook.setLinkText('https://example.test/unfinished');await hook.flush();});
  expect((await loadInspirationDraft(scope,hook.draft.id))?.linkText).toBe('https://example.test/unfinished');
  await act(async()=>{hook.setText('A note\nhttps://example.test/unfinished');hook.setLinkText('');await hook.flush();});
  expect(await loadInspirationDraft(scope,hook.draft.id)).toMatchObject({text:'A note\nhttps://example.test/unfinished',linkText:''});
});

it('a late successful save leaves newer edits in the open draft', async () => {
  await act(async () => { hook.setText('Submitted'); await hook.flush(); });
  const saved = { id: hook.draft.id, revision: hook.draft.revision };
  await act(async () => { hook.setText('New thought'); await hook.settle(saved, 'inspiration'); });
  expect(hook.draft.text).toBe('New thought');
  expect((await loadInspirationDraft(scope, saved.id))?.text).toBe('New thought');
});

it('settles consumed file tickets without removing newer files, links or an unchosen recording', async () => {
  const submittedFile = { id: 'submitted', type: 'file' as const, uploaded: { key: 'objects/submitted.pdf', contentType: 'application/pdf', size: 3 } };
  const newFile = { id: 'new', type: 'file' as const, uploaded: { key: 'objects/new.pdf', contentType: 'application/pdf', size: 3 } };
  const candidate = { id: 'candidate', type: 'audio' as const, blob: new Blob(['new clip']) };
  await act(async () => { hook.setText('Submitted'); hook.setMedia([submittedFile]); await hook.flush(); });
  const saved = { id: hook.draft.id, revision: hook.draft.revision };
  await act(async () => {
    hook.setText('Newer words'); hook.setMedia([submittedFile, newFile, { id: 'link', type: 'link', url: 'https://example.test/new' }]);
    hook.setRecordingCandidate(candidate); await hook.flush();
    expect(await hook.settle(saved, 'saved-inspiration', undefined, ['objects/submitted.pdf'])).toBe(false);
  });
  expect(hook.draft).toMatchObject({ text: 'Newer words', media: [newFile, { id: 'link' }], recordingCandidate: { id: 'candidate' } });
  expect((await loadInspirationDraft(scope, saved.id))?.media.map(item => item.id)).toEqual(['new', 'link']);
});

it('offers a separate draft after a competing tab wins without overwriting it', async () => {
  await act(async () => { hook.setText('Shared start'); await hook.flush(); });
  const original = hook.draft;
  await writeInspirationDraft(scope, { ...original, revision: original.revision + 1, text: 'Other tab' }, original.revision);
  await act(async () => {
    hook.setText('My new words');
    await expect(hook.flush()).rejects.toThrow('another tab');
  });
  expect(hook.draft.text).toBe('My new words');
  /* a catalogue key, said by the surface in the reader's language — the
     store's own English never reaches the screen */
  expect(hook.error).toBe('worldDraftChangedElsewhere');
  await act(async () => hook.fork());
  expect(hook.draft.id).not.toBe(original.id); expect(hook.error).toBe('');
  expect((await loadInspirationDraft(scope, original.id))?.text).toBe('Other tab');
  expect((await loadInspirationDraft(scope, hook.draft.id))?.text).toBe('My new words');
});
it('keeps the old clip until an explicit replacement choice and never reuses its upload ticket', async () => {
  const old = { id: 'old', type: 'audio' as const, name: 'Old.webm', blob: new Blob(['old']), uploaded: { key: 'old-ticket', contentType: 'audio/webm', size: 3 } };
  const candidate = { id: 'new', type: 'audio' as const, name: 'New.webm', blob: new Blob(['new']) };
  await act(async () => { hook.setMedia([old]); hook.setRecordingCandidate(candidate); await hook.flush(); });
  expect(hook.draft.media[0]?.id).toBe('old');
  expect((await loadInspirationDraft(scope, hook.draft.id))?.recordingCandidate?.id).toBe('new');
  await act(async () => { hook.chooseRecording(false); await hook.flush(); });
  expect(hook.draft.media[0]?.id).toBe('old'); expect(hook.draft.recordingCandidate).toBeNull();
  await act(async () => { hook.setRecordingCandidate(candidate); hook.chooseRecording(true); await hook.flush(); });
  expect(hook.draft.media).toHaveLength(1); expect(hook.draft.media[0]?.id).toBe('new'); expect(hook.draft.media[0]?.uploaded).toBeUndefined();
  expect((await loadInspirationDraft(scope, hook.draft.id))?.recordingCandidate).toBeUndefined();
});

it('forks once when the separate-draft offer is pressed twice, and the conflict note goes with the fork', async () => {
  await act(async () => { hook.setText('Shared start'); await hook.flush(); });
  const original = hook.draft;
  await writeInspirationDraft(scope, { ...original, revision: original.revision + 1, text: 'Other tab' }, original.revision);
  await act(async () => { hook.setText('Mine'); await expect(hook.flush()).rejects.toThrow('another tab'); });

  let note = { key: 'worldDraftChangedElsewhere', conflict: true };
  const press = () => forkDraftAndClear({
    fork: hook.fork,
    clearConflict: () => { if (note.conflict) note = { key: '', conflict: false }; },
    sayProblem: key => { note = { key, conflict: key === 'worldDraftChangedElsewhere' }; },
  });
  const minted = vi.spyOn(crypto, 'randomUUID');
  await act(async () => { const first = press(); const second = press(); await Promise.all([first, second]); });

  expect(hook.draft.id).not.toBe(original.id);
  expect(minted, 'the second press forked the fork').toHaveBeenCalledTimes(1);
  minted.mockRestore();
  expect(note.conflict, 'the conflict outlived the fork, so the offer stayed up').toBe(false);
  expect(hook.error).toBe('');
  expect((await loadInspirationDraft(scope, hook.draft.id))?.text).toBe('Mine');
  expect((await loadInspirationDraft(scope, original.id))?.text).toBe('Other tab');
});

it('keeps a note that is not the conflict, and says a failed fork', async () => {
  let note = { key: 'worldComposerUploadFailed', conflict: false };
  const clearConflict = () => { if (note.conflict) note = { key: '', conflict: false }; };
  const sayProblem = (key: string) => { note = { key, conflict: key === 'worldDraftChangedElsewhere' }; };
  await forkDraftAndClear({ fork: async () => undefined, clearConflict, sayProblem });
  expect(note.key).toBe('worldComposerUploadFailed');
  await forkDraftAndClear({ fork: async () => { throw new Error('disk'); }, clearConflict, sayProblem });
  expect(note).toEqual({ key: 'worldDraftKeepFailed', conflict: false });
});

it('keeps text, files, and pending links separate when switching agent profiles', async () => {
  await act(async () => { hook.setText('Human draft'); await hook.flush(); });
  const switchTo = async (profile: string) => {
    await act(async () => root.render(<Harness profile={profile} />));
    await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
  };
  await switchTo('noah');
  expect(hook.draft.text).toBe(''); expect(hook.draft.media).toEqual([]);
  await act(async () => {
    hook.setText('Noah draft'); hook.setLinkText('https://example.test/noah');
    hook.setMedia([{id:'noah-file', type:'file', blob:new Blob(['Noah bytes'])}]); await hook.flush();
  });
  await switchTo('another');
  expect(hook.draft).toMatchObject({text:'', media:[]});
  expect(hook.draft.linkText ?? '').toBe('');
  await act(async () => { hook.setText('Another draft'); await hook.flush(); });
  await switchTo('noah');
  expect(hook.draft.text).toBe('Noah draft'); expect(hook.draft.linkText).toBe('https://example.test/noah');
  expect(hook.draft.media.map(file => file.id)).toEqual(['noah-file']);
  await switchTo(scope.profileId); expect(hook.draft.text).toBe('Human draft');
});

it('discards text, links and media only for the active profile and rejects stale tab writes', async () => {
  await act(async () => { hook.setText('Noah draft'); hook.setLinkText('https://example.test'); hook.setMedia([{id:'photo',type:'image',blob:new Blob(['photo'])}]); await hook.flush(); });
  const original = hook.draft;
  await act(async () => root.render(<Harness profile="anotherone" />));
  await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
  await act(async () => { hook.setText('Another draft'); await hook.flush(); });
  const other = hook.draft;
  await act(async () => root.render(<Harness />));
  await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
  await act(async () => { expect(await hook.discard()).toBe(true); });
  expect(await loadInspirationDraft(scope, original.id)).toMatchObject({text:'',linkText:'',media:[]});
  expect((await loadInspirationDraft({...scope,profileId:'anotherone'},other.id))?.text).toBe('Another draft');
  await expect(writeInspirationDraft(scope,{...original,text:'Stale tab',revision:original.revision+1},original.revision)).rejects.toThrow('another tab');
});
it('keeps a draft when a competing tab edited it before discard', async () => {
  await act(async () => { hook.setText('Original'); await hook.flush(); });
  const original=hook.draft;
  await writeInspirationDraft(scope,{...original,text:'Newer words',revision:original.revision+1},original.revision);
  await act(async () => { await expect(hook.discard()).rejects.toThrow('another tab'); });
  expect(hook.draft.text).toBe('Original');
  expect((await loadInspirationDraft(scope,original.id))?.text).toBe('Newer words');
});

/* ═══ A FRESH NOTE FROM HOME'S VOICE AND SCREENSHOT (founder, 2026-11-09) ═══
   "the photo is here when im trying to record fresh": starting from home's
   voice or screenshot opens a blank page, and the draft it would have
   reopened is set aside in its own row, untouched, and comes back once the
   page is empty again. */
it('starts fresh without losing the draft it steps off, and brings that draft back when the page is empty', async () => {
  const photo = { id: 'old-photo', type: 'image' as const, name: 'Old.png', blob: new Blob(['png bytes']) };
  await act(async () => { hook.setText('xdfsdf'); hook.setMedia([photo]); await hook.flush(); });
  const parked = hook.draft.id;
  let fresh = false;
  await act(async () => { fresh = hook.startFresh(); });
  expect(fresh).toBe(true);
  expect(hook.draft.id).not.toBe(parked);
  expect(hook.draft.text, 'the fresh page carried the old words').toBe('');
  expect(hook.draft.media, 'the fresh page carried the old photo').toEqual([]);
  const kept = await loadInspirationDraft(scope, parked);
  expect(kept?.text, 'the set-aside draft lost its words').toBe('xdfsdf');
  expect(await kept?.media[0]?.blob?.text(), 'the set-aside draft lost its photo').toBe('png bytes');

  /* With words on the fresh page nothing is taken up over them. */
  await act(async () => { hook.setText('a new voice note'); await hook.flush(); });
  let resumed = true;
  await act(async () => { resumed = await hook.resumeLatest(); });
  expect(resumed).toBe(false);
  expect(hook.draft.text).toBe('a new voice note');

  /* Kept (settled): the page is empty, and the set-aside draft comes back. */
  const saved = { id: hook.draft.id, revision: hook.draft.revision };
  await act(async () => { await hook.settle(saved, 'inspiration'); });
  expect(hook.draft.text).toBe('');
  await act(async () => { resumed = await hook.resumeLatest(); });
  expect(resumed).toBe(true);
  expect(hook.draft.id).toBe(parked);
  expect(hook.draft.text).toBe('xdfsdf');
  expect(hook.draft.media.map(item => item.id)).toEqual(['old-photo']);
});

it('does not start fresh over an empty page', async () => {
  let fresh = true;
  await act(async () => { fresh = hook.startFresh(); });
  expect(fresh).toBe(false);
});

/* ═══ ONE REDUCER FOR WHERE THE MEDIA SIT (code review, 2026-11-30) ═══════
   An update to the placements is applied to the draft as it is when it
   lands: words changed in between (here, dictation adding a line above the
   picture's line) move the picture, and the update does not undo that. */
it('places media against the words as they are when the update lands, after a remap in between', async () => {
  await act(async () => { hook.setText('first\nsecond'); });
  const placement = (current: { afterChar: number; ids: string[] }[], text: string) =>
    [...current, { afterChar: text.indexOf('second') + 'second'.length, ids: ['photo'] }];
  await act(async () => {
    hook.setText('zero\nfirst\nsecond');
    hook.updatePlacements(placement);
  });
  expect(hook.draft.placements).toEqual([{ afterChar: 17, ids: ['photo'] }]);
  await act(async () => { hook.setText('zero\nfirst\nsecond and more'); });
  expect(hook.draft.placements, 'the text remap did not carry the picture').toEqual([{ afterChar: 26, ids: ['photo'] }]);
});

/* A first-version page's marks leave the text journal the moment it is read. */
it('takes a first-version mark out of the text journal at once', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const key = profileStorageKey(scope, 'draft')!;
  await act(async () => root.unmount());
  localStorage.setItem(key, `words\n￼${id}`);
  /* A journal from before the one-time reading: not yet settled. */
  localStorage.removeItem(profileStorageKey(scope, 'draftPageSettled')!);
  host.remove(); host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root.render(<Harness />));
  await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
  expect(Object.values(localStorage).join('\n'), 'a mark stayed in the journal').not.toContain('￼');
});

/* A no-op update to where the media sit writes nothing (code review,
   2026-11-30): a picture removed that had no place must not bump the
   draft's revision (each bump is a durable write, and a CAS step). */
it('writes nothing when a placement update changes nothing', async () => {
  await act(async () => { hook.setText('words'); });
  const revision = hook.draft.revision;
  await act(async () => { hook.updatePlacements(current => prunePlacements(current, new Set())); });
  expect(hook.draft.revision, 'a no-op bumped the revision').toBe(revision);
  await act(async () => { hook.updatePlacements(current => [...current]); });
  expect(hook.draft.revision).toBe(revision);
});

/* A full phone (2026-12-29): the words were sent without being written down. */
it('what was sent though this phone could not write it down is let go of, with the older words it still held', async () => {
  await act(async () => { hook.setText('First'); await hook.flush(); });
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  await act(async () => { hook.setText('First, and more'); await hook.flush().catch(() => undefined); });
  expect(hook.error).toBe('worldDraftKeepFailed');
  const sent = { id: hook.draft.id, revision: hook.draft.revision };
  put.mockRestore();
  await act(async () => { expect(await hook.settle(sent, 'saved-one')).toBe(true); });
  expect(hook.draft.text).toBe(''); expect(hook.error).toBe('');
  expect(await loadInspirationDraft(scope), 'the older words would come back as a draft').toBeNull();
  await act(async () => { hook.setText('The next one'); await hook.flush(); });
  expect((await loadInspirationDraft(scope))?.text).toBe('The next one');
});

it('restores a voice-only draft after a reload and never swaps it out over a pending recording', async () => {
  const original = hook.draft.id;
  await putDictationClip(scope, { id: 'only-clip', surface: `notepad:${original}`, blob: new Blob(['spoken'], {type:'audio/webm'}), mimeType: 'audio/webm', createdAt: Date.now() });
  await act(async () => { expect(await hook.resumeLatest()).toBe(false); });
  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(<Harness />));
  await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
  expect(hook.draft.id).toBe(original);
  await act(async () => { expect(hook.startFresh(true)).toBe(true); });
  expect(hook.draft.id).not.toBe(original);
  await act(async () => { expect(await hook.resumeLatest()).toBe(true); });
  expect(hook.draft.id).toBe(original);
});

it('recovers legacy unbound audio in a separate draft without copying existing words', async () => {
  await act(async () => { hook.setText('previous text'); await hook.flush(); });
  const old = hook.draft.id;
  await putDictationClip(scope, { id: 'legacy', surface: 'notepad', blob: new Blob(['legacy audio'], {type:'audio/webm'}), mimeType: 'audio/webm', createdAt: Date.now()+100 });
  await act(async () => { expect(hook.startFresh(true)).toBe(true); expect(await hook.resumeLatest()).toBe(true); });
  expect(hook.draft.id).toBe('recovered-recording:legacy');
  expect(hook.draft.text).toBe('');
  expect((await loadInspirationDraft(scope, old))?.text).toBe('previous text');
  await removeDictationClip(scope, 'legacy');
  await act(async () => { expect(await hook.resumeLatest()).toBe(true); });
  expect(hook.draft.id).toBe(old);
});

it.each(['queued', 'saved'])('recovers audio from a %s receipt into its own blank draft, never reopening submitted words', async state => {
  await act(async () => { hook.setText('already submitted words'); await hook.flush(); });
  const original = hook.draft;
  const clip = { id: 'retired-clip', surface: `notepad:${original.id}`, blob: new Blob(['spoken audio'], {type:'audio/webm'}), mimeType:'audio/webm', createdAt: Date.now()+100 };
  await putDictationClip(scope, clip);
  if (state === 'queued') await writeInspirationDraft(scope, { ...original, revision: original.revision+1, queued: true }, original.revision);
  else expect(await settleInspirationMediaDraft(scope, original.id, original.revision, 'saved-receipt')).toBe(true);
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<Harness />));
  await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
  await act(async () => { if (hook.draft.id !== 'recovered-recording:retired-clip') await hook.resumeLatest(); });
  expect(hook.draft.id).toBe('recovered-recording:retired-clip');
  expect(hook.draft.text).toBe('');
  // A second reload must not restore the old global text journal over
  // the standalone voice-only recovery identity.
  await act(async () => root.unmount()); root = createRoot(host);
  await act(async () => root.render(<Harness />));
  await vi.waitFor(async () => { await act(async () => undefined); expect(hook.ready).toBe(true); });
  expect(hook.draft.id).toBe('recovered-recording:retired-clip');
  expect(hook.draft.text).toBe('');
  await removeDictationClip(scope, clip.id, clip.surface); // stale tab
  await putDictationClip(scope, clip); // a late onstop must not move it back
  expect((await loadDictationClips(scope)).find(row => row.id === clip.id)?.surface).toBe('notepad:recovered-recording:retired-clip');
  expect((await loadInspirationDraft(scope, original.id, true))).toBeNull();
  await removeDictationClip(scope, clip.id, 'notepad:recovered-recording:retired-clip');
  await putDictationClip(scope, clip);
  expect(await loadDictationClips(scope)).toHaveLength(0);
});

it('does not set a still-writing draft aside; retry after its durable write is safe', async () => {
  const original = hook.draft.id;
  await act(async () => {
    hook.setText('not on disk yet');
    expect(hook.startFresh(true)).toBe(false);
    expect(hook.current.current.id).toBe(original);
    expect(hook.current.current.text).toBe('not on disk yet');
    await hook.flush();
  });
  await act(async () => { expect(hook.startFresh(true)).toBe(true); });
  expect((await loadInspirationDraft(scope, original))?.text).toBe('not on disk yet');
});
