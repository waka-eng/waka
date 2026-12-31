/**
 * NOTHING HEARD LATE IS SAID OVER WHAT THEY READ (2026-12-30).
 *
 * What home reads out changes only by their press. Seven places said what came
 * of an act after a wait, each over whatever was read by then, and each was
 * mended by itself; this reads home's source so that an eighth cannot come in.
 * Words said after an `await`, in a `.then`/`.catch`/`.finally` or by a timer go
 * through a `SincePress` taken at the act (`lib/since-press`), and one taken
 * after the wait is no answer. The three that change which line is read
 * (`MOVERS`) are looked at too: after a wait they may only be given a function
 * of what stands (`was => …`), so that what is changed is what was asked about.
 *
 * WHAT IT CANNOT SEE. It reads `Home.tsx` alone, and only by name. A ref whose
 * function speaks (`heard.current()`), a hook or a component home hands a
 * setter to, and any other state that changes the line when it arrives late
 * (the reading, the guess, `kept`, `setNotGone`) go past it. An effect that
 * runs because late news was put in state is not late to it. Of the three, it
 * does not look at timers, nor at whether `was` is asked the right thing. What
 * is read staying put is held by `stay-on-this-one.test.tsx`, not by this.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the shipped source of home.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { sincePress } from '../src/lib/since-press';

const SETTERS = ['setCharSay', 'setCharSayNow'], MOVERS = ['setPromptChoice', 'setNotQuite', 'setHunchStep'], HEARD = ['then', 'catch', 'finally'], TIMERS = ['setTimeout', 'setInterval', 'whenInFront', 'requestAnimationFrame'];
const isFunction = (node: ts.Node): node is ts.FunctionLikeDeclaration => ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node);
const calleeName = (call: ts.CallExpression) => ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : '';
const walk = (node: ts.Node, see: (node: ts.Node) => void) => { see(node); node.forEachChild(child => walk(child, see)); };

/** Where it may be said late, by line; `speakers`: names that say something themselves when they are called. */
function saidLate(source: string): { late: string[]; calls: number } {
  const file = ts.createSourceFile('home.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  /** An `await` of this very function that is over by the time `at` runs. */
  const waitedBefore = (fn: ts.FunctionLikeDeclaration, at: ts.Node) => { let found = false;
    const look = (node: ts.Node) => { if (found || node !== fn && isFunction(node)) return;
      if ((ts.isAwaitExpression(node) || ts.isForOfStatement(node) && node.awaitModifier) && node.getStart() < at.getStart() && !(at.getStart() >= node.getStart() && at.getEnd() <= node.getEnd())) found = true;
      /* the second time round, all of a loop comes after its wait */
      if (ts.isIterationStatement(node, false) && node.getStart() <= at.getStart() && node.getEnd() >= at.getEnd()) { const inLoop = (inner: ts.Node) => { if (isFunction(inner)) return; if (ts.isAwaitExpression(inner)) found = true; inner.forEachChild(inLoop); }; node.forEachChild(inLoop); }
      node.forEachChild(look); };
    look(fn); return found; };
  /** Why this runs after a wait, or null; `within`: how far out to look. */
  const lateBy = (node: ts.Node, within?: ts.Node): 'wait' | 'timer' | null => { let timer = false;
    for (let one: ts.Node = node; one.parent && one !== within; one = one.parent) {
      if (!isFunction(one)) continue;
      if (waitedBefore(one, node)) return 'wait';
      if (ts.isCallExpression(one.parent) && (one.parent.arguments as readonly ts.Node[]).includes(one)) {
        const name = calleeName(one.parent); if (HEARD.includes(name)) return 'wait'; if (TIMERS.includes(name)) timer = true; }
    }
    return timer ? 'timer' : null; };
  /* Taking words away by the clock is no new sentence, and a setter that looks at what is said asks for itself. */
  const takesAway = (call: ts.CallExpression) => { const words = call.arguments[0]; return words !== undefined && (ts.isStringLiteralLike(words) && words.text === '' || ts.isArrowFunction(words)); };
  const isSetter = (node: ts.Node): node is ts.CallExpression => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && SETTERS.includes(node.expression.text);
  const isMover = (node: ts.Node): node is ts.CallExpression => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && MOVERS.includes(node.expression.text);
  /** It is given what stands, and uses it. */
  const looks = (call: ts.CallExpression) => { const given = call.arguments[0]; if (!given || !ts.isArrowFunction(given) || !given.parameters[0]) return false;
    const was = given.parameters[0].name.getText(); let used = false; walk(given.body, node => { if (ts.isIdentifier(node) && node.text === was) used = true; }); return used; };
  /** A function of home's that says something at once when it is called: calling that late is saying it late. */
  const speakers = new Set<string>(), movers = new Set<string>();
  walk(file, node => { const moves = isMover(node) && !looks(node); if (!moves && (!isSetter(node) || takesAway(node))) return;
    let fn: ts.Node = node; while (fn.parent && !isFunction(fn)) fn = fn.parent;
    let up: ts.Node = fn.parent; while (up && ts.isCallExpression(up)) up = up.parent;
    if (up && ts.isVariableDeclaration(up) && ts.isIdentifier(up.name) && !SETTERS.includes(up.name.text)) (moves ? movers : speakers).add(up.name.text); });
  const late: string[] = []; let calls = 0;
  /* Handed over by its name (`.then(setCharSay)`), or given another one, it is called where this cannot see it. */
  walk(file, node => { if (!ts.isIdentifier(node)) return; const says = SETTERS.includes(node.text) || speakers.has(node.text); if (!says && !MOVERS.includes(node.text) && !movers.has(node.text)) return;
    const up = node.parent, handed = ts.isCallExpression(up) && up.expression !== node && (says ? [...HEARD, ...TIMERS] : HEARD).includes(calleeName(up)), renamed = [...SETTERS, ...MOVERS].includes(node.text) && (ts.isVariableDeclaration(up) && up.initializer === node || ts.isBinaryExpression(up) && up.right === node);
    if (handed || renamed) late.push(`${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${up.getText().slice(0, 90)}`); });
  walk(file, node => { if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return;
    const name = node.expression.text, setter = isSetter(node); if (setter) calls += 1;
    if (isMover(node) ? !looks(node) : movers.has(name) && !speakers.has(name)) { if (lateBy(node) === 'wait') late.push(`${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${node.getText().slice(0, 90)}`); return; }
    if (!setter && !speakers.has(name) && name !== 'sinceNow') return;
    const why = lateBy(node); if (!why || setter && why === 'timer' && takesAway(node)) return;
    late.push(`${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${node.getText().slice(0, 90)}`); });
  return { late, calls };
}

describe('what is heard late', () => {
  it('home says nothing after a wait but through what was taken at the press', () => {
    const { late, calls } = saidLate(readFileSync(fileURLToPath(new URL('../src/pages/Home.tsx', import.meta.url)), 'utf8'));
    expect(calls, 'home’s setter has another name now, so this reads nothing').toBeGreaterThan(10);
    expect(late, 'take `const since = sinceNow()` before the wait, and say it with `since.say(…)`; a mover is given `was => …`').toEqual([]);
  });
  /* A thought heard after the first minute is one more dot: neither the looking nor the list it lands in says anything itself. */
  it.each(['slow-looks', 'kept-lines'])('%s has no way of its own to say it', name => {
    expect(saidLate(readFileSync(fileURLToPath(new URL(`../src/lib/${name}.ts`, import.meta.url)), 'utf8'))).toEqual({ late: [], calls: 0 });
  });
  it.each([
    ['after an await', `const a = async () => { await b(); setCharSay('x'); };`],
    ['in its catch', `const a = async () => { try { await b(); } catch { setCharSay('x'); } };`],
    ['cleared after an await', `const a = async () => { await b(); setCharSay(''); };`],
    ['by then', `b().then(() => setCharSay('x'));`],
    ['by catch, further in', `go(() => { void b().then(() => c()).catch(() => { if (d) setCharSay('x'); }); });`],
    ['by a timer', `setTimeout(() => { setCharSay('x'); }, 9);`],
    ['in what is handed back after a wait', `const a = async () => { await b(); return () => { setCharSay('x'); }; };`],
    ['round again', `const a = async () => { for (const one of all) { setCharSay('x'); await b(one); } };`],
    ['by another function', `const says = useCallback(() => { setCharSay('x'); }, []); const a = async () => { await b(); says(); };`],
    ['handed over by its name', `b().then(setCharSay);`],
    ['under another name', `const says = setCharSay; const a = async () => { await b(); says('x'); };`],
    ['another line, after a wait', `b().then(() => setPromptChoice(other));`],
    ['the field, whatever stands', `const a = async () => { try { await b(); } catch { setNotQuite({ ...asked }); } };`],
    ['a function that is not given what stands', `b().catch(() => setHunchStep(() => null));`],
    ['moved by another function', `const moves = () => { setNotQuite(null); }; b().catch(() => moves());`],
    ['by one taken after the wait', `const a = async () => { await b(); sinceNow().say('x'); };`],
  ])('is found: %s', (_, source) => { expect(saidLate(source).late).toHaveLength(1); });
  it.each([
    ['at once', `const a = async () => { setCharSay('x'); await b(); };`],
    ['through what was taken before', `const a = async () => { const since = sinceNow(); await b(); since.say('x'); };`],
    ['its own time is over', `setTimeout(() => setCharSay(''), 9);`],
    ['asks what stands', `b().catch(() => setNotQuite(was => was?.id === id ? null : was));`],
    ['by a press of another function', `const a = async () => { await b(); }; const c = () => { setCharSay('x'); };`],
  ])('is let be: %s', (_, source) => { expect(saidLate(source).late).toEqual([]); });
  it('is said where they still are, and not once they have pressed on', () => {
    const presses = { current: 3 }, said: string[] = [], bar: string[] = [], since = sincePress(presses, words => said.push(words), (about, words) => bar.push(`${about}: ${words}`));
    since.say('a'); since.tell('x', 'must'); expect([said.pop(), bar]).toEqual(['must', []]); presses.current += 1; since.tell('x', 'must'); expect(bar).toEqual(['x: must']); since.say('b'); expect(said).toEqual(['a']); since.say('c', true); expect(said).toEqual(['a', 'c']); expect(since.here()).toBe(false);
  });
});
