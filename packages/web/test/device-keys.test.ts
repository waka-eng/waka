// @vitest-environment jsdom
/**
 * EVERY KIND OF THING KEPT UNDER A PERSON'S NAME ON THE DEVICE IS DECIDED ON
 * (2026-12-29). A talk's note was a new kind of key and nobody had said what
 * signing out does with it, so it stayed. This reads the source for every key
 * made under a profile and fails for one that `ON_THIS_DEVICE` does not name.
 *
 * The same for every database the app opens in the browser (`DEVICE_STORES`),
 * and an account that is deleted leaves nothing in any of them.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Storage is jsdom's own and the
 * databases are `fake-indexeddb`, a real engine.
 */
import 'fake-indexeddb/auto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { beforeEach, expect, it } from 'vitest';
import { clearUnsentDrafts, ON_THIS_DEVICE } from '../src/lib/draft-eviction';
import { profileStorageKey } from '../src/lib/profile-storage';
import { loadArchiveClips, putArchiveClip } from '../src/lib/archive-clip-store';
import { loadDictationClips, putDictationClip } from '../src/lib/dictation-clip-store';
import { DEVICE_STORES } from '../src/lib/device-stores';
import { loadInspirationDraft, newInspirationDraft, writeInspirationDraft } from '../src/lib/inspiration-draft-store';
import { forgetWaitingSaves } from '../src/lib/week-outbox';

const SRC = join(__dirname, '../src');
const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((name) => /\.tsx?$/.test(name) && !/profile-storage\.ts$|draft-eviction\.ts$/.test(name));

/** The start of the name a key is made with, wherever it is written down; null where it cannot be read. */
function names(file: ts.SourceFile): Array<string | null> {
  const found: Array<string | null> = [];
  const all: ts.Node[] = []; const walk = (node: ts.Node) => { all.push(node); ts.forEachChild(node, walk); }; walk(file);
  const read = (node: ts.Expression | undefined, deep = 0): Array<string | null> => {
    if (!node || deep > 6) return [null];
    if (ts.isStringLiteralLike(node)) return [node.text];
    if (ts.isTemplateExpression(node)) return [node.head.text];
    if (ts.isParenthesizedExpression(node)) return read(node.expression, deep);
    if (ts.isBinaryExpression(node)) return read(node.left, deep + 1);
    if (!ts.isIdentifier(node)) return [null];
    const named = all.filter((one): one is ts.VariableDeclaration | ts.ParameterDeclaration => (ts.isVariableDeclaration(one) || ts.isParameter(one)) && one.name.getText() === node.text);
    if (!named.length) return [null];
    /* the nearest one it stands inside, else the file's own */
    const near = named.filter((one) => { let up: ts.Node = node; while (up.parent) { up = up.parent; if (up === one.parent || up === one.parent.parent) return true; } return false; }).at(-1) ?? named[0]!;
    if (ts.isVariableDeclaration(near)) {
      if (near.initializer) return read(near.initializer, deep + 1);
      const loop = near.parent.parent;
      const list = ts.isForOfStatement(loop) ? loop.expression : null;
      return list && ts.isArrayLiteralExpression(list) ? list.elements.flatMap((one) => read(one, deep + 1)) : [null];
    }
    const at = (near.parent as ts.SignatureDeclaration).parameters.indexOf(near), owner = near.parent;
    if (ts.isArrowFunction(owner) && ts.isCallExpression(owner.parent) && ts.isPropertyAccessExpression(owner.parent.expression)) {
      const list = owner.parent.expression.expression;
      return ts.isArrayLiteralExpression(list) ? list.elements.flatMap((one) => read(one, deep + 1)) : [null];
    }
    const called = (ts.isFunctionDeclaration(owner) ? owner.name : ts.isVariableDeclaration(owner.parent) ? owner.parent.name : null)?.getText();
    const calls = all.filter((one): one is ts.CallExpression => ts.isCallExpression(one) && one.expression.getText() === called);
    return calls.length ? calls.flatMap((one) => read(one.arguments[at], deep + 1)) : [null];
  };
  for (const node of all) if (ts.isCallExpression(node) && /^(profileStorageKey|readProfileText|writeProfileText)$/.test(node.expression.getText())) found.push(...read(node.arguments[1]));
  return found;
}

