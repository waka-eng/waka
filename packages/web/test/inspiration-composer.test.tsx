// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `URL` supplies `URL.createObjectURL` and
 * `URL.revokeObjectURL` for jsdom's missing blob transport; `navigator` (its
 * clipboard) for the one Paste case; `matchMedia`, which jsdom lacks,
 * for the one case that asks what a phone gets. Hook results
 * are passed as props; the composer, event handling and controls run unchanged.
 * `helpers/note-top-row` replaces nothing: it is a DOM query over the tree
 * this suite rendered itself, shared with `one-note.test.tsx` so the two ask
 * the top row the same question. */
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pressesAboveTheWords } from './helpers/note-top-row';
import { InspirationComposer } from '../src/components/InspirationComposer';

let host: HTMLDivElement, root: Root, props: ComponentProps<typeof InspirationComposer>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('URL', class extends URL { static createObjectURL() { return 'blob:photo'; } static revokeObjectURL() {} });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  props = { text: '', linkText:'',onLinkText:vi.fn(),media: [{ id: 'photo', type: 'image', name: 'Photo.heic', blob: new Blob(['photo'], {type:'image/heic'}), uploadError: 'Upload didn’t finish.' }],
    locale: 'en-US', public: false, ready: true, busy: false, error: '', uploadingId: null, inputRef: null,
    save: { phase: 'idle', pending: null, busy: false, start: vi.fn(), retry: vi.fn(), check: vi.fn(), dismiss: vi.fn(), resetInvalid: vi.fn(), editRejected: vi.fn() },
    recording: { phase: 'idle', seconds: 0, error: '', notice: '', start: vi.fn(), stop: vi.fn(), cancel: vi.fn() },
    onText: vi.fn(), onFiles: vi.fn(), onRetryFile: vi.fn(), onChooseRecording: vi.fn(), onRemove: vi.fn(), onVisibility: vi.fn(), onClose: vi.fn(), onBack: vi.fn(), onSubmit: vi.fn(), onKeyDown: vi.fn(), onForkDraft: vi.fn(), draftConflict: false,
  };
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const mount = () => act(async () => root.render(<InspirationComposer {...props} />));
/* THE ONE WAY THIS PAGE STILL COMMITS. Save is in the dock; Enter in the
   restored link field is what is left, and it runs the same `submit()` the
   button used to — including the link parse, which is why the two link cases
   below still belong to this file and not to `keep-ready`. */
const enterLink = () => host.querySelector<HTMLInputElement>('input[type=url]')!
  .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
/* ═══ THE PAGE DOES NOT COMMIT ANYTHING ANY MORE ═══════════════════════
   Founder: "the save button is very hard to see. Maybe the save button
   should be in the bottom bar as well. And then it should have save or save
   as draft."

   WHAT THIS CASE USED TO DO was press `.jar-note-save` and assert `onSubmit`
   was called with no arguments. The control is in the dock now, so pressing
   it here is impossible — and the two things it protected both survive
   somewhere better:

     THAT EXACTLY ONE THING COMMITS A SAVE is asserted below as zero on this
     page, which is the stronger form. A second Save growing back HERE is the
     regression; the dock's own is covered by `where-it-last-went`, which
     presses it end to end.

     THAT `onSubmit` TAKES NO ARGUMENTS — it once took a `reflect` boolean
     that only ever got `false` — is now held by the type and by the one
     remaining caller, the link field's Enter, asserted further down with
     `toHaveBeenCalledExactlyOnceWith()`.

   AND WHEN A SAVE IS BLOCKED is no longer a DOM question at all. It was
   written twice — here and in `keepIt` — and the two lists were never the
   same; `keep-ready.test.ts` enumerates the one list both now read. */
it('commits nothing itself, because keeping it is the bar\'s job',async()=>{
  props.text='A thought to come back to.';props.media=[];await mount();
  /* ASKED OF THE CONTROL THAT EXISTS, NOT THE ONE THAT WAS DELETED. This
     line read `.jar-note-save` for months after the class was renamed out of
     the product — counted on 2026-10-11, that string appears nowhere in this
     repository except the tests asserting it is absent, so the line could
     not have failed for any reason. Save's class today is
     `.waka-dock-tool--keep`, worn by both note pages' Save (`NoteTools` and
     `Home.tsx`'s notepad slot), and its accessible name is the i18n string
     below. A Save growing back on this PAGE would wear one or the other,
     because those are the two ways this product spells that control. */
  expect(host.querySelectorAll('.waka-dock-tool--keep'), 'a Save grew back on the page').toHaveLength(0);
  expect(host.querySelector('.waka-dock-save')).toBeNull();
  expect(props.onSubmit).not.toHaveBeenCalled();
});
/* ═══ THE HEADING ROW IS GONE, AND SO IS ITS SPARK ═══════════════════════
   Founder, with Notion's new page on screen: "notion style - just blank
   page", and then Apple Notes: "copy this apple note experience."

   What this used to protect — a title, a decorative spark icon, a Close — was
   a dialog announcing itself in a bar, which is the one thing a note page
   does not do. The half of the old assertion that still matters is the half
   about a person rather than about chrome: the field names itself to a screen
   reader, and opening the page puts the caret in it. */
