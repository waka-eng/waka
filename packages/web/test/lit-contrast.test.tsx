// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The components are the real ones and the
 * stylesheets are read as shipped, in the order they are imported. jsdom knows neither `@layer` nor
 * `color-mix`, so the cascade is worked out here: layer, then specificity, then order.
 *
 * A LIT WORD CAN BE READ WHEREVER IT STANDS (an audit of a student's first week,
 * 2026-12-28). `.waka-lit` wore the ink for WAKA's pale bubble, and the save card under an
 * opened save is dark: the one word that joins two saves was a gap in the sentence.
 * Two grounds, so two inks, and this measures every place a lit word is drawn. */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ReactNode } from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SaveWords } from '../src/components/GroundSaves';
import { LinePage } from '../src/components/LinePage';
import { LinkedSave } from '../src/components/LinkedSave';
import { OnboardingIntro } from '../src/components/onboarding/OnboardingIntro';

const src = (path: string) => readFileSync(resolve(__dirname, '../src', path), 'utf8');
type Rule = { selector: string; body: Record<string, string>; layer: number; order: number };
const LAYERS = ['base', 'product', 'chrome', 'register'];
const RULES: Rule[] = [];
function read(css: string, layer: number) {
  for (let at = 0; ;) {
    const open = css.indexOf('{', at); if (open < 0) return;
    let end = open + 1, depth = 1; for (; depth && end < css.length; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
    const head = css.slice(at, open).split(';').at(-1)!.trim(), inner = css.slice(open + 1, end - 1); at = end;
    if (head.startsWith('@layer')) read(inner, LAYERS.indexOf(head.slice(6).trim()));
    if (head.startsWith('@')) continue; // a width or a preference: none of them sets a lit word's ink (held below)
    const body: Rule['body'] = {};
    for (const line of inner.split(';')) { const colon = line.indexOf(':'); if (colon > 0) body[line.slice(0, colon).trim()] = line.slice(colon + 1).trim(); }
    let depthOf = 0, from = 0; const each: string[] = [];
    for (let i = 0; i <= head.length; i++) { if (head[i] === '(') depthOf++; if (head[i] === ')') depthOf--; if (i === head.length || head[i] === ',' && !depthOf) { each.push(head.slice(from, i).trim()); from = i + 1; } }
    for (const selector of each) RULES.push({ selector, body, layer: layer < 0 ? 9 : layer, order: RULES.length });
  }
}
const sheets = ['main.tsx', 'pages/Home.tsx'].flatMap(file => [...src(file).matchAll(/import ["']\.{1,2}\/(styles\/[\w-]+\.css)["']/g)]).map(match => src(match[1]!).replace(/\/\*[\s\S]*?\*\//g, ''));
sheets.forEach(sheet => read(sheet, -1));
const weight = (selector: string) => { const plain = selector.replace(/:where\([^)]*\)/g, '').replace(/::[\w-]+/g, ''); const own = (re: RegExp) => (plain.match(re) ?? []).length;
  return own(/#[\w-]+/g) * 1e4 + (own(/\.[\w-]+/g) + own(/\[/g) + own(/:(?!is|not|has|where)[\w-]+/g)) * 100 + own(/(?:^|[\s>+~(])[a-z][\w-]*/g); };
const matches = (node: Element, selector: string) => { if (/::|:hover|:focus|:active/.test(selector)) return false; try { return node.matches(selector); } catch { return false; } };
const won = (node: Element, property: string) => RULES.filter(rule => rule.body[property] && matches(node, rule.selector))
  .sort((a, b) => a.layer - b.layer || weight(a.selector) - weight(b.selector) || a.order - b.order).at(-1)?.body[property]?.replace(/\s*!important/, '');
type Ink = [number, number, number, number];
function named(node: Element | null, name: string): string {
  for (let at = node; at; at = at.parentElement) { const said = won(at, name); if (said) return said; }
  throw new Error(`${name} is set nowhere`);
}
function split(inside: string) { const out: string[] = []; let depth = 0, last = 0; for (let i = 0; i <= inside.length; i++) { if (inside[i] === '(') depth++; if (inside[i] === ')') depth--; if (i === inside.length || inside[i] === ',' && !depth) { out.push(inside.slice(last, i).trim()); last = i + 1; } } return out; }
function ink(value: string, node: Element): Ink {
  if (value === 'inherit' || value === 'currentColor') return colorOf(value === 'inherit' ? node.parentElement! : node);
  if (value === 'transparent') return [0, 0, 0, 0]; if (value === 'white') return [255, 255, 255, 1]; if (value === 'black') return [0, 0, 0, 1];
  const hex = /^#([0-9a-f]{6})$/i.exec(value); if (hex) { const n = parseInt(hex[1]!, 16); return [n >> 16, n >> 8 & 255, n & 255, 1]; }
  const said = /^var\((--[\w-]+)\)$/.exec(value); if (said) return ink(named(node, said[1]!), node);
  const mix = /^color-mix\(in srgb,([\s\S]*)\)$/.exec(value);
  if (mix) { const [first, second] = split(mix[1]!), share = /^(.*?)\s+([\d.]+)%$/.exec(first!)!, part = Number(share[2]) / 100;
    const a = ink(share[1]!, node), b = ink(second!, node), alpha = a[3] * part + b[3] * (1 - part);
    return [...[0, 1, 2].map(i => alpha ? (a[i]! * a[3] * part + b[i]! * b[3] * (1 - part)) / alpha : 0), alpha] as unknown as Ink; }
  throw new Error(`unread colour: ${value}`);
}
function colorOf(node: Element): Ink {
  const said = won(node, 'color'); if (said) return ink(said, node);
  if (node.tagName === 'MARK') return [0, 0, 0, 1]; // the browser's own
  return node.parentElement ? colorOf(node.parentElement) : [0, 0, 0, 1];
}
const over = (top: Ink, under: Ink): Ink => [0, 1, 2].map(i => top[i]! * top[3] + under[i]! * (1 - top[3])).concat(1) as unknown as Ink;
const light = (c: Ink) => { const v = (n: number) => { const s = n / 255; return s <= .03928 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; }; return .2126 * v(c[0]) + .7152 * v(c[1]) + .0722 * v(c[2]); };
const ratio = (a: Ink, b: Ink) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi! + .05) / (lo! + .05); };
const against = (words: Element, ground: Ink) => ratio(over(colorOf(words), ground), ground);

let root: Root, host: HTMLElement;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const draw = async (page: ReactNode) => { await act(async () => root.render(page)); const lit = [...host.querySelectorAll('.waka-lit')]; expect(lit.length, 'nothing is lit here').toBeGreaterThan(0); return lit; };

const WORDS = 'the quiet after practice', LIT = [{ start: 4, end: 9, text: 'quiet' }], none = () => {};
const save = { id: 'b', words: WORDS, photoId: null, savedAt: '2026-12-27T09:00:00Z', lit: LIT } as never;
/* Every place that draws one, its ground, and what the words beside it wear. */
const HOMES: Array<[string, 'dark' | 'card' | 'pale', ReactNode]> = [
  ['an earlier save under an opened one', 'card', <div className="jar waka-over waka-over--note"><section className="waka-became"><LinkedSave save={save} locale="en-US" onOpen={none} /></section></div>],
  ['an earlier save, not a press', 'card', <div className="jar waka-over waka-over--note"><section className="waka-became"><LinkedSave save={save} locale="en-US" still /></section></div>],
  ['the page of a line', 'dark', <div className="jar"><LinePage content={{ id: 'l', line: 'You keep the quiet.', saves: [{ id: 'a', words: WORDS, lit: LIT, savedAt: '2026-12-27T09:00:00Z' }] }} locale="en-US" onOpen={none} onBack={none} /></div>],
  ['the hello', 'dark', <OnboardingIntro locale="en-US" onDone={none} />],
  ["WAKA's bubble", 'pale', <div className="jar"><div className="jar-char-bubble"><div className="jar-char-bubble-body"><SaveWords text={WORDS} lit={LIT} /></div></div></div>],
];

describe('a lit word is read on every ground it stands on', () => {
  it.each(HOMES)('%s', async (_name, ground, page) => {
    for (const lit of await draw(page)) {
      const deep = ink('var(--moon-ground)', lit), row = lit.closest('.waka-linked-save');
      const under = ground === 'card' ? over(ink('var(--save-card-fill)', row!), deep) : ground === 'pale' ? ink('var(--bubble-fill)', lit) : deep;
      const word = against(lit, under), beside = against(lit.parentElement!, under);
      expect(word, 'the lit word cannot be read').toBeGreaterThanOrEqual(7);
      expect(beside, 'the words beside it cannot be read').toBeGreaterThanOrEqual(4.5);
      expect(word, 'it is not the brightest of its sentence').toBeGreaterThan(beside);
    }
  });
  it('a row that shares nothing is never the bright one (2026-12-30)', async () => {
    const rows = (one: ReactNode, other: ReactNode) => <div className="jar waka-over waka-over--note"><section className="waka-became">{one}{other}</section></div>;
    await draw(rows(<LinkedSave save={save} locale="en-US" onOpen={none} />, <LinkedSave save={{ id: 'c', words: 'a bus that never came', photoId: null, savedAt: '2026-12-27T09:00:00Z' } as never} locale="en-US" onOpen={none} />));
    const [lit, bare] = [...host.querySelectorAll('.waka-list-lead')], deep = ink('var(--moon-ground)', bare!);
    expect(bare!.querySelector('.waka-lit')).toBeNull();
    expect(colorOf(bare!), 'it stood brighter than the words that share one').toEqual(colorOf(lit!));
    expect(against(bare!, deep)).toBeLessThan(against(lit!.querySelector('.waka-lit')!, deep));
    expect(against(bare!, deep)).toBeGreaterThanOrEqual(4.5);
    for (const line of [LIT, undefined]) { await act(async () => root.render(<div className="jar"><div className="jar-char-bubble"><SaveWords text={WORDS} lit={line} /></div></div>)); const words = host.querySelector('.jar-char-bubble-close-to-words')!; expect(won(words, 'color')).toContain('72%'); }
  });
  it('knows every place that draws one, and no width gives it another ink', () => {
    const files = (at: string): string[] => readdirSync(resolve(__dirname, '../src', at), { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? files(`${at}/${entry.name}`) : entry.name.endsWith('.tsx') ? [`${at}/${entry.name}`] : []);
    expect(files('.').filter(file => src(file).includes('waka-lit')).sort(), 'a new home for a lit word: measure it above').toEqual(['./components/GroundSaves.tsx', './components/LinkedSave.tsx']);
    expect(files('.').filter(file => /<SaveWords [^>]*(?:lit=|\{\.\.\.one\})/.test(src(file))).sort()).toEqual(['./components/LinePage.tsx', './components/onboarding/OnboardingIntro.tsx']);
    for (const sheet of sheets) for (const [, body] of sheet.matchAll(/^@media(?! \(forced-colors)[^{]*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/gm)) for (const [, set] of body!.matchAll(/\.waka-lit[^{]*\{([^}]*)\}/g)) expect(set).not.toMatch(/(?:^|;|\s)color:/);
  });
});
