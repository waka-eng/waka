/**
 * ═══ THE HOME BAR — WHERE YOU START (design E1, F1, F3) ═══════════════════
 *
 * One 64px pill (Keep a thought…, then a picture and a mic), and a
 * round Chat beside it. It replaces "Inspiration · Chat" and the capture pill
 * that used to stand over it: saving was a door to a door, and the pill IS
 * the start now. Write opens the notepad (founder, on #463: "i want save to
 * open up a notepad"), Photo opens the picker with no ＋ menu in between,
 * Say it opens the notepad already listening.
 *
 * NOTHING HERE FILLS. Founder, 2026-11-05: "the button should never fill up
 * like this … it's either the save button is disabled or the text is fully
 * white." A door that cannot be used right now is dim; every other one is
 * full ink. The Chat circle is the same raised ground as the pill, not a
 * brighter one.
 *
 * ABOVE THE BAR, ONE THING AT A TIME: "Saved" for a moment after a save
 * lands (F3), or a notice that must outlast the bubble.
 *
 * SAVES | SAVE | TALK (2026-12-06). The handle that stood over the bar
 * ("{n} inspirations ⌃") became the round Saves at the bar's left, the twin
 * of Talk at its right, so the pill stands on the creature's centre line.
 * The pill's words became "Save" so a picture and a mic still fit between
 * the two circles on a phone.
 *
 * "KEEP A THOUGHT…", PICTURE, MIC (2026-11-09). Founder, on the earlier "Keep · a
 * thought · a screenshot · your voice": "sooo ugly". The pill now reads like
 * a field you are about to write in: the words "Keep a thought…" at its left,
 * dim like a placeholder, open the notepad; a picture and a microphone at its
 * right, glyphs alone, keep a screenshot and your voice. Each is named by the
 * whole act ("Keep a thought", "Keep a screenshot", "Keep your voice") for a
 * screen reader and, on the glyphs, a pointer's tooltip.
 *
 * THE WORDS OPEN THE NOTEPAD AGAIN (founder, 2026-12-27, on the pill that
 * grew into a field under their press: "이거 커지기 보다 그냥 노트 화면
 * 열던게 나았던거 같음", rather than this growing, it was better when it
 * just opened the note screen). For one day (2026-12-26) the words were a
 * field typed in where they stand, and a question typed there went to a
 * chat ("one box"). Both are withdrawn. The pill is a button and never an
 * input: it does not grow, and a press on its words opens the notepad with
 * the caret ready, as "i want save to open up a notepad" (#463) and "make
 * this bar shorter so it doesn't feel like a text [field] like chat"
 * (2026-11-10) ruled. Nothing typed anywhere is read for a question mark:
 * "NOT AUTO-DETECTED from a trailing ?" (`Home.tsx`) stands again.
 *
 * THE ROUND CHAT is the way to a chat, new or earlier (Chat, then its
 * "Past chats"). WITH NOTHING SAVED AND NO EARLIER CHAT (2026-12-26) there
 * is nothing to chat about, so it is not drawn. With nothing saved and a
 * chat that still stands it IS drawn: it is the way back to that chat.
 *
 * THE TWO OUTER PLACES ARE DRAWN (founder, 2026-12-31: "I want very left and
 * very right buttons to have icons intead. maybe lightbulb for left and chat
 * icon for right"). For one day they said their word, by the rule that a mark
 * of ours is not understood without it; that rule stands everywhere else, and
 * these two are its one named exception (`test/marks-say-their-word`). A bulb
 * is what an inspiration is drawn as everywhere, where the three lines before
 * it were a menu. The word is still the button's name, stands over it under a
 * pointer or the keyboard (`data-says`), and is the title of what it opens.
 *
 * Past chats and Search are not here. Search is the field at the top of
 * Inspirations; past chats are reached from the chat page, through Chat.
 */
import { useGivesPlace } from '../lib/gives-place';
import { useRef, useState, type RefObject } from 'react';

import { PHOTO_ACCEPT } from '../lib/inspiration-photo';
import { t, type SupportedLocale } from '../lib/locales';
import { BackChevron } from './BackChevron';
import { HomeActionIcon } from './HomeActionIcon';

