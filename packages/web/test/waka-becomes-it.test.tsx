/**
 * WHAT THEY PRESS IS WHAT WAKA BECOMES (founder, 2026-12-31: "depending on the reaction user selects, the
 * character should react similarily"). Seven compact symbols and seven corresponding full-character moves.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The moves are pure and time is passed in; the faces are drawn
 * to a string. That home plays one at the press and none when it is taken back is `line-reactions-home.test.tsx`.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NEAR } from '../src/character/answers';
import { NUB_DIM, NUB_LIT, NUB_R_LIT } from '../src/character/raster';
import { BodyPlayer, type BodyPose, type Feeling } from '../src/character/gesture';
import { Face } from '../src/components/Face';
import { bodyAnswers } from '../src/lib/body-answer';
import { ANSWERS } from '../src/lib/line-answers';
import { ANSWERED } from '../src/lib/line-does';
import { onWakaFeels } from '../src/lib/waka-feels';

const SEVEN: Feeling[] = ['me', 'moved', 'oh', 'try', 'think', 'later', 'no'];
const css = readFileSync(resolve(import.meta.dirname, '../src/styles/under-waka.css'), 'utf8');
const played = (kind: Feeling, still = false) => { const body = new BodyPlayer(); if (still) body.hold(true, 0); body.play(kind, 0); return (at: number) => body.pose(at); };
/** The pose it holds, as reduced motion shows it. */
const held = (kind: Feeling): BodyPose => played(kind, true)(10)!;
const all = (kind: Feeling) => { const at = played(kind); return Array.from({ length: 200 }, (_, i) => at(i * 10)).filter((pose): pose is BodyPose => pose !== null); };

it.each(ANSWERED)('every answer to "%s" is played as the face that was pressed', (to) => {
  const told: Feeling[] = [], away = onWakaFeels(feeling => told.push(feeling));
  ANSWERS[to].forEach(one => bodyAnswers(one.kind, to)); away();
  expect(told).toEqual(ANSWERS[to].map(one => one.face));
});

