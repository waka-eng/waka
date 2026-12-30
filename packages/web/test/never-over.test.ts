/**
 * NOTHING HEARD LATE IS SAID OVER WHAT THEY READ (2026-12-30).
 *
 * What home reads out changes only by their press. Seven places said what came
 * of an act after a wait, each over whatever was read by then, and each was
 * mended by itself; this reads home's source so that an eighth cannot come in.
 * Words said after an `await`, in a `.then`/`.catch`/`.finally` or by a timer go
 * through a `SincePress` taken at the act (`lib/since-press`), and one taken
 * after the wait is no answer.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the shipped source of home.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { sincePress } from '../src/lib/since-press';

const SETTERS = ['setCharSay', 'setCharSayNow'], HEARD = ['then', 'catch', 'finally'], TIMERS = ['setTimeout', 'setInterval', 'whenInFront', 'requestAnimationFrame'];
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
  /** A function of home's that says something at once when it is called: calling that late is saying it late. */
  const speakers = new Set<string>();
  walk(file, node => { if (!isSetter(node) || takesAway(node)) return;
    let fn: ts.Node = node; while (fn.parent && !isFunction(fn)) fn = fn.parent;
    let up: ts.Node = fn.parent; while (up && ts.isCallExpression(up)) up = up.parent;
    if (up && ts.isVariableDeclaration(up) && ts.isIdentifier(up.name) && !SETTERS.includes(up.name.text)) speakers.add(up.name.text); });
  const late: string[] = []; let calls = 0;
  walk(file, node => { if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return;
    const name = node.expression.text, setter = isSetter(node); if (setter) calls += 1;
    if (!setter && !speakers.has(name) && name !== 'sinceNow') return;
    const why = lateBy(node); if (!why || setter && why === 'timer' && takesAway(node)) return;
    late.push(`${file.getLineAndCharacterOfPosition(node.getStart()).line + 1}: ${node.getText().slice(0, 90)}`); });
  return { late, calls };
}

describe('what is heard late', () => {
  it('home says nothing after a wait but through what was taken at the press', () => {
    const { late, calls } = saidLate(readFileSync(fileURLToPath(new URL('../src/pages/Home.tsx', import.meta.url)), 'utf8'));
    expect(calls, 'home’s setter has another name now, so this reads nothing').toBeGreaterThan(10);
    expect(late, 'take `const since = sinceNow()` before the wait, and say it with `since.say(…)`').toEqual([]);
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
    ['by one taken after the wait', `const a = async () => { await b(); sinceNow().say('x'); };`],
  ])('is found: %s', (_, source) => { expect(saidLate(source).late).toHaveLength(1); });
  it.each([
    ['at once', `const a = async () => { setCharSay('x'); await b(); };`],
    ['through what was taken before', `const a = async () => { const since = sinceNow(); await b(); since.say('x'); };`],
    ['its own time is over', `setTimeout(() => setCharSay(''), 9);`],
    ['by a press of another function', `const a = async () => { await b(); }; const c = () => { setCharSay('x'); };`],
  ])('is let be: %s', (_, source) => { expect(saidLate(source).late).toEqual([]); });
  it('is said where they still are, and not once they have pressed on', () => {
    const presses = { current: 3 }, said: string[] = [], since = sincePress(presses, words => said.push(words));
    since.say('a'); presses.current += 1; since.say('b'); expect(said).toEqual(['a']); since.say('c', true); expect(said).toEqual(['a', 'c']); expect(since.here()).toBe(false);
  });
});
