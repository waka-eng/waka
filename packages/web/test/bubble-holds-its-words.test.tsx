// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 *
 * No module is replaced. The boxes `underWaka` adds up are given sizes by hand, since jsdom lays nothing out.
 *
 * What it holds: every sentence in a bubble on home has a box of its own that scrolls. An early guess at 320 wide with
 * the text at 200% ran over WAKA, the faces and the dots (2026-12-30), because the rule that keeps words in the bubble
 * named only sentences that were the bubble's own children, and the guess was one box further in.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BroughtBack } from '../src/components/BroughtBack';
import { FilmOffer } from '../src/components/FilmOffer';
import { ImportAsk } from '../src/components/ImportAsk';
import { IntroductionBubble } from '../src/components/IntroductionVisit';
import { LastNightLine } from '../src/components/LastNightLine';
import { NoticesOffer } from '../src/components/NoticesOffer';
import { PrincipleQuestion } from '../src/components/PrincipleQuestion';
import { ReadingBubbleText } from '../src/components/ReadingBubbleText';
import { WhatStayed } from '../src/components/WhatStayed';
import type { Brought } from '../src/lib/brought-back';
import { CREATURE_PRESENT } from '../src/character/sizes';
import { spaceForWords, underWaka } from '../src/lib/space-for-words';

const src = resolve(__dirname, '../src');
const sheet = (name: string) => readFileSync(resolve(src, 'styles', name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
/** The selectors that let a sentence shrink and scroll wherever home is, and not only in some window: outside every @media. */
const scrolls = (() => {
  const css = sheet('claims.css'), out: string[] = [];
  let depth = 0, at = 0, media = 0;
  for (let i = 0; i < css.length; i += 1) {
    if (css[i] === '{') { const head = css.slice(at, i).trim(); depth += 1; at = i + 1;
      if (/^@(media|supports|container|keyframes)/.test(head)) media = media || depth;
      else if (!head.startsWith('@') && !media) { const body = css.slice(i + 1, css.indexOf('}', i)); if (/overflow-y:\s*auto/.test(body) && /min-height:/.test(body) && head.includes('jar-char-bubble')) out.push(head); } }
    else if (css[i] === '}') { if (media === depth) media = 0; depth -= 1; at = i + 1; }
    else if (css[i] === ';') at = i + 1;
  }
  return out;
})();
const held = (sentence: Element) => { for (let box: Element | null = sentence; box && !box.matches('.jar-char-bubble-body'); box = box.parentElement) if (scrolls.some(rule => box!.matches(rule))) return true; return false; };

let host: HTMLElement, root: Root;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.body.appendChild(document.createElement('div')); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const draw = (what: ReactNode) => act(async () => root.render(<div className="jar-mouth">{what}</div>));
const inBubble = (what: ReactNode) => <div className="jar-char-bubble"><span className="jar-char-bubble-body">{what}</span></div>;
const none = () => undefined;
const item = { id: 'a', words: 'I want to sit on the bench in the snow', savedAt: '2026-12-01T09:00:00.000Z', answer: null };
const back = (kind: Brought['back']['kind'], lost = false): Brought => ({ back: { kind, groupId: null, items: [item] }, item, last: null, lost, press: none, takeBack: none, read: none, close: none });
const LINE = 'You may be more curious about showing than making.';

describe('words stay in the bubble and can be read to the end', () => {
  it('has a rule to hold them that no window turns off', () => expect(scrolls.length).toBeGreaterThan(0));

  it.each<[string, ReactNode]>([
    ['a guess, a line behind it, a principle', inBubble(<ReadingBubbleText of="An early guess" text={LINE} locale="en-US" />)],
    ['a line and what it was', inBubble(<ReadingBubbleText text={LINE} old="What it was." locale="en-US" />)],
    ['bringing things in', inBubble(<ImportAsk locale="en-US" onPhotos={none} onWords={none} onNotNow={none} />)],
    ['the film', inBubble(<FilmOffer locale="en-US" onPick={none} onLater={none} />)],
    ['notices', inBubble(<NoticesOffer locale="en-US" />)],
    ['last night', inBubble(<LastNightLine body={LINE} locale="en-US" onOpen={none} />)],
    /* Missed until 2026-12-30: what was looked at stood it inside a `.jar-pick`, which has a rule of its own. Home does not. */
    ['"Is this you?" of a principle', inBubble(<PrincipleQuestion row={{ id: 'p', statement: 'I hang the net before anybody has to jump' } as Parameters<typeof PrincipleQuestion>[0]['row']} locale="en-US" onAnswered={none} />)],
    ['what stayed a month after', <WhatStayed brought={back('stayed')} locale="en-US" onNew={none} />],
    ['one of theirs brought back, and a press that did not arrive', <BroughtBack brought={back('quiet', true)} locale="en-US" onOver={none} />],
    ['meeting someone', <IntroductionBubble locale="en-US" intro={{ stage: 'ask-consent', busy: false, turnOn: none, declineAsk: none } as unknown as Parameters<typeof IntroductionBubble>[0]['intro']} />],
  ])('%s', async (_name, what) => {
    await draw(what);
    const said = [...host.querySelectorAll('.jar-char-bubble-body :is(.jar-char-bubble-reading, .waka-reading-old, .waka-intro-fine)')];
    expect(said.length).toBeGreaterThan(0);
    for (const sentence of said) expect(held(sentence), `"${sentence.textContent}" would run out of the bubble`).toBe(true);
  });

  it('and so does every box home itself puts a sentence in', () => {
    const drawn = ['pages/Home.tsx', ...readdirSync(resolve(src, 'components')).filter(file => /^(PairToFind|SaidBack|SecretAsk|FirstAsk|HomeScreenOffer)\.tsx$/.test(file)).map(file => `components/${file}`)]
      .flatMap(file => [...readFileSync(resolve(src, file), 'utf8').replace(/\{?\/\*[\s\S]*?\*\/\}?/g, '').matchAll(/<(\w+)[^<>]*?className="([^"]*)"[^<>]*>\s*(?:<span className="jar-char-bubble-of"[^>]*>[\s\S]{0,80}?<\/span>\s*)?<span className="jar-char-bubble-reading/g)].map(found => found[2]!.split(' ')[0]!));
    /* A box between the bubble and its words that is not one of these has nothing to hold them: name it in the rule. */
    expect([...new Set(drawn)].filter(box => !['jar-char-bubble-body', 'jar-char-bubble-all', 'waka-broadcast-bubble-btn'].includes(box))).toEqual([]);
    const body = document.createElement('div');
    body.innerHTML = '<div class="jar-char-bubble"><span class="jar-char-bubble-body"><button class="waka-broadcast-bubble-btn"><span class="jar-char-bubble-reading">words</span></button></span></div>';
    expect(held(body.querySelector('.jar-char-bubble-reading')!)).toBe(true);
  });
});