it('opens straight into the words, under the moment and the way back',async()=>{
  await mount();
  expect(host.querySelector('h2:not(.waka-surface-title)')).toBeNull();
  /* THE WAY BACK SAYS WHERE IT GOES, in words, rather than carrying the
     destination in an `aria-label` that only a screen reader ever heard.
     Founder, with a screenshot of the boxed chevron this replaced: "why is
     this still here?" — it was the one back control in the product wearing
     a box and the one naming its destination invisibly. It is the same
     chevron-and-name the archive, the chats and an open note all use, and
     `worldBackToAll` is the archive's own words. */
  /* ═══ AND THERE IS NO WAY BACK ON THE PAGE AT ALL ═══════════════════
     Founder: "I still don't get why you have this carrot button when I do
     new inspiration, because I can just go to all the inspirations using
     the bottom panel. So don't do that."

     THIS LINE HAS NOW ASSERTED THREE THINGS IN A WEEK — a boxed chevron
     with a name, then a bare chevron with the name on its label, now
     nothing — and the sequence is the point rather than churn: each round
     made the control quieter, and the finding at the end was that it was a
     second door onto a room the dock already opens in a word.

     ASSERTED AS ABSENCE, because the regression is it coming back. The
     visible way out is the bar, which `way-out.test.ts` holds to that
     promise structurally: the notepad is in `LEFT_BY_THE_DOCK` and the
     dock's render condition is checked for not excluding `view.compose`.

     AND ASKED ABOUT THE SLOT RATHER THAN THE SPELLING. It used to read
     `.jar-note-back`, a class that no longer exists in `src`, so the
     assertion had become a sentence about nothing; `pressesInTopRow` sees a
     way back under any name. See that helper for the whole argument.

     ═══ AND THEN ONE DOOR, IN WORDS, BECAUSE THE BAR STOPPED NAMING IT ═══
     Founder, 2026-10-15: "at the bottom bar just keep inspiration and chat
     and clicking on it leads to new inspiration and new chat, and user can
     go to inspiration list and chat list ONLY from that new page." The bar's
     word now makes a new note, so this page is the archive's only way in.
     So the row held EXACTLY that one press — "Back", in words.

     ═══ AND THEN NOTHING, BECAUSE NOTHING SITS IN A CORNER ════════════════
     Founder, the same day: "never put something on any corners. So at the
     bottom, write X inspirations ... and then have Close button." The
     archive's door is the first word of the note's own bar now, and Close
     its last (`home-navigation.test.tsx` presses both). So this row is back
     to holding nothing at all, and the door, the chevron, or anything else
     arriving beside the date fails. */
  /* NOTHING IN THE CORNERS (founder, 2026-11-30): no header at all; the
     way out is Later in the bar. */
  expect(pressesAboveTheWords(host), 'something is pressable above a new note\'s words').toEqual([]);
  expect(host.querySelector('.jar-note-see-all, .jar-note-lead'), 'the archive door came back into the corner').toBeNull();
  expect(props.onClose).not.toHaveBeenCalled();
  /* The one fact a blank page can state. Not asserted to an exact string —
     it is the clock — but it must be a real stamp rather than an empty node,
     which is what a missing `noteStamp` would leave behind. */
  /* The day, said as a person says it (2026-11-30): "Monday evening, Nov 30". */
  expect(host.querySelector('.waka-compose-day')?.textContent).toMatch(/^[A-Z][a-z]{2} \d+, \d+:\d\d [AP]M$/);
  /* A QUICK NOTE (2026-11-30, the J boards): one field, inviting the words.
     Short, and nothing about a title (founder, 2026-11-30). */
  const fields = [...host.querySelectorAll('textarea')];
  expect(fields.map(field => field.getAttribute('aria-label'))).toEqual(['Save an inspiration']);
  /* This page opens with a photo on it, which leads; the words are invited
     under it (an empty page says "Save an inspiration"). */
  expect(fields.map(field => field.getAttribute('aria-placeholder'))).toEqual(['Add a word (optional)']);
  expect(document.activeElement).toBe(fields[0]);
  expect(props.onSubmit).not.toHaveBeenCalled();
});
/* ═══ AND THE AUDIENCE WENT WITH THE CONCEPT BEHIND IT ═══════════════════
   Founder: "I told you we got rid of the concept for room so there shouldn't
   be only me and share with rooms."

   This test asserted the pair existed, its pressed state and its explanatory
   line. Inverted rather than deleted, because a control offering two
   destinations when the product has one is worse than clutter — it teaches a
   model that is no longer true — and a deleted test would let it drift back
   in unnoticed. `onVisibility` stays on the props: the world still decides
   what a save is, and this page is simply no longer where it is asked. */
it('offers no audience choice, because there is nowhere else for a save to go', async () => {
  props.text='A thought to come back to.';await mount();
  expect(host.querySelector('[aria-label="Who can read this"]')).toBeNull();
  expect(host.querySelector('#capture-audience')).toBeNull();
  expect(host.textContent).not.toContain('Only me');
  expect(host.textContent).not.toContain('Share with rooms');
  /* NOTHING ON THIS PAGE ASKS, AND NOTHING ON IT COMMITS — the second half
     is new only because Save moved to the bar. `onVisibility` stays on the
     props because the world still decides what a save is. */
  expect(props.onVisibility).not.toHaveBeenCalled();
  expect(props.onSubmit).not.toHaveBeenCalled();
});
/* ═══ A FILE THE BROWSER CANNOT DRAW IS STILL A FILE ═══════════════════
   A HEIC on a browser with no decoder for it. The old rows said so in a
   sentence — "This browser can't preview this photo. The original can still
   be saved." — beside a "1 KB".

   THE TILE SAYS IT BY STILL BEING THERE, with the filename in it. Founder,
   of the rows: "I think it's a little ugly how files are added today."
   A paragraph explaining that an absent thumbnail is not a failure is a
   paragraph about the product's own limitation; a named tile in the shelf
   with the other four is the fact itself. What must not happen is the file
   vanishing, which is what this now asserts. */
