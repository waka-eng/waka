/**
 * ═══ THE PAGE ITSELF: WORDS, AND WHAT WAS DUMPED BETWEEN THEM ═════════════
 *
 * Founder, 2026-11-30: "it should feel even more like a notion page where I
 * really want to fill it in", then "make it easy to dump anything". One page
 * that is good for a quick thought and for really writing: the words (the
 * first line like every other: founder, 2026-12-27), and pictures, links, recordings and files sitting
 * exactly where they were added.
 *
 * It is drawn from the draft's one text by `lib/compose-blocks.ts`, which
 * explains the conventions ("> " quote, a url line, the device-only
 * media marks). Each run of words is its own field; the fields write back
 * into the one text, so the draft store, dictation, the save and every test
 * of them see exactly one string, as before.
 *
 * NOTHING HERE MOVES BY ITSELF. Fields grow as they are typed into, pictures
 * arrive where they were put, the "/" menu opens under the line that asked
 * for it. Nothing else changes on screen (Law 6).
 */
import { textLang } from "../lib/text-lang";
import { wordsAreComing } from '../lib/just-start';
import { Fragment, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { blockAt, caretMove, composeBlocks, editBlock, isEditable, linkLineUrl, linkSite, placeMedia, oneScheme, placedMediaIds, prunePlacements, slashAt, type Placement,
  type ComposeBlock, type EditableBlock } from '../lib/compose-blocks';
import type { InspirationDraftMedia } from '../lib/inspiration-draft-store';
import { t, type SupportedLocale } from '../lib/locales';
import { aiChatText } from '../lib/ai-chat-share';
import { pastedFiles } from '../lib/pasted';
import { plainListText } from '../lib/pasted-list';
import { HomeActionIcon } from './HomeActionIcon';

export type SlashChoice = 'picture' | 'link' | 'voice' | 'quote' | 'file';
const SLASH_CHOICES: readonly SlashChoice[] = ['picture', 'link', 'voice', 'quote', 'file'];

/** What the "/" menu keeps clear of the bar and the window's edges. */
const MENU_GAP = 8;

/** A field exactly as tall as its words. */
function fit(node: HTMLTextAreaElement) {
  node.style.height = 'auto';
  node.style.height = `${node.scrollHeight}px`;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === 'function') ref(value);
  else (ref as { current: T | null }).current = value;
}

/** A link on its own line, as a quiet card: where it is from, and the
    address. Nothing is fetched to draw it: what a link IS gets read after
    the save, on the queue, like every other read. */
function LinkCard({ url, removeLabel, disabled, onRemove }: { url: string; removeLabel: string; disabled: boolean; onRemove: () => void }) {
  return <div className="waka-compose-link">
    <a className="waka-compose-link-face" href={url} target="_blank" rel="noreferrer">
      <span className="waka-compose-link-site">{linkSite(url)}</span>
      <span className="waka-compose-link-url">{url}</span>
    </a>
    <button type="button" className="waka-compose-x" aria-label={removeLabel} disabled={disabled}
      onMouseDown={event => event.preventDefault()} onClick={onRemove}>×</button>
  </div>;
}

/** The "/" menu: five things, keyboard and touch. */
function SlashMenu({ locale, active, onPick, onHover }: { locale: SupportedLocale; active: number; onPick: (choice: SlashChoice) => void; onHover: (index: number) => void }) {
  const label: Record<SlashChoice, Parameters<typeof t>[1]> = {
    picture: 'worldComposeSlashPicture', link: 'worldComposeSlashLink', voice: 'worldComposeSlashVoice', quote: 'worldComposeSlashQuote', file: 'worldComposeSlashFile',
  };
  const icon: Record<SlashChoice, Parameters<typeof HomeActionIcon>[0]['kind']> = { picture: 'photo', link: 'link', voice: 'record', quote: 'quote', file: 'file' };
  /* IT STANDS WHERE ALL OF IT CAN BE PRESSED (2026-12-29). It opened inside
     the page's own scrolling box, which cut it off whole: "/" on a laptop's
     small paper, or over a phone's keyboard, drew nothing, and Enter chose a
     row nobody saw. It stands on the window now: under its line, over it when
     there is only room there, and held off the bar and the keys either way.
     Read once as it opens: it lives for one keystroke's choice. */
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  useLayoutEffect(() => {
    const node = box.current, line = node?.parentElement?.getBoundingClientRect();
    if (!node || !line) return;
    const view = window.visualViewport;
    const roof = (view?.offsetTop ?? 0) + MENU_GAP;
    const bar = node.closest('.jar-composer-body')?.querySelector('.waka-compose-row')?.getBoundingClientRect().top;
    const floor = Math.min(bar ?? Infinity, (view?.offsetTop ?? 0) + (view?.height ?? window.innerHeight)) - MENU_GAP;
    const tall = Math.min(node.offsetHeight, floor - roof);
    const under = line.bottom + tall <= floor, over = line.top - tall >= roof;
    setAt({ left: line.left, top: under ? line.bottom : over ? line.top - tall : floor - tall, maxHeight: Math.max(0, floor - roof) });
  }, []);
  return <div ref={box} className="waka-compose-slash" style={at ?? undefined} role="listbox" aria-label={t(locale, 'worldComposeSlashMenu')}>
    {SLASH_CHOICES.map((choice, index) => <button key={choice} type="button" role="option" aria-selected={index === active}
      className="waka-compose-slash-item" data-active={index === active ? '1' : undefined}
      /* pointerdown would blur the field and close the menu before the press */
      onMouseDown={event => event.preventDefault()} onMouseEnter={() => onHover(index)} onClick={() => onPick(choice)}>
      <HomeActionIcon kind={icon[choice]} />
      {t(locale, label[choice])}
    </button>)}
  </div>;
}