it('asks for room for all of a sentence one box further in, and for what a bubble keeps under itself', () => {
  const slot = document.createElement('div'); slot.innerHTML = '<span class="jar-char-bubble-body"><span class="waka-ask waka-ask--bubble"><span class="jar-char-bubble-reading">words</span></span></span>';
  const sized = (of: Element, sizes: Record<string, number>) => Object.defineProperties(of, Object.fromEntries(Object.entries(sizes).map(([name, value]) => [name, { value }])));
  sized(slot.firstElementChild!, { offsetHeight: 100 }); sized(slot.querySelector('.jar-char-bubble-reading')!, { scrollHeight: 150, clientHeight: 50 });
  expect(spaceForWords(slot)).toBe(208);
});

describe('what is under WAKA can each be pressed', () => {
  /* MEASURED at 844x390 and 667x375 with the text at 200%: the bar begins 110px under WAKA's middle, and a face with its word is 67 tall. */
  it('ends the faces over the bar on a phone on its side with larger text', () => {
    const y = Number(sheet('under-waka.css').match(/\[data-larger\] \.waka-feel-one\[data-at\] \{ --y: (\d+)px/)![1]);
    expect(y - 22 + 67 + 8).toBeLessThanOrEqual(110);
  });
  it('counts the lowest thing there, whatever it is and however many rows it takes', () => {
    const box = (name: string, top: number, tall: number) => { const one = document.createElement('span'); one.className = name; Object.defineProperties(one, { offsetTop: { value: top }, offsetHeight: { value: tall } }); return one; };
    const under = document.createElement('div'), acts = document.createElement('div'); acts.className = 'waka-under-acts'; under.append(acts);
    expect(underWaka(under)).toBe(0);
    under.append(box('waka-feel-one', 106, 61)); expect(underWaka(under)).toBe(167);
    acts.append(box('jar-char-bubble-acts', 168, 60)); expect(underWaka(under)).toBe(228);
  });
  /* At 1000x575 the middle of every dot was a face's (2026-12-30): a press to turn the line gave a feeling. By rule, since
     a page here has no sizes: where a dot's middle is, over where any face's press area begins, in every window. */
  it.each([[1728, 993], [1440, 800], [1000, 575], [600, 501], [600, 610], [390, 844], [390, 664], [375, 600], [320, 568]])('a press on the middle of a dot is the dot’s, at %i by %i', (width, height) => {
    const css = sheet('under-waka.css'), claims = sheet('claims.css'), system = sheet('system.css'), px = (of: string, rule: RegExp) => { const found = of.match(rule); expect(found, String(rule)).toBeTruthy(); return Number(found![1]); };
    const here = (query: string) => query.split(',').some(one => [...one.matchAll(/\((max|min)-(width|height): (\d+)px\)/g)].every(([, edge, of, at]) => { const is = of === 'width' ? width : height; return edge === 'max' ? is <= Number(at) : is >= Number(at); }));
    /* The last rule that holds in this window, or the one with no window named. */
    const last = (rule: RegExp, otherwise: number) => [...css.matchAll(/^@media ([^{]+) \{ (.*) \}$/gm)].filter(([, query]) => here(query!)).reduce((was, [, , body]) => Number(body!.match(rule)?.[1] ?? was), otherwise);
    const size = CREATURE_PRESENT;
    const gap = px(system, /--sp-2: (\d+)px/), step = last(/\.jar-char-lines \{ translate: 0 calc\(-1 \* var\(--sp-(\d+)\)\)/, 0), lift = last(/\.waka-under \{ --lift: (\d+)px/, 0);
    expect(claims).toContain('top: calc(var(--jar-char-mid, 50%) + var(--jar-char, 120px) / 2 + var(--sp-2));');
    const middle = size / 2 + gap + px(claims, /\.jar-char-line-go \{[^}]*height: (\d+)px/) / 2 - step;
    /* Where each stands: how low by `--y`, how far to a side by `--x`, 34px to either side of that. Nine dots reach 40px. */
    const rules = [...css.matchAll(/^\.waka-feel-one([^{\n]*) \{([^\n]*)\}$/gm)], of = (at: string, name: string) => Number(rules.filter(([, on]) => !on || on.includes(`[data-at="${at}"]`)).reduce((was, [, , body]) => body!.match(new RegExp(`${name}: (-?[\\d.]+)(?:px)?;`))?.[1] ?? was, 'none'));
    const faces = ['-2', '-1', '0', '1', '2'].map(at => ({ top: of(at, '--y') - 22 - lift, from: Math.abs(of(at, '--x')) * Math.min(54, width * 0.16) - 34 }));
    expect(faces.map(face => face.top).every(Number.isFinite) && faces.some(face => face.from > 0)).toBe(true);
    for (const face of faces.filter(one => one.from < 40)) expect(middle, 'a face takes the press').toBeLessThan(face.top);
  });
  it('stands the way on under the faces and their words, and never over them', () => {
    const css = sheet('under-waka.css'), middle = Number(css.match(/\.waka-feel-one \{ --x: 0; --y: (\d+)px/)![1]);
    const way = Number(css.match(/:not\(\[data-felt\]\)\) > \.waka-under-acts > \.jar-char-bubble-acts \{ top: calc\((\d+)px/)![1]);
    /* From the middle face's top: its pad, the face, the gap and a word, and the pad under it. MEASURED: 67. */
    expect(way).toBeGreaterThanOrEqual(middle - 22 + 67);
  });
});

it('keeps the Principles line out of sight until they go up to it', () => {
  expect(sheet('home.css')).toMatch(/\.jar-values-room\[inert\]:has\(> \.jar-values-empty\) \{ visibility: hidden; \}/);
});
