/**
 * ═══ THE NOTEPAD ══════════════════════════════════════════════════════════
 *
 * Founder, with Apple Notes open on a blank note: "copy this apple note
 * experience." The annotations on that screenshot are the whole specification:
 * a chevron top-left — "go back to list of past inspirations" — the moment the
 * note was begun printed in grey beside it, an empty page, and one floating
 * pill in the bottom-left corner holding "2 icons: 1. record 2. image".
 *
 * WHAT LEFT, AND WHY IT WAS NOT A TRIM. Founder on the block that used to sit
 * under the field — Photo, Link and Record as three outlined buttons, then the
 * audience pair, then Save, then a line explaining the audience: "remove all."
 *
 * Five controls stacked under a blank page is a form, and a form is the one
 * thing this surface must not be. Everything that survives is either a) the
 * words, or b) in a corner:
 *
 *   the way back, top-left, where a phone puts it
 *   when this note is, top-middle, because on an empty page that is the only
 *     fact that exists yet
 *   nothing top-right: the "⋯" that held Discard went (founder,
 *     2026-11-09: "it's weird < is saving draft while ... = discard draft").
 *     The "<" asks instead, when there is something to lose; see `LeaveAsk`.
 *   attaching, bottom-left, two glyphs in one pill
 *   keeping it, bottom-right, opposite the pill
 *
 * The middle of the screen is yours. Nothing is in it.
 *
 * LINK LOST ITS BUTTON AND NOT ITS SUPPORT. A url pasted into the words is
 * already read as one by `inspirationWithPendingLink`; the field below only
 * still renders for a draft that was restored carrying one, so nothing a
 * person already typed is stranded by a button going away.
 */
import { readClipboard } from '../lib/read-clipboard';
import { useMediaQuery } from '../lib/use-media-query';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { DialogSurface } from './DialogSurface';
import { useNativeBack } from './SurfaceHeader';
import { BackChevron } from './BackChevron';
import { ComposeBlocks, type ComposeActions, type SlashChoice } from './ComposeBlocks';
import { linkLineUrl, type Placement } from '../lib/compose-blocks';
import { noteStamp } from '../lib/words';
import { NoteBar, NoteBarAttach } from './NoteBar';
import { TALLEST } from './NotePicture';
import { ListeningView } from './ListeningView';
import type { Dictation } from '../lib/use-dictation';
import { ReadWordsQuote, type ReadWords } from './ImageWords';
import type { FixOutcome } from '../lib/use-image-words';
import { HomeActionIcon } from './HomeActionIcon';
import { AuthoredSaveNotice } from './AuthoredSaveNotice';
import {inspirationWithPendingLink} from '../lib/inspiration-input';
import { fileSizeWords } from '../lib/api/file-accept';
import { formatMessage, isMessageKey, t, type SupportedLocale } from '../lib/locales';
import { attachmentLabel } from '../lib/attachment-label';
import type { ProfileStorageScope } from '../lib/profile-storage';
import { PublicChoice } from './PublicChoice';
import type { InspirationDraftMedia } from '../lib/inspiration-draft-store';
import type { useAuthoredSave } from '../lib/use-authored-save';
import type { useAudioRecording } from '../lib/use-audio-recording';

/* `fileSize` WENT WITH THE ROWS. It printed "142 KB" under every
   attachment — a fact about storage rather than about the thing, and the
   limit it was implicitly warning about is enforced by `validationError`,
   which says so in words when it is actually reached. */
/**
 * ═══ ONE ATTACHMENT, AS A TILE ══════════════════════════════════════════
 *
 * Founder, with a recording and a screenshot stacked under a blank note:
 * "when a user drops an image, can we just show the image at the bottom as
 * a grid rather than like this? I think it's a little ugly how files are
 * added today."
 *
 * WHAT WAS UGLY, AND IT WAS NOT THE ARRANGEMENT. Each file was a full-width
 * ROW: a browser-chrome `<audio controls>` — a white pill with a play
 * triangle and a volume icon, the single brightest object on a dark page
 * whose whole argument is quiet — then the filename, then "34 KB · In this
 * draft — not saved yet.", then a bordered × in its own box. Four pieces of
 * furniture per file, three of which restate what the fourth already shows.
 *
 * A TILE SHOWS THE THING INSTEAD OF DESCRIBING IT. A photo is its own
 * label; nobody reads "Screenshot 2026-10-11 at 4.49.54 PM.png" to find out
 * which picture it is. A recording has no picture, so it gets the one fact
 * a picture cannot carry — how long it is — and plays on a press.
 *
 * WHAT WENT WITH THE ROWS:
 *
 *   THE FILE SIZE. "142 KB" is a fact about storage, not about the thing;
 *   the limit it was implicitly warning about is enforced by
 *   `validationError`, which says so in words when it is actually hit.
 *
 *   "IN THIS DRAFT — NOT SAVED YET." Printed under every attachment, on a
 *   page whose bar says "Save" and "Save as draft". It is Law 4 in minature:
 *   a sentence restating the state the whole surface is in.
 *
 *   THE BROWSER'S AUDIO PLAYER. Replaced by the tile itself — one press,
 *   play or pause, the same shape as every other tile.
 */
