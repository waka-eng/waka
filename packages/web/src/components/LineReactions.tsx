import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatMessage, t, type SupportedLocale } from '../lib/locales';
import { ANSWERS, saidAs } from '../lib/line-answers';
import type { Answered } from '../lib/line-does';
import type { LineReactionKind } from '../lib/line-reactions';
import { DUR, prefersStillness, scriptEasing } from '../lib/motion';
import { Face } from './Face';

/**
 * ═══ ONE PRESS SAYS WHAT THEY FELT (founder, 2026-12-29: "user should be able to react
 * to these top of minds"; "so reacting is so easy") ═══
 *
 * WAKA HOLDS OUT ITS FACES FOR THE THOUGHT IT IS SAYING (founder, 2026-12-30: "every time I
 * tap onto character to look at a different message … the reaction should kind of animate back
 * in and back out"). They come out of WAKA after the words and go back in before the next, so
 * they are seen to belong to that one thought.
 *
 * PRESSED, IT GOES INTO WAKA, AND WAKA BECOMES IT (founder, 2026-12-31: "depending on the reaction user selects, the
 * character should react similarily"). Then it comes out of WAKA to the bubble's corner: one thing all the way.
 *
 * PRESSED, IT IS THE THOUGHT'S (founder, the same day: "go to the top right of the speech
 * bubble … the reactions shouldn't stay there after the user reacted"). The face goes to the
 * bubble's corner and the others go back into WAKA. Pressed there it is taken back, and the
 * rest are held out again. REPLACES, of that morning, the lit face among four quiet ones.
 *
 * A FACE BELONGS TO THE WORDS ON THE SCREEN (2026-12-30). A quick thumb pressed "no" while one
 * thought was leaving, and the wrong one was never said again. So from the moment a thought starts
 * to leave until the next has come in, no face takes a press, on the corner or under WAKA.
 *
 * WAKA'S OWN FACES (`Face`), AND THOSE THAT ANSWER THIS SENTENCE (founder, 2026-12-30: "the reactions should
 * change depending on the thing"). Two or three, by what it does (`lib/line-answers`); a question has none.
 *
 * THE WORD STANDS UNDER EVERY FACE, ALWAYS (founder, the same day, of five faces and no words: "이뫁콘만 있으니깐 뭐가
 * 뭔지 모르렜음"), and beside the one on the bubble. REPLACES names that went after a press on two different days.
 */
/** The faces' way back into WAKA (`waka-feel-in`), in ms. */
const IN_MS = 260;
/** When what they pressed comes out of WAKA again, in ms from the press: WAKA has become it by then. */
const OUT_AT_MS = 360;
/** Where it goes up, from WAKA's middle. MEASURED at 390: a full line ends 118 out and the star of the principles begins
    145 out, and 12 each side of this clears both. A short bubble's edge is nearer, and it goes up along that. */
const ROUND_PX = 132;
/** Where it leaves WAKA: the edge of its body nearest the corner. MEASURED at 390: the body is 104 wide and 92 high. */
const SHOULDER = { x: 50, y: 22 };
/** From the next thought's first frame until it is there to be answered: its words are in, and the faces nearly out. */
const READY_MS = DUR.spring;

interface Feel { /** What the sentence does. */ to: Answered; /** What it did when they pressed: null, from before that was kept. */ feltTo?: Answered | null; felt?: LineReactionKind | null; onFeel: (kind: LineReactionKind | null) => void; locale: SupportedLocale;
  /** A press would not arrive. */ unheard?: boolean }

/** `of`: the words they are held out for; null while nothing said can be felt. The last ones go back in before these come out. */
export function FeelFaces({ of, going = false, ...now }: Feel & { of: string | null; /** The words are leaving, and what comes next is not there yet. */ going?: boolean }) {
  const [shown, setShown] = useState(of), leaving = shown !== of, since = useRef<number | null>(null), came = useRef({ of, at: performance.now() });
  if (came.current.of !== of) came.current = { of, at: performance.now() };
  /* Sent in with the words, they are in by the time the next are said. */
  useEffect(() => { since.current = leaving || going ? since.current ?? performance.now() : null; }, [leaving, going]);
  useEffect(() => {
    if (!leaving) return undefined;
    const left = since.current === null ? IN_MS : IN_MS - (performance.now() - since.current);
    if (shown === null || left <= 0 || prefersStillness()) { setShown(of); return undefined; }
    const timer = window.setTimeout(() => setShown(of), left);
    return () => window.clearTimeout(timer);
  }, [leaving, of, shown]);
  /* What is going keeps the look it had: the next thought's answer is not its own. */
  const stood = useRef(now);
  if (!leaving) stood.current = now;
  return shown === null ? null : <Held key={shown} {...(leaving ? stood.current : now)} leaving={leaving || going} gone={leaving} came={came.current.at} />;
}