it('keeps an unsupported browser preview saveable and gives the failed file its own retry', async () => {
  await mount();
  await act(async () => host.querySelector('img')!.dispatchEvent(new Event('error')));
  expect(host.querySelectorAll('.jar-tile')).toHaveLength(1);
  expect(host.querySelector('.jar-tile svg')).not.toBeNull();
  expect(host.querySelector('.jar-tile')!.textContent).toContain('The original can still be saved.');
  expect(host.querySelector('.jar-tile')!.textContent).not.toContain('.heic');
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Try uploading Photo.heic again"]')!.click());
  expect(props.onRetryFile).toHaveBeenCalledWith('photo'); expect(props.onSubmit).not.toHaveBeenCalled();
  /* THAT IT IS STILL SAVEABLE is the point of the case and is now asserted
     where the decision is made: a file the browser cannot PREVIEW carries no
     `validationError`, so `whyNotKept` returns null for it. See
     `keep-ready.test.ts`. A preview failure is this page's business; whether
     it blocks a save is not. */
});
/* AN UNNAMED UPLOAD IS CALLED WHAT IT IS, ON SCREEN ONLY. The draft keeps
   no name (so none is sent); the tile says "Photo", "File" or "Recording" —
   and a recording is never called a photo. */
it('labels unnamed photos, files and recordings by kind, in the reader\'s language', async () => {
  props.media = [
    { id: 'p', type: 'image', blob: new Blob(['p'], { type: 'image/png' }) },
    { id: 'f', type: 'file', blob: new Blob(['f'], { type: 'application/pdf' }) },
    { id: 'a', type: 'audio', blob: new Blob(['a'], { type: 'audio/webm' }) },
  ];
  await mount();
  /* Every one is on the page, the picture first (2026-11-30: no picture
     stands apart any more; they sit where they were added). */
  expect([...host.querySelectorAll('.jar-tile')].map(tile => tile.getAttribute('title'))).toEqual(['Photo', 'File', 'Recording']);
  expect(host.querySelector('[aria-label="Remove Recording"]'), 'the recording\'s × does not say what it removes').toBeTruthy();
  expect(host.querySelector('[aria-label="Play Recording"]')).toBeTruthy();
  expect(props.media.every(item => item.name === undefined), 'a label was written into the draft').toBe(true);
  props.locale = 'ko-KR'; await mount();
  expect([...host.querySelectorAll('.jar-tile')].map(tile => tile.getAttribute('title'))).toEqual(['사진', '파일', '녹음']);
});
/* ═══ WHICH FILE IS IN FLIGHT, SHOWN RATHER THAN COUNTED ═══════════════
   "Uploading file 1 of 1… Keep this window open." is gone. A person cannot
   act on which of three files is moving, and the instruction asked them not
   to do a thing they were not doing. The BAR says that an upload is
   happening (founder: "states should show and disappear in the bottom bar
   only"); the tile that is actually uploading marks itself, which is the
   same fact in the place it belongs.

   AND IT CANNOT BE REMOVED OR RETRIED MID-FLIGHT, which is the half of this
   case that is about data rather than about words. */
it('marks the file in flight and disables remove and retry during upload', async () => {
  props.busy = true; props.uploadingId = 'photo'; await mount();
  expect(host.querySelector('.jar-tile')!.className).toContain('jar-tile--busy');
  expect(host.textContent).not.toContain('Uploading file');
  expect(host.querySelector<HTMLButtonElement>('[aria-label="Remove Photo.heic"]')!.disabled).toBe(true);
  expect(host.querySelector('[aria-label="Try uploading Photo.heic again"]')).toBeNull();
});
it('routes pasted and dropped files through the same validation callback, never during an upload', async () => {
  await mount(); const file = new File(['bytes'], 'photo.png', {type:'image/png'});
  const paste = () => { const event = new Event('paste', {bubbles:true,cancelable:true}); Object.defineProperty(event,'clipboardData',{value:{files:[file]}}); host.querySelector('textarea')!.dispatchEvent(event); };
  const drop = () => { const event = new Event('drop', {bubbles:true,cancelable:true}); Object.defineProperty(event,'dataTransfer',{value:{files:[file]}}); host.querySelector('.jar-inspiration-composer')!.dispatchEvent(event); };
  await act(async () => { paste(); drop(); }); expect(props.onFiles).toHaveBeenCalledTimes(2);
  expect(props.onFiles).toHaveBeenCalledWith([file]);
  props.busy = true; await mount(); await act(async () => { paste(); drop(); }); expect(props.onFiles).toHaveBeenCalledTimes(2);
});
it('retains invalid/extra selections with removal controls and blocks saving until resolved', async () => {
  props.media = Array.from({length:6}, (_, index) => ({id:String(index), type:'image', name:`Photo ${index}.png`,
    blob:new Blob(['photo']), ...(index === 5 ? {validationError:'This photo is over 25 MB.'} : {})}));
  await mount();
  /* THE BLOCKING MOVED, THE RETAINING DID NOT. What this page owes somebody
     who picked six files is that all six are still here, each marked, each
     removable — losing a selection to a validation error would be the real
     harm. Whether Save is pressable while one is marked is `whyNotKept`'s
     answer and is enumerated in `keep-ready.test.ts`, and the sentence
     "Keep up to five attachments…" that used to appear here is on that
     control's `title` now rather than pushing the shelf down the page. */
  expect(host.querySelectorAll('.waka-compose-page .jar-tile').length).toBe(6);
  /* THE ONE THAT IS WRONG SAYS SO, and only that one. A shelf where every
     tile is outlined would be no information at all. */
  expect(host.querySelectorAll('.jar-tile--wrong')).toHaveLength(1);
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Remove Photo 5.png"]')!.click());
  expect(props.onRemove).toHaveBeenCalledWith('5');
});
it('offers a separate draft in Korean when the draft changed in another tab', async () => {
  /* The offer used to appear only if the error's TEXT contained "another
     tab" — and errors are said in the reader's language now, so a Korean
     reader was never offered the way out. It answers a flag. */
  props.locale = 'ko-KR'; props.media = [];
  props.error = '다른 탭에서 이 초안이 바뀌었어요. 쓰던 내용은 그대로 남아 있어요.';
  props.draftConflict = true;
  await mount();
  const offer = [...host.querySelectorAll('button')].find(button => button.textContent === '따로 임시저장');
  expect(offer, 'no way to keep a separate draft').toBeDefined();
  await act(async () => offer!.click());
  expect(props.onForkDraft).toHaveBeenCalledOnce();
  props.draftConflict = false; await mount();
  expect([...host.querySelectorAll('button')].some(button => button.textContent === '따로 임시저장')).toBe(false);
});
it('says a stored file problem and a failed upload in the reader’s language', async () => {
  /* Both are stored on the durable draft as a key or a flag, not a sentence:
     a sentence written there stayed English on a Korean screen, reload after
     reload. The tile says them where it renders. */
  props.locale = 'ko-KR';
  props.media = [
    { id: 'big', type: 'image', name: 'Big.png', blob: new Blob(['photo']), validationError: 'worldPhotoTooLarge' },
    { id: 'stuck', type: 'image', name: 'Stuck.png', blob: new Blob(['photo']), uploadError: 'worldComposerUploadFailed' },
  ];
  await mount();
  const titles = [...host.querySelectorAll('.jar-tile--wrong [title]')].map(node => node.getAttribute('title') ?? '');
  expect(titles.length).toBeGreaterThanOrEqual(2);
  for (const title of titles) {
    expect(title, 'a key reached the screen').not.toMatch(/^world/);
    expect(/[가-힣]/.test(title), title).toBe(true);
  }
});
it('restores the separate link draft and includes it through the single Save action',async()=>{
  props.text='My note';props.linkText='https://example.test/unfinished';await mount();
  expect(host.querySelector<HTMLInputElement>('input[type=url]')?.value).toBe(props.linkText);
  expect(host.textContent, 'the link note came back (stripped 2026-11-12)').not.toContain('This link will be saved with the inspiration.');
  /* THROUGH ENTER IN THE FIELD, which is the composer's one remaining way to
     commit now that Save is in the bar — and the only one that was ever
     reachable without lifting your hands off the keyboard. It is the same
     `submit()`, so what it protects is unchanged: ONE call, no arguments,
     and the link neither rewritten into the words nor cleared on the way. */
  await act(async()=>enterLink());
  expect(props.onSubmit).toHaveBeenCalledExactlyOnceWith();
  expect(props.onLinkText).not.toHaveBeenCalled();expect(props.onText).not.toHaveBeenCalled();
});
it('refuses unsafe link schemes without submitting or discarding the draft',async()=>{
  props.linkText='javascript:alert(1)';await mount();
  await act(async()=>enterLink());
  expect(props.onSubmit).not.toHaveBeenCalled();expect(props.onLinkText).not.toHaveBeenCalled();
  expect(host.querySelector<HTMLInputElement>('input[type=url]')!.validationMessage).toContain('Paste a web address');
});