/* Written out, so every class the page wears can be found by name. */
const FIELD_CLASS: Record<EditableBlock['kind'], string> = {
  text: 'waka-compose-field--text', quote: 'waka-compose-field--quote', tail: 'waka-compose-field--text',
};

export interface ComposeBlocksProps {
  text: string;
  /** Where each picture, recording and file is drawn (device-only, never in `text`). */
  placements?: Placement[];
  /** Changes where the media sit, as a reducer over the draft's CURRENT
      placements and words (the draft store applies it), so a change to the
      words between this render and the update cannot be overwritten. */
  onPlacements: (update: (placements: Placement[], text: string) => Placement[]) => void;
  /** Writes into the draft's CURRENT words (never words read before an
      await): `update` gets them and returns the new words and caret, or
      null to write nothing. */
  onTextFrom?: (update: (text: string) => { text: string; caret: number } | null) => void;
  /** An AI chat was pasted in (kept as the person's lines and the AI's quote). */
  onChatPasted?: () => void;
  /** Which draft this page is: an answer that arrives after it changed is
      dropped. */
  draftKey?: string;
  /** Where the caret was when this page was last on screen. */
  restoreCaret?: number;
  media: InspirationDraftMedia[];
  locale: SupportedLocale;
  /** There is room beside a picture: every picture stands in a column of its
      own and all the words in the other, as on the opened page. */
  beside?: boolean;
  /** Input is not taken right now (a save in flight, the store opening). */
  readOnly: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  onText: (text: string, caret: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onFiles: (files: File[]) => void;
  /** Draws one attachment (the composer owns the tile and its labels). */
  renderMedia: (item: InspirationDraftMedia) => ReactNode;
  /** Under the first picture: what was read off it, when anything was. */
  afterFirstPicture?: ReactNode;
  removeLinkLabel: (site: string) => string;
  onSlash: (choice: Exclude<SlashChoice, 'quote' | 'link'>) => void;
  /** The bar's Link, More and "Open as a page" act on the page through this. */
  actions?: Ref<ComposeActions>;
}

export interface ComposeActions {
  /** A quote or a link on a new line at the caret (an empty line takes it). */
  add: (choice: 'quote' | 'link') => void;
  /** Focus back into the words, at the caret they last had. */
  /** The caret where it was, or at this letter of the page's words, brought into view. */
  focus: (at?: number) => void;
}

/**
 * The page. Media that arrives while it is open is placed after the line
 * the caret was on; several at once share one line, drawn as a grid.
 */
export function ComposeBlocks(props: ComposeBlocksProps) {
  const say = (key: Parameters<typeof t>[1]) => t(props.locale, key);
  /* THE LINE BEING TYPED IS NEVER A CARD. Typing "https://…" turns into a
     card only once the caret has left the line (Enter, or a paste that
     brings its own line break), never under the fingers. */
  const [typing, setTyping] = useState<number | null>(null);
  /* MEDIA IDS, NOT THE MEDIA ARRAY: the array is a new object on every
     keystroke (the draft is rebuilt), its ids change only when a file
     arrives or leaves. */
  /* Links are never placed (the store's one-time reading leaves them
     unplaced on purpose; a link in the words is its own card), so they are
     not media this page places: a re-mount never writes a place for one. */
  const mediaIds = props.media.filter(item => !item.id.startsWith('text-link:') && item.type !== 'link').map(item => item.id).join(' ');
  const livePlacements = useMemo(() => prunePlacements(props.placements, new Set(mediaIds.split(' ').filter(Boolean))), [props.placements, mediaIds]);
  /* BESIDE THE WORDS A PICTURE HAS NO LINE OF ITS OWN: all of them are drawn
     first. Only what is drawn: the draft keeps where each was put, so a window
     made narrow again shows them there. */
  const imageIds = props.beside ? props.media.filter(item => item.type === 'image').map(item => item.id).join(' ') : '';
  const drawnPlacements = useMemo(() => {
    const images = new Set(imageIds.split(' ').filter(Boolean));
    if (!images.size) return livePlacements;
    return [{ afterChar: -1, ids: livePlacements.flatMap(place => place.ids.filter(id => images.has(id))) },
      ...livePlacements.map(place => ({ ...place, ids: place.ids.filter(id => !images.has(id)) }))];
  }, [livePlacements, imageIds]);
  const blocks = useMemo(() => composeBlocks(props.text, drawnPlacements, typing), [props.text, drawnPlacements, typing]);
  /* ═══ ONE STABLE REF PER FIELD (code review, 2026-11-30) ═══════════════
     A ref callback written inline is a new function each render, so React
     detached and re-attached every field on every keystroke. Each field's
     key gets one callback, kept; `byIndex` maps this render's block order
     onto them. */
  const nodes = useRef(new Map<string, HTMLTextAreaElement>());
  const refs = useRef(new Map<string, (node: HTMLTextAreaElement | null) => void>());
  const refFor = (key: string) => {
    let ref = refs.current.get(key);
    if (!ref) { ref = node => { if (node) nodes.current.set(key, node); else nodes.current.delete(key); }; refs.current.set(key, ref); }
    return ref;
  };
  const byIndex = useRef(new Map<number, string>());
  byIndex.current = new Map();
  const fields = { current: { get: (index: number) => { const key = byIndex.current.get(index); return key === undefined ? undefined : nodes.current.get(key); },
    keys: () => byIndex.current.keys(), values: () => nodes.current.values() } };
  /** What each field held when it was last measured. */
  const measured = useRef(new Map<string, string>());
  const mounted = useRef(true);
  /* Set on every mount, not only the first: StrictMode (and any remount)
     runs this cleanup and then the effect again. */
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const linkAsk = useRef(0);
  const caret = useRef(props.text.length);
  /* Where media that came while the page was away is placed: the caret the
     page last had, carried across its re-mounts by the owner
     (`restoreCaret`). Used for that first placement only. */
  const placeAway = useRef<number | null>(props.restoreCaret ?? null);
  const pending = useRef<number | null>(null);
  const forced = useRef(false);
  /** Renders a caret move has waited for its words. */
  const waited = useRef(0);
  /** The words as they were when the caret move was asked for, and the
      words it was asked for with (the same when it changes no words). */
  const pendingFrom = useRef<string | null>(null);
  const pendingTo = useRef<string | null>(null);
  /** How many renders a move waits for its words before it is forgotten. */
  const MOVE_WAIT = 3;
  const page = useRef<HTMLDivElement>(null);
  /* ONE MEASURE: what a field holds and how it is drawn; one refit for a
     field, and one for all of them (the layout effect, the width observer
     and the font listener all use these). */
  const measureKey = (node: HTMLTextAreaElement) => `${node.className}\u0000${node.value}`;
  const refit = (key: string, node: HTMLTextAreaElement) => {
    measured.current.set(key, measureKey(node));
    /* Measuring makes the field one line tall for a moment, and a page scrolled
       down a long note was left at its top by it (a letter whose face had just
       arrived was enough). */
    const box = page.current, was = box?.scrollTop ?? 0;
    fit(node);
    if (box && box.scrollTop !== was) box.scrollTop = was;
  };
  const refitAll = () => { for (const [key, node] of nodes.current) refit(key, node); keepInView(); };
  /* THE LINE BEING WRITTEN STAYS OVER THE BAR (2026-12-29). The browser brings
     a caret into view for its own keys and for nothing else: a picture landing
     above the line, a phrase the keyboard finished, the keys coming up left it
     under the bar. Only for a caret at the end of its words, which is where
     writing happens; a caret put in the middle is the browser's to follow. */
  const keepInView = () => {
    const box = page.current, field = document.activeElement;
    if (!box || !(field instanceof HTMLTextAreaElement) || !box.contains(field)) return;
    if (field.selectionStart !== field.value.length || field.selectionEnd !== field.value.length) return;
    const under = field.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
    if (under > 0) box.scrollTop += Math.ceil(under);
  };
  const [slash, setSlash] = useState<{ active: number } | null>(null);
  /* `fromControl`: the edit came from one of the page's own controls (the
     bar, More, the "/" menu), so the caret goes into the line it made,
     wherever focus stood when the control was pressed. */
  const write = (text: string, at: number, fromControl = false) => {
    /* The caret is carried to another field only for an edit made from a
       field on this page (Enter in a quote, Backspace joining two lines):
       never for a picture arriving or an answer landing later, which would
       pull focus from wherever the person has gone since. */
    caret.current = at;
    pending.current = fromControl || page.current?.contains(document.activeElement) ? at : null;
    forced.current = fromControl; pendingFrom.current = props.text; pendingTo.current = text; waited.current = 0;
    const line = text.lastIndexOf('\n', at - 1) + 1;
    setTyping(linkLineUrl(text.slice(line, text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at))) ? line : null);
    setSlash(slashAt(text, at) ? { active: 0 } : null);
    props.onText(text, at);
  };

