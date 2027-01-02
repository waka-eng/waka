/**
 * The reactions use WAKA's signature silhouette rather than miniature
 * character poses. At 18–26 px, hands and detailed shading turn into bumps.
 * A single expression or accent conveys the reaction; the full character
 * still performs its corresponding gesture (`character/answers.ts`).
 */
import type { Shape } from '../lib/line-answers';

/** The body's own outline (`bodyPath` at the owner's shape), about its middle, one across. */
const BODY = 'M-.43 .105C-.43-.464 .378-.494 .43 .06C.447 .269 .258 .404 .017 .404C-.275 .404-.447 .284-.43 .105Z';
const IVORY = '#ece4d5', INK = '#2b2822';
type Eyes = 'open' | 'wide' | 'glad' | 'sleep' | 'no';
type Pose = { eyes: Eyes; x?: number; y?: number; turn?: number; wide?: number; tall?: number; ex?: number; ey?: number; accent?: JSX.Element };

const waka = ({ eyes, x = 20, y = 21, turn = 0, wide = 1, tall = 1, ex = 0, ey = -2, accent }: Pose) =>
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path data-body="" d={BODY} transform={`scale(${32 * wide} ${32 * tall})`} fill={IVORY}/>
    {[-5.5, 5.5].map((offset, i) => {
      const at = ex + offset;
      return eyes === 'open' || eyes === 'wide'
        ? <ellipse key={i} cx={at} cy={ey} rx={eyes === 'wide' ? 2.9 : 2.05} ry={eyes === 'wide' ? 3.25 : 2.5} fill={INK}/>
        : <path key={i} d={eyes === 'glad'
          ? `M${at - 2.7} ${ey + 1.1}q2.7-4.2 5.4 0`
          : eyes === 'sleep'
            ? `M${at - 2.7} ${ey - .5}q2.7 2.8 5.4 0`
            : `M${at - 2.3} ${ey}h4.6`}
          stroke={INK} strokeWidth="2.2"/>;
    })}
    {accent}
  </g>;

const mark = (d: string) => <path d={d} stroke={IVORY} strokeWidth="2.2"/>;

const SHAPES: Record<Shape, JSX.Element> = {
  // I relate: a quiet, friendly smile, no arm.
  me: waka({ eyes: 'glad' }),
  // That one: the heart is a single cutout, never a second silhouette.
  moved: waka({ eyes: 'glad', ey: -4, accent: <path d="M0 8.7C-4.5 5.9-5.3 3.3-3 2.2C-1.8 1.5-.6 2.1 0 3.2C.6 2.1 1.8 1.5 3 2.2C5.3 3.3 4.5 5.9 0 8.7Z" fill={INK}/> }),
  // Oh: wide eyes, a small rising spark.
  oh: <>{waka({ eyes: 'wide', y: 22, tall: 1.02 })}{mark('M20 1.8V5.2')}</>,
  // Try: a slight forward lean and one directional mark.
  try: <>{waka({ eyes: 'open', x: 22, turn: 7, ex: 2.3, ey: -3 })}{mark('M1.8 20H5.6')}</>,
  // Hmm: looking towards a single thought dot.
  think: <>{waka({ eyes: 'open', x: 19, turn: -5, ex: 1.8, ey: -3.8 })}<circle cx="34" cy="7" r="2.4" fill={IVORY}/></>,
  // Later: settled, with a small crescent.
  later: <>{waka({ eyes: 'sleep', tall: .83, y: 23, wide: 1.05, ey: -.8 })}<path d="M32.8 1.8a5.3 5.3 0 1 0 5.3 7.4 4.7 4.7 0 0 1-5.3-7.4Z" fill={IVORY}/></>,
  // Not quite: a neutral closed-eye tilt; the animation carries the head shake.
  no: waka({ eyes: 'no', turn: -5 }),
};

/** `label`: said aloud when nothing beside it says what it is. */
export const Face = ({ of, label }: { of: Shape; label?: string }) =>
  <svg className="waka-face" data-face={of} viewBox="0 0 40 40" focusable="false"
    role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {SHAPES[of]}
  </svg>;
