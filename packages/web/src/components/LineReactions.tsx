import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatMessage, t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { LINE_REACTIONS, type LineReactionKind } from '../lib/line-reactions';
import { prefersStillness, scriptEasing } from '../lib/motion';
import { Face } from './Face';

/**
 * ═══ ONE PRESS SAYS WHAT THEY FELT (founder, 2026-12-29: "user should be able to react
 * to these top of minds"; "so reacting is so easy") ═══
 *
 * WAKA HOLDS OUT FIVE FACES FOR THE THOUGHT IT IS SAYING (founder, 2026-12-30: "every time I
 * tap onto character to look at a different message … the reaction should kind of animate back
 * in and back out"). They come out of WAKA after the words and go back in before the next, so
 * they are seen to belong to that one thought.
 *
 * PRESSED, IT IS THE THOUGHT'S (founder, the same day: "go to the top right of the speech
 * bubble … the reactions shouldn't stay there after the user reacted"). The face goes to the
 * bubble's corner and the others go back into WAKA. Pressed there it is taken back, and the
 * five are held out again. REPLACES, of that morning, the lit face among four quiet ones.
 *
 * WAKA'S OWN FACES (`Face`). The name is what is kept and what is read aloud (`lib/line-reactions`).
 *
 * ITS WORD STANDS UNDER EACH, ALWAYS (founder, 2026-12-30: "이뫁콘만 있으니깐 뭐가 뭔지 모르렜음"). It went
 * after presses on two different days, and a face alone does not say what pressing it does.
 */
export const FELT: Record<LineReactionKind, { word: MessageKey; says: MessageKey }> = {
  moved: { word: 'feelMoved', says: 'feelMovedSays' },
  me: { word: 'feelMe', says: 'feelMeSays' },
  try: { word: 'feelTry', says: 'feelTrySays' },
  think: { word: 'feelThink', says: 'feelThinkSays' },
  no: { word: 'feelNo', says: 'feelNoSays' },
};

/** The faces' way back into WAKA (`waka-feel-in`), in ms. */
const IN_MS = 260;

interface Feel { felt?: LineReactionKind | null; onFeel: (kind: LineReactionKind | null) => void; locale: SupportedLocale;
  /** A press would not arrive. */ unheard?: boolean }

