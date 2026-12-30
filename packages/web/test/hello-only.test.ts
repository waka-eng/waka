/** THE HELLO'S SHEET IS CUT FROM THE APP'S (2026-12-29, `hello-only.ts`): what the
 * first screen could meet stays, in the same order and layers, and the rest goes.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing. Small sheets are written here and
 * the real `hello-only` cuts them. */
import { expect, it } from 'vitest';
import { couldMean, helloOnly, namesIn } from '../hello-only';

const code = 'className:"onb onb-peb",x:`eye-${n}`,k:"lit"';
const cut = (css: string) => helloOnly(css, code);

it('keeps a class the code says, and drops one it does not', () => {
  expect(cut('.onb{a:b}.chat{a:b}.onb .chat{a:b}.onb,.chat{c:d}')).toBe('.onb{a:b}.onb{c:d}');
});
it('keeps tags, ids, attributes, roots and the order of layers', () => {
  const all = '@layer a,b;:root{--x:1}#root[data-behind]{a:var(--x)}button[type="submit"]:disabled{a:b}@layer b{html{a:b}}';
  expect(cut(all)).toBe(all);
});
it('a class only looked for is not one the hello has', () => {
  expect(helloOnly('.onb{a:b}.chat{a:b}.later{a:b}', 'x("onb");all(".chat, .later")')).toBe('.onb{a:b}');
});
it('leaves out a value nothing left asks for, however far down', () => {
  const css = ':root{--a:var(--b);--b:"x;}";--c:url(data:x;y);--d:var(--e);--e:1;--said:2}.onb{color:var(--a)}.chat{color:var(--d)}';
  expect(helloOnly(css, '"onb" get("--said")')).toBe(':root{--a:var(--b);--b:"x;}";--said:2}.onb{color:var(--a)}');
});
it('looks inside media and layers, and leaves out one that is empty', () => {
  expect(cut('@media (hover:hover){.onb{a:b}.chat{a:b}}@media print{.chat{a:b}}')).toBe('@media (hover:hover){.onb{a:b}}');
});
it('a name finished as the code runs is kept by its beginning', () => {
  expect(cut('.eye-3{a:b}.eyes{a:b}')).toBe('.eye-3{a:b}');
});
it('reads what stands in brackets for what it means', () => {
  const says = namesIn(code);
  expect(couldMean('.onb:not(.chat)', says)).toBe(true);
  expect(couldMean('.onb:is(.chat,.lit)', says)).toBe(true);
  expect(couldMean('.onb:has(.chat)', says)).toBe(false);
  expect(couldMean(':where(.chat,.room-x) b', says)).toBe(false);
  expect(couldMean('.onb:has(.lit:not([hidden]))', says)).toBe(true);
});
it('keeps a movement only where something left makes it', () => {
  expect(cut('@keyframes in{from{a:b}to{a:c}}@keyframes out{to{a:b}}.onb{animation:in 1s}.chat{animation:out 1s}')).toBe('@keyframes in{from{a:b}to{a:c}}.onb{animation:in 1s}');
});
it('is not misled by braces and commas in strings, addresses and comments', () => {
  const all = '.onb{content:"}";background:url("data:image/svg+xml;utf8,<svg>{,}</svg>")}';
  expect(cut(`/* .x{ */${all}.chat{content:"{"}`)).toBe(all);
  expect(() => cut('.onb{a:b')).toThrow(/never ends/);
});