/**
 * ═══ ONE OF EACH CORNER, AND ONLY ONE ══════════════════════════════════
 *
 * Founder, with a screenshot of the notepad showing the record-and-photo
 * pair at the TOP left and again at the bottom left: "where did mic and
 * image attachment buttons go?" — reading the top pair as the real one and
 * the bottom pair as a replacement.
 *
 * IT COULD NOT BE REPRODUCED. The pair was measured at 1280x860, 720x980,
 * 720x1959, 390x844, 360x980 and in a full-page capture: one pair every
 * time, bottom-left, exactly where the notepad's specification puts it. The
 * likeliest explanation is the screenshot itself — a stitched long capture
 * duplicates `position: fixed` elements, and 1959 is almost exactly twice
 * that window's 980.
 *
 * "Likeliest" is not "proven", which is why this exists rather than a
 * shrug. The specification is one pair in one corner; a second would be a
 * real defect and nothing in the tree asserted there was only one. Now
 * something does, and if it ever genuinely doubles this fails instead of
 * being reported by screenshot.
 */
it('renders exactly one of each corner, never two', async () => {
  props.text = ''; props.media = []; await mount();
  const count = (selector: string) => host.querySelectorAll(selector).length;
  /* Nothing in the corner (2026-10-15: "never put something on any
     corners") — not one door, and so certainly not two. */
  expect(pressesAboveTheWords(host), 'the chevron came back, or something else did').toEqual([]);
  expect(count('.waka-compose-day'), 'the moment is doubled').toBe(1);
  /* AND THE ATTACH CORNER IS NOT HERE AT ALL ANY MORE. Record and photo
     moved into the dock's making-slot — founder, of this corner, "I don't
     like this thing on the left", and of the shape of the bottom of the
     screen, "this double layer is so weird". Two glyphs floating beside a
     bar are a second bar with two buttons in it. Asserted as ZERO rather
     than deleted, because the corner reappearing is the regression this
     case now exists to catch.

     AND IT IS ASKED ABOUT `.waka-dock-tool`, WHICH IS WHAT THEY WEAR NOW.
     This line read `.jar-note-tools` — a class with no renderer left in
     `src` — so it had stopped being about the pair it names. The pair lives
     in the bar as two `.waka-dock-tool` buttons, and the page is not the
     bar: a tool with that class appearing INSIDE this surface is the
     corner's return, whatever its own element is called. The dock's own
     copies are out of reach from here, which is the point — this suite
     mounts the page alone, and `one-dock-two-notes.test.tsx` is where the
     bar's two implementations are compared to each other. */
  expect(count('.waka-dock-tool'), 'the attach corner came back beside the bar').toBe(0);
});