/** `of`: the words they are held out for; null while nothing said can be felt. The last ones go back in before these come out. */
export function FeelFive({ of, ...now }: Feel & { of: string | null }) {
  const [shown, setShown] = useState(of), leaving = shown !== of;
  useEffect(() => {
    if (!leaving) return undefined;
    if (shown === null || prefersStillness()) { setShown(of); return undefined; }
    const timer = window.setTimeout(() => setShown(of), IN_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, of, shown]);
  /* What is going keeps the look it had: the next thought's answer is not its own. */
  const stood = useRef(now);
  if (!leaving) stood.current = now;
  return shown === null ? null : <Five key={shown} {...(leaving ? stood.current : now)} leaving={leaving} />;
}

function Five({ felt = null, onFeel, locale, unheard, leaving }: Feel & { leaving: boolean }) {
  const [group, setGroup] = useState<HTMLElement | null>(null), from = useRef<DOMRect | null>(null), back = useRef<LineReactionKind | null>(null);
  /* One that was felt before today's visit has none to put away. */
  const [away, setAway] = useState(felt !== null);
  useEffect(() => {
    if (felt === null) { setAway(false); return undefined; }
    const timer = window.setTimeout(() => setAway(true), IN_MS);
    return () => window.clearTimeout(timer);
  }, [felt]);
  /* Taken back at the corner, the keyboard's place is the face they took back. */
  useEffect(() => { if (felt || away || !back.current) return; group?.querySelector<HTMLElement>(`[data-feel="${back.current}"]`)?.focus({ preventScroll: true }); back.current = null; }, [felt, away, group]);
  return <span ref={setGroup} className="waka-feel" role="group" aria-label={t(locale, 'feelGroup')} data-felt={felt ?? undefined} data-in={felt || leaving ? '' : undefined}>
    {felt && away ? null : LINE_REACTIONS.map(kind => { const word = t(locale, FELT[kind].word);
      return <button key={kind} type="button" className="waka-feel-one" data-feel={kind} data-pressed={felt === kind ? '' : undefined} aria-label={word} title={word} disabled={unheard || leaving || felt !== null}
        onClick={event => { from.current = event.currentTarget.querySelector('.waka-face')!.getBoundingClientRect(); onFeel(kind); }}>
        <Face of={kind} play={0} /><small aria-hidden="true">{word}</small>
      </button>; })}
    {felt && !leaving && group ? <FeltMark key={felt} kind={felt} locale={locale} from={from} beside={group} unheard={unheard} onTakeBack={() => { back.current = felt; onFeel(null); }} /> : null}
  </span>;
}

/** What they felt, on the corner of the bubble that says it. It is drawn into whichever bubble stands
    over WAKA, so no kind of bubble has to know of it. `from`: where they pressed it, once. */
function FeltMark({ kind, locale, from, beside, unheard, onTakeBack }: { kind: LineReactionKind; locale: SupportedLocale; from: { current: DOMRect | null }; beside: HTMLElement; unheard?: boolean; onTakeBack: () => void }) {
  const at = useRef<HTMLButtonElement>(null), [place, setPlace] = useState<Element | null>(null), [flew] = useState(() => from.current !== null);
  /* Every time: a bubble is drawn anew when its words change. */
  useLayoutEffect(() => {
    let over = beside.closest('.waka-under')?.previousElementSibling ?? null, body: Element | null = null;
    for (; over && !body; over = over.previousElementSibling) body = over.querySelector('.jar-char-bubble-body');
    if (body !== place) setPlace(body);
  });
  useLayoutEffect(() => {
    const node = at.current, was = from.current;
    if (!node || !was) return;
    from.current = null;
    node.focus({ preventScroll: true });
    const face = node.querySelector('.waka-face')!;
    if (prefersStillness() || typeof node.animate !== 'function') return;
    /* It goes to the side first and then up, round the words and never over them. */
    const is = face.getBoundingClientRect(), x = was.x + was.width / 2 - is.x - is.width / 2, y = was.y + was.height / 2 - is.y - is.height / 2, scale = was.width / is.width;
    node.animate([{ translate: `${x}px 0` }, { translate: '0 0' }], { duration: 600, easing: scriptEasing('float') });
    face.animate([{ translate: `0 ${y}px`, scale }, { translate: '0 0', scale: 1 }], { duration: 600, easing: scriptEasing('settle') });
  }, [place, from]);
  const word = t(locale, FELT[kind].word), says = formatMessage(locale, unheard ? 'feelYours' : 'feelTakeBack', { word });
  return place ? createPortal(<button ref={at} type="button" className="waka-felt" data-felt={kind} data-flew={flew ? '' : undefined} disabled={unheard} aria-label={says} title={unheard ? word : t(locale, 'feelRemove')} onClick={onTakeBack}>
    <Face of={kind} play={flew ? 1 : 0} />
  </button>, place) as unknown as JSX.Element : null;
}

/** WAKA's answer to a press: it is read and goes by itself (founder, 2026-12-30: "it should disappear
    after a while"). One that did not arrive stays until they press again. */
const SAYS_MS = 4200;
export function FeltSays({ text, stays, locale }: { text: string | null; stays?: boolean; locale: SupportedLocale }) {
  const [gone, setGone] = useState<string | null>(null);
  useEffect(() => {
    setGone(null);
    if (!text || stays) return undefined;
    const timer = window.setTimeout(() => setGone(text), SAYS_MS);
    return () => window.clearTimeout(timer);
  }, [text, stays]);
  return <p className="waka-feel-says" role="status" lang={locale} data-gone={text && gone === text ? '' : undefined}>{text ? <span key={text}>{text}</span> : null}</p>;
}
