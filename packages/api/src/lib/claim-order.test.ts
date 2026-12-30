/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source.
 *
 * A CLAIM COMES AFTER THE SAVES (2026-12-30). A job's claim (`assertBackgroundJobOwnership`) holds this person's revision.
 * An edit, an answer or a delete holds the save and then waits for that revision. So a job that claims and then waits for a
 * save is a deadlock, and Postgres ended the person's. `written-while-read.db.test.ts` runs it; this one lists every place
 * that claims, so that a new one is looked at before it ships.
 * NOT SHOWN HERE: rows other than a save's own that a trigger of an edit takes on its way (a guess, an opening).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*$/gmu, found => found.replace(/[^\n]/gu, ' '));
const SOURCE = new Map(readdirSync(HERE).filter(name => name.endsWith('.ts') && !name.endsWith('.test.ts')).map(name => [name, bare(readFileSync(HERE + name, 'utf8'))]));
const CLAIM = /(?:beforeCommit|beforeProgress|\bguard|\.claim)(?:\?\.|!)?\(\s*(?:tx|transaction)\b|assertBackgroundJobOwnership\(\s*tx\b/gu;

/** How many times each file claims, and why none of them can meet an edit. */
const CLAIMS: Record<string, [times: number, why: string]> = {
  'asked-before.ts': [1, 'claims last'],
  'conversation-replies.ts': [5, 'waits for the revision itself, holding only its chat; saves by NOWAIT, or read'],
  'embedding-index-coordination.ts': [2, 'its proof holds the save first; NOWAIT behind it'],
  'hunches.ts': [1, 'claims last'],
  'inspiration-embeddings.ts': [1, 'the save is held first, and written under'],
  'introductions.ts': [3, 'claims last, and touches no save'],
  'people-found.ts': [3, 'claims last, and touches no save'],
  'principle-generation.ts': [2, 'touches no save; its own rows by NOWAIT'],
  'principle-work.ts': [2, 'touches no save'],
  'queue.ts': [23, 'hands the claim on, or writes only the job'],
  'review-answer-derivation.ts': [7, 'saves by NOWAIT, before the claim'],
  'save-reactions.ts': [2, 'the judgement holds the save first; the line claims last'],
  'signal-derivation.ts': [5, 'each holds its saves first (`assertMaterialCurrent`, `holdSaves`)'],
  'signal-embeddings.ts': [1, 'touches no save'],
  'signal-enrichment.ts': [1, 'the save and its file are held first'],
  'signal-gardener.ts': [1, 'touches no save'],
  'signal-support-apply.ts': [1, 'the save is held first'],
  'signal-support-batches.ts': [1, 'the save is held first'],
  'tender-in-reading.ts': [1, 'the saves are held first'],
  'top-of-mind-synthesis.ts': [3, 'writes a reading, and touches no save; the third is handed on'],
};

it('every place that claims is known', () => {
  const found = Object.fromEntries([...SOURCE].map(([name, text]) => [name, [...text.matchAll(CLAIM)].length] as const).filter(([, times]) => times));
  expect(found, 'a new claim: take the saves it needs before it (`holdSaves`), or claim last, and write it down here').toEqual(Object.fromEntries(Object.entries(CLAIMS).map(([name, [times]]) => [name, times])));
});

/** What waits for a save, its answers or its files. */
const WAITS = /\b(?:inspirations|attachments|reflections|inspirationRevisions)\)(?:(?!;)[\s\S])*?\.for\(\s*['"](?:update|share|no key update|key share)['"]\s*\)|\b(?:holdSaves|holdStill|assertMaterialCurrent|keepTender)\(|loadInspirationMaterial\([^;]*,\s*true\s*\)|\bupdate\(\s*(?:inspirations|attachments|reflections)\s*\)/gu;
/** The rest of the transaction a claim is made in. */
function after(text: string, at: number): string {
  const opened = Math.max(text.lastIndexOf('transaction(', at), text.lastIndexOf('inOne(', at)); let depth = 0;
  for (let i = text.indexOf('(', opened); i >= 0 && i < text.length; i += 1) { if (text[i] === '(') depth += 1; else if (text[i] === ')' && --depth === 0) return i > at ? text.slice(at, i) : ''; }
  return '';
}
it('and nothing behind a claim waits for a save it did not already hold', () => {
  const late = [...SOURCE].flatMap(([name, text]) => [...text.matchAll(CLAIM)].flatMap(claim => [...after(text, claim.index).matchAll(WAITS)]
    .filter(wait => !(wait[0].startsWith('keepTender') && /holdSaves\(/u.test(text.slice(text.lastIndexOf('transaction(', claim.index), claim.index))))
    .map(wait => `${name}: ${wait[0].slice(0, 60)}`)));
  expect(late).toEqual(HELD);
});
/* The category moves this person's revision like a claim does, and stood before the save was held for reading (2026-12-30). */
it('and the category is written behind the locks of what was read', () => {
  const text = SOURCE.get('signal-derivation.ts')!;
  expect(text.indexOf('set({ category: extraction.category })')).toBeGreaterThan(text.indexOf('await applyCandidates(tx'));
});
/** Behind a claim, and on a save this same transaction already holds. */
const HELD: string[] = ['signal-enrichment.ts: update(attachments)'];