/* ═══ "<" ASKS, IN THE CREATURE'S BUBBLE (founder, 2026-11-09) ═══════════
   "it's weird < is saving draft while ... = discard draft." The "⋯" and its
   one item went; the "<" asks Save as draft or Discard, and that ask IS the
   confirm. Home decides WHEN to ask (an empty note just leaves); this page
   draws the question and answers it. */
it('has no "⋯" in the notepad header, only the moment', async () => {
  props.onDiscard = vi.fn().mockResolvedValue(true); props.text = 'Something to lose'; await mount();
  expect(host.querySelector('.jar-note-actions, .jar-note-actions-trigger, button[aria-label="More"]'), 'the ⋯ came back').toBeNull();
  /* No header at all on a new note (2026-11-30). */
  expect(host.querySelector('.waka-surface-head')).toBeNull();
  expect(host.textContent).not.toContain('Discard');
});

it('asks Save as draft or Discard in the bar\'s place, focuses the first act, and Discard needs no second confirm', async () => {
  {
    props.onDiscard = vi.fn().mockResolvedValue(true); props.onStay = vi.fn(); props.text = 'Keep me'; props.asking = true; await mount();
    const ask = host.querySelector<HTMLElement>('.waka-note-ask')!;
    expect(ask.querySelector('.waka-note-ask-q')?.textContent).toContain('Leave this inspiration?');
    /* A modal over the page (founder, 2026-11-10), not a creature's bubble. */
    expect(ask.getAttribute('role')).toBe('alertdialog');
    expect(ask.querySelector('.waka-note-creature'), 'the question is still a creature\'s bubble').toBeNull();
    const acts = [...ask.querySelectorAll<HTMLButtonElement>('.waka-note-ask-act')];
    /* Staying is said too (audit, 2026-11-26), not only a tap on the dim. */
    expect(acts.map(node => node.textContent)).toEqual(['Stay', 'Discard', 'Save as draft']);
    expect(document.activeElement, 'focus did not move to Save as draft').toBe(acts[2]);
    await act(async () => acts[0]!.click());
    expect(props.onStay, 'Stay did not stay').toHaveBeenCalledTimes(1);
    await act(async () => acts[2]!.click());
    expect(props.onClose, 'Save as draft did not keep and leave').toHaveBeenCalledTimes(1);
    expect(props.onDiscard).not.toHaveBeenCalled();
    await act(async () => acts[1]!.click());
    expect(props.onDiscard, 'Discard asked again or did nothing').toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain('Its text and attachments will be removed');

    /* Escape with the question open is staying (2026-11-30: Escape is Later
       on the page itself, so the question is put away first, never answered
       by a key). Focus goes back to the header's way out when it goes. */
    await act(async () => acts[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(props.onStay).toHaveBeenCalledTimes(2);
    expect(props.onClose, 'Escape on the question left the page').toHaveBeenCalledTimes(1);
    props.asking = false; await mount();
    expect(host.querySelector('.waka-note-ask')).toBeNull();
    expect(document.activeElement, 'focus did not go back to Later').toBe(host.querySelector('.waka-compose-back'));

    /* A tap on the dim is staying too, and Tab never leaves the card. */
    props.asking = true; await mount();
    const card = host.querySelector<HTMLElement>('.waka-note-ask-card')!;
    const [stayAct, discardAct, keepAct] = [...card.querySelectorAll<HTMLButtonElement>('button')];
    await act(async () => keepAct!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })));
    expect(document.activeElement, 'Tab left the card').toBe(stayAct);
    await act(async () => stayAct!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })));
    expect(document.activeElement, 'Tab left the card').toBe(discardAct);
    await act(async () => discardAct!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true })));
    expect(document.activeElement, 'Tab left the card').toBe(keepAct);
    await act(async () => host.querySelector<HTMLElement>('.waka-note-ask-scrim')!.click());
    /* Once from Stay above, once from Escape, once from the dim. */
    expect(props.onStay).toHaveBeenCalledTimes(3);
  }
});

it('keeps a failed discard on the page, says so, and blocks Discard during a pending save', async () => {
  props.onDiscard = vi.fn().mockResolvedValue(false); props.text = 'Do not lose this'; props.asking = true; await mount();
  const discard = () => [...host.querySelectorAll<HTMLButtonElement>('.waka-note-ask .waka-note-ask-act')].find(node => node.textContent === 'Discard')!;
  await act(async () => discard().click());
  expect(host.querySelector('.waka-note-ask [role="alert"]')?.textContent).toContain('Your draft is still here');
  expect(host.querySelector('textarea')?.value).toBe('Do not lose this');
  props.save.pending = { id: 'pending' } as never; await mount();
  expect(discard().disabled).toBe(true);
});

/* ═══ THE PICTURE IS THE POST, AND IT SHOWS WHAT IT READ (design E3, E3′) ═══
   A photo stands large with the creature's question over it and the note bar
   under it. "The words I read" is a seam the reading API will fill: absent,
   nothing is drawn; ready, the words are quoted with Fix; unreadable, the
   creature asks which line stuck and says the save is safe either way. */
it('draws a photo on the page, and the words it read under it only when they are given', async () => {
  props.media = [{ id: 'shot', type: 'image', name: 'Screenshot.png', blob: new Blob(['p'], { type: 'image/png' }) }];
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  await mount();
  /* A picture first leads, large (founder, 2026-11-30). */
  expect(host.querySelector('.waka-compose-lead img')?.getAttribute('alt')).toBe('Screenshot.png');
  expect(host.querySelector('.waka-note-says'), 'something speaks over the photo').toBeNull();
  expect(host.textContent).not.toContain('The words I read');
  /* No box: the words are on the page, and the bar holds no field. */
  expect(host.querySelector('.waka-note-bar textarea'), 'the words went back into a box').toBeNull();
  expect(host.querySelector('.waka-compose-page textarea.jar-composer-text')).not.toBeNull();

  const fix = vi.fn(async () => 'saved' as const);
  props.readWords = { status: 'ready', text: 'Nobody feels ready.' }; props.onFixReadWords = fix; await mount();
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-note-read-label')!.click());
  expect(host.querySelector('.waka-note-read-text')?.textContent).toBe('Nobody feels ready.');
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-note-read-act')!.click());
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-note-read-act')!.click());
  expect(fix).toHaveBeenCalledWith('Nobody feels ready.');
  for (const status of ['unreadable', 'retrying'] as const) {
    props.readWords = { status }; await mount();
    expect(host.querySelector('.waka-note-read'), `${status} still drew a words line`).toBeNull();
  }
});

