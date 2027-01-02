/**
 * ═══ LISTENING — NOT THE SAME AS TYPING (founder, 2026-11-08) ═══════════════
 *
 * "when saving via speech, i want the UI to feel very clearly it's listening
 * and the text shows up subtly (not the same design as typing)". So while
 * the microphone is open the note gives way to this: the creature leaning in,
 * a small "Listening…", and the words arriving in
 * lighter ink — no box, no caret. "Done" is a word, never filled. On Done
 * the words drop into the note as ordinary text.
 *
 * ═══ A ROOM TO TALK IN, NOT A LINE (founder, 2026-11-09) ════════════════════
 *
 * "space feels so limited i dont feel like i can talk for hours". The words
 * were one short centred line under a 120px creature, pinned to the bottom
 * of the note. Now the words ARE the view: the whole screen between a small
 * header ("Listening…") and, under them, WAKA and Done at the
 * bottom, a left-aligned page at reading size on the product's 640px
 * measure, scrolling as long as you talk. Newest words at the bottom, kept
 * in view as they arrive, unless you have scrolled up to reread: then the
 * page holds still until you come back down. What you said a while ago
 * rests in dimmer ink; the last stretch is the brightest; the words the
 * engine is still guessing at (the tail that changed since the last result,
 * until it settles) arrive softly. The line about where speech goes is one
 * quiet line above Done.
 *
 * FOCUS FOLLOWS IT (review, 2026-11-09): the mic that opened it is gone from
 * the page, so focus moves to Done; when the view closes with focus still in
 * it (or lost to the page), focus goes back to the mic (`data-listen-mic`),
 * else to the note's field. Only "Listening…" is a live region: the words
 * are read on demand, never re-announced with every guess the engine makes.
 *
 * Shared by the notepad, a saved note and a chat. Under reduced motion the
 * creature holds one pose and words appear without fading. (A live level from the
 * microphone is not drawn: speech recognition does not hand the page the
 * audio, and opening the microphone a second time to measure it would ask
 * for it twice.)
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import { t, type SupportedLocale } from '../lib/locales';
import { clockWords } from '../lib/words';
import '../character/answers';
import { CREATURE_MARK, CREATURE_PRESENT } from '../character/sizes';
import { Companion } from './Companion';
import { dictationErrorKey, type Dictation, type DictationMeter } from '../lib/use-dictation';

/** THE ONE SWITCH for WAKA answering while they talk (founder, 2026-11-30: "I
    don't want the creature to react to it just yet"; it leans in since
    2026-12-30). False: it stands straight and does nothing, everywhere they
    can talk. Leaning, it is still while they are silent. */
const WAKA_LISTENS: boolean = true;

/** Where in `words` a press landed, in letters; null where it cannot be told. */
function letterAt(words: HTMLElement, x: number, y: number): number | null {
  const page = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null; caretRangeFromPoint?: (x: number, y: number) => Range | null };
  const spot = page.caretPositionFromPoint?.(x, y), old = spot ? null : page.caretRangeFromPoint?.(x, y);
  const node = spot?.offsetNode ?? old?.startContainer, offset = spot?.offset ?? old?.startOffset ?? 0;
  if (!node || !words.contains(node)) return null;
  const before = document.createRange();
  before.setStart(words, 0); before.setEnd(node, offset);
  return before.toString().length;
}

/** How long an unchanged tail waits before it reads as settled. */
const SETTLE_MS = 1400;
/** Roughly the last few sentences stay in full ink; earlier words rest dimmer. */
const RECENT_CHARS = 280;
/** Within this many pixels of the bottom counts as "following along". */
const FOLLOW_SLACK = 40;

/** Where the words stop being the same as last time, pulled back to a word's start. */
export function settledLength(before: string, after: string): number {
  let same = 0;
  const most = Math.min(before.length, after.length);
  while (same < most && before.charCodeAt(same) === after.charCodeAt(same)) same += 1;
  if (same === after.length || /\s/.test(after[same]!)) return same;
  while (same > 0 && !/\s/.test(after[same - 1]!)) same -= 1;
  return same;
}

