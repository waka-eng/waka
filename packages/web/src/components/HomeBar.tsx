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
 * A THOUGHT IS TYPED HERE (founder, 2026-12-26: "i feel like we're not
 * simplifying and making it the most frictionless experience possible
 * enough"). The pill's words are a field now: a tap puts the caret in it and
 * the keyboard comes up where you are; it grows upward with the lines (six,
 * then it scrolls inside); the arrow that saves is drawn once there are
 * words, and is the notepad's own Save (`save.type.onSend`). This sets aside
 * two earlier rulings for the words alone: "i want save to open up a
 * notepad" (#463) and "make this bar shorter so it doesn't feel like a text
 * [field] like chat" (2026-11-10). At rest the pill still hugs its word. The
 * notepad is still where a picture, a recording and a saved note are
 * written, and where a draft that already holds one of those opens
 * (`save.type` absent: the words are then the door they were).
 *
 * ONE BOX FOR SAVE AND CHAT (founder, 2026-12-26: "one box, save by default;
 * a question mark or an open chat sends to chat"; "Audit e2e experience
 * against ... How easy it is to save and chat"). The same field takes a
 * question for WAKA. Words are saved unless they end in a question mark
 * (`barSendFor`, the whole rule); then the press starts a chat with them as
 * the first thing said. WHICH ONE IS ALWAYS IN VIEW BEFORE THE PRESS: the
 * ring holds the arrow for a save and the chat glyph for a chat, and the
 * other of the two stands beside it, bare. One press on the bare one turns
 * them over, and the choice holds until the field is empty again. No word
 * explains it. While the caret is in the field with words, the bare glyph
 * stands where the mic stood: a fourth glyph left a phone eight characters
 * a line, and nobody speaks a note mid-sentence. With the caret elsewhere
 * the mic is back (founder, 2026-11-09: Your voice from home starts a fresh
 * note, whatever draft waits), and the ring still shows where the waiting
 * words will go.
 *
 * This sets aside two more rulings: "THE ANSWER IS NOT A MODE … deciding
 * after you type is an action" (the notepad's Save | Ask pair) and "NOT
 * AUTO-DETECTED from a trailing ?" (both in `Home.tsx`). What they guarded
 * is kept another way: saving is still what happens with no decision, and a
 * question that was meant as a save is one press from being one.
 *
 * THE ROUND CHAT STAYS. It is the one way from home to a chat that already
 * exists (Chat, then its "Past chats"), and to a chat begun by voice.
 * Without it an earlier chat could not be reached from home at all.
 * EXCEPT WITH NOTHING SAVED AND NO EARLIER CHAT (2026-12-26): there is
 * nothing to chat about, so it is not drawn; a question typed in the pill
 * still starts a chat. With nothing saved and a chat that still stands it
 * IS drawn: it is the way back to that chat, and typing a question first
 * was the only other one.
 * It steps out only while the pill's ring holds the chat glyph, so two
 * ringed chat glyphs never stand side by side.
 *
 * Past chats and Search are not here. Search is the field at the top of
 * Inspirations; past chats are reached from the chat page, through Chat.
 */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

import { barSendFor, type BarSend } from '../lib/bar-send';
import { PHOTO_ACCEPT } from '../lib/inspiration-photo';
import { t, type SupportedLocale } from '../lib/locales';
import { keyboardUp } from '../lib/use-page-follows-keyboard';
import { HomeActionIcon } from './HomeActionIcon';

/** What the bar needs to take a thought where it stands. */
export interface HomeBarTyping {
  /** The draft's words: the notepad's own draft, so they outlive a reload. */
  text: string;
  onText: (text: string) => void;
  /** The notepad's Save. The words leave the field when the save lands. */
  onSend: () => void;
  /** The notepad's own rule for whether Save can be pressed. */
  canSend: boolean;
  /** False until the draft has been read back; nothing is typed over it. */
  ready: boolean;
  /** Why the last press did not save, in the notepad's words. */
  problem?: string;
  /** Starts a chat with the words as its first message. They leave the
      field when the chat has begun, never before. Absent where no chat can
      be started from here: the field then only saves. */
  onChat?: () => void;
  /** Whether a chat can be started with these words right now. */
  canChat?: boolean;
}

export function HomeBar(props: {
  locale: SupportedLocale;
  /** Absent on a wall nobody may write to (an agent's): the pill is not drawn. */
  save?: {
    onWrite: () => void;
    /** Present where the words can be typed in the bar; absent, the words
        are the door to the notepad (`onWrite`). */
    type?: HomeBarTyping;
    onPhotos: (files: File[]) => void;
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
      (2026-12-26). A question typed in the pill still starts a chat. */
  onChat?: () => void;
  chatDisabled?: boolean;
  /** "Saved", for a moment after a save lands; it takes the pull's place. */
  saved?: boolean;
  /** A line that must outlast the bubble (day one import: what did not come
      in). It takes the pull's place, before "Saved"; a press puts it away. */
  notice?: { text: string; onDismiss: () => void };
  /** The Saves circle: opens your saves. Absent at none or while unknown:
      the circle then keeps its place, unseen. */
  pull?: { onOpen: () => void };
  /** A tap on the creature lit what its line points to: the Save pill or
      Chat. Each new `n` plays the light once. */
  beckon?: { n: number; to: 'save' | 'chat' };
  /** The creature asked something (a reading's "What's closer?"): the bar is
      where the answer is typed, never a new box. Escape or an empty Send
      puts it back. */
  answer?: { placeholder: string; onSend: (text: string) => void; onCancel: () => void };
  /** A page (save, a chat) is up and its own bar stands on this line: the
      contents fade out where they are, the pill holds until the page is in. */
  away?: boolean;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  const photos = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const save = props.save;
  const type = props.answer ? undefined : save?.type;
  /* WRITING: the caret is in the field, or words wait in it. The pill then
     takes the row's width; at rest it hugs its word as before. TYPING is the
     caret alone: on a phone the two circles step out for the words. */
  const [typing, setTyping] = useState(false);
  const writing = Boolean(type) && (typing || Boolean(type?.text));
  const typed = Boolean(type);
  useEffect(() => { if (!typed) setTyping(false); }, [typed]);
  useBarRidesKeyboard(bar);
  /* A PRESS IN THE BAR NEVER TAKES THE CARET. The circles come back when
     the field loses it, which would move Save from under the finger between
     the press and its click. */
  const holdCaret = (event: { preventDefault: () => void }) => { if (typing) event.preventDefault(); };
  /* THE SAVE LANDED: the words are gone, so the caret goes too and a phone's
     keyboard with it. What home says after a save is not said under keys.
     Until it lands the words stay where they were typed, as in the notepad. */
  const field = useRef<HTMLTextAreaElement>(null);
  const [phone] = useState(() => window.matchMedia?.('(max-width:760px)').matches ?? false);
  const sent = useRef(false);
  const words = type?.text ?? '';
  useEffect(() => {
    if (words || !sent.current) return;
    sent.current = false;
    if (phone) field.current?.blur();
  }, [words, phone]);
  /* SAVE OR CHAT: the rule's reading of the words, unless the person turned
     it over. Their choice lasts as long as the words do. */
  const [chosen, setChosen] = useState<BarSend | null>(null);
  const hasWords = Boolean(words.trim());
  useEffect(() => { if (!hasWords) setChosen(null); }, [hasWords]);
  const to: BarSend = type?.onChat ? chosen ?? barSendFor(words) : 'save';
  const canGo = to === 'chat' ? Boolean(type?.canChat) : Boolean(type?.canSend);
  const send = () => {
    if (!type || !canGo) return;
    sent.current = true;
    if (to === 'chat') type.onChat?.(); else type.onSend();
  };
  return (
    <div ref={bar} className={`waka-home-bar${props.away ? ' waka-home-bar--away' : ''}`} data-jar-chrome="1" data-jar-interactive="1"
      {...(writing ? { 'data-writing': '' } : {})} {...(typing && type ? { 'data-typing': '' } : {})}
      {...(props.away ? { inert: '', 'aria-hidden': true } : {})}>
      {/* Stepped back under a page, nothing stands over it: no count, no
          "Saved", no notice (founder: no count of saves while saving). */}
      {props.away ? null : props.notice ? (
        /* The words are a polite live region; the press over them is named
           for what it does (final review, 2026-11-27). */
        <div className="waka-home-bar-notice" aria-live="polite">
          <span>{props.notice.text}</span>
          <button type="button" className="waka-home-bar-notice-close" aria-label={say('worldClose')} onClick={props.notice.onDismiss} />
        </div>
      ) : type?.problem ? (
        /* A save that did not land says so over the bar, where it was pressed. */
        <p className="waka-home-bar-notice" role="alert">{type.problem}</p>
      ) : props.saved ? (
        <p className="waka-home-bar-saved" role="status">{say('worldBubbleKept')}</p>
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
        <button type="button" className="waka-home-bar-round waka-home-bar-saves" aria-haspopup="dialog"
          aria-label={say('worldBarSaves')} title={say('worldBarSaves')}
          {...(props.pull ? { onClick: props.pull.onOpen } : { disabled: true, 'aria-hidden': true, 'data-none': '', ...(props.onChat ? { 'data-held': '' } : {}) })}>
          <HomeActionIcon kind="saves" />
        </button>
        {props.answer ? <AnswerPill locale={props.locale} {...props.answer} /> : save ? (
          <nav className="waka-home-bar-pill" aria-label={say('worldBarLabel')}>
            {/* THE BAR ANSWERS THE CREATURE. Founder meeting, 2026-11-20:
                people tapped the creature to save and never found the bar,
                and the bar stays where the thumb is, so "when you click on
                the character make the bottom bar also illuminate to
                respond". Keyed by the tap count so every tap replays it. */}
            {props.beckon?.to === 'save' ? <span key={props.beckon.n} className="waka-home-bar-beckon" aria-hidden="true" /> : null}
            {type ? <ThoughtField locale={props.locale} type={type} field={field} phone={phone} onSend={send} onTyping={setTyping}
              onPictures={save.photoDisabled ? undefined : save.onPhotos} /> : (
              <button type="button" className="waka-home-bar-door waka-home-bar-field" aria-label={say('worldBarKeepThought')} onClick={save.onWrite}>
                <span>{say('worldBarThoughtPrompt')}</span>
              </button>
            )}
            {/* THE PICKER OPENS INSIDE THE PRESS: a file input may only be
                clicked from a person's own gesture. */}
            <button type="button" className={`waka-home-bar-door waka-home-bar-glyph${save.photoLit ? ' waka-home-bar-glyph--lit' : ''}`} aria-label={say('worldBarKeepScreenshot')} title={say('worldBarKeepScreenshot')} disabled={save.photoDisabled} onMouseDown={holdCaret} onClick={() => photos.current?.click()}>
              <HomeActionIcon kind="photo" />
            </button>
            {/* THE OTHER PLACE THE WORDS COULD GO, bare, where the mic stands
                when the caret is elsewhere: one press and it changes places
                with the glyph in the ring. */}
            {type?.onChat && hasWords && typing ? (
              <button type="button" className="waka-home-bar-door waka-home-bar-glyph" data-turn={to === 'chat' ? 'save' : 'chat'}
                aria-label={say(to === 'chat' ? 'worldBarTurnToSave' : 'worldBarTurnToChat')} title={say(to === 'chat' ? 'worldBarTurnToSave' : 'worldBarTurnToChat')}
                onMouseDown={holdCaret} onClick={() => setChosen(to === 'chat' ? 'save' : 'chat')}>
                <HomeActionIcon kind={to === 'chat' ? 'send' : 'bubble'} />
              </button>
            ) : (
              <button type="button" className="waka-home-bar-door waka-home-bar-glyph" aria-label={say('worldBarKeepVoice')} title={say('worldBarKeepVoice')} disabled={!save.canSay} onMouseDown={holdCaret} onClick={save.onSay}>
                <HomeActionIcon kind="record" />
              </button>
            )}
            {/* SEND, ONCE THERE ARE WORDS: the chat's ring, lit because there
                is something to send, holding the arrow for a save and the
                chat glyph for a chat. Never filled, and not drawn at all
                over an empty field. */}
            {type && hasWords ? (
              <button type="button" className="waka-home-bar-send" data-to={to} aria-label={say(to === 'chat' ? 'worldBarSendToChat' : 'worldKeep')} title={say(to === 'chat' ? 'worldBarSendToChat' : 'worldKeep')}
                disabled={!canGo} onMouseDown={holdCaret} onClick={send}>
                <HomeActionIcon kind={to === 'chat' ? 'bubble' : 'send'} />
              </button>
            ) : null}
            <input ref={photos} type="file" hidden multiple accept={PHOTO_ACCEPT}
              onChange={(event) => { const picked = [...event.target.files ?? []]; event.target.value = '';
                if (picked.length) save.onPhotos(picked); }} />
          </nav>
        ) : null}
        {/* ONE CHAT GLYPH IN A RING AT A TIME: while the pill's ring holds
            it (a question is about to be sent), the round Chat steps out,
            unseen and unpressable. Two of them stood 16px apart. */}
        {/* NOTHING SAVED AND NO EARLIER CHAT, NOTHING TO CHAT ABOUT (founder,
            2026-12-26: "Every single text and design component must earn its
            place"). An earlier chat earns the circle its place back. The
            circle is still in the tree, gone from the row (`data-nothing`),
            so the first save brings both circles in around a pill that does
            not move. */}
        <button type="button" className="waka-home-bar-round waka-home-bar-chat" aria-label={say('worldBarChat')} title={say('worldBarChat')}
          disabled={!props.onChat || props.chatDisabled || (hasWords && to === 'chat')} onClick={props.onChat}
          {...(!props.onChat ? { 'aria-hidden': true, 'data-nothing': '' } : hasWords && to === 'chat' ? { 'aria-hidden': true, 'data-none': '' } : {})}>
          {props.beckon?.to === 'chat' ? <span key={props.beckon.n} className="waka-home-bar-beckon" aria-hidden="true" /> : null}
          <HomeActionIcon kind="bubble" />
        </button>
      </div>
    </div>
  );
}

/* ═══ THE WORDS, TYPED WHERE YOU ARE (founder, 2026-12-26) ═══════════════
   A real textarea in the pill's own place, named by the whole act and
   showing the pill's one word until there are others. Enter is a new line
   on a phone, where Save is the arrow; on a desk Enter saves and Shift+Enter
   is the line, as in a chat. A word still being composed (Korean, Japanese)
   is never sent by its own Enter. */
function ThoughtField({ locale, type, field, phone, onSend: send, onTyping, onPictures }: { locale: SupportedLocale; type: HomeBarTyping;
  field: RefObject<HTMLTextAreaElement>; phone: boolean; onSend: () => void; onTyping: (typing: boolean) => void;
  onPictures?: (files: File[]) => void }): JSX.Element {
  /* WHERE THE BROWSER CANNOT SIZE A FIELD BY ITS WORDS (`field-sizing`), the
     height is read off the words here; the six-line cap is the CSS's. Where
     it can, nothing is written and the CSS decides alone. */
  useLayoutEffect(() => {
    const node = field.current;
    if (!node || window.CSS?.supports?.('field-sizing', 'content')) return;
    node.style.height = 'auto';
    if (type.text) node.style.height = `${node.scrollHeight}px`;
  }, [type.text, field]);
  return (
    <label className="waka-home-bar-field waka-home-bar-type">
      <textarea ref={field} rows={1} value={type.text} readOnly={!type.ready}
        aria-label={t(locale, 'worldBarKeepThought')} placeholder={t(locale, 'worldBarThoughtPrompt')} enterKeyHint={phone ? 'enter' : 'send'}
        onChange={event => type.onText(event.target.value)}
        /* A picture pasted here goes where the picture door goes. */
        onPaste={event => { const files = [...event.clipboardData.files]; if (!files.length || !onPictures) return; event.preventDefault(); onPictures(files); }}
        onFocus={() => onTyping(true)}
        /* Left with words in it, it shows their first line, not where the caret was. */
        onBlur={event => { event.currentTarget.scrollTop = 0; onTyping(false); }}
        onKeyDown={event => {
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); event.currentTarget.blur(); return; }
          if (event.key === 'Enter' && !event.shiftKey && !event.altKey && (!phone || event.metaKey || event.ctrlKey)
            && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229 && !event.repeat) { event.preventDefault(); send(); }
        }} />
    </label>
  );
}

/* ═══ THE BAR RIDES THE KEYBOARD, AND ONLY THE BAR ═══════════════════════
   iOS does not shrink the layout viewport for its keyboard, so a bar fixed
   to its foot stays under the keys (founder's phone, 2026-12-26: "what im
   typing is not visible"). While a keyboard is up for a field of this bar
   (`keyboardUp`, the chat's own test, which also knows Chrome on an iPhone)
   the bar is told where the keys begin and stands `--bar-bottom-keyboard`
   over them. Home itself is not pinned or resized: nothing else moves.
   Android resizes the layout with its keyboard and a desk has none, so
   there nothing is written. */
function useBarRidesKeyboard(bar: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const viewport = window.visualViewport, node = bar.current;
    if (!viewport || !node) return;
    const release = () => { node.style.removeProperty('--bar-keys'); delete node.dataset.keyboard; };
    const update = () => {
      if (!Number.isFinite(viewport.height) || viewport.height <= 0 || !Number.isFinite(viewport.offsetTop)) return;
      if (node.contains(document.activeElement) && keyboardUp(viewport)) {
        node.style.setProperty('--bar-keys', `${viewport.offsetTop + viewport.height}px`); node.dataset.keyboard = '1';
      } else release();
    };
    update();
    viewport.addEventListener('resize', update); viewport.addEventListener('scroll', update);
    document.addEventListener('focusin', update); document.addEventListener('focusout', update);
    return () => {
      viewport.removeEventListener('resize', update); viewport.removeEventListener('scroll', update);
      document.removeEventListener('focusin', update); document.removeEventListener('focusout', update);
      release();
    };
  }, [bar]);
}

/* THE BAR TAKES THE ANSWER (insight goal, phase 4; canvas "Not quite"):
   the same 64px pill, its words and one Send word at its end. Light only:
   Send is a word, never filled. */
function AnswerPill({ locale, placeholder, onSend, onCancel }: { locale: SupportedLocale; placeholder: string;
  onSend: (text: string) => void; onCancel: () => void }): JSX.Element {
  const [text, setText] = useState('');
  const send = () => { const said = text.trim(); if (said) onSend(said); else onCancel(); };
  return (
    <form className="waka-home-bar-pill waka-home-bar-answer" onSubmit={event => { event.preventDefault(); send(); }}>
      <input className="waka-home-bar-answer-field" autoFocus value={text} placeholder={placeholder} aria-label={placeholder}
        enterKeyHint="send" maxLength={500} onChange={event => setText(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onCancel(); } }} />
      <button type="submit" className="waka-home-bar-answer-send">{t(locale, 'worldConversationSend')}</button>
    </form>
  );
}