/* F5: a share from another app is asked about, and still waits for Save. */
it('asks why about a shared link, with Add a note and That\'s all, and That\'s all saves', async () => {
  props.media = []; props.text = 'https://example.com/a'; props.arrival = true; await mount();
  /* Nothing speaks on the save page (founder, 2026-11-30): the acts stay. */
  expect(host.querySelector('.waka-note-says')).toBeNull();
  const acts = [...host.querySelectorAll<HTMLButtonElement>('.waka-note-arrival-act')];
  expect(acts.map(act => act.textContent)).toEqual(['Add words', 'Just save it']);
  expect(props.onSubmit).not.toHaveBeenCalled();
  await act(async () => acts[1]!.click());
  expect(props.onSubmit).toHaveBeenCalledOnce();
});

/* ═══ NO CREATURE WHILE THEY WRITE (founder, 2026-11-30: "The save should
   focus on saving. I don't want the creature to react to it just yet") ═══
   Not over a share, not over a picture. It answers a save on home, afterwards
   (`kept-bubble.test.tsx`). While they TALK it listens (2026-12-30: the
   founder said yes to it), and the press that ends it is the save. */
it('shows no creature while they write, and one that listens while they talk', async () => {
  props.media = []; props.text = 'https://example.com/a'; props.arrival = true; await mount();
  expect(host.querySelector('.waka-note-creature, .waka-note-says, .waka-listening-being')).toBeNull();
  const onSave = vi.fn();
  props.listening = { onDone: vi.fn(), onSave }; await mount();
  expect(host.querySelector('.waka-listening'), 'the listening view did not open').not.toBeNull();
  expect(host.querySelectorAll('.waka-listening .waka-companion')).toHaveLength(1);
  await act(async () => host.querySelector<HTMLButtonElement>('.waka-listening-done')!.click());
  expect(onSave).toHaveBeenCalledOnce();
});

/* A RESTORED PHOTO THE BROWSER CANNOT DRAW IS NOT A BLANK FRAME (founder,
   2026-11-09): it stays on the page as a named tile, to keep or remove. */
it('keeps a photo that cannot be drawn on the page, by name', async () => {
  props.media = [{ id: 'restored', type: 'image', name: 'Restored.png', blob: new Blob(['not a picture'], { type: 'image/png' }) }];
  await mount();
  await act(async () => host.querySelector('img')!.dispatchEvent(new Event('error')));
  expect(host.querySelector('.waka-compose-page img')).toBeNull();
  expect(host.querySelector('.waka-compose-page .jar-tile')?.getAttribute('title')).toBe('Restored.png');
});

/* ═══ ONE CALM PAGE (founder, 2026-11-30: "fill the whole page without this
   box format") ═══ No quick paper, no "Open as a page", nothing that opens:
   one page that grows. Nothing asks for a title; a short first line, when
   more follows, is drawn larger, unasked. No whisper explains anything.
   Later, in the bar just before Save, keeps the draft and goes. */
/* ═══ THE QUICK PAPER, AGAIN (founder, 2026-11-30: "I did like the previous
   version because it let me feel like I could just type a very quick
   thought") ═══ It starts quick; it opens into the page as it grows, on a
   second attachment, a quote or link card, a picture that leads, or "Open
   as a page"; it stays open for that draft. Nothing asks for a title and
   no whisper explains it. */
it('starts as a quick paper and opens into the page as it grows, and stays open', async () => {
  const noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  props.media = []; props.text = 'The light on the river at 5:10.'; props.noteBar = noteBar; await mount();
  const body = () => host.querySelector('.jar-composer-body')!;
  expect(body().hasAttribute('data-open'), 'a quick thought opened the page').toBe(false);
  expect(host.querySelector('.waka-compose-whisper'), 'the whisper came back').toBeNull();
  expect(host.textContent, 'a line explains the page').not.toMatch(/Keep writing|opens into a page/);
  expect(host.querySelector('.waka-compose-field--title'), 'a quick note has a title').toBeNull();
  props.text = 'one\ntwo\nthree\nfour\nfive'; await mount();
  expect(body().hasAttribute('data-open'), 'five lines did not open the page').toBe(true);
  props.text = 'short again'; await mount();
  expect(body().hasAttribute('data-open'), 'the page folded back under somebody\'s hands').toBe(true);
  props.text = 'A first line\none\ntwo'; await mount();
  /* NO LINE IS A TITLE, OPEN OR NOT (founder, 2026-12-27: "i dont want first
     sentence to be big title like this"). This REPLACES the 2026-11-30
     ruling held here, that a short first line is drawn larger on the opened
     page: the first line is in the one field of words with the rest. */
  expect(host.querySelector('.waka-compose-field--title'), 'a short first line is drawn as a title').toBeNull();
  const first = host.querySelector<HTMLTextAreaElement>('textarea.waka-compose-field')!;
  expect(first.value, 'the first line stands in a field of its own').toBe('A first line\none\ntwo');
  expect(first.className).toContain('waka-compose-field--text');
  expect(first.getAttribute('aria-placeholder'), 'the page asks for a title').toBeNull();
  expect(first.getAttribute('aria-label'), 'the page labels a title').toBe('Save an inspiration');
  expect(host.innerHTML, 'something asks for or names a title').not.toMatch(/[Gg]ive it a title|aria-label="Title"/);
});