/** Where the bright stretch begins: the last paragraph, or the last ~280 characters, at a sentence's or a word's start. */
function recentStart(words: string, settled: number): number {
  const paragraph = words.lastIndexOf('\n', settled - 1) + 1;
  let from = Math.max(paragraph, settled - RECENT_CHARS);
  if (from <= paragraph) return paragraph;
  /* Begin at a sentence when one starts close by, else at a word. */
  const sentence = words.slice(from, Math.min(settled, from + 160)).search(/[.!?]\s+\S/);
  if (sentence >= 0) return from + sentence + words.slice(from + sentence).search(/\s\S/) + 1;
  while (from < settled && !/\s/.test(words[from - 1]!)) from += 1;
  return from;
}

const noopSubscribe = () => () => {};
const EMPTY_METER: DictationMeter = { seconds: null, activity: 0 };
const emptyMeterSnapshot = () => EMPTY_METER;

export function ListeningView(props: {
  locale: SupportedLocale;
  /** The words heard so far — the draft as dictation writes it. */
  words: string;
  onDone: () => void;
  /** Where the press that ends it is also the save (a new inspiration, 2026-12-30:
      Done, then Save, was one press too many). Escape still only ends it, and
      the words stand in the note to be put right. Absent: Done. */
  onSave?: () => void;
  /** Their own words pressed: the listening ends and the note opens on them, the
      caret at that letter (null: at the end). A misheard word is put right
      before it is saved (2026-12-30). */
  onMend?: (at: number | null) => void;
  /** Pause, Resume and Discard beside Done, where the session offers them. */
  dictation?: Pick<Dictation, 'held' | 'pause' | 'resume' | 'discard'> &
    Partial<Pick<Dictation, 'transcribing' | 'seconds' | 'hasAudio' | 'activity' | 'error' | 'canRetry' | 'retry' | 'keepAudio' | 'subscribeMeter' | 'getMeterSnapshot'>>;
}): JSX.Element {
  const held = props.dictation?.held ?? false;
  const transcribing = props.dictation?.transcribing ?? false;
  const hasAudio = props.dictation?.hasAudio ?? false;
  const canRetry = props.dictation?.canRetry ?? false;
  const retryErrorKey = canRetry ? dictationErrorKey(props.dictation?.error ?? '') : null;
  const liveMeter = useSyncExternalStore(
    props.dictation?.subscribeMeter ?? noopSubscribe,
    props.dictation?.getMeterSnapshot ?? emptyMeterSnapshot,
  );
  const seconds = props.dictation?.subscribeMeter ? liveMeter.seconds : (props.dictation?.seconds ?? null);
  const activity = props.dictation?.subscribeMeter ? liveMeter.activity : (props.dictation?.activity ?? 0);
  /* The two sizes it has; the small one where the words need the height. */
  const [size] = useState(() => window.innerHeight < 480 ? CREATURE_MARK : CREATURE_PRESENT);
  const say = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  const root = useRef<HTMLDivElement>(null), done = useRef<HTMLButtonElement>(null);
  const page = useRef<HTMLDivElement>(null), following = useRef(true);

  /* WHAT IS SETTLED. Whatever was on the page when the view opened is
     settled; each new result settles what it did not change, and a tail
     left alone for a moment settles too (a final that repeats its interim
     word for word does not re-render, so time has to say it). Derived in
     render from the previous words, the way React keeps state in step with
     a prop, so a double render in development cannot lose it. */
  const [seen, setSeen] = useState({ words: props.words, settled: props.words.length });
  let settled = seen.settled;
  if (seen.words !== props.words) {
    settled = settledLength(seen.words, props.words);
    setSeen({ words: props.words, settled });
  }
  useEffect(() => {
    if (seen.settled >= seen.words.length) return;
    const timer = setTimeout(() => setSeen(now => ({ words: now.words, settled: now.words.length })), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [seen]);

  const mends = !transcribing && props.words.trim() ? props.onMend : undefined;
  const words = props.words, recent = recentStart(words, settled);
  const wordCount = words.split(/\s+/).filter(Boolean).length;
  const hearingCount = !WAKA_LISTENS || held || transcribing ? undefined : (activity > 0 ? activity : wordCount);
  const saveDisabled = transcribing || (props.onSave ? (!words.trim() && !hasAudio) : false);

  useEffect(() => { (done.current?.disabled ? root.current : done.current)?.focus({ preventScroll: true }); }, []);
  /* ═══ A FULL-SCREEN LAYER: EVERYTHING BEHIND IT IS INERT (nav system) ═══
     The view covers the page that opened it, so nothing behind it may be
     reached by Tab or a screen reader while it is open: every sibling on
     the way up to <body> is made `inert` (and restored on close; one that
     was already inert is left as it was). */
  useLayoutEffect(() => {
    const made: HTMLElement[] = [];
    for (let at: HTMLElement | null = root.current; at && at !== document.body; at = at.parentElement) {
      const parent: HTMLElement | null = at.parentElement;
      if (!parent) break;
      for (const sibling of Array.from(parent.children)) {
        if (sibling === at || !(sibling instanceof HTMLElement) || sibling.hasAttribute('inert') || sibling.tagName === 'SCRIPT') continue;
        sibling.setAttribute('inert', ''); made.push(sibling);
      }
    }
    return () => { for (const node of made) node.removeAttribute('inert'); };
  }, []);
  useLayoutEffect(() => {
    const here = root.current, near = here?.parentElement ?? null;
    return () => {
      const held = document.activeElement;
      if (held && held !== document.body && !(here?.contains(held))) return;
      /* After the commit, when the bar (and its mic) is back on the page. */
      queueMicrotask(() => {
        const now = document.activeElement;
        if (now && now !== document.body && now.isConnected) return;
        const back = document.querySelector<HTMLElement>('[data-listen-mic]:not(:disabled)')
          ?? near?.querySelector<HTMLElement>('textarea:not(:disabled)');
        back?.focus({ preventScroll: true });
      });
    };
  }, []);

  /* THE NEWEST WORDS STAY IN VIEW, unless you went up to reread. */
  useLayoutEffect(() => {
    const here = page.current;
    if (here && following.current) here.scrollTop = here.scrollHeight;
  }, [words]);
  const onScroll = () => {
    const here = page.current;
    if (here) following.current = here.scrollHeight - here.scrollTop - here.clientHeight <= FOLLOW_SLACK;
  };

  return (
    <div ref={root} className={held ? 'waka-listening waka-listening--held' : 'waka-listening'} role="group" tabIndex={-1} aria-label={say('worldListening')} data-quiet={words.trim() ? undefined : ''}
      /* ESCAPE IS DONE (nav system R3), and it stops here: it must not reach
         the page under the view and close the note mid-dictation. */
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault(); event.stopPropagation(); props.onDone();
      }}>
      <div className="waka-listening-head">
        <p className="waka-listening-label" role={retryErrorKey ? 'alert' : 'status'}>
          {say(
            transcribing
              ? 'worldTranscriptTranscribing'
              : retryErrorKey
                ? retryErrorKey
                : held
                  ? 'worldListeningPaused'
                  : 'worldListening',
          )}
        </p>
        {seconds !== null && !transcribing ? (
          <span className="waka-listening-clock" aria-hidden="true">{clockWords(seconds)}</span>
        ) : null}
      </div>
      <div ref={page} className="waka-listening-page" onScroll={onScroll}>
        <p className="waka-listening-words" data-mends={mends ? '' : undefined}
          onClick={mends ? event => { if (getSelection()?.isCollapsed !== false) mends(letterAt(event.currentTarget, event.clientX, event.clientY)); } : undefined}>
          {recent > 0 ? <span className="waka-listening-earlier">{words.slice(0, recent)}</span> : null}
          {settled > recent ? <span className="waka-listening-recent">{words.slice(recent, settled)}</span> : null}
          {words.length > settled ? <span key={settled} className="waka-listening-arriving">{words.slice(settled)}</span> : null}
        </p>
        {transcribing && !words.trim() ? (
          <p className="waka-listening-working" aria-hidden="true">
            <span className="chat-thinking-dots"><i /><i /><i /></span>
          </p>
        ) : null}
        {/* The same press, for a keyboard and a screen reader: the words stay words to read. */}
        {mends ? <button type="button" className="sr-only waka-listening-mend" onClick={() => mends(null)}>{say('worldListeningMend')}</button> : null}
      </div>
      {/* ═══ WAKA LISTENS (2026-12-30) ═══ It stands under the words, leaning
          up to them, a hand at its ear, and dips at each word that arrives. It
          hears WORDS and never loudness: the microphone is not opened for it.
          Paused, it stands straight; `WAKA_LISTENS` turns it off. It takes the place of a light on the save
          page (founder, 2026-11-30: "I don't want the creature to react to it
          just yet") and of a small one that stood still in the chats. */}
      <div className="waka-listening-being" aria-hidden="true" style={{ ['--being' as string]: `${size}px` }}><Companion size={size} label="" pressable={false} hearing={hearingCount} /></div>
      <div className={props.dictation ? 'waka-listening-foot waka-listening-foot--row' : 'waka-listening-foot'}>
        {props.dictation ? <>
          <button type="button" className="waka-listening-act" onClick={props.dictation.discard}>{say('worldListeningDiscard')}</button>
          {canRetry && props.dictation.retry ? (
            <>
              <button type="button" className="waka-listening-act" disabled={transcribing} onClick={props.dictation.retry}>{say('worldTranscriptRetry')}</button>
              {props.dictation.keepAudio ? (
                <button type="button" className="waka-listening-act" disabled={transcribing} onClick={() => void props.dictation?.keepAudio?.()}>{say('worldListeningKeepAudio')}</button>
              ) : null}
            </>
          ) : (
            <button type="button" className="waka-listening-act" disabled={transcribing} onClick={held ? props.dictation.resume : props.dictation.pause}>{say(held ? 'worldListeningResume' : 'worldListeningPause')}</button>
          )}
        </> : null}
        <button ref={done} type="button" className="waka-listening-done" disabled={saveDisabled || undefined} onClick={props.onSave ?? props.onDone}>{say(props.onSave ? 'worldKeep' : 'worldComposerDictateStop')}</button>
      </div>
    </div>
  );
}

