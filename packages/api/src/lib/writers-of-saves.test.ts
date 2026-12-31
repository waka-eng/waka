/** EVERY PLACE THAT LOOKS SAVES UP (2026-12-30, `beingRead` in `tender.ts`). No writer is handed one nobody has judged
 * for the words it has. A new file that reads saves fails here until it says which it is, and in a file that writes, one
 * more look (or one guard less) fails until it is counted: look at it, leave out what is still being read, then count it.
 * It reads `lib/`, `routes/` and `queue/`.
 *
 * WHAT IT CANNOT SEE: that a look and its guard belong together; it only counts them. And a file that reads saves in SQL
 * of its own, asks no model itself, uses none of the loaders of `LOOKS_UP`, and hands their words to one that does. About
 * eighty files read `inspirations` so, nearly all to show, count or index, and none is listed for it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source; what each place does is run in `being-read.db.test.ts`. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Hands saves to a writer, or keeps what one wrote: leaves out what is still being read. These have a guard in
 * another file: the saves of a guess (`chat-openings`) were asked for by `hunches`, which asks once more at its commit; and
 * what a chat is opened on, and shown with (`conversation-opening`), is asked for by `conversation-replies` before it writes.
 * One look of `cohort-shown` only says which few of the others' a talk's page is sent; no writer asks with it.
 * Two of `save-reactions` (`lateThoughtIsDue`) only ask whether a save is from the last day and whether a newer one was made; no
 * words leave them, and a newer one still being read has to count, or an older one would get the late thought. */
const WRITES: Record<string, [looks: number, guards: number]> = {
  'asked-before': [11, 2], 'brought-back': [5, 2], 'cohort-shown': [3, 1], 'chat-openings': [3, 2], 'conversation-context': [12, 1], 'conversation-opening': [8, 2], 'conversation-replies': [5, 6],
  'distant-pairs': [2, 1], hunches: [8, 5], 'person-answers': [3, 1], pods: [6, 3], 'principle-generation': [2, 1], queue: [13, 3],
  'reading-originals': [2, 1], 'reflection-question-context': [1, 1], 'save-reactions': [18, 4], 'save-twins': [9, 1], 'signal-derivation': [6, 1],
  'tonight-line': [6, 3], 'top-of-mind-synthesis': [4, 3], 'week-reading': [8, 2],
};
/** No writer behind it, and why. */
const SHOWS: Record<string, string> = {
  'cited-saves': 'shows the saves under a line that stands', 'cohort-affinity': 'counts what they placed', 'earlier-statement': 'shows a line already written',
  'felt-near': 'shows what they felt something at', 'ground-saves': 'shows the saves under a line that stands', 'line-reactions': 'their own press', 'program-evening': 'puts lines of a talk in order by the words they share with theirs; no model', 'save-beside': 'shows two of their own, with a line already written',
  'save-close': 'shows a line already written; a joined pair needs a no (`maySayTogether`)', 'save-material': 'the loader itself', 'save-pair': 'a game: it needs a no', 'routes/inspirations-recall': 'their own list, search and page', 'still-days': 'only makes home, the evening and a chat quieter',
  'tender': 'the rule itself', 'who-else': 'what they placed, by words and closeness',
};
/** Saves for a model are looked up in one of these ways. */
const LOOKS_UP = /\breadConversationContext\(|\bnotTender\(|\bloadLiftable(?:Read)?\(|\bloadSaveMaterials\(|\bshownInCohort\(\w+, \{[^}]*inMemory/;
/** What asks a model for words. */
const ASKS = /\b(?:provider|deps|model)\.(?:write|react|answer|open|ask|distill|synthesize|extractSignal|relate|judgePrinciple)[A-Z]\w*!?\(|\baskNextQuestions!?\(/;
const LEAVES_OUT = /\bbeingRead\(|\bloadLiftableRead\(|\bnotForNow\(|\breadNow\(|\bmayComeBack\(|\bunread\?\.filter\(|\bunread\.includes\(/;
/** Every look at `inspirations`: by those, by SQL written out, by the query builder. */
const EVERY_LOOK = new RegExp(`${LOOKS_UP.source}|\\b(?:FROM|JOIN)\\s+(?:inspirations|\\$\\{inspirations\\})(?![\\w.])|\\.(?:from|innerJoin|leftJoin)\\(inspirations\\b`, 'g');
const source = (name: string) => readFileSync(new URL(name.includes('/') ? `../${name}.ts` : `./${name}.ts`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const files = ['lib', 'routes', 'queue'].flatMap(folder => readdirSync(new URL(`../${folder}/`, import.meta.url)).filter(name => name.endsWith('.ts') && !name.includes('.test.'))
  .map(name => `${folder === 'lib' ? '' : `${folder}/`}${name.slice(0, -3)}`));
const count = (text: string, what: RegExp) => [...text.matchAll(new RegExp(what.source, 'g'))].length;

describe('every place that looks saves up', () => {
  it('is named, as one that writes or one that shows', () => {
    const found = files.filter(name => LOOKS_UP.test(source(name)));
    expect(found.filter(name => !(name in WRITES) && !(name in SHOWS) && name !== 'pod-steps')).toEqual([]);
    expect([...Object.keys(WRITES).filter(name => name !== 'reflection-question-context'), ...Object.keys(SHOWS)].filter(name => !found.includes(name)), 'named, and looks none up').toEqual([]);
  });
  it.each(Object.entries(WRITES))('%s leaves out what is still being read, and its looks are counted', (name, [looks, guards]) => {
    expect(guards).toBeGreaterThan(0);
    expect([count(source(name), EVERY_LOOK), count(source(name), LEAVES_OUT)], 'one more look, or one guard less: see the top of this file').toEqual([looks, guards]);
  });
  it('one that shows asks no writer', () => { expect(Object.keys(SHOWS).filter(name => ASKS.test(source(name)))).toEqual([]); });
  it('one that asks a writer is known', () => {
    /* `pod-steps` reads through `cohort-shown`; the others are handed what a file above gathered, or words of a program. */
    const known = [...Object.keys(WRITES), 'queue/gemini', 'pod-steps', 'broadcast-extraction', 'signal-match-or-mint', 'signal-gardener', 'top-of-mind-harness', 'openrouter-model-provider'];
    expect(files.filter(name => ASKS.test(source(name)) && !known.includes(name))).toEqual([]);
  });
});
