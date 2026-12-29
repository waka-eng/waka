/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * Nothing is mocked: the real plugin, as `vite.config.ts` gives it to the build,
 * run over real stylesheet text by Vite's own reader.
 *
 * An iPhone keeps `:hover` on what was tapped last, so a button stayed lit
 * after its press (2026-12-29).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { preprocessCSS, resolveConfig } from 'vite';
import { expect, it } from 'vitest';

const root = join(__dirname, '..');
const config = resolveConfig({ root, configFile: join(root, 'vite.config.ts'), logLevel: 'silent' }, 'build');
const built = async (css: string) => (await preprocessCSS(css, join(root, 'src/styles/one.css'), await config)).code.replace(/\s+/g, ' ').trim();

it('answers a hover only for a pointer, and keeps what shares its rule for everybody', async () => {
  expect(await built('.a:hover{color:red}')).toBe('@media (hover: hover){.a:hover{color:red}}');
  expect(await built('.a:hover,.a:focus-visible{color:red}')).toMatch(/^\.a:focus-visible\{color:red\}\s?@media \(hover: hover\)\{\.a:hover\{color:red\}\}$/);
  expect(await built('.a:is(:hover, :focus-visible) .b{color:red}')).toMatch(/^\.a:is\(:focus-visible\) \.b\{color:red\}\s?@media \(hover: hover\)\{\.a:is\(:hover, :focus-visible\) \.b\{color:red\}\}$/);
  expect(await built('.a:is(:focus-visible, :hover){color:red}')).toMatch(/^\.a:is\(:focus-visible\)\{/);
  const asked = '@media (hover: hover) and (pointer: fine){.a:hover{color:red}}';
  expect(await built(asked)).toBe(asked);
});

it('leaves no bare hover in any sheet', async () => {
  for (const file of readdirSync(join(root, 'src/styles')).filter(name => name.endsWith('.css') && !name.startsWith('font'))) {
    const css = (await built(readFileSync(join(root, 'src/styles', file), 'utf8').replace(/@import[^;]+;/g, ''))).replace(/\/\*.*?\*\//g, '');
    const open: string[] = [], bare: string[] = [];
    for (const [, words, mark] of css.matchAll(/([^{};]*)([{};])/g)) {
      if (mark === '}') { open.pop(); continue; }
      if (mark !== '{') continue;
      if (/[^(\s]?:hover/.test(words!.replace(/\(hover:[^)]*\)/g, '')) && !open.some(one => /^\s*@media.*hover/.test(one))) bare.push(words!.trim());
      open.push(words!);
    }
    expect(bare, file).toEqual([]);
  }
});