/** Quiet inline recovery bar shown when an un-transcribed spoken clip waits in
    durable storage for the current surface (after reload, Escape, or refusal). */
export function DictationRecoveryBar(props: {
  locale: SupportedLocale;
  dictation: Pick<Dictation, 'hasSavedClip' | 'transcribing' | 'retrySavedClip' | 'keepAudio' | 'discardSavedClip'>;
}): JSX.Element | null {
  if (!props.dictation.hasSavedClip) return null;
  const say = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  return (
    <div className="waka-dictation-recovery" role="status">
      <span className="waka-dictation-recovery-label">{say('worldComposerDictateSavedWaiting')}</span>
      <span className="waka-dictation-recovery-actions">
        <button
          type="button"
          className="waka-dictation-recovery-act waka-dictation-recovery-act--primary"
          disabled={props.dictation.transcribing}
          onClick={() => props.dictation.retrySavedClip()}
        >{say('worldTranscriptRetry')}</button>
        {props.dictation.keepAudio ? (
          <button
            type="button"
            className="waka-dictation-recovery-act"
            disabled={props.dictation.transcribing}
            onClick={() => void props.dictation.keepAudio?.()}
          >{say('worldListeningKeepAudio')}</button>
        ) : null}
        <button
          type="button"
          className="waka-dictation-recovery-act"
          disabled={props.dictation.transcribing}
          onClick={() => props.dictation.discardSavedClip()}
        >{say('worldListeningDiscard')}</button>
      </span>
    </div>
  );
}