const within = (box: DOMRect | null, x: number, y: number) => box !== null && x > box.left && x < box.right && y > box.top && y < box.bottom;
/** Where a face stands, however far its motion has carried it. */
function standsAt(face: HTMLElement, x: number, y: number) {
  const box = face.offsetParent?.getBoundingClientRect(); if (!box) return false;
  const left = x - box.left - face.offsetLeft, top = y - box.top - face.offsetTop;
  return left > 0 && left < face.offsetWidth && top > 0 && top < face.offsetHeight;
}
/**
 * A PRESS THERE IS NOBODY'S. A button that is off lets a press through to what is behind it: it called the
 * old thought back, or met another button on its way out of WAKA (both seen in a browser, 2026-12-30). WAKA
 * and its dots are still pressed: a second tap goes one further.
 */
function useNoPress(waits: boolean) {
  const now = useRef(waits), corner = useRef<DOMRect | null>(null); now.current = waits;
  /* The bubble goes small as it leaves: its corner is where it was when they pressed. */
  useLayoutEffect(() => { corner.current = waits ? document.querySelector('.waka-felt')?.getBoundingClientRect() ?? null : null; }, [waits]);
  useEffect(() => {
    let began = false;
    const hold = (event: Event) => {
      const { clientX: x, clientY: y, detail } = event as MouseEvent, click = event.type === 'click';
      const free = event.target instanceof Element && event.target.closest('.jar-char-press, .jar-char-lines');
      const there = now.current && !free && (within(corner.current, x, y) || [...document.querySelectorAll<HTMLElement>('.waka-feel-one')].some(face => standsAt(face, x, y)));
      if (event.type === 'pointerdown') began = there;
      /* One that began in the change is not a press when it ends after it. */
      if (!there && !(click && detail > 0 && began)) return;
      event.stopImmediatePropagation(); if (click) { began = false; event.preventDefault(); }
    };
    const kinds = ['pointerdown', 'mousedown', 'click'];
    kinds.forEach(kind => window.addEventListener(kind, hold, true));
    return () => kinds.forEach(kind => window.removeEventListener(kind, hold, true));
  }, []);
}

/** `gone`: the bubble is already another's. `came`: when its words did; faces that had to go in first take no longer for it. */
function Held({ to, feltTo, felt = null, onFeel, locale, unheard, leaving, gone, came }: Feel & { leaving: boolean; gone: boolean; came: number }) {
  const [ready, setReady] = useState(false), waits = leaving || !ready, first = useRef<number | null>(came);
  useEffect(() => {
    const since = first.current ?? performance.now(); first.current = null;
    if (leaving) { setReady(false); return undefined; }
    const timer = window.setTimeout(() => setReady(true), READY_MS - (performance.now() - since));
    return () => window.clearTimeout(timer);
  }, [leaving]);
  useNoPress(waits);
  const [group, setGroup] = useState<HTMLElement | null>(null), from = useRef(false), back = useRef<LineReactionKind | null>(null);
  /* One that was felt before today's visit has none to put away. */
  const [away, setAway] = useState(felt !== null);
  useEffect(() => {
    if (felt === null) { setAway(false); return undefined; }
    const timer = window.setTimeout(() => setAway(true), IN_MS);
    return () => window.clearTimeout(timer);
  }, [felt]);
  /* Taken back at the corner, the keyboard's place is the face they took back. */
  useEffect(() => { if (felt || away || !back.current) return; group?.querySelector<HTMLElement>(`[data-feel="${back.current}"]`)?.focus({ preventScroll: true }); back.current = null; }, [felt, away, group]);
  if (!ANSWERS[to].length && !felt) return null;
  return <span ref={setGroup} className="waka-feel" role="group" aria-label={t(locale, 'feelGroup')} data-felt={felt ?? undefined} data-in={felt || leaving ? '' : undefined}>
    {felt && away ? null : ANSWERS[to].map(({ kind, face, word: name }, at, all) => { const word = t(locale, name);
      return <button key={kind} type="button" className="waka-feel-one" data-feel={kind} data-at={at * 2 - all.length + 1} data-becomes={felt === kind ? '' : undefined} aria-label={word} title={word} disabled={unheard || waits || felt !== null}
        onClick={() => { from.current = true; onFeel(kind); }}>
        <Face of={face} /><small aria-hidden="true">{word}</small>
      </button>; })}
    {felt && !gone && group ? <FeltMark key={felt} kind={felt} to={feltTo} locale={locale} from={from} beside={group} unheard={unheard} waits={waits} onTakeBack={() => { back.current = felt; onFeel(null); }} /> : null}
  </span>;
}