it('opens on a second picture, a picture that leads, a quote, or "Open as a page", without touching the words', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  const open = () => host.querySelector('.jar-composer-body')!.hasAttribute('data-open');
  const picture = (id: string) => ({ id, type: 'image' as const, name: `${id}.png`, blob: new Blob([id], { type: 'image/png' }) });
  props.text = 'words'; props.media = [picture('a'), picture('b')]; await mount();
  expect(open(), 'two pictures did not open it').toBe(true);
  await act(async () => root.render(<></>));
  props.text = ''; props.media = [picture('a')]; await mount();
  expect(open(), 'a picture that leads did not open it').toBe(true);
  await act(async () => root.render(<></>));
  props.media = []; props.text = 'a line\n> said'; await mount();
  expect(open(), 'a quote did not open it').toBe(true);
  await act(async () => root.render(<></>));
  props.text = 'A thought'; await mount();
  expect(open()).toBe(false);
  const opener = host.querySelector<HTMLButtonElement>('[aria-label="Open as a page"]')!;
  opener.focus();
  await act(async () => opener.click());
  expect(open(), '"Open as a page" did not open it').toBe(true);
  /* Pressed from the keyboard, focus goes back into the words, not to nothing. */
  expect(document.activeElement?.tagName, 'focus was lost with the opener').toBe('TEXTAREA');
  expect(props.onText, 'opening wrote into the words').not.toHaveBeenCalled();
  expect(host.querySelector('[aria-label="Open as a page"]'), 'the opener stayed on the open page').toBeNull();
});

it('leaves by Back on the bar\'s row, left of the pill that holds Save, which keeps the draft', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  props.text = 'Keep me'; await mount();
  const laters = [...host.querySelectorAll<HTMLButtonElement>('button')].filter(node => node.textContent === 'Back');
  expect(laters, 'Later is not once, in the bar').toHaveLength(1);
  /* THE ROW (founder, 2026-12-06): Back first on the bar's line, then the
     pill, Save at the pill's end — the chat's row (`ChatBar`). */
  const row = laters[0]!.parentElement!;
  expect(row.classList.contains('chat-bar'), 'Back is not on the bar\'s row').toBe(true);
  expect(laters[0]!.closest('.waka-note-bar'), 'Back went back inside the pill').toBeNull();
  expect(row.firstElementChild, 'Back is not first on the row').toBe(laters[0]);
  expect(row.querySelector('.waka-note-bar .waka-dock-save'), 'Save is not in the pill').not.toBeNull();
  /* Before Save in the pill, only the quick paper's "Open as a page". */
  const acts = [...row.querySelector('.waka-note-bar-row')!.querySelectorAll(':scope > *, :scope > * > button')].filter(node => node.tagName === 'BUTTON');
  const tail = acts.slice(acts.findIndex(node => node.getAttribute('aria-label') === 'Open as a page'));
  expect(tail.map(node => node.getAttribute('aria-label') ?? node.textContent)).toEqual(['Open as a page', 'Save']);
  await act(async () => laters[0]!.click());
  expect(props.onClose).toHaveBeenCalledTimes(1);
  expect(props.onBack, 'Later asked instead of keeping').not.toHaveBeenCalled();
  expect(host.querySelector('.waka-surface-head, .waka-surface-back'), 'something came back in the corner').toBeNull();
});

it('holds Paste, Link, File and Quote in a phone\'s More', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  props.text = 'A line';
  /* The owner writes the words in the same turn, as Home does. */
  props.onText = vi.fn((text: string) => { props.text = text; root.render(<InspirationComposer {...props} />); });
  await mount();
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="More"]')!.click());
  const items = [...host.querySelectorAll<HTMLButtonElement>('.waka-compose-more-menu [role="menuitem"]')];
  expect(items.map(node => node.textContent)).toEqual(['Paste', 'Open as a page', 'Link', 'File', 'Quote']);
  await act(async () => items[4]!.click());
  expect(props.onText).toHaveBeenLastCalledWith('A line\n> ', 9);
  /* From a control, the caret goes into the line it made (code review). */
  expect((document.activeElement as HTMLElement | null)?.classList.contains('waka-compose-field--quote'), 'the caret is not in the new quote').toBe(true);
  expect(host.querySelector('.waka-compose-more-menu'), 'More stayed open').toBeNull();
});

/* MORE IS A MENU (code review, 2026-11-30): focus goes into it, Escape closes
   it and only it, a press outside closes it, and focus comes back to More. */
it('moves focus into More, and Escape or a press outside closes only the menu', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  props.text = 'A line'; await mount();
  const more = host.querySelector<HTMLButtonElement>('[aria-label="More"]')!;
  await act(async () => more.click());
  expect(document.activeElement?.textContent, 'focus did not move into the menu').toBe('Paste');
  await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
  expect(document.activeElement?.textContent).toBe('Open as a page');
  await act(async () => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
  expect(host.querySelector('.waka-compose-more-menu'), 'Escape did not close the menu').toBeNull();
  expect(props.onClose, 'Escape on the menu left the page').not.toHaveBeenCalled();
  expect(document.activeElement, 'focus did not come back to More').toBe(more);
  await act(async () => more.click());
  await act(async () => host.querySelector('.waka-compose-paper')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  expect(host.querySelector('.waka-compose-more-menu'), 'a press outside did not close the menu').toBeNull();
});

/* Code review, 2026-11-30: Paste in More pastes where the person was
   writing, though the menu took focus, and gives that field focus back. */
it('pastes from More at the field and caret written in before the menu opened', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  props.media = []; props.text = 'before after'; await mount();
  vi.stubGlobal('navigator', { ...navigator, clipboard: { read: async () => [{ types: ['text/plain'], getType: async () => ({ text: async () => 'PASTED ' }) }] } });
  const field = host.querySelector<HTMLTextAreaElement>('.waka-compose-field')!;
  await act(async () => { field.focus(); field.setSelectionRange(7, 7); });
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="More"]')!.click());
  expect(document.activeElement?.getAttribute('role'), 'the menu did not take focus').toBe('menuitem');
  await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(node => node.textContent === 'Paste')!.click(); await Promise.resolve(); await Promise.resolve(); });
  expect(props.onText).toHaveBeenLastCalledWith('before PASTEDafter', 13);
  expect(document.activeElement, 'focus did not go back to the field').toBe(host.querySelector('.waka-compose-field'));
});