it('names every kind the source makes', () => {
  const undecided: string[] = [], seen = new Set<string>();
  for (const name of files) {
    const source = readFileSync(join(SRC, name), 'utf8');
    if (!source.includes('ProfileText(') && !source.includes('profileStorageKey(')) continue;
    for (const kind of names(ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS))) {
      if (kind === 'world') continue; /* a React key: it names a part of the screen, and nothing is written under it */
      const decided = kind === null ? undefined : Object.keys(ON_THIS_DEVICE).find((one) => (one.endsWith(':') ? kind.startsWith(one) : kind === one));
      if (decided) seen.add(decided); else undecided.push(`${name}: ${kind ?? 'a key this cannot read'}`);
    }
  }
  expect(undecided, 'say in ON_THIS_DEVICE what signing out does with it').toEqual([]);
  expect(seen).toContain('weekNote:'); expect(seen).toContain('weekOutbox');
});

const scope = { accountId: 'a', profileId: 'p' };
const put = (store: Storage, name: string, row: unknown) => { const key = profileStorageKey(scope, name)!; store.setItem(key, JSON.stringify(row)); return () => store.getItem(key); };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

it('signing out does with each what the list says', async () => {
  const kept = Object.entries(ON_THIS_DEVICE).filter(([, does]) => does !== 'unsent stays')
    .map(([name, does]) => ({ name, does, at: [put(localStorage, name.endsWith(':') ? `${name}x` : name, { x: 1 }), put(sessionStorage, name.endsWith(':') ? `${name}x` : name, { x: 1 })] }));
  await clearUnsentDrafts(scope);
  for (const { name, does, at } of kept) expect([name, at.some((read) => read() !== null)]).toEqual([name, does === 'stays']);
});
it('a talk\'s note goes once it is sent; unsent words and a waiting line wait for their writer', async () => {
  const sent = put(localStorage, 'weekNote:m-1', { text: '보낸 메모', unsent: false }), unsent = put(localStorage, 'weekNote:m-2', { text: '아직 못 보낸 words', unsent: true });
  const under = put(localStorage, 'weekNote:m-3', { text: '한 줄', unsent: false }), line = put(localStorage, 'weekNoteMarks:m-3', [{ clientMarkId: 'k', lineStart: 0, lineEnd: 0, expected: '한 줄', inCohort: false }]);
  await clearUnsentDrafts(scope);
  expect(sent()).toBeNull(); for (const read of [unsent, under, line]) expect(read()).not.toBeNull();
});
it('a chat message pressed and not gone waits; one still being typed goes', async () => {
  const pressed = put(localStorage, 'conversation:c-1:draft:d-1', { content: '보낸 말', pending: true }), typing = put(localStorage, 'conversation:c-1:draft:d-2', { content: 'half a', pending: false });
  await clearUnsentDrafts(scope);
  expect(pressed()).not.toBeNull(); expect(typing()).toBeNull();
});
it('with the account gone, nothing under it stays, waiting or not', async () => {
  for (const name of Object.keys(ON_THIS_DEVICE)) for (const store of [localStorage, sessionStorage]) put(store, name.endsWith(':') ? `${name}x` : name, [{ text: 'words' }]);
  localStorage.setItem('waka.profile:b:q:draft', 'another person');
  for (const mark of ['waka:put-off:p', 'waka:line-met:seen:p', 'waka.standing:a']) localStorage.setItem(mark, 'theirs');
  await forgetWaitingSaves(scope);
  expect([...Object.keys(localStorage), ...Object.keys(sessionStorage)]).toEqual(['waka.profile:b:q:draft']);
});