/** What they felt, on the corner of the bubble that says it. It is drawn into whichever bubble stands
    over WAKA, so no kind of bubble has to know of it. `from`: they pressed it just now, once. */
function FeltMark({ kind, to, locale, from, beside, unheard, waits, onTakeBack }: { waits: boolean; kind: LineReactionKind; to?: Answered | null; locale: SupportedLocale; from: { current: boolean }; beside: HTMLElement; unheard?: boolean; onTakeBack: () => void }) {
  const at = useRef<HTMLButtonElement>(null), [place, setPlace] = useState<Element | null>(null), [flew] = useState(() => from.current);
  /* Every time: a bubble is drawn anew when its words change. */
  useLayoutEffect(() => {
    let over = beside.closest('.waka-under')?.previousElementSibling ?? null, body: Element | null = null;
    for (; over && !body; over = over.previousElementSibling) body = over.querySelector('.jar-char-bubble-body');
    if (body !== place) setPlace(body);
  });
  useLayoutEffect(() => {
    const node = at.current, waka = beside.closest('.waka-under')?.getBoundingClientRect();
    if (!node || !waka || !from.current) return;
    from.current = false;
    node.focus({ preventScroll: true });
    const face = node.querySelector('.waka-face')!;
    if (prefersStillness() || typeof node.animate !== 'function') return;
    /* Off WAKA's shoulder as a light, which has its face again once it is clear of WAKA; to the side, past the end of the words, and then up: round them and never over them. */
    const is = face.getBoundingClientRect(), bubble = place!.getBoundingClientRect(), out = Math.min(waka.x + ROUND_PX, bubble.right - 5) - is.x - is.width / 2, x = waka.x + SHOULDER.x - is.x - is.width / 2, y = waka.y - SHOULDER.y - is.y - is.height / 2, when = { duration: 600, delay: OUT_AT_MS, fill: 'backwards' as const, easing: scriptEasing('settle') };
    /* On a phone on its side the words are between WAKA and the corner: there it is only seen to be there, with its ground and its word, once WAKA has been it. */
    if (waka.x < bubble.left && bubble.width) { face.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, delay: OUT_AT_MS + 500, fill: 'backwards', easing: scriptEasing('settle') }); return; }
    node.animate([{ translate: `${x}px 0` }, { translate: `${out}px 0`, offset: 0.45 }, { translate: `${out}px 0`, offset: 0.8 }, { translate: '0 0' }], when);
    face.animate([{ translate: `0 ${y}px`, scale: 1.4, opacity: 0, filter: 'blur(6px)' }, { translate: `0 ${y}px`, opacity: 0.9, filter: 'blur(6px)', offset: 0.25 }, { translate: `0 ${y * 0.85}px`, filter: 'blur(0)', offset: 0.5 }, { translate: '0 0', scale: 1, opacity: 1, filter: 'blur(0)' }], when);
  }, [place, from, beside]);
  const as = saidAs(kind, to), word = t(locale, as.word), says = formatMessage(locale, unheard ? 'feelYours' : 'feelTakeBack', { word });
  return place ? createPortal(<button ref={at} type="button" className="waka-felt" data-felt={kind} data-flew={flew ? '' : undefined} disabled={unheard || waits} aria-label={says} title={unheard ? word : t(locale, 'feelRemove')} onClick={onTakeBack}>
    <Face of={as.face} /><small aria-hidden="true">{word}</small>
  </button>, place) as unknown as JSX.Element : null;
}

/** WAKA's answer to a press: it is read and goes by itself (founder, 2026-12-30: "it should disappear
    after a while"). One that did not arrive stays until they press again, or, where something else is to be
    pressed there, twice as long.
    A BUTTON UNDER THE THOUGHT IS NO REASON TO SAY NOTHING (2026-12-30): "기억해 둘게요." was hidden wherever one stood.
    The button stays where it was at the press and the line stands over it; with no room for both, the line has its
    place for as long as it is said (`under-waka.css`). */
const SAYS_MS = 4200;
export function FeltSays({ text, stays, going, locale }: { text: string | null; stays?: boolean; /** With the words it is about. */ going?: boolean; locale: SupportedLocale }) {
  const [gone, setGone] = useState<string | null>(null), at = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    setGone(null);
    if (!text) return undefined;
    const beside = at.current?.parentElement?.querySelector('.waka-under-acts button');
    if (stays && !beside) return undefined;
    const timer = window.setTimeout(() => setGone(text), stays ? 2 * SAYS_MS : SAYS_MS);
    return () => window.clearTimeout(timer);
  }, [text, stays]);
  return <p ref={at} className="waka-feel-says" role="status" lang={locale} data-gone={text && (going || gone === text) ? '' : undefined}>{text ? <span key={text}>{text}</span> : null}</p>;
}