export function HomeBar(props: {
  locale: SupportedLocale;
  /** Absent on a wall nobody may write to (an agent's): the pill is not drawn. */
  save?: {
    /** Opens the notepad with the caret ready. Omitted on a live talk page
        where words go into the talk's note and the bar holds photo + mic. */
    onWrite?: () => void;
    onPhotos: (files: File[]) => void;
    /** Home keeps its ordinary capture picker mounted outside the bar, so the
        first-save suggestion and the dock use the very same picker. */
    photoPicker?: RefObject<HTMLInputElement>;
    onSay: () => void;
    /** False when this browser can neither transcribe nor record. */
    canSay: boolean;
    /** True while the notepad's draft cannot take a file yet. */
    photoDisabled?: boolean;
    /** True while the creature asks a new person for their photos (day one
        import): the photo button is the same door, so it is lit. */
    photoLit?: boolean;
  };
  /** The round Chat: opens a chat. Absent with nothing saved and no earlier
      chat, or while that is unknown: there is nothing to chat about yet, so the circle gives up
      its place, as Saves does, and the pill stands alone on the centre line
      (2026-12-26). */
  onChat?: () => void;
  chatDisabled?: boolean;
  /** A line that must outlast the bubble (day one import: what did not come
      in, or a dismissible new-list cue). It takes the pull's place; a press
      puts it away (or opens the destination when `onOpen` is provided).
      `waiting`: saves on this device that have not reached the server: a still
      light, and why unless the creature is saying it. It stands until they
      have, and has nothing to press. */
  notice?: { text: string; onDismiss?: () => void; onOpen?: () => void; waiting?: 'said' | 'light' };
  /** The Saves circle: opens your saves. Absent at none or while unknown:
      the circle then keeps its place, unseen. */
  pull?: { onOpen: () => void };
  /** A tap on the creature lit what its line points to: the Save pill or
      Chat. Each new `n` plays the light once. */
  beckon?: { n: number; to: 'save' | 'chat' };
  /** The creature asked something (a reading's "What's closer?"): the bar is
      where the answer is typed, never a new box. Escape or an empty Send
      puts it back. */
  answer?: { /** What it answers: the field of another is another field, so words never pass from one to the other. */ about: string; /** Words that did not go, or were left when the app was closed, given back. */ text?: string; /** Told each change, so they can be kept. */ onText?: (text: string) => void; /** It was open when they left: the field waits for a press. */ resumed?: boolean; placeholder: string; onSend: (text: string) => void; onCancel: () => void };
  /** A page (save, a chat) is up and its own bar stands on this line: the
      contents fade out where they are, the pill holds until the page is in. */
  away?: boolean;
  /** ON A PAGE THAT IS NOT HOME (the cohort's week, 2026-12-28): the left
      circle is the way back, where home's is the saves. The pill is the same
      pill on the same line, so there is one bar and not a page's own. */
  back?: { label: string; onBack: () => void };
  /** A file or words are held over home (a desk's drag): the pill, where
      the notepad will open, lights its edge. Light only, and only then. */
  dropping?: boolean;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  const ownPhotos = useRef<HTMLInputElement>(null);
  const photos = props.save?.photoPicker ?? ownPhotos;
  const save = props.save;
  const said = useRef<HTMLDivElement>(null);
  /* A light has no words to be read: it stands clear of the button, and hides nothing. */
  useGivesPlace(said, props.away || props.notice?.waiting === 'light' ? undefined : props.notice?.text);
  return (
    <div className={`waka-home-bar${props.away ? ' waka-home-bar--away' : ''}${props.back ? ' waka-home-bar--page' : ''}`} data-jar-chrome="1" data-jar-interactive="1"
      {...(props.dropping && !props.away ? { 'data-dropping': '' } : {})}
      {...(props.away ? { inert: '', 'aria-hidden': true } : {})}>
      {/* Stepped back under a page, nothing stands over it: no count, no
          notice (founder: no count of saves while saving). */}
      {props.away ? null : props.notice ? (
        /* The words are a polite live region; the press over them is named
           for what it does (final review, 2026-11-27). When `onOpen` is set,
           the words open the destination and a separate quiet × dismisses it. */
        <div ref={said} className={`waka-home-bar-notice${props.notice.onOpen ? ' waka-home-bar-notice--linked' : ''}`} aria-live="polite" {...(props.notice.waiting ? { 'data-waiting': props.notice.waiting } : {})}>
          {props.notice.onOpen ? (
            <>
              <button type="button" className="waka-home-bar-notice-open" onClick={props.notice.onOpen}>
                {props.notice.text}
              </button>
              {props.notice.onDismiss ? (
                <button type="button" className="waka-home-bar-notice-dismiss" aria-label={say('worldClose')} onClick={props.notice.onDismiss}>
                  ×
                </button>
              ) : null}
            </>
          ) : (
            <>
              <span>{props.notice.waiting === 'light' ? <span className="sr-only">{props.notice.text}</span> : props.notice.text}</span>
              {props.notice.onDismiss ? <button type="button" className="waka-home-bar-notice-close" aria-label={say('worldClose')} onClick={props.notice.onDismiss} /> : null}
            </>
          )}
        </div>
      ) : null}
      <div className="waka-home-bar-row">
        {/* SAVES | SAVE | TALK (navigation redesign, 2026-12-06: "love what u
            built for mobile"). Two equal circles hold the pill exactly under
            the creature. The handle and its "{n} inspirations" are gone: a
            count over the bar was a readout, and the handle was a second way
            to reach the same place. At none the circle keeps its place
            unseen and unpressable (founder, 2026-11-10: "dont show it if 0"),
            so the pill never slides off centre: it gives up its place when
            Chat does too (the pill alone), and holds it unseen while Chat
            is drawn (`data-held`). Either way the pill is on the centre
            line. */}
        {props.back ? (
          <button type="button" className="waka-home-bar-round waka-home-bar-saves waka-home-bar-back" data-back="close"
            aria-label={props.back.label} title={props.back.label} onClick={props.back.onBack}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
              strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m14.5 5.5-6.5 6.5 6.5 6.5" /></svg>
          </button>
        ) : (
        <button type="button" className="waka-home-bar-round waka-home-bar-saves" aria-haspopup="dialog"
          aria-label={say('worldBarSaves')}
          {...(props.pull ? { onClick: props.pull.onOpen } : { disabled: true, 'aria-hidden': true, 'data-none': '', ...(props.onChat ? { 'data-held': '' } : {}) })}>
          <HomeActionIcon kind="saves" /><span className="waka-home-bar-says" data-says={say('worldBarSaves')} aria-hidden="true" />
        </button>
        )}
        {props.answer ? <AnswerPill key={props.answer.about} locale={props.locale} {...props.answer} /> : save ? (
          <nav className="waka-home-bar-pill" aria-label={say('worldBarLabel')}>
            {/* THE BAR ANSWERS THE CREATURE. Founder meeting, 2026-11-20:
                people tapped the creature to save and never found the bar,
                and the bar stays where the thumb is, so "when you click on
                the character make the bottom bar also illuminate to
                respond". Keyed by the tap count so every tap replays it. */}
            {props.beckon?.to === 'save' ? <span key={props.beckon.n} className="waka-home-bar-beckon" aria-hidden="true" /> : null}
            {/* A BUTTON, NEVER A FIELD (founder, 2026-12-27): the press opens
                the notepad; nothing is typed here and the pill does not grow. */}
            {save.onWrite ? (
              <button type="button" className="waka-home-bar-door waka-home-bar-field" aria-label={say('worldBarKeepThought')} onClick={save.onWrite}>
                <span>{say('worldBarThoughtPrompt')}</span>
              </button>
            ) : null}
            {/* THE PICKER OPENS INSIDE THE PRESS: a file input may only be
                clicked from a person's own gesture. */}
            <button type="button" className={`waka-home-bar-door waka-home-bar-glyph${save.photoLit ? ' waka-home-bar-glyph--lit' : ''}`} aria-label={say('worldBarKeepScreenshot')} title={say('worldBarKeepScreenshot')} disabled={save.photoDisabled} onClick={() => photos.current?.click()}>
              <HomeActionIcon kind="photo" />
            </button>
            <button type="button" className="waka-home-bar-door waka-home-bar-glyph" aria-label={say('worldBarKeepVoice')} title={say('worldBarKeepVoice')} disabled={!save.canSay} onClick={save.onSay}>
              <HomeActionIcon kind="record" />
            </button>
            {save.photoPicker ? null : <input ref={photos} type="file" hidden multiple accept={PHOTO_ACCEPT}
              onChange={(event) => { const picked = [...event.target.files ?? []]; event.target.value = '';
                if (picked.length) save.onPhotos(picked); }} />}
          </nav>
        ) : null}
        {/* NOTHING SAVED AND NO EARLIER CHAT, NOTHING TO CHAT ABOUT (founder,
            2026-12-26: "Every single text and design component must earn its
            place"). An earlier chat earns the circle its place back. The
            circle is still in the tree, gone from the row (`data-nothing`),
            so the first save brings both circles in around a pill that does
            not move. */}
        <button type="button" className="waka-home-bar-round waka-home-bar-chat"
          aria-label={say('worldBarChat')}
          disabled={!props.onChat || props.chatDisabled} onClick={props.onChat}
          {...(!props.onChat ? { 'aria-hidden': true, 'data-nothing': '' } : {})}>
          {props.beckon?.to === 'chat' ? <span key={props.beckon.n} className="waka-home-bar-beckon" aria-hidden="true" /> : null}
          <HomeActionIcon kind="chat" /><span className="waka-home-bar-says" data-says={say('worldBarChat')} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

/* THE BAR TAKES THE ANSWER (insight goal, phase 4; canvas "Not quite"):
   the same 64px pill, its words and one Send word at its end. Light only:
   Send is a word, never filled. */
function AnswerPill({ locale, text: given = '', placeholder, onText, resumed, onSend, onCancel }: { locale: SupportedLocale; text?: string; onText?: (text: string) => void; resumed?: boolean; placeholder: string;
  onSend: (text: string) => void; onCancel: () => void }): JSX.Element {
  const [text, setText] = useState(given);
  const send = () => { const said = text.trim(); if (said) onSend(said); else onCancel(); };
  return (
    <form className="waka-home-bar-pill waka-home-bar-answer" onSubmit={event => { event.preventDefault(); send(); }}>
      {/* THE WAY OUT, SEEN (2026-12-28): the row is the whole bar, and with words
          left from before home opens on it, so without this nothing could be
          saved until they were sent. The chat's "<", in the pill as there. */}
      <BackChevron locale={locale} className="waka-home-bar-answer-back" onBack={onCancel} />
      <input className="waka-home-bar-answer-field" autoFocus={!resumed} value={text} placeholder={placeholder} aria-label={placeholder}
        enterKeyHint="send" maxLength={500} onChange={event => { setText(event.target.value); onText?.(event.target.value); }}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel(); } }} />
      <button type="submit" className="waka-home-bar-answer-send">{t(locale, 'worldConversationSend')}</button>
    </form>
  );
}