/** What a database is opened or deleted by, wherever its name is written down; null where it cannot be read. */
const databases = (file: ts.SourceFile): Array<string | null> => {
  const all: ts.Node[] = []; const walk = (node: ts.Node) => { all.push(node); ts.forEachChild(node, walk); }; walk(file);
  return all.flatMap((node) => {
    if (!ts.isPropertyAccessExpression(node) && !ts.isElementAccessExpression(node)) return [];
    const base = node.expression.getText();
    if (!/(^|\.)indexedDB$/.test(base)) return [];
    const call = node.parent, name = ts.isCallExpression(call) && call.expression === node ? call.arguments[0] : undefined;
    if (name && ts.isStringLiteralLike(name)) return [name.text];
    const made = name && ts.isIdentifier(name) ? all.find((one): one is ts.VariableDeclaration => ts.isVariableDeclaration(one) && one.name.getText() === name.text)?.initializer : undefined;
    return [made && ts.isStringLiteralLike(made) ? made.text : null];
  });
};
it('names every database the source opens, the share worker\'s too', () => {
  const PUBLIC = join(__dirname, '../public'), met = new Set<string>(), undecided: string[] = [];
  const every = [...files.map((name) => join(SRC, name)), ...(readdirSync(PUBLIC, { recursive: true }) as string[]).filter((name) => name.endsWith('.js')).map((name) => join(PUBLIC, name))];
  for (const name of every) {
    const source = readFileSync(name, 'utf8');
    if (!source.includes('indexedDB')) continue;
    for (const made of databases(ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true))) if (made && made in DEVICE_STORES) met.add(made); else undecided.push(`${name}: ${made ?? 'a database this cannot read'}`);
  }
  expect(undecided, 'say in DEVICE_STORES what signing out and deleting the account do with it').toEqual([]);
  expect([...met].sort()).toEqual(Object.keys(DEVICE_STORES).sort());
});

const agent = { accountId: 'a', profileId: 'the-agent' }, another = { accountId: 'ab', profileId: 'q' };
const clip = () => ({ id: crypto.randomUUID(), target: { noteId: 'n', profileId: null } as never, file: new File(['소리'], 'talk.webm', { type: 'audio/webm' }) });
const spoken = () => ({ id: crypto.randomUUID(), surface: 'notepad', blob: new Blob(['말소리'], { type: 'audio/webm' }), mimeType: 'audio/webm', createdAt: Date.now() });
const shared = <T,>(work: (store: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((done, no) => {
  const opening = indexedDB.open('waka-shared-pictures', 1);
  opening.onupgradeneeded = () => { opening.result.createObjectStore('waiting', { keyPath: 'id' }); };
  opening.onsuccess = () => { const db = opening.result, ask = work(db.transaction('waiting', 'readwrite').objectStore('waiting')); ask.onsuccess = () => { db.close(); done(ask.result); }; ask.onerror = () => no(ask.error); };
});
const fill = async (whose: typeof scope) => { await putArchiveClip(whose, clip()); await putDictationClip(whose, spoken()); await writeInspirationDraft(whose, { ...newInspirationDraft('쓰던 글 words'), revision: 1 }, 0); };
const left = async (whose: typeof scope) => [(await loadArchiveClips(whose)).length, (await loadDictationClips(whose)).length, await loadInspirationDraft(whose) ? 1 : 0];
it('with the account gone, no database keeps anything of it, its agents\' either; another person\'s stays', async () => {
  for (const whose of [scope, agent, another]) await fill(whose);
  await shared((store) => store.put({ id: 's', at: Date.now(), pictures: [] }));
  expect([await left(scope), await left(agent), await left(another)]).toEqual([[1, 1, 1], [1, 1, 1], [1, 1, 1]]);
  await forgetWaitingSaves(scope);
  expect([await left(scope), await left(agent), await left(another)]).toEqual([[0, 0, 0], [0, 0, 0], [1, 1, 1]]);
  expect(await shared((store) => store.count())).toBe(0);
});
it('signing out clears unsent dictation audio and drafts while keeping submitted offline recordings', async () => {
  const leaving = { accountId: 'c', profileId: 'r' };
  await fill(leaving); await clearUnsentDrafts(leaving);
  expect(await left(leaving)).toEqual([1, 0, 0]);
});