function MediaTile({
  item, name, disabled, recording, uploading, onRemove, onRetry,
  removeLabel, retryLabel, playLabel, pauseLabel, uploadFailedLabel, problemLabel, previewFailed,
}: {
  item: InspirationDraftMedia;
  /** What to call it: its own name, or "Photo" / "File" / "Recording" when
      it has none (`attachmentLabel`) — said here, never stored on `item`. */
  name: string;
  disabled: boolean;
  /** A running recorder pauses playback: two audio streams at once is noise. */
  recording: boolean;
  uploading: boolean;
  onRemove: () => void;
  onRetry: () => void;
  /* WHOLE SENTENCES, NOT A VERB AND A FILENAME CONCATENATED. The caller
     formats them, because joining `say('worldRetry')` to a name produces
     "Try again Photo.heic" in English and worse in Korean, where the verb
     goes last. These are the only two labels on this tile, and they are the
     only thing a screen reader has to tell three photos apart. */
  removeLabel: string;
  retryLabel: string;
  /* ═══ AND THE PRESS SAYS WHAT PRESSING DOES ════════════════════════════
     The reference's `Thumbnail` — its component for exactly this tile —
     makes its one rule about the name: "Always provide a `label` prop with
     the file name so the thumbnail AND ITS REMOVE BUTTON are accessible to
     screen readers and show a tooltip on hover." Ours named the remove
     button and left the tile itself anonymous, and named the audio tile
     with the bare filename — so a recording announced as "ambience.m4a,
     button" and a listener had to press it to find out it was a transport.
     Two labels, in the same whole-sentence shape as the two above and for
     the same reason: Korean puts the verb last. */
  playLabel: string;
  pauseLabel: string;
  /** A photo this browser cannot draw: that, and that it still saves. */
  previewFailed: string;
  /** What a failed upload says, already in the reader's language. */
  uploadFailedLabel: string;
  /** Why this file cannot be kept (`validationError`), already said in the
      reader's language; empty when nothing is wrong with it. */
  problemLabel: string;
}) {
  const [url, setUrl] = useState('');
  const [failedPreview, setFailedPreview] = useState(false);
  /* A whole page saved as one long screenshot shows its top, as it will once
     it is opened (`NotePicture`); whole, it was a 40px sliver under its own ×. */
  const [long, setLong] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [seconds, setSeconds] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (recording) { audio.current?.pause(); setPlaying(false); } }, [recording]);
  useEffect(() => {
    if (!item.blob) return;
    const value = URL.createObjectURL(item.blob);
    setUrl(value); setFailedPreview(false);
    return () => URL.revokeObjectURL(value);
  }, [item.blob]);

  /* THE ONE THING WRONG WITH IT, IF ANYTHING IS — in priority order, so a
     tile never carries two marks. A file the server refused and a file too
     large are both "this one needs attention"; which it is belongs in the
     tooltip, not in a second badge. */
  /* `uploadError` is a flag, said in the reader's language (see
     `lib/inspiration-media-upload`), never printed as stored. */
  const wrong = problemLabel || (item.uploadError ? uploadFailedLabel : '');
  const retryable = Boolean(item.uploadError) && !item.validationError && !uploading;
  const clock = seconds === null ? '' :
    `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

  return (
    /* THE NAME IS ON THE TILE, NOT PRINTED UNDER IT. The filename row was
       most of what made the old list a wall, and nobody reads
       "Screenshot 2026-10-11 at 4.49.54 PM.png" to find out which picture
       it is — but on the one occasion you DO want it, hovering is where
       the reference puts it. Nothing is shown until you ask. */
    <li className={`jar-tile${wrong ? ' jar-tile--wrong' : ''}${uploading ? ' jar-tile--busy' : ''}`}
      data-goes-on={long && !failedPreview ? '' : undefined} title={name}>
      {item.type === 'image' && url && !failedPreview ? (
        <img src={url} alt={name} onError={() => setFailedPreview(true)}
          onLoad={event => setLong(event.currentTarget.naturalWidth < event.currentTarget.naturalHeight * TALLEST)} />
      ) : item.type === 'audio' && url ? (
        <>
          {/* THE TILE IS THE PLAYER. No `controls`, so the browser draws
              nothing of its own — see the note above about the white pill. */}
          <audio ref={audio} src={url} preload="metadata" aria-hidden="true"
            onLoadedMetadata={event => {
              const length = event.currentTarget.duration;
              setSeconds(Number.isFinite(length) ? length : null);
            }}
            onEnded={() => setPlaying(false)} />
          <button type="button" className="jar-tile-face" disabled={recording}
            aria-label={playing ? pauseLabel : playLabel}
            onClick={() => {
              const node = audio.current;
              if (!node) return;
              if (node.paused) { void node.play(); setPlaying(true); }
              else { node.pause(); setPlaying(false); }
            }}>
            <HomeActionIcon kind={playing ? 'pause' : 'play'} />
            {clock ? <span className="jar-tile-clock">{clock}</span> : null}
          </button>
        </>
      ) : item.type === 'file' ? (
        /* ═══ A FILE IS ITS NAME AND ITS SIZE (2026-10-16) ════════════════
           Founder: a file shows "as a small tile (icon + name + size) where
           image thumbnails show". A PDF has no picture to stand in for it,
           so the tile says what it is — the page glyph, the name, and how
           big — which is the one place the size note above is overruled:
           for a photo the size was storage trivia; for a document it is
           the difference between a letter and a report. */
        <span className="jar-tile-face jar-tile-file">
          <HomeActionIcon kind="file" />
          <span className="jar-tile-file-name">{name}</span>
          {item.blob?.size ? <span className="jar-tile-clock">{fileSizeWords(item.blob.size)}</span> : null}
        </span>
      ) : item.type === 'link' && item.url ? (
        <a className="jar-tile-face jar-tile-link" href={item.url} target="_blank" rel="noreferrer">
          {name}
        </a>
      ) : (
        /* A PHOTO THIS BROWSER CANNOT DRAW — a HEIC anywhere but Safari, most
           often. The mark a list gives such a photo, and that it still saves;
           never its file name, and it goes nowhere to be looked at. */
        <span className="jar-tile-face jar-tile-undrawn">
          {failedPreview || !item.blob ? <HomeActionIcon kind="photo" /> : null}
          {failedPreview ? <span>{previewFailed}</span> : null}
        </span>
      )}

      {retryable ? (
        <button type="button" className="jar-tile-retry" disabled={disabled}
          title={wrong} aria-label={retryLabel} onClick={onRetry}>↻</button>
      ) : null}
      <button type="button" className="jar-tile-x" disabled={disabled}
        title={wrong || undefined}
        aria-label={removeLabel}
        /* the caret stays in the words, and a phone's keys stay up */
        onMouseDown={event => event.preventDefault()} onClick={onRemove}>×</button>
    </li>
  );
}

function MediaPreview({ item, recording = false, label, previewFailed }: { item: InspirationDraftMedia; recording?: boolean; label?: string; previewFailed: string }) {
  const [url, setUrl] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => { if (recording) audio.current?.pause(); }, [recording]);
  useEffect(() => {
    if (!item.blob || item.validationError) return;
    const value = URL.createObjectURL(item.blob); setUrl(value); setImageFailed(false);
    return () => URL.revokeObjectURL(value);
  }, [item.blob, item.validationError]);
  if (item.validationError) return null;
  if (item.type === 'image' && url) return imageFailed
    ? <p className="jar-composer-storage-note">{previewFailed}</p>
    : <img src={url} alt={item.name} onError={() => setImageFailed(true)} />;
  if (item.type === 'audio' && url) return <audio ref={audio} controls={!recording} src={url} preload="metadata" aria-label={label ?? item.name} />;
  return null;
}
export type { ReadWords } from './ImageWords';

/* ═══ NO CREATURE ON THIS PAGE (founder, 2026-11-30) ═══════════════════════
   "The save should focus on saving. I don't want the creature to react to it
   just yet." `CreatureLine` — the creature, small, saying "Want to say why?"
   over a share that arrived — went: nothing on the save page speaks. The
   creature answers a save on home, afterwards, with its one-line reaction
   and the past save this one is close to. */

/**
 * ═══ "<" ASKS, WHEN THERE IS SOMETHING TO LOSE ═══════════════════════════
 * Founder, 2026-11-09: "it's weird < is saving draft while ... = discard
 * draft." Two exits for one note, in two corners, each doing something
 * different and neither saying which. Now there is one way out, the "<", and
 * on an inspiration with something in it a small card asks: Save as draft
 * (what "<" always did) or Discard. The ask IS the confirm, so Discard asks
 * nothing more. An empty one just leaves; there is nothing to ask about.
 * Escape, or a tap on the dim, puts the question away and you stay.
 */
function LeaveAsk({ question, keepLabel, discardLabel, stayLabel, failed, failedLabel, busy, busyLabel, cannotDiscard, onKeep, onDiscard, onStay }: {
  question: string; keepLabel: string; discardLabel: string; stayLabel: string; failed: boolean; failedLabel: string;
  busy: boolean; busyLabel: string; cannotDiscard: boolean; onKeep: () => void; onDiscard: () => void; onStay: () => void;
}) {
  const box = useRef<HTMLDivElement>(null), first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  /* While a discard runs both answers are disabled, which would drop focus
     onto the page under the dim; the card itself holds it instead. */
  useEffect(() => { if (busy) box.current?.focus(); }, [busy]);
  /* FOCUS STAYS IN THE CARD (code review, 2026-11-10): it says it is modal,
     so Tab walks its two answers and never onto the page under the dim. */
  const keepFocus = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const acts = [...(box.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    event.preventDefault();
    if (!acts.length) { box.current?.focus(); return; }
    const at = acts.indexOf(document.activeElement as HTMLButtonElement);
    acts[(at + (event.shiftKey ? -1 : 1) + acts.length) % acts.length]!.focus();
  };
  /* ═══ IT ASKS IN THE MIDDLE, OVER THE PAGE (founder, 2026-11-10) ═══════
     First a creature's bubble at the top of the page, then the bar's row at
     its foot: "I'm pressing the back button on top left but [the question]
     is at the bottom so it's very confusing. Maybe it should be a modal."
     A small card in the middle over a dimmed page, so the answer to the
     "<" is where the eye already is. A press on the dim is staying: on its
     click, not its pointerdown, so the dim is still there to take the tap
     and nothing under it is pressed (code review, 2026-11-10). */
  return <div className="waka-note-ask" role="alertdialog" aria-modal="true" aria-labelledby="waka-note-ask-q" onKeyDown={keepFocus}>
    <div className="waka-note-ask-scrim" aria-hidden="true" onClick={onStay} />
    <div ref={box} className="waka-note-ask-card" tabIndex={-1}>
      <p id="waka-note-ask-q" className="waka-note-ask-q">{question}</p>
      {failed ? <p className="waka-note-ask-failed" role="alert">{failedLabel}</p> : null}
      <div className="waka-note-ask-acts">
        {/* STAYING IS SAID, not only a tap on the dim (audit, 2026-11-26). */}
        <button type="button" className="waka-note-ask-act waka-note-ask-act--quiet waka-note-ask-act--stay" disabled={busy} onClick={onStay}>{stayLabel}</button>
        <button type="button" className="waka-note-ask-act waka-note-ask-act--quiet" disabled={busy || cannotDiscard} onClick={onDiscard}>{busy ? busyLabel : discardLabel}</button>
        <button ref={first} type="button" className="waka-note-ask-act" disabled={busy} onClick={onKeep}>{keepLabel}</button>
      </div>
    </div>
  </div>;
}

/* `HeroPhoto` WENT WITH THE DUMP-ANYTHING PAGE (2026-11-30): the first
   picture no longer stands apart, large, with the rest on a shelf. Every
   picture sits where it was added, several together as a grid, and one on
   its own as a whole soft-cornered image (`ComposeBlocks`). */

/** Room for a picture and its words side by side: the opened page's own
    condition (`.waka-over-one[data-beside]`, claims.css). */
const BESIDE_A_PICTURE = '(min-width: 900px), (min-width: 640px) and (max-height: 559px)';

export function InspirationComposer(props: {
  owner?: string;
  noticeInDock?: boolean;
  text: string; media: InspirationDraftMedia[]; locale: SupportedLocale;
  /** Where the page draws each picture, recording and file (the draft's
      device-only `placements`; never in `text`). */
  placements?: Placement[]; onPlacements?: (update: (placements: Placement[], text: string) => Placement[]) => void;
  /** Writes into the draft's current words (see `ComposeBlocks`). */
  onTextFrom?: (update: (text: string) => { text: string; caret: number } | null) => void;
  /** An AI chat was pasted into the note: its save records the door. */
  onChatPasted?: () => void;
  /** The draft's identity, so a late answer for another draft is dropped. */
  draftKey?: string;
  /** Where the caret was when the page was last on screen. */
  restoreCaret?: number;
  linkText: string; onLinkText: (value:string)=>void;
  ready: boolean; busy: boolean; error: string; uploadingId: string | null;
  save: ReturnType<typeof useAuthoredSave>; recording: ReturnType<typeof useAudioRecording>;
  inputRef: Ref<HTMLTextAreaElement>;
  /** When the draft under this page was last touched, so a note restored
      tomorrow is not stamped with tomorrow. Absent for a blank one. */
  draftUpdatedMs?: number;
  recordingCandidate?: InspirationDraftMedia | null; onChooseRecording: (useNew: boolean) => void;
  onText: (text: string, caret: number) => void; onFiles: (files: File[]) => void;
  onRetryFile: (id: string) => void;
  onRemove: (id: string) => void;
  /* `onPast` IS GONE, AND IT WAS NEVER CALLED. It was the chevron's — "the
     archive this note is about to join" — and the chevron went three
     rounds of being made quieter before the founder removed it outright:
     "I still don't get why you have this carrot button when I do new
     inspiration, because I can just go to all the inspirations using the
     bottom panel." `NotePage` carries that whole argument.

     What survived the removal was the PROP: declared here, documented here,
     passed from `Home` with a three-line comment about a navigation race,
     stubbed in two suites — and reached by nothing. That is worse than dead
     code, because every part of it reads as live: a prop with a doc comment
     is a contract, and the next person to open this file would have gone
     looking for the control that honours it. The way out of this page is
     the dock, which `way-out.test.ts` is the gate for. */
  onClose: () => void; onSubmit: () => void;
  /** THE "<" AND ESCAPE, ONE HANDLER (nav system R3): it asks before leaving
      a note with something in it (`asking`), and a second press stays. */
  onBack: () => void;
  /** The page's address, for the native back gestures. */
  gesture?: string | null;
  onDiscard?: () => Promise<boolean>;
  discardDisabled?: boolean;
  /** The "<" was pressed on a note with something in it: ask Keep as draft
      or Discard in the creature's bubble. `onClose` keeps the draft and
      leaves; `onStay` puts the question away. */
  asking?: boolean;
  onStay?: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void; onForkDraft: () => void;
  /** True when the draft changed in another tab — the one state the "keep as
      a separate draft" button answers. A flag, not a match on the error's
      words: those are said in the reader's language, and Korean never
      contained "another tab". */
  draftConflict: boolean;
  /* ═══ THE NOTE BAR (design E3, Writing, PhotoNote) ═══════════════════════
     The words get the full width; the mic (left) and Save (right) sit in a
     slim row under them. `Home` owns the microphone and the save rule, so it
     hands the three pieces in; this page lays them out. */
  noteBar?: { mic: ReactNode; save: ReactNode; state: ReactNode };
  /** A COHORT MEMBER'S CHOICE, WHERE THE SAVE IS MADE (2026-12-28): private
      or public (`PublicChoice`), at the end of the day's line. Private for
      every save until changed. Absent for anyone outside a cohort. */
  cohort?: {
    on: boolean;
    onChange: (on: boolean) => void;
    scope: ProfileStorageScope | null;
    cohortId?: string;
    cohortName?: string;
    cohorts?: ReadonlyArray<{ id: string; name: string }>;
    onSelectCohort?: (id: string) => void;
  };
  /** A file through the file door (a PDF, a document), beside the photo. */
  onDocuments?: (files: File[]) => void;
  /** Files were dropped while the page could not take them (a save in
      flight): said, never dropped silently. */
  onRefusedDrop?: () => void;
  /** The browser would not hand over what was copied: said, with the way that
      always works, where 붙여 넣기 did nothing at all (2026-12-29). */
  onRefusedPaste?: () => void;
  /** Files dropped on the page: pictures and other files together, each
      sent to its own door by the page that owns the doors. Without it a
      drop goes where a picked picture goes. */
  onDropped?: (files: File[]) => void;
  /** What the server read off the large photo, when it has said (seam). */
  readWords?: ReadWords | null;
  /** Correct those words; absent, Fix is not offered. Resolves to an outcome. */
  onFixReadWords?: (text: string) => Promise<FixOutcome>;
  /** A share that arrived from another app (design F5): the creature asks
      why, with Add a note / That's all. It still waits for Save. */
  arrival?: boolean;
  /** The microphone is open: the bar gives way to the listening view. */
  listening?: { onDone: () => void; onSave?: () => void; dictation?: Pick<Dictation, 'held' | 'pause' | 'resume' | 'discard'> };
}) {
  const linkInput = useRef<HTMLInputElement>(null);
  const [discarding, setDiscarding] = useState(false), [discardFailed, setDiscardFailed] = useState(false);
  const discardLock = useRef(false);
  const [addingLink, setAddingLink] = useState(Boolean(props.linkText));
  /** Whether a file is being held over this page right now. See the drop
      note on the surface below for why the page has to answer. */
  const [overhead, setOverhead] = useState(false);
  const link = props.linkText;
  /* WHEN THIS NOTE IS, read once. Taking it from the draft's own `updatedAt`
     live would reprint the minute under somebody's hand on every keystroke,
     which is the world moving without them moving it. */
  const when = useRef<number | null>(null);
  if (when.current === null) when.current = (props.text.trim() && props.draftUpdatedMs) ? props.draftUpdatedMs : Date.now();
  useEffect(()=>{if (props.linkText) setAddingLink(true);},[props.linkText]);
  /* ═══ `blocked` IS A DISABLING CONDITION, NOT THE SAVE RULE ══════════
     It asks whether this page can take INPUT right now — a file, a typed
     url, a press on Cancel — and it is the right question for all three.
     It is not the save rule, and it used to be read as one: `Enter` in the
     link field below called `submit()` only `if (!blocked)`, which made
     this the THIRD hand-written copy of a condition `lib/keep-ready.ts`
     exists to state once. It disagreed with the other two in both
     directions: it has no idea whether a file is marked or whether the
     microphone is open, and it refuses a save during an upload the rule
     would also refuse but for reasons it words differently.

     THE GATE IS `keepIt`, which asks `whyNotKept` at the moment of the
     press and reads the draft store's current contents to do it. So the
     field hands the press up and lets the rule answer — and when the rule
     refuses, the bar says WHY, which the silent `if (!blocked)` could not.
     The check was also already redundant for most of what it covered: the
     input is `disabled={blocked}`, and a disabled input has no keydown to
     gate. */
  const blocked = discarding || props.busy || Boolean(props.save.pending) || !props.ready || props.recording.phase !== 'idle';
  const discardUnavailable = props.discardDisabled || props.busy || Boolean(props.save.pending) || props.save.busy || !props.ready || props.recording.phase !== 'idle';
  const asking = Boolean(props.asking);
  /* FOCUS GOES TO THE QUESTION'S FIRST ACT WHEN IT APPEARS (`LeaveAsk`), AND
     BACK TO THE "<" THAT ASKED IT WHEN IT IS PUT AWAY. */
  const wasAsking = useRef(false);
  useEffect(() => {
    if (wasAsking.current && !asking) {
      setDiscardFailed(false);
      /* Back to the way out the person can see: Back in the bar, or, while
         the listening view covers it, that view's Done; else the words. */
      (document.querySelector<HTMLElement>('.jar-inspiration-composer .waka-listening-done')
        ?? document.querySelector<HTMLElement>('.jar-inspiration-composer .waka-compose-back')
        ?? document.querySelector<HTMLElement>('.jar-inspiration-composer .waka-compose-field'))?.focus();
    }
    wasAsking.current = asking;
  }, [asking]);
  const stay = () => { if (!discarding) props.onStay?.(); };
  const discardNow = async () => {
    if (discardLock.current || discardUnavailable || !props.onDiscard) return;
    discardLock.current = true; setDiscarding(true); setDiscardFailed(false);
    try { if (!await props.onDiscard()) setDiscardFailed(true); }
    catch { setDiscardFailed(true); }
    finally { discardLock.current = false; setDiscarding(false); }
  };
  const say = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  const bodyRef = useRef<HTMLDivElement>(null);
  /* The share that arrived from another app keeps its two acts; the
     creature's question over it went (no creature on this page). */
  const attach = useRef<{ photos: () => void; files: () => void; camera: () => void }>(null);
  const micBox = useRef<HTMLSpanElement>(null);
  /* THE "/" MENU'S PICTURE, FILE AND VOICE are the bar's own presses,
     pressed from the menu inside the same keystroke, so the chooser and
     the microphone open exactly as they do from the bar. */
  const slash = (choice: Exclude<SlashChoice, 'quote' | 'link'>) => {
    if (blocked) return;
    if (choice === 'picture') attach.current?.photos();
    else if (choice === 'file') attach.current?.files();
    else micBox.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.click();
  };
  /* PASTE AS A PRESS (phones, where a long-press is the only other way):
     reads the clipboard when the browser allows it, pictures first; when
     it does not, the field takes focus so the system paste is one press. */
  /* THE FIELD AND CARET A PASTE IS FOR (code review, 2026-11-30): the last
     field written in and where its caret was, remembered when More opens,
     before the menu takes focus. */
  const lastField = useRef<HTMLTextAreaElement | null>(null);
  const pasteTarget = useRef<{ field: HTMLTextAreaElement; value: string; start: number; end: number } | null>(null);
  const pasteFromClipboard = async () => {
    const target = pasteTarget.current?.field.isConnected ? pasteTarget.current : null;
    const field = target?.field ?? bodyRef.current?.querySelector<HTMLTextAreaElement>('.waka-compose-field:focus')
      ?? [...(bodyRef.current?.querySelectorAll<HTMLTextAreaElement>('.waka-compose-field') ?? [])].pop();
    if (field) {
      field.focus();
      /* The remembered caret holds only while the field holds what it held
         then; words changed since (dictation, another edit) put the paste at
         its end rather than at an offset that now means something else. */
      if (target && field.value === target.value) field.setSelectionRange(target.start, target.end);
      else if (target) field.setSelectionRange(field.value.length, field.value.length);
    }
    try {
      const { pictures, words } = await readClipboard();
      if (pictures.length) { props.onFiles(pictures); return; }
      if (words && field) {
        field.focus();
        const at = field.selectionStart, end = field.selectionEnd;
        /* Through the page's own paste first (a link on an empty line becomes
           its card); where a synthetic paste cannot be made, as text. */
        let handled = false;
        try {
          const data = new DataTransfer(); data.setData('text/plain', words);
          handled = !field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
        } catch { handled = false; }
        if (!handled) {
          const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
          const next = field.value.slice(0, at) + words + field.value.slice(end);
          set?.call(field, next); field.setSelectionRange(at + words.length, at + words.length);
          field.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    } catch { field?.focus(); props.onRefusedPaste?.(); }
  };
  /* `invalidFiles` AND `empty` WENT WITH THE SAVE BUTTON. Both existed only
     to decide whether that button was there and whether it was pressable;
     the bar asks the same two questions now and asks them of the draft
     directly — `composerHasWords` and `composerCanKeep` in `Home.tsx`,
     which is also where `keepIt`'s own guards live, so there is one copy of
     each condition instead of two that can disagree. */
  const submit = () => {
    try {
      inspirationWithPendingLink(props.text,link);props.onSubmit();
    } catch {linkInput.current?.setCustomValidity(say('worldComposerInvalidLink'));linkInput.current?.reportValidity();}
  };
  useEffect(()=>{if(addingLink)linkInput.current?.focus();},[addingLink]);
  /* ═══ THE PAGE ANSWERS A FILE HELD OVER IT ════════════════════════════
     The reference's `FileInput` calls the drop target a required part of
     its anatomy — "Drop zone: Required: the clickable area for file selection;
     in dropzone mode, also accepts dragged files" — and spends a Don't on
     it: "Don't avoid dropzone mode unless space is constrained;
     drag-and-drop is the expected interaction for file uploads."

     This page already took drops and said nothing about it. Dragging a
     photo across it looked exactly like dragging a photo across a page
     that would reject it, and the only way to learn otherwise was to let
     go and see. A target that gives no sign is not a target.

     WHAT IT ANSWERS WITH IS LIGHT, because that is the only channel this
     product has: the whole page lifts one step while something is held
     over it. Not an outline, not a dashed rectangle, not "Drop files
     here" — the reference's own drop zone draws a box with an upload icon
     and a line of hint text in it, and all three are furniture on the one
     surface whose specification is that there is none. The page is the
     drop zone, so the page is what lights.

     AND IT ANSWERS ONLY WHEN IT WOULD ACCEPT. `blocked` is the same guard
     the drop itself uses, so a page mid-save does not promise to take a
     file it is about to refuse.

     `relatedTarget` IS WHY THIS IS NOT A COUNTER. `dragleave` fires every
     time the pointer crosses into a child — the textarea, a tile, the
     link field — so the naive version flickered off and on down the whole
     page. Leaving for somewhere still inside the surface is not leaving;
     dragging out of the WINDOW gives a null `relatedTarget`, which
     `contains` reports as outside, so that case still clears. */
  const overheadOff = () => setOverhead(false);
  /* ═══ A QUICK PAPER THAT OPENS INTO THE PAGE (founder, 2026-11-30: "I did
     like the previous version because it let me feel like I could just
     type a very quick thought", and earlier "fill the whole page without
     this box format") ═══════════════════════════════════════════════════
     It starts as a small paper on the night, centred with its bar, for a
     quick thought. It opens into the full-window page (no box, a centred
     column, the bar at the foot) once it is plainly more: past about four
     lines or 220 characters, a second attachment, a quote or a link card,
     a picture that leads, or a press on "Open as a page". Once open it stays
     open for that draft; motion carries the paper from where it is
     (`claims.css`), at once with reduced motion. No line is drawn as a
     title, open or not (founder, 2026-12-27: "i dont want first sentence to
     be big title like this"). */
  const wordLines = props.text.split('\n');
  const extras = props.media.filter(item => !item.id.startsWith('text-link:') && item.type !== 'link').length;
  const leadsWithPicture = (props.placements ?? []).some(placement => placement.afterChar < 0
      && placement.ids.some(id => props.media.find(item => item.id === id)?.type === 'image'))
    || (!props.text.trim() && props.media.some(item => item.type === 'image'));
  /* ═══ WHERE THE OPENED PAGE HAS TWO COLUMNS, SO HAS THIS ONE (2026-12-29) ═══
     A photo stood over its words here and beside them once it was saved, so the
     page rearranged itself between Save and the first look back. The same
     window, the same two columns; and there a picture opens the page wherever
     in the words it came, since a saved one is always beside them. */
  const beside = useMediaQuery(BESIDE_A_PICTURE) && props.media.some(item => item.type === 'image');
  const grown = beside || wordLines.length > 4 || props.text.length > 220 || extras >= 2 || leadsWithPicture
    || wordLines.some(line => line.startsWith('> ') || Boolean(linkLineUrl(line)));
  /* ═══ ON A PHONE THE NOTE IS THE PAGE FROM THE FIRST KEY (founder,
     2026-12-10, of the quick paper: "terrible design") ═══ A grey box floating
     on the night, sized to its words, then moved about to look centred, was
     the "box format" the founder asked to be rid of on 2026-11-30 ("fill the
     whole page without this box format"). On a phone the words now start on
     the page itself, top-left under the day, and the bar waits on the keys.
     A desk keeps the quick paper, which it has the room to float. */
  const phone = useMediaQuery('(max-width: 899px)');
  const [openedByHand, setOpened] = useState(grown);
  const opened = phone || openedByHand;
  useEffect(() => { if (grown) setOpened(true); }, [grown]);
  /* A different draft starts as what it is, quick or open. */
  const openedFor = useRef(props.draftKey);
  useEffect(() => { if (openedFor.current !== props.draftKey) { openedFor.current = props.draftKey; setOpened(grown); } }, [props.draftKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = useRef<ComposeActions>(null);
  const [more, setMore] = useState(false);
  /* Under 375px (see the stylesheet's MEASURED note), Camera is in More. */
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(max-width: 389px)').matches));
  useEffect(() => {
    const query = typeof window !== 'undefined' ? window.matchMedia?.('(max-width: 389px)') : undefined;
    if (!query) return undefined;
    const update = () => setNarrow(query.matches);
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  const moreButton = useRef<HTMLButtonElement>(null), moreMenu = useRef<HTMLSpanElement>(null);
  /* ═══ MORE IS A MENU, AND BEHAVES LIKE ONE (code review, 2026-11-30) ═══
     Opening it puts focus on its first item; Escape closes it (and only
     it) and gives focus back to More; a press anywhere outside closes it. */
  useEffect(() => {
    if (!more) return undefined;
    const field = lastField.current;
    pasteTarget.current = field?.isConnected ? { field, value: field.value, start: field.selectionStart, end: field.selectionEnd } : null;
    moreMenu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const outside = (event: PointerEvent) => {
      if (moreMenu.current?.contains(event.target as Node) || moreButton.current?.contains(event.target as Node)) return;
      setMore(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [more]);
  /* IT OPENS WHOLE OR IT RISES FROM THE FOOT (2026-12-29): centred on its button,
     with larger text or the page zoomed it ran off the right edge. */
  useLayoutEffect(() => {
    const menu = moreMenu.current, at = more ? menu?.getBoundingClientRect() : undefined;
    if (menu && at?.width && (at.left < 4 || at.right > window.innerWidth - 4 || at.top < (window.visualViewport?.offsetTop ?? 0))) menu.setAttribute('data-sheet', '');
  }, [more]);
  const later = () => { if (!discarding) props.onClose(); };
  /** Whose page this is, when it is not the person's own, beside the day. */
  /* THE SYSTEM'S BACK STILL ASKS. A phone's back gesture (Android's back,
     iOS's edge swipe in the app) is a leave somebody did not choose by
     pressing Back, so it keeps the old question: Save as draft, Discard or
     Stay (`LeaveAsk`, through `onBack`). It is also where Discard lives now. */
  useNativeBack(props.onBack, props.gesture ?? null);
  const owner = (day: string) => props.owner ? `${props.owner} · ${day}` : day;
  return <DialogSurface className="jar-seek jar-inspiration-composer" modal={false} motion="modal" aria-label={say('worldComposeBodyPlaceholder')}
    /* ESCAPE IS LATER (2026-11-30): it keeps the draft and goes home, the same
       as the word in the corner. */
    onClose={asking ? stay : later} escapeLeavesAsModal={false} data-jar-chrome="1"
    data-dropping={overhead ? '1' : undefined}
    onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setOverhead(!blocked);
    }}
    onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) overheadOff(); }}
    onDragEnd={overheadOff}
    onDrop={event => { overheadOff(); if (event.dataTransfer.files.length) { event.preventDefault(); if (!blocked) (props.onDropped ?? props.onFiles)([...event.dataTransfer.files]); else props.onRefusedDrop?.(); } }}>
    {/* ═══ AND NOW IT SAYS SO (founder, 2026-11-30, choosing "Dump
        anything") ═══ A soft dashed line over the whole page, with the one
        sentence that says what it takes, while something is held over it
        and only then. */}
    {overhead ? <div className="waka-compose-drop" aria-hidden="true"><span>{say('worldComposeDrop')}</span></div> : null}
    {/* ═══ NOTHING IN THE CORNERS (founder, 2026-11-30: "on mobile I don't
        like how Later is a button on the top left; make it part of the
        action bar at the bottom") ═══ The way out is "Back" (founder, 2026-11-30: one exit word everywhere; it was "Later"), in the bar,
        just before Save, on a desk and a phone alike; Escape is Back too.
        The day is the column's own quiet first line. */}
    <div ref={bodyRef} className="jar-composer-body" data-open={opened ? '1' : undefined} data-beside={beside ? '' : undefined}
      onFocus={event => { if (event.target instanceof HTMLTextAreaElement && event.target.classList.contains('waka-compose-field')) lastField.current = event.target; }}>
    {/* A PRESS ON THE PAPER'S EMPTY PART WRITES AT ITS END: the line waiting
        under a picture takes no room until it is in use, so the paper
        itself is where you tap to carry on. */}
    <div className="waka-compose-paper" onMouseDown={event => {
      if (event.target !== event.currentTarget && !(event.target as Element).classList?.contains('waka-compose-page')) return;
      const fields = [...(bodyRef.current?.querySelectorAll<HTMLTextAreaElement>('.waka-compose-field') ?? [])];
      const last = fields[fields.length - 1];
      if (!last) return;
      event.preventDefault(); last.focus(); last.setSelectionRange(last.value.length, last.value.length);
    }}>
    {props.cohort ? <div className="waka-compose-top">
      <p className="waka-compose-day">{owner(noteStamp(when.current, Date.now(), props.locale))}</p>
      <div className="waka-compose-cohort-controls">
        {props.cohort.cohorts && props.cohort.cohorts.length > 1 && props.cohort.onSelectCohort ? (
          <select
            className="waka-public-choice-select"
            data-act="select-cohort"
            aria-label={say('publicCohortSelect')}
            value={props.cohort.cohortId ?? props.cohort.cohorts[0]!.id}
            disabled={blocked}
            onChange={(event) => props.cohort?.onSelectCohort?.(event.target.value)}
          >
            {props.cohort.cohorts.map((item) => (
              <option key={item.id} value={item.id}>{item.name || item.id}</option>
            ))}
          </select>
        ) : null}
        <PublicChoice on={props.cohort.on} onChange={props.cohort.onChange} scope={props.cohort.scope} locale={props.locale} disabled={blocked} cohortId={props.cohort.cohortId} cohortName={props.cohort.cohortName} />
      </div>
    </div> : <p className="waka-compose-day">{owner(noteStamp(when.current, Date.now(), props.locale))}</p>}
    {/* A share from another app (F5) still offers its two acts. */}
    {props.arrival && !props.media.some(item => item.type === 'image') ? <div className="waka-note-arrival">
      <button type="button" className="waka-note-arrival-act" onClick={() => [...(bodyRef.current?.querySelectorAll<HTMLTextAreaElement>('.waka-compose-field') ?? [])].pop()?.focus()}>{say('worldShareAddNote')}</button>
      <button type="button" className="waka-note-arrival-act" disabled={blocked} onClick={submit}>{say('worldShareThatsAll')}</button>
    </div> : null}
    {/* ═══ THE PAGE (founder, 2026-11-30: "a notion page where I really want
        to fill it in", "make it easy to dump anything") ═══════════════════
        The words, every line alike, and every
        picture, link, recording and file where it was added. See
        `ComposeBlocks` and `lib/compose-blocks.ts`. */}
    {props.listening ? null : <ComposeBlocks text={props.text} media={props.media} placements={props.placements} onPlacements={props.onPlacements ?? (() => undefined)} onTextFrom={props.onTextFrom} onChatPasted={props.onChatPasted} draftKey={props.draftKey} restoreCaret={props.restoreCaret} locale={props.locale} beside={beside} readOnly={blocked}
      actions={page}
      inputRef={props.inputRef} onText={props.onText} onKeyDown={props.onKeyDown}
      onFiles={files => { if (!blocked) props.onFiles(files); }}
      onSlash={slash}
      removeLinkLabel={site => formatMessage(props.locale, 'worldComposeRemoveLink', { site })}
      afterFirstPicture={props.readWords ? <ReadWordsQuote words={props.readWords} locale={props.locale} onFix={props.onFixReadWords} disabled={blocked} /> : null}
      renderMedia={item => {
        const name = attachmentLabel(props.locale, item.type, item.name);
        return <MediaTile item={item} name={name} disabled={blocked}
          recording={props.recording.phase !== 'idle'}
          uploading={props.uploadingId === item.id}
          removeLabel={formatMessage(props.locale, 'worldComposerRemoveFile', { name })}
          retryLabel={formatMessage(props.locale, 'worldComposerRetryFile', { name })}
          playLabel={formatMessage(props.locale, 'worldComposerPlayFile', { name })}
          pauseLabel={formatMessage(props.locale, 'worldComposerPauseFile', { name })}
          previewFailed={say('worldComposerPhotoPreviewFailed')}
          uploadFailedLabel={say('worldComposerUploadFailed')}
          /* stored as a key; a draft from before that still holds a sentence */
          problemLabel={!item.validationError ? '' : isMessageKey(item.validationError) ? say(item.validationError) : item.validationError}
          onRemove={() => {
            /* pressed from the keyboard, the press goes with its picture: back to the words */
            const held = document.activeElement?.closest('.jar-tile');
            props.onRemove(item.id);
            if (held) page.current?.focus();
          }}
          onRetry={() => props.onRetryFile(item.id)} />;
      }} />}
    {addingLink ? <div className="jar-composer-link">
      <input ref={linkInput} type="url" value={link} disabled={blocked} aria-label={say('worldPasteTheLink')} placeholder="https://" onChange={event => { event.target.setCustomValidity(''); props.onLinkText(event.target.value); }}
        onKeyDown={event=>{if(event.key==='Enter'&&!event.nativeEvent.isComposing&&!event.repeat){event.preventDefault();event.stopPropagation();submit();}}} />
      <button type="button" disabled={blocked} onClick={()=>{props.onLinkText('');setAddingLink(false);}}>{say('worldComposerCancelLink')}</button>
    </div> : null}
    {/* STRIPPED: "This link will be saved with the inspiration." under the
        link field. Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */}
    {/* ═══ THE SHELF ═══════════════════════════════════════════════════
        Founder: "when a user drops an image, can we just show the image at
        the bottom as a grid rather than like this?"

        A GRID, AND AT THE BOTTOM. Both halves were asked for and the second
        is the one with a reason beyond taste: attachments used to push the
        words down the page as they arrived, so dropping a third photo moved
        the sentence somebody was in the middle of writing. The shelf is
        pinned under the field now and the words never move.

        See `MediaTile` for what each tile shows and what the rows it
        replaces were saying that nothing needed to say.

        ═══ THE SHELF IS A GROUP, AND IT SAYS SO WHERE SAYING IT COSTS
        NOTHING ═══════════════════════════════════════════════════════
        The reference's `ChatComposerDrawer` is its pattern for a tray of
        attachments beside a writing field, and its first rule is about the
        name: "Give `label` a concrete plural noun such as 'Attachments' so
        the expand and collapse actions have a useful accessible name."
        Its `List` says the same thing from the other side — "List title:
        Required: Heading that labels the list", "provide a header to label
        the list and give context to screen readers".

        WE TOOK THE NOUN AND REFUSED THE HEADING. A visible "Attachments"
        over three visible attachments is Law 4 — a label restating what is
        already on screen — on the one page whose specification is that
        nothing is on it. So the plural noun is the list's accessible name
        and draws no pixels.

        AND WE REFUSED THE BADGE. The drawer's collapsed summary is "the
        default count Badge and label"; `Badge`'s own page forbids exactly
        that use — "Don't use badges for metadata. Durations, counts, dates
        and descriptions are not statuses or categories." It is coherent
        there because a COLLAPSED drawer has hidden its contents and the
        count stands in for them. This shelf never collapses, so a "3"
        beside three tiles counts something you are looking at.

        `role="list"` IS NOT REDUNDANT HERE. Safari drops list semantics
        from a `ul` with `list-style: none`, which this one has, so without
        it the group name above would be announced over three loose items
        rather than over a set of three. */}
    {/* THE SHELF IS THE PAGE NOW: see `ComposeBlocks`. */}
    {/* ═══ AND THE TWO SENTENCES UNDER THE ROWS ARE IN THE BAR ══════════
        Founder: "states should show and disappear in the bottom bar only."

        "Keep up to five attachments…" was an alert that appeared the moment
        a sixth arrived and pushed the whole shelf down; it is
        `worldComposerTooManyFiles` on the bar's Save now, which is the
        control it actually blocks — see `keep-ready.ts`.

        "Uploading file 2 of 3… Keep this window open." lost its count on
        purpose. A person cannot act on which of three files is in flight,
        the instruction was asking them not to do something they were not
        doing, and the bar says `worldComposerUploading` while any of them
        is moving. The tile that is actually uploading dims, which is the
        same fact where it belongs. */}
    {props.recording.phase !== 'idle' && props.media.some(item => item.type === 'audio') ? <p className="jar-composer-storage-note">{say('worldComposerEarlierRecordingStays')}</p> : null}
    {props.recordingCandidate ? <section className="jar-recording-choice" aria-label={say('worldComposerChooseRecording')}>
      <p>{say('worldComposerNewRecording')}</p><MediaPreview item={props.recordingCandidate} label={say('worldComposerNewRecording')} previewFailed={say('worldComposerPhotoPreviewFailed')} />
      <div className="jar-composer-actions"><button type="button" disabled={blocked} onClick={() => props.onChooseRecording(true)}>{say('worldComposerUseNewRecording')}</button>
        <button type="button" disabled={blocked} onClick={() => props.onChooseRecording(false)}>{say(props.media.some(item => item.type === 'audio') ? 'worldComposerUsePreviousRecording' : 'worldComposerDiscardRecording')}</button></div>
    </section> : null}
    {/* ═══ THE STATE LINES ARE IN THE BAR NOW ═══════════════════════════
        Founder, with "Recording canceled." printed across an empty note:
        "states should show and disappear in the bottom bar only."

        What stood here: the recorder's notice, the error, and "Opening…".
        Each appeared and vanished in the middle of the page somebody was
        writing on, pushing the words below it. See `composerState` in
        `Home.tsx`, which is where all three are now assembled and where the
        dock renders them.

        THE ONE THING THAT STAYS IS A CONTROL, not a state: the fork button
        below is the only way out of the one error that has an action, and a
        button cannot live in a status line. It renders only with that
        error, so it is absent from every normal note. */}
    {props.draftConflict ? <button type="button" onClick={props.onForkDraft}>{say('worldComposerSeparateDraft')}</button> : null}
    </div>
    {/* THE WHISPER UNDER THE BAR WENT (founder, 2026-11-30): the page opens
        as it grows; nothing needs to say so. */}
    {/* ═══ THE NOTE BAR: ONE SMALL PILL, CENTRED UNDER THE WORDS ═════════
        The mic and the attach glyphs at its start, the transient state
        between, Keep at its end. Nothing in it fills. */}
    {/* The question is a modal over everything, the listening view too: a
        "<" pressed while listening must be answerable, not hidden under it. */}
    {asking ? <LeaveAsk question={say('worldLeaveNoteAsk')} keepLabel={say('worldLeaveKeepDraft')} stayLabel={say('worldLeaveStay')}
      discardLabel={say('worldLeaveDiscard')} busy={discarding} busyLabel={say('worldDiscardingDraft')}
      cannotDiscard={discardUnavailable || !props.onDiscard}
      failed={discardFailed} failedLabel={say('worldDiscardInspirationFailed')}
      onKeep={props.onClose} onDiscard={() => { void discardNow(); }} onStay={stay} /> : null}
    {/* THE ROW (founder, 2026-12-06: "so many ways to go back"): Back is the
        quiet word on the bar's line, left of the pill, exactly as on a chat
        and the chats list (`ChatBar`); the pill holds only what makes the
        note: its tools, its state and Save. */}
    {props.listening ? <ListeningView locale={props.locale} words={props.text} onDone={props.listening.onDone} onSave={props.listening.onSave}
      /* in the press itself, or a phone does not bring its keyboard */
      onMend={at => { flushSync(props.listening!.onDone); page.current?.focus(at ?? props.text.length); }} dictation={props.listening.dictation} /> : <div className="chat-bar waka-compose-row">
      {/* BACK, the one way out, keeps the draft (Law 2: always in sight). */}
      <BackChevron locale={props.locale} className="chat-back-now waka-compose-back" onBack={later} />
      <NoteBar
      /* ONE ROW, TWO SETS (2026-11-30, the J boards). A phone, in the order
         it reaches for them: Photos, Camera, Voice, More (Paste, Link, File,
         Quote), Paste while it is empty, then Save. A desk: Photos, Voice, Link, File, then "Open as
         a page" while it is a quick note, or Later once it is a page, then
         Save. The stylesheet shows each set at its width; every press is
         the same element on both. */
      tools={props.noteBar ? <>
        <NoteBarAttach photoLabel={say('worldAddPhoto')} fileLabel={say('worldAddFile')} disabled={blocked} multiple
          cameraLabel={say('worldComposeCamera')} openers={attach} cameraClassName="waka-compose-phone waka-compose-camera" fileClassName="waka-compose-desk"
          between={<>
            <span ref={micBox} className="waka-compose-mic">{props.noteBar.mic}</span>
            <button type="button" className="waka-dock-tool waka-compose-desk" aria-label={say('worldComposeAddLink')} title={say('worldComposeAddLink')} disabled={blocked}
              onMouseDown={event => event.preventDefault()} onClick={() => page.current?.add('link')}><HomeActionIcon kind="link" /></button>
            <span className="waka-compose-more waka-compose-phone">
              <button ref={moreButton} type="button" className="waka-dock-tool" aria-label={say('worldComposeMore')} title={say('worldComposeMore')} aria-haspopup="menu" aria-expanded={more} disabled={blocked}
                onMouseDown={event => event.preventDefault()} onClick={() => setMore(open => !open)}><HomeActionIcon kind="more" /></button>
              {more ? <span ref={moreMenu} className="waka-compose-more-menu" role="menu" aria-label={say('worldComposeMore')}
                onKeyDown={event => {
                  if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setMore(false); moreButton.current?.focus(); return; }
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  const items = [...(moreMenu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
                  const at = items.indexOf(document.activeElement as HTMLButtonElement);
                  items[(at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
                }}>
                {/* PASTE LIVES HERE ONCE THERE ARE WORDS: at 390 the row has room
                    for four tools and Save, and a fifth only while the paper is empty. */}
                {/* On the narrowest phones Camera moves in here too (the bar's is
                    hidden under 375px by the stylesheet; this item is drawn only
                    then, so the menu's first item is always one you can see). */}
                {narrow ? <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMore(false); attach.current?.camera(); }}><HomeActionIcon kind="camera" />{say('worldComposeCamera')}</button> : null}
                <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMore(false); void pasteFromClipboard(); }}><HomeActionIcon kind="paste" />{say('worldComposePaste')}</button>
                {opened ? null : <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMore(false); page.current?.focus(); setOpened(true); }}><HomeActionIcon kind="expand" />{say('worldComposeOpenPage')}</button>}
                <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMore(false); page.current?.add('link'); }}><HomeActionIcon kind="link" />{say('worldComposeSlashLink')}</button>
                <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMore(false); attach.current?.files(); }}><HomeActionIcon kind="file" />{say('worldComposeSlashFile')}</button>
                <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()} onClick={() => { setMore(false); page.current?.add('quote'); }}><HomeActionIcon kind="quote" />{say('worldComposeSlashQuote')}</button>
              </span> : null}
            </span>
            {/* WHAT THEY COPIED, WHILE THE PAPER IS EMPTY (2026-12-30): one press where More then
                Paste was two. It stands last, so nothing beside it moves when it goes. More keeps
                its own, for later and because there the mark has its word. */}
            {!props.text && !props.media.length && props.recording.phase === 'idle' ? <button type="button" className="waka-dock-tool waka-compose-phone waka-compose-paste" aria-label={say('worldComposePaste')} title={say('worldComposePaste')} disabled={blocked}
              onMouseDown={event => event.preventDefault()} onClick={() => { pasteTarget.current = null; void pasteFromClipboard(); }}><HomeActionIcon kind="paste" /></button> : null}
          </>}
          onPhotos={props.onFiles} onFiles={props.onDocuments} />
      </> : null}
      state={props.noteBar?.state}
      action={<>
        {/* OPEN AS A PAGE, on a desk, while it is a quick paper (a phone has
            it in More). It only opens the page; the words and caret stay. */}
        {opened || !props.noteBar ? null : <button type="button" className="waka-dock-tool waka-compose-desk" aria-label={say('worldComposeOpenPage')} title={say('worldComposeOpenPage')} disabled={blocked}
          onMouseDown={event => event.preventDefault()} onClick={() => { page.current?.focus(); setOpened(true); }}><HomeActionIcon kind="expand" /></button>}
        {props.noteBar?.save}
      </>} /></div>}
    </div>
    {/* THE PILL IN THE BOTTOM-LEFT CORNER IS GONE, AND SO IS THE CORNER.
        Founder, twice, about that corner — "I don't like this thing on the
        left" — and about the shape of the bottom of the screen: "this
        double layer is so weird."

        Record and photo moved into the DOCK, into the slot the plus
        occupies when you are not already making something. The argument
        for them being here was the reference's own floating toolbar, and
        it was right while the dock did not exist; with a bar on screen,
        two glyphs floating beside it are a second bar with two buttons in
        it. The bar is the only object at the bottom of any screen again,
        and the middle of this page is emptier than it has ever been, which
        is this surface's whole specification.

        See the note at `waka-dock-making` in `Home.tsx` for why only this
        one slot transforms and the four places never move. */}
    {/* ═══ AND KEEPING IT IS IN THE BAR TOO ═════════════════════════════
        Founder: "the save button is very hard to see. Maybe the save button
        should be in the bottom bar as well. And then it should have save or
        save as draft."

        It was a pale pill in the bottom-right corner — the only control on
        the page, with nothing beside it to be read against. The dock renders
        both endings now; see the long note at `waka-dock-making` in
        `Home.tsx`. `onSubmit` is unchanged and is what that button calls, so
        Enter in the link field and the bar's Save are still one path.

        KEPT: "only once there is something to keep", which the bar also
        obeys through `composerHasWords`. */}
    {!props.noticeInDock ? <AuthoredSaveNotice save={props.save} locale={props.locale} /> : null}
  </DialogSurface>;
}