  /* ═══ PICTURES LAND WHERE YOU WERE ═══════════════════════════════════
     Whatever adds media — the picker, a paste, a drop, the camera, the
     recorder — the draft gains ids the text does not place yet. Those that
     arrive while this page is open are placed after the caret's line, all
     of one arrival on one line. What was already in a draft when it opened
     and has no place (an older draft) is drawn at the end instead, and the
     text is not touched for it. */
  const known = useRef<Set<string> | null>(null);
  const live = useRef(props.text); live.current = props.text;
  const draftKey = useRef(props.draftKey); draftKey.current = props.draftKey;
  const readOnlyNow = useRef(props.readOnly); readOnlyNow.current = props.readOnly;
  useEffect(() => {
    const ids = mediaIds.split(' ').filter(Boolean);
    /* ═══ WHAT CAME WHILE THIS PAGE WAS AWAY (code review, 2026-11-30) ═══
       A stored draft's own media is placed when it is read (the draft
       store's one-time reading). What this page has not seen placed yet
       (a photo from the home bar, a recording made while the listening
       view stood in for the page, a draft still loading when the page
       opened) is placed like any arrival, at the caret the page remembers,
       never pushed to the front. Never while a save is in flight: it waits
       for the page to be writable, and no revision moves under a save. */
    if (readOnlyNow.current) return;
    /* The remembered caret answers only the first look after a mount. */
    const awayAt = placeAway.current; placeAway.current = null;
    if (!known.current) known.current = placedMediaIds(props.placements);
    const before = known.current;
    const arrivedNow = ids.filter(id => !before.has(id));
    const gone = [...before].some(id => !ids.includes(id));
    known.current = new Set(ids);
    if (!gone && !arrivedNow.length) return;
    const at = awayAt ?? caret.current, liveIds = new Set(ids);
    /* AGAINST THE DRAFT AS IT IS WHEN APPLIED, not as this render saw it.
       THE PEN STAYS WHERE IT WAS: pictures go in after the line being
       written (above an empty one), and the caret does not move. */
    props.onPlacements((current, text) => {
      const placed = placedMediaIds(current);
      const arrived = arrivedNow.filter(id => !placed.has(id));
      const kept = gone ? prunePlacements(current, liveIds) : current;
      return arrived.length ? placeMedia(text, Math.min(at, text.length), arrived, kept) : kept;
    });
  }, [mediaIds, props.readOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  /* THE CARET FOLLOWS THE TEXT ACROSS FIELDS. An edit that splits or joins
     fields (Enter in a quote, a picture placed, Backspace at a field's
     start) re-draws them; the caret is put back where the text says it is. */
  useLayoutEffect(() => {
    /* ONE OWNER OF EVERY FIELD'S HEIGHT, AND ONLY THE FIELDS THAT CHANGED
       are measured: the one being typed in, and any just drawn. A change
       of width re-measures all of them (the observer below). */
    /* A field is measured when what it holds or how it is drawn changed
       (a keystroke, dictation, a share, the first line drawn larger), or
       when it is new. */
    let grew = false;
    for (const [key, node] of nodes.current) if (measured.current.get(key) !== measureKey(node) || !node.style.height) { refit(key, node); grew = true; }
    if (grew) keepInView();
    for (const key of measured.current.keys()) if (!nodes.current.has(key)) measured.current.delete(key);
    /* A field gone takes its ref callback with it. */
    for (const key of refs.current.keys()) if (!nodes.current.has(key)) refs.current.delete(key);
    const at = pending.current;
    if (at === null) return;
    /* ═══ A CARET MOVE LANDS WITH ITS WORDS (code review, 2026-11-30) ═══
       It was asked for with words (`pendingTo`, the same as before when it
       changes none). It is applied when the page shows them; while the page
       still shows the words from before, it waits a few renders for them
       (an intermediate render may come first); it is forgotten when they
       never come, or when the page shows other words, so no later render
       takes focus for it. */
    const forget = () => { pending.current = null; forced.current = false; waited.current = 0; pendingFrom.current = null; pendingTo.current = null; };
    const move = caretMove(props.text, pendingFrom.current, pendingTo.current, waited.current, MOVE_WAIT);
    if (move === 'wait') { waited.current += 1; return; }
    if (move === 'forget') { forget(); return; }
    if (at > props.text.length) { forget(); return; }
    waited.current = 0; pendingFrom.current = null; pendingTo.current = null;
    pending.current = null;
    const wasForced = forced.current; forced.current = false;
    /* Never from somewhere the person has gone since: another field (the
       link field), or, for an edit not made by a control, a menu. */
    const away = document.activeElement && document.activeElement !== document.body && !page.current?.contains(document.activeElement);
    const typingElsewhere = away && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement!.tagName);
    if (typingElsewhere || (away && !wasForced)) return;
    const found = blockAt(blocks, at);
    if (!found) return;
    const node = fields.current.get(found.index);
    if (!node) return;
    assignRef(props.inputRef, node);
    if (document.activeElement === node && node.selectionStart === found.local && node.selectionEnd === found.local) return;
    node.focus({ preventScroll: false });
    node.setSelectionRange(found.local, found.local);
    keepInView();
  });

  useEffect(() => {
    const node = page.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    let width = node.clientWidth;
    const observer = new ResizeObserver(() => {
      if (node.clientWidth === width) { keepInView(); return; }
      width = node.clientWidth;
      refitAll();
    });
    observer.observe(node);
    /* A face that arrives after a field was measured changes its height
       without changing its width or its words: measure again then. */
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
    fonts?.addEventListener?.('loadingdone', refitAll);
    return () => { observer.disconnect(); fonts?.removeEventListener?.('loadingdone', refitAll); };
  }, []);

  /* Where the page opens: an empty page on its first line, a draft at its end. */
  const opened = useRef(false);
  useLayoutEffect(() => {
    if (opened.current) return;
    opened.current = true;
    /* Only the fields drawn: a quick note draws no empty field under its line. */
    const drawn = [...fields.current.keys()].sort((a, b) => a - b);
    const at = props.text.trim() ? drawn[drawn.length - 1] : drawn[0];
    const node = at === undefined ? undefined : fields.current.get(at);
    /* The caret is PUT at the end, not assumed there: the first line shares
       the field with the rest now, so a caret left at the field's start
       would be on line one, and a picture arriving would land under it. */
    if (node && wordsAreComing()) assignRef(props.inputRef, node);
    else if (node) { assignRef(props.inputRef, node); node.focus({ preventScroll: true }); node.setSelectionRange(node.value.length, node.value.length); caret.current = props.text.length; }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useImperativeHandle(props.actions, () => ({
    add: choice => {
      const at = Math.min(caret.current, live.current.length), text = live.current;
      const start = text.lastIndexOf('\n', at - 1) + 1;
      const end = text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at);
      if (start === end) { fill(choice, { start, end }); return; }
      /* A line with words keeps them; the new line goes under it. */
      fill(choice, { start: end + 1, end: end + 1 }, text.slice(0, end) + '\n' + text.slice(end));
    },
    focus: at => {
      if (at !== undefined) caret.current = at;
      const found = blockAt(blocks, Math.min(caret.current, live.current.length));
      const node = found ? fields.current.get(found.index) : undefined;
      if (!found || !node) return;
      node.focus({ preventScroll: true });
      node.setSelectionRange(found.local, found.local);
      if (at !== undefined) keepInView();
    },
  }));

  const editableIndexes = blocks.flatMap((block, index) => isEditable(block) ? [index] : []);
  const focusBlock = (index: number, where: 'start' | 'end') => {
    const node = fields.current.get(index);
    if (!node) return;
    node.focus();
    const at = where === 'start' ? 0 : node.value.length;
    node.setSelectionRange(at, at);
  };

  const pick = (choice: SlashChoice) => {
    const line = slashAt(props.text, caret.current);
    setSlash(null);
    if (line) fill(choice, line);
  };
  /** Puts a quote, a link, or the room for a picture/file/recording on the
      line from `start` to `end` (the "/" line, or a new one). */
  const fill = (choice: SlashChoice, line: { start: number; end: number }, base = props.text) => {
    const replace = (value: string, caretAfter: number) => {
      const next = base.slice(0, line.start) + value + base.slice(line.end);
      write(next, line.start + caretAfter, true);
    };
    if (choice === 'quote') { replace('> ', 2); return; }
    if (choice === 'link') {
      /* A link on the clipboard is pasted as its card; otherwise the line
         waits for one to be typed or pasted. */
      const reading = navigator.clipboard?.readText?.();
      if (!reading) { replace('https://', 'https://'.length); return; }
      /* The line is made room for now; the link lands when the clipboard
         answers (code review, 2026-11-30), and only if nothing has moved
         on: the same press is still the latest, this page is still open on
         the same draft, and nothing is being saved. It is written into the
         draft's words AS THEY ARE THEN (`onTextFrom`), at the caret, never
         from words read before the await. A refusal leaves the line begun, as
         an empty clipboard does (2026-12-29: it left nothing to see and a
         keyboard over it), unless they have written on it since. */
      replace('', 0);
      const ask = ++linkAsk.current, draft = draftKey.current;
      const land = (value: string, refused = false) => {
        if (!mounted.current || ask !== linkAsk.current || draftKey.current !== draft || readOnlyNow.current) return;
        const url = linkLineUrl(value.trim()) ? value.trim() : null;
        const put = url ? `${url}\n` : 'https://';
        const into = (text: string): { text: string; caret: number } | null => {
          const at = Math.min(caret.current, text.length);
          const start = text.lastIndexOf('\n', at - 1) + 1;
          const end = text.indexOf('\n', at) === -1 ? text.length : text.indexOf('\n', at);
          if (refused && text.slice(start, end).trim()) return null;
          return text.slice(start, end).trim()
            ? { text: text.slice(0, end) + '\n' + put + text.slice(end), caret: end + 1 + put.length }
            : { text: text.slice(0, start) + put + text.slice(end), caret: start + put.length };
        };
        if (props.onTextFrom) props.onTextFrom(text => {
          if (!mounted.current || draftKey.current !== draft || readOnlyNow.current) return null;
          const next = into(text);
          if (!next) return null;
          /* A link from a control: the caret goes to the line after its card. */
          caret.current = next.caret; pending.current = next.caret; forced.current = true; pendingFrom.current = text; pendingTo.current = next.text; waited.current = 0;
          return next;
        });
        else { const next = into(live.current); if (next) write(next.text, next.caret, true); }
      };
      void reading.then(value => land(value), () => land('', true));
      return;
    }
    replace('', 0);
    props.onSlash(choice);
  };

  const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>, block: EditableBlock, index: number) => {
    const node = event.currentTarget;
    const composing = event.nativeEvent.isComposing || event.keyCode === 229;
    if (slash && !composing) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); event.stopPropagation();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setSlash({ active: (slash.active + step + SLASH_CHOICES.length) % SLASH_CHOICES.length }); return;
      }
      if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); pick(SLASH_CHOICES[slash.active]!); return; }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setSlash(null); return; }
    }
    const at = node.selectionStart, collapsed = node.selectionStart === node.selectionEnd;
    if (!composing && collapsed) {
      const position = editableIndexes.indexOf(index);
      if (event.key === 'Backspace' && at === 0) {
        if (block.kind === 'quote') {
          /* Backspace at a quote's start makes it words again. */
          event.preventDefault();
          write(props.text.slice(0, block.start) + props.text.slice(block.start + block.prefix), block.start); return;
        }
        if (block.kind === 'tail') { if (position > 0) { event.preventDefault(); focusBlock(editableIndexes[position - 1]!, 'end'); } return; }
        const before = blocks[index - 1];
        if (block.kind === 'text' && before && isEditable(before)) {
          /* Joins this line onto the one above. */
          event.preventDefault();
          write(props.text.slice(0, block.start - 1) + props.text.slice(block.start), block.start - 1); return;
        }
        return;
      }
      if (event.key === 'Enter' && !event.shiftKey && !event.metaKey && !event.ctrlKey && block.kind === 'quote' && !block.value) {
        /* Enter on an empty quote ends the quote. */
        event.preventDefault();
        write(props.text.slice(0, block.start) + props.text.slice(block.start + block.prefix), block.start); return;
      }
      if (event.key === 'ArrowUp' && at === 0 && position > 0) { event.preventDefault(); focusBlock(editableIndexes[position - 1]!, 'end'); return; }
      if (event.key === 'ArrowDown' && at === node.value.length && position < editableIndexes.length - 1) { event.preventDefault(); focusBlock(editableIndexes[position + 1]!, 'start'); return; }
    }
    props.onKeyDown(event);
  };

  const paste = (event: ClipboardEvent<HTMLTextAreaElement>, block: EditableBlock) => {
    const files = pastedFiles(event.clipboardData);
    if (files.length) {
      event.preventDefault();
      if (!props.readOnly) props.onFiles(files);
      return;
    }
    /* A LINK PASTED ON AN EMPTY LINE becomes its card at once, and the
       caret goes on to the next line. */
    const pasted = event.clipboardData.getData('text/plain').trim();
    /* A CHAT COPIED OUT OF AN AI APP: the AI's lines go in as quotes, so they
       are never read as the person's own words (`aiChatText`). */
    const chat = props.readOnly ? null : aiChatText(pasted);
    if (chat) {
      event.preventDefault();
      const local = event.currentTarget.selectionStart;
      const value = event.currentTarget.value;
      const edited = editBlock(props.text, block, value.slice(0, local) + chat + value.slice(event.currentTarget.selectionEnd), local + chat.length);
      write(edited.text, edited.caret);
      props.onChatPasted?.();
      return;
    }
    /* A PASTED LIST IS PLAIN BULLETS (founder, 2026-12-27; `lib/pasted-list`):
       marks that would be drawn as boxes come in as "•", indent kept. Only
       the plain text of the clipboard is ever read, so nothing rich arrives. */
    const raw = event.clipboardData.getData('text/plain');
    const listed = props.readOnly ? raw : plainListText(raw);
    if (listed !== raw) {
      event.preventDefault();
      const local = event.currentTarget.selectionStart;
      const value = event.currentTarget.value;
      const edited = editBlock(props.text, block, value.slice(0, local) + listed + value.slice(event.currentTarget.selectionEnd), local + listed.length);
      write(edited.text, edited.caret);
      return;
    }
    if (!pasted || !linkLineUrl(pasted) || event.currentTarget.value.slice(0, event.currentTarget.selectionStart).split('\n').pop() !== ''
      || (event.currentTarget.value.slice(event.currentTarget.selectionEnd).split('\n')[0] ?? '') !== '') return;
    event.preventDefault();
    const local = event.currentTarget.selectionStart;
    const value = event.currentTarget.value;
    const nextValue = value.slice(0, local) + pasted + '\n' + value.slice(event.currentTarget.selectionEnd);
    const edited = editBlock(props.text, block, nextValue, local + pasted.length + 1);
    write(edited.text, edited.caret);
  };

  const placed = placedMediaIds(livePlacements);
  const byId = new Map(props.media.map(item => [item.id, item]));
  const loose = props.media.filter(item => !item.id.startsWith('text-link:') && !placed.has(item.id));
  const firstPicture = blocks.findIndex(block => block.kind === 'media' && block.ids.some(id => byId.get(id)?.type === 'image'));
  const bodyEmpty = !blocks.some(block => (block.kind === 'text' && block.value.trim()) || block.kind === 'quote' || block.kind === 'link' || block.kind === 'media');
  const invited = !bodyEmpty && blocks.every(block => !isEditable(block) || !block.value.trim()) && !blocks.some(block => block.kind === 'quote')
    ? editableIndexes[editableIndexes.length - 1] : -1;
  const firstBody = blocks.findIndex(block => block.kind === 'text' || block.kind === 'tail');

  /* ═══ A PICTURE FIRST IS THE MAIN CHARACTER (founder, 2026-11-30: "If the
     user starts with the photo, it should make the photo the main
     character") ═══ When a page's first content is a picture (put before
     any words, or on a page with no words yet), it leads: drawn large and
     whole at the top, its own shape; two lead together as a large pair;
     past two, the first leads and the rest sit as a grid under it. The
     words come under it, invited by their own line. */
  const leadAt = blocks[0]?.kind === 'media' && blocks[0].ids.some(id => byId.get(id)?.type === 'image') ? 0 : -1;
  /* Until the one-time placement above lands, what has no place is drawn
     where it is about to be: leading. */
  const looseLeads = leadAt < 0 && loose.some(item => item.type === 'image');
  const leading = leadAt === 0 || looseLeads;
  const grid = (items: InspirationDraftMedia[], key: string, lead = false) => {
    const pictures = items.filter(item => item.type === 'image');
    const rest = items.filter(item => item.type !== 'image');
    const tiles = (list: InspirationDraftMedia[]) => list.map(item => <Fragment key={item.id}>{props.renderMedia(item)}</Fragment>);
    if (lead && pictures.length) return <Fragment key={key}>
      {pictures.length === 2
        ? <ul className="waka-compose-pictures waka-compose-pictures--lead" role="list" data-count={2} aria-label={say('worldComposerAttachments')}>{tiles(pictures)}</ul>
        : <ul className="waka-compose-lead" role="list" aria-label={say('worldComposerAttachments')}>{tiles(pictures.slice(0, 1))}</ul>}
      {pictures.length > 2 ? <ul className="waka-compose-pictures" role="list" data-count={Math.min(pictures.length - 1, 3)} aria-label={say('worldComposerAttachments')}>{tiles(pictures.slice(1))}</ul> : null}
      {rest.length ? <ul className="waka-compose-things" role="list" aria-label={say('worldComposerAttachments')}>{tiles(rest)}</ul> : null}
    </Fragment>;
    return <Fragment key={key}>
      {pictures.length ? <ul className="waka-compose-pictures" role="list" data-count={Math.min(pictures.length, 3)} aria-label={say('worldComposerAttachments')}>
        {pictures.map(item => <Fragment key={item.id}>{props.renderMedia(item)}</Fragment>)}
      </ul> : null}
      {rest.length ? <ul className="waka-compose-things" role="list" aria-label={say('worldComposerAttachments')}>
        {rest.map(item => <Fragment key={item.id}>{props.renderMedia(item)}</Fragment>)}
      </ul> : null}
    </Fragment>;
  };

  /* KEYS BY ORDER WITHIN A KIND, NOT BY OFFSET: typing in the title moves
     every offset after it, and an offset key would re-mount every picture
     under it on each keystroke. */
  const seen = new Map<string, number>();
  const keyOf = (kind: string) => { const n = seen.get(kind) ?? 0; seen.set(kind, n + 1); return `${kind}#${n}`; };
  /* WHAT HAS NO PLACE YET (a share that arrived, an older draft) sits under
     the first line, where a picture-first page would put it. */
  const looseGrid = loose.length ? <Fragment key="loose">{grid(loose, 'loose', looseLeads)}
    {firstPicture < 0 && loose.some(item => item.type === 'image') ? props.afterFirstPicture : null}</Fragment> : null;
  /* THE PICTURES THAT LEAD, THEN EVERYTHING ELSE. Two boxes that are not there
     (`display: contents`) until there is room to stand them side by side; both
     are always drawn, so no field is taken out of the page as one arrives. */
  return <div ref={page} className="waka-compose-page" data-lead={leading ? '1' : undefined} onLoad={keepInView}>
    <div className="waka-compose-seen">
      {looseLeads ? looseGrid : null}
      {leadAt === 0 ? renderBlock(blocks[0]!, 0) : null}
    </div>
    <div className="waka-compose-said">
      {looseLeads ? null : looseGrid}
      {blocks.map((block, index) => index === leadAt ? null : renderBlock(block, index))}
    </div>
  </div>;

  function renderBlock(block: ComposeBlock, index: number) {
      /* The tail and the words that replace it are ONE field, so the first
         character typed under a picture (a Hangul jamo mid-composition
         included) never re-mounts the field it is being typed into. */
      /* THE FIRST FIELD IS ALWAYS 'first' (code review, 2026-11-30): a
         picture arriving above it, or its line becoming the larger first
         line, never re-mounts the field being typed in. */
      const key = isEditable(block) && index === editableIndexes[0] ? 'first' : keyOf(block.kind === 'tail' ? 'text' : block.kind);
      if (block.kind === 'media') {
        const items = block.ids.flatMap(id => byId.get(id) ? [byId.get(id)!] : []);
        if (!items.length) return null;
        return <Fragment key={key}>{grid(items, `g${key}`, index === leadAt)}{index === firstPicture ? props.afterFirstPicture : null}</Fragment>;
      }
      if (block.kind === 'link') {
        const site = linkSite(block.url);
        return <LinkCard key={key} url={block.url} disabled={props.readOnly} removeLabel={props.removeLinkLabel(site)}
          onRemove={() => {
            const end = block.end < props.text.length ? block.end + 1 : block.end;
            const start = end === block.end && block.start > 0 ? block.start - 1 : block.start;
            write(props.text.slice(0, start) + props.text.slice(end), start);
          }} />;
      }
      const kind = block.kind;
      /* NO LINE IS A TITLE (founder, 2026-12-27: "i dont want first sentence
         to be big title like this"; and 2026-11-30: "give it a title forces
         user to think about a title which isn't necessary"). The first line
         is in the same field, face and size as the lines after it. */
      /* An empty page invites the words in its first field, whatever
         whitespace a draft left in it (a "\n" from an older page). */
      const placeholder = leading && index === editableIndexes[0] && !props.text.trim() ? say('worldComposeLeadPlaceholder')
        : index === firstBody && bodyEmpty ? say('worldComposeBodyPlaceholder')
        /* AND UNDER ANYTHING ELSE THAT CAME FIRST, THE SAME LINE (2026-12-29):
           a link, a file or a recording left the page under it blank, and only
           a picture's said it could be written on. */
        : invited === index ? say('worldComposeLeadPlaceholder') : undefined;
      byIndex.current.set(index, key);
      return <div key={key} className="waka-compose-block">
        {/* THE HINT IS THE PAGE'S OWN WORDS, NOT THE BROWSER'S PLACEHOLDER
            (founder, 2026-12-28): an iPhone drew the placeholder in pure
            white, brighter than writing, whatever colour it was given. */}
        {placeholder && !block.value && !props.readOnly ? <span className="waka-compose-hint" aria-hidden="true">{placeholder}</span> : null}
        <textarea
          ref={refFor(key)}
          /* THE FIRST FIELD IS STILL THE NOTEPAD'S FIELD to everything that
             finds it by name (`jar-mouth-field`, `jar-composer-text`): Home's
             focus and caret, the share that lands in the notepad, the tests
             that type into it. A value written there is the whole text from
             its start, as it always was. */
          className={`waka-compose-field ${FIELD_CLASS[kind]}${index === editableIndexes[0] ? ' jar-mouth-field jar-composer-text' : ''}`}
          dir="auto" lang={textLang(block.value)} rows={1} value={block.value} readOnly={props.readOnly} spellCheck
          aria-label={say('worldComposeBodyPlaceholder')} /* what the page says to eyes, said to ears */
          aria-placeholder={placeholder}
          data-tail={kind === 'tail' ? '' : undefined}
          onFocus={event => { assignRef(props.inputRef, event.currentTarget); }}
          onSelect={event => { caret.current = editBlock(props.text, block, event.currentTarget.value, event.currentTarget.selectionStart).caret - (kind === 'tail' ? 1 : 0); }}
          onChange={event => {
            const typed = editBlock(props.text, block, event.target.value, event.target.selectionStart ?? event.target.value.length);
            const edited = oneScheme(typed.text, typed.caret);
            write(edited.text, edited.caret);
          }}
          onKeyDown={event => keyDown(event, block, index)}
          onPaste={event => paste(event, block)}
          /* Only the field the menu is open in closes it by losing focus. */
          onBlur={() => { if (blockAt(blocks, caret.current)?.index === index) setSlash(null); }} />
        {slash && blockAt(blocks, caret.current)?.index === index ? <SlashMenu locale={props.locale} active={slash.active}
          onHover={active => setSlash({ active })} onPick={choice => pick(choice)} /> : null}
      </div>;
  }
}