describe.each(SEVEN)('%s', (kind) => {
  it('begins inside a tenth of a second, lasts one to two, and is at rest after', () => {
    const at = played(kind), rest = { ...held('me') };
    expect(rest).toBeTruthy();
    const soon = at(100)!; expect(Math.abs(soon.sx - 1) + Math.abs(soon.sy - 1) + Math.abs(soon.rot) + Math.abs(soon.rx) + Math.abs(soon.lx) + soon.lid).toBeGreaterThan(0.03);
    expect(at(1000)).not.toBeNull(); expect(at(1900)).toBeNull();
  });
  it('stays where it stands: nothing of it walks off, and only a small hop leaves the ground', () => {
    for (const pose of all(kind)) { expect(Math.abs(pose.dx)).toBeLessThan(0.06); expect(pose.lift).toBeGreaterThan(-0.25); expect(pose.lift).toBeLessThan(0.01); }
  });
  it('has a face of its own, WAKA\'s body in it', () => {
    const drawn = SEVEN.map(of => renderToStaticMarkup(<Face of={of} />).replace(/ data-face="[^"]+"/, ''));
    expect(new Set(drawn).size).toBe(SEVEN.length);
    expect(renderToStaticMarkup(<Face of={kind} />)).toContain('M-.43 .105');
  });
});

describe('the pose is the face', () => {
  it('me: one hand is up over its eyes, on an arm, and it beams', () => { const pose = held('me'); expect(pose.ry).toBeLessThan(-0.4); expect(pose.ly).toBe(0); expect(pose.arm).toBe(1); expect(pose.smile).toBe(1); expect(pose.lid).toBe(1); });
  it('moved: it holds a heart with both hands', () => { const pose = held('moved'); expect(pose.heart).toBeGreaterThan(0.9); expect(pose.front).toBe(1); expect(pose.lx).toBeGreaterThan(0.1); expect(pose.rx).toBeLessThan(-0.1); });
  it('oh: wide eyes, off the ground', () => { const pose = held('oh'); expect(pose.wide).toBeGreaterThan(0.5); expect(pose.lift).toBeLessThan(-0.03); expect(pose.lid).toBe(0); expect(pose.rays).toBeGreaterThan(0.9); });
  it('try: it leans the way it is going', () => { const pose = held('try'); expect(pose.skew).toBeGreaterThan(0.1); expect(pose.lookX).toBeGreaterThan(0); expect(pose.dash).toBeGreaterThan(0.9); });
  it('think: tilted, puffed up, looking up, a hand at its chin', () => { const pose = held('think'); expect(pose.rot).toBeLessThan(-0.08); expect(pose.sx).toBeGreaterThan(1.05); expect(pose.lookY).toBeLessThan(-0.6); expect(pose.rx).toBeLessThan(-0.2); expect(pose.dots).toBeGreaterThan(0.9); });
  it('later: down, asleep, under a moon', () => { const pose = held('later'); expect(pose.sy).toBeLessThan(0.9); expect(pose.lid).toBe(1); expect(pose.smile).toBe(-1); expect(pose.moon).toBeGreaterThan(0.9); });
  it('no: it looks to one side and the other with its eyes shut, and neither shrinks nor hides', () => {
    const poses = all('no'), looks = poses.map(pose => pose.lookX); expect(Math.min(...looks)).toBeLessThan(-0.4); expect(Math.max(...looks)).toBeGreaterThan(0.3);
    expect(held('no').lid).toBe(1); for (const pose of poses) { expect(pose.sy).toBeGreaterThan(0.97); expect(pose.lift).toBeCloseTo(0, 5); }
  });
});

it('the tiny friendly mark is one silhouette and two expressive eyes, with accessible labeling', () => {
  const mark = renderToStaticMarkup(<Face of="me" label="That's me" />);
  expect(mark.match(/<path\b/g)).toHaveLength(3);
  expect(mark.match(/data-body=/g)).toHaveLength(1);
  expect(mark).not.toMatch(/<circle|<ellipse|<linearGradient|filter=|fill="url/);
  expect(mark).toContain('viewBox="0 0 40 40"');
  expect(mark).toContain('role="img"');
  expect(mark).toContain('aria-label="That&#x27;s me"');
  expect(css).toMatch(/min-height: var\(--sp-44\)/);
});

it('a hand in front is the hand at its side', () => { expect(NEAR.lit).toEqual(NUB_LIT); expect(NEAR.dim).toEqual(NUB_DIM); expect(NEAR.r).toBeCloseTo(NUB_R_LIT * 1.12, 6); });

it('a face keeps its body where the light of the first face is not drawn', () => {
  for (const kind of SEVEN) expect(renderToStaticMarkup(<Face of={kind} />)).not.toMatch(/fill="url\([^)]*\)"/);
});
it('they stand on one line', () => {
  expect(css, 'one of them stands lower than the others').not.toMatch(/\.waka-feel-one:is\(\[data-at[^{]*\{ --y/);
});
it('what is pressed goes into WAKA and does not only vanish', () => {
  /* `data-pressed` and the button's own animation are the pebble's (`material.css`): it took both, and the pressed face stood still while the other two went in. */
  expect(css).toMatch(/\[data-becomes\] > \.waka-face \{ animation: waka-feel-becomes/);
  expect(css).not.toContain('waka-feel-one[data-pressed]');
  /* Never two faces, and never an empty pill on the corner (seen in the stills at 240, 500 and 900 ms). */
  expect(css).toMatch(/@keyframes waka-feel-becomes \{[^\n]*45% \{ opacity: 0\.9; filter: blur\(9px\); \}/);
  expect(css).toMatch(/\.waka-felt\[data-flew\] > small, \.waka-felt\[data-flew\]::before \{ animation: waka-feel-said/);
  /* Standing still, the pressed face lay over what WAKA said until it was taken away (seen at 390). */
  expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.waka-feel-one[^\n]*\[data-becomes\] \{ visibility: hidden; transition: none; \}/);
});
