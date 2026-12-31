/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source.
 *
 * A MARK OF OUR OWN SAYS ITS WORD (founder, 2026-12-30: "이모콘만 있으니깐 뭐가 뭔지 모르겠음").
 * Every press in the product that is a drawn mark and no word is one of a short list that
 * everybody reads. Anything else says its word, or goes.
 *
 * BUT FOR THREE, WHICH THE FOUNDER ASKED FOR (2026-12-31: "I want very left and very right buttons to have
 * icons intead. maybe lightbulb for left and chat icon for right"): the bulb and the chat at the ends of
 * home's bar, there and nowhere else; and the star beside WAKA on home ("remove text under the star", the same
 * day). Each keeps its word as its name and under a pointer.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

const src = join(__dirname, '../src');
/** Read by everybody without help: a photo, a camera, a microphone, play and pause, ＋. */
const EVERYBODY_READS = new Set(['photo', 'camera', 'record', 'play', 'pause', 'plus']);
/** The one exception, by place and by mark. No other is added here without their word for it. */
const ASKED_FOR = ['components/HomeBar.tsx saves', 'components/HomeBar.tsx chat', 'pages/Home.tsx star'];
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(one => one.isDirectory() ? files(join(dir, one.name)) : one.name.endsWith('.tsx') ? [join(dir, one.name)] : []);

/** The marks drawn alone in a press: [where, which]. */
function alone(path: string, text: string): Array<[string, string]> {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), found: Array<[string, string]> = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) && ['button', 'a', 'Link', 'label'].includes(node.openingElement.tagName.getText())) {
      const inside = node.children.map(child => child.getText()).join('').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
      const words = inside.replace(/<(?:HomeActionIcon|PrinciplesAsterisk)[^>]*\/>/g, '').replace(/<(?=[/A-Za-z])[^>]+>/g, '')
        .replace(/\{[^{}]*\?\s*:\s*(?:null)?\}/g, '').trim(); // a light that comes and goes, or the same one lit, is not a word
      if (!words && inside.includes('<PrinciplesAsterisk')) found.push([`${path.slice(src.length + 1)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, 'star']);
      if (!words) for (const [, kind, either] of inside.matchAll(/<HomeActionIcon[^>]*?kind=(?:"([a-z]+)"|\{([^}]*)\})/g))
        for (const one of kind ? [kind] : [...either!.matchAll(/'([a-z]+)'/g)].map(match => match[1]!)) found.push([`${path.slice(src.length + 1)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`, one]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

it('draws nothing alone in a press but what everybody reads', () => {
  const marks = files(src).flatMap(path => alone(path, readFileSync(path, 'utf8')));
  expect(marks.length, 'the reading of the source found no mark at all').toBeGreaterThan(5);
  const ours = marks.filter(([, kind]) => !EVERYBODY_READS.has(kind)).map(([where, kind]) => `${where.replace(/:\d+$/, '')} ${kind}`);
  expect(ours, 'a mark without its word, or one of the three drawn twice').toEqual(ASKED_FOR);
});

it('gives the three that were asked for their word as a name, and to a pointer and the keyboard', () => {
  const bar = readFileSync(join(src, 'components/HomeBar.tsx'), 'utf8');
  for (const word of ['worldBarSaves', 'worldBarChat']) for (const how of ['aria-label', 'data-says']) expect(bar).toContain(`${how}={say('${word}')}`);
  expect(readFileSync(join(src, 'styles/claims.css'), 'utf8')).toMatch(/\.waka-home-bar-round:is\(:hover, :focus-visible\) > \.waka-home-bar-says::before \{ opacity: 1; \}/);
  const home = readFileSync(join(src, 'pages/Home.tsx'), 'utf8'), star = home.slice(home.indexOf('className="waka-principles-spark"'));
  for (const how of ['aria-label', 'data-says']) expect(star.slice(0, star.indexOf('</button>'))).toContain(`${how}={say('worldPrinciplesShortcut')}`);
  expect(readFileSync(join(src, 'styles/claims.css'), 'utf8')).toMatch(/\.waka-principles-spark:is\(:hover, :focus-visible\) > \.waka-principles-says::before \{ opacity: 1; \}/);
});

it('finds one that has no word, and lets one that has it be', () => {
  expect(alone(`${src}/a.tsx`, `const A = <button aria-label="x"><HomeActionIcon kind="more" /></button>;`)).toEqual([['a.tsx:1', 'more']]);
  expect(alone(`${src}/a.tsx`, `const A = <button><HomeActionIcon kind="more" /><span>{say('more')}</span></button>;`)).toEqual([]);
});
