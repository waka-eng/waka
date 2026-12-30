/** EVERY PLACE THAT LOOKS SAVES UP (2026-12-30, `beingRead` in `tender.ts`). No writer is handed one nobody has judged
 * for the words it has. A new file that reads saves fails here until it says which it is.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source; what each place does is run in `being-read.db.test.ts`. */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Hands saves to a writer, or keeps what one wrote: leaves out what is still being read. */
const WRITES = ['asked-before', 'brought-back', 'cohort-shown', 'conversation-context', 'conversation-replies', 'distant-pairs', 'hunches', 'person-answers', 'pods', 'principle-generation',
  'queue', 'reading-originals', 'reflection-question-context', 'save-reactions', 'save-twins', 'signal-derivation', 'tonight-line', 'top-of-mind-synthesis', 'week-reading'];
/** No writer behind it, and why. */
const SHOWS: Record<string, string> = {
  'cited-saves': 'shows the saves under a line that stands', 'cohort-affinity': 'counts what they placed', 'earlier-statement': 'shows a line already written',
  'felt-near': 'shows what they felt something at', 'ground-saves': 'shows the saves under a line that stands', 'line-reactions': 'their own press', 'save-beside': 'shows two of their own, with a line already written',
  'save-close': 'shows a line already written; a joined pair needs a no (`maySayTogether`)', 'save-material': 'the loader itself', 'save-pair': 'a game: it needs a no', 'still-days': 'only makes home quieter',
  'tender': 'the rule itself', 'who-else': 'what they placed, by words and closeness',
};
/** Saves for a model are looked up in one of these ways. */
const LOOKS_UP = /\bnotTender\(|\bloadLiftable(?:Read)?\(|\bloadSaveMaterials\(|\bshownInCohort\(\w+, \{[^}]*inMemory/;
/** What asks a model for words. */
const ASKS = /\b(?:provider|deps|model)\.(?:write|react|answer|open|ask|distill|synthesize|extractSignal|relate|judgePrinciple)[A-Z]\w*!?\(|\baskNextQuestions!?\(/;
const LEAVES_OUT = /\bbeingRead\(|\bloadLiftableRead\(|\bnotForNow\(|\breadNow\(|\bmayComeBack\(|\bunread\?\.includes\(/;
const source = (name: string) => readFileSync(new URL(`./${name}.ts`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const files = readdirSync(new URL('.', import.meta.url)).filter(name => name.endsWith('.ts') && !name.includes('.test.')).map(name => name.slice(0, -3));

describe('every place that looks saves up', () => {
  it('is named, as one that writes or one that shows', () => {
    const found = files.filter(name => LOOKS_UP.test(source(name)));
    expect(found.filter(name => !WRITES.includes(name) && !(name in SHOWS) && name !== 'pod-steps')).toEqual([]);
    expect([...WRITES.filter(name => name !== 'reflection-question-context'), ...Object.keys(SHOWS)].filter(name => !found.includes(name)), 'named, and looks none up').toEqual([]);
  });
  it.each(WRITES)('%s leaves out what is still being read', name => { expect(source(name)).toMatch(LEAVES_OUT); });
  it('one that shows asks no writer', () => { expect(Object.keys(SHOWS).filter(name => ASKS.test(source(name)))).toEqual([]); });
  it('one that asks a writer is known', () => {
    /* `pod-steps` reads through `cohort-shown`; the others are handed what a file above gathered, or words of a program. */
    const known = [...WRITES, 'pod-steps', 'chat-openings', 'broadcast-extraction', 'signal-match-or-mint', 'signal-gardener', 'top-of-mind-harness', 'openrouter-model-provider'];
    expect(files.filter(name => ASKS.test(source(name)) && !known.includes(name))).toEqual([]);
  });
});
