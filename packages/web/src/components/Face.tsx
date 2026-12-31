/**
 * ═══ WAKA, AS IT ANSWERS WHAT THEY FELT (founder, 2026-12-31: "make prettier, and also depending
 * on the reaction user selects, the character should react similarily") ═══
 *
 * Seven little WAKAs: its own body, its light from the upper left and its two hands, each a still of
 * the move WAKA makes when that one is pressed (`character/answers.ts`). Where the pose alone is not
 * told apart at this size it has one small light beside it, and so has WAKA. All stand on one line
 * and weigh the same. The words are always under them.
 *
 * REPLACED: a blob, a cloud, an X, a flame and a moon with eyes, flat, of which none was WAKA.
 */
import type { Shape } from '../lib/line-answers';

/** The body's own outline (`bodyPath` at the owner's shape), about its middle, one across. */
const BODY = 'M-.43 .105C-.43-.464 .378-.494 .43 .06C.447 .269 .258 .404 .017 .404C-.275 .404-.447 .284-.43 .105Z';
/* Every face brings the same light and the first on the page is used: were that one ever `display: none`, all the bodies went. */
const LIT = 'url(#waka-face-light) #ece4d5', LIGHT = '#fbf4e6', INK = '#2b2822';
type Eyes = 'open' | 'wide' | 'glad' | 'shut';
/** Where it stands and how it is bent, its eyes with it. `e`: where they look. */
const waka = (eyes: Eyes, [x, y, turn = 0, lean = 0, wide = 1, tall = 1]: number[], [ex, ey, gap = 5.6]: number[]) =>
  <g transform={`translate(${x} ${y! + 13.3 * (1 - tall)}) rotate(${turn}) skewX(${-lean})`}><path d={BODY} transform={`scale(${33 * wide} ${33 * tall})`} fill={LIT}/>
    {[ex! - gap, ex! + gap].map(at => eyes === 'open' || eyes === 'wide' ? <ellipse key={at} cx={at} cy={ey} rx={eyes === 'wide' ? 3.2 : 2.25} ry={eyes === 'wide' ? 3.3 : 2.65} fill={INK}/>
      : <path key={at} d={eyes === 'glad' ? `M${at - 2.6} ${ey! + 1.2}q2.6-3.8 5.2 0` : `M${at - 2.6} ${ey! - 0.6}q2.6 3.2 5.2 0`} stroke={INK} strokeWidth="1.8"/>)}</g>;
/** A hand, and in front of the body the soft edge that keeps it from being lost there. */
const hand = (x: number, y: number, front = false) => <>{front ? <circle cx={x} cy={y + 0.6} r="4.5" fill={INK} opacity=".2"/> : null}<circle cx={x} cy={y} r={front ? 4.1 : 3.8} fill={LIT}/></>;
const light = (d: string) => <path d={d} stroke={LIGHT} strokeWidth="2.1"/>;

const SHAPES: Record<Shape, JSX.Element> = {
  /* It raises a hand, and beams. */
  me: <>{hand(4.6, 29.6)}{/* one soft arm that swells to its hand, and no ball on a stick */}<path d="M29.8 23.4L38 11.8A3.9 3.9 0 0 0 31.4 7.6L25.6 19.6Z" fill="#e6decf"/>{waka('glad', [18.8, 22, -5], [0, -2])}</>,
  /* It holds it to itself. */
  moved: <>{waka('glad', [20, 22, 0, 0, 1.03, 0.98], [0, -4.4])}<path d="M20 34.4C15.4 31.3 13 28.9 13 25.8A3.7 3.7 0 0 1 20 24A3.7 3.7 0 0 1 27 25.8C27 28.9 24.6 31.3 20 34.4Z" fill={LIGHT} stroke={INK} strokeWidth=".8" strokeOpacity=".2"/>{hand(11.8, 29.8, true)}{hand(28.2, 29.8, true)}</>,
  /* Up in the air, with its eyes wide. */
  oh: <>{hand(3.6, 24)}{hand(36.4, 24)}{waka('wide', [20, 20.8, 0, 0, 0.94, 1.04], [0, -3])}{light('M20 2.8V-.8M9.6 5.8L7.4 2.8M30.4 5.8L32.6 2.8')}</>,
  /* Leaning in, off already. */
  try: <>{hand(8.6, 27)}{waka('open', [22.4, 21.6, 6, 13, 1.04, 1.03], [2.6, -2.8, 5.6])}{hand(38, 29.6, true)}{light('M2 11.6H8.4M-1.2 18.4H5M-2 33H3.4')}</>,
  /* A hand to its chin, looking up at what it thinks. */
  think: <>{hand(4, 31.2)}{waka('open', [19, 22, -8, 0, 1.06], [3, -5.4])}{hand(24.4, 30, true)}<circle cx="33.6" cy="7.6" r="2" fill={LIGHT}/><circle cx="37.4" cy="1.4" r="3" fill={LIGHT}/></>,
  /* Down, and asleep under a moon. */
  later: <>{hand(3, 31.6)}{hand(37, 31.6)}{waka('shut', [20, 22, 0, 0, 1.12, 0.86], [0, 0])}<path d="M33.6-2.4A6.4 6.4 0 1 0 38 6.4A5.5 5.5 0 0 1 33.6-2.4Z" fill={LIGHT}/></>,
  /* It shakes its head, its eyes shut and a hand held out: no, and no harm done. */
  no: <>{hand(3.8, 30)}{waka('shut', [18.8, 22], [-2, -2.6])}{hand(32, 27.4, true)}{light('M1.6 11.6Q-1 16.8 .6 22M36.4 10.8Q39.4 15 38.8 20')}</>,
};

/** `label`: said aloud when nothing beside it says what it is. */
export const Face = ({ of, label }: { of: Shape; label?: string }) =>
  <svg className="waka-face" data-face={of} viewBox="0 0 40 40" focusable="false"
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <linearGradient id="waka-face-light" x1=".12" y1="0" x2=".8" y2="1"><stop stopColor="#fffaf0"/><stop offset=".5" stopColor="#ece4d5"/><stop offset="1" stopColor="#b8b0a1"/></linearGradient>{SHAPES[of]}</svg>;