/* PASTE STANDS IN THE BAR WHILE THE PAPER IS EMPTY (2026-12-30): one press, no words added to the page. */
it('offers Paste in the bar only while the paper is empty, last, so nothing beside it moves', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  const inBar = () => host.querySelector<HTMLButtonElement>('.waka-compose-paste');
  const tools = () => [...host.querySelectorAll('.waka-note-bar-tools button:not(.waka-compose-desk)')].map(node => node.getAttribute('aria-label'));
  props.media = []; await mount();
  expect(tools()).toEqual(['Add photo', 'Take a picture', 'Your voice', 'More', 'Paste']);
  expect(host.querySelector('.waka-compose-paper')?.textContent, 'the empty paper says something about pasting').not.toMatch(/paste/i);
  props.text = 'a'; await mount();
  expect(inBar(), 'it stayed once they wrote').toBeNull(); expect(tools()).toEqual(['Add photo', 'Take a picture', 'Your voice', 'More']);
  props.text = ''; props.media = [{ id: 'photo', type: 'image', name: 'Photo.png', blob: new Blob(['p'], { type: 'image/png' }) }] as typeof props.media; await mount();
  expect(inBar(), 'it stayed beside a picture').toBeNull();
  props.media = []; props.recording = { ...props.recording, phase: 'recording' }; await mount();
  expect(inBar(), 'it took the clock\'s place').toBeNull();
});

it('reads the clipboard only when Paste in the bar is pressed, and puts the words on the paper', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  const read = vi.fn(async () => [{ types: ['text/plain'], getType: async () => ({ text: async () => 'PASTED' }) }]);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { read } });
  props.media = []; await mount();
  expect(read, 'it looked at the clipboard before a press').not.toHaveBeenCalled();
  await act(async () => { host.querySelector<HTMLButtonElement>('.waka-compose-paste')!.click(); await Promise.resolve(); await Promise.resolve(); });
  expect(read).toHaveBeenCalledTimes(1);
  expect(props.onText).toHaveBeenLastCalledWith('PASTED', 6);
  expect(document.activeElement).toBe(host.querySelector('.waka-compose-field'));
});

/* It did nothing at all when the browser would not hand the clipboard over (2026-12-29). */
it('says that Paste was refused, and gives the field back', async () => {
  const onRefusedPaste = vi.fn();
  Object.assign(props, { onRefusedPaste });
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  props.media = []; props.text = 'before'; await mount();
  vi.stubGlobal('navigator', { ...navigator, clipboard: { read: async () => { throw new Error('denied'); } } });
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="More"]')!.click());
  await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(node => node.textContent === 'Paste')!.click(); await Promise.resolve(); await Promise.resolve(); });
  expect(onRefusedPaste).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(host.querySelector('.waka-compose-field'));
});

/* Code review, 2026-11-30: the leave question put away while dictation
   listens gives focus to the listening view's Done, never to the page body. */
it('returns focus to Done after the leave question while listening', async () => {
  props.text = 'Keep me'; props.onStay = vi.fn(); props.listening = { onDone: vi.fn() }; props.asking = true; await mount();
  props.asking = false; await mount();
  expect(document.activeElement, 'focus fell to the page').toBe(host.querySelector('.waka-listening-done'));
});

/* ...and when the field's words changed after More opened (dictation, a
   share), the paste goes at their end, not at an offset that now means
   something else (code review, 2026-11-30). */
it('pastes at the end of the field when its words changed after More opened', async () => {
  props.noteBar = { mic: <button type="button" aria-label="Your voice" />, save: <button type="button" className="waka-dock-save">Save</button>, state: null };
  props.media = []; props.text = 'before after'; await mount();
  vi.stubGlobal('navigator', { ...navigator, clipboard: { read: async () => [{ types: ['text/plain'], getType: async () => ({ text: async () => ' PASTED' }) }] } });
  const field = host.querySelector<HTMLTextAreaElement>('.waka-compose-field')!;
  await act(async () => { field.focus(); field.setSelectionRange(7, 7); });
  await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="More"]')!.click());
  props.text = 'before after, and words said aloud'; await mount();
  await act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(node => node.textContent === 'Paste')!.click(); await Promise.resolve(); await Promise.resolve(); });
  expect(props.onText).toHaveBeenLastCalledWith('before after, and words said aloudPASTED', 40);
});

/* ON A PHONE THE NOTE IS THE PAGE FROM THE FIRST KEY (founder, 2026-12-10,
   of the floating quick paper: "terrible design"). A desk keeps the quick
   paper for a short note; a phone never shows it. */
it('opens a short note as the page on a phone and as the quick paper on a desk', async () => {
  props.media = []; props.text = 'a short thought';
  await mount();
  expect(host.querySelector('.jar-composer-body')?.getAttribute('data-open')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host);
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width: 899px'), media: query,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  await mount();
  expect(host.querySelector('.jar-composer-body')?.getAttribute('data-open')).toBe('1');
});
