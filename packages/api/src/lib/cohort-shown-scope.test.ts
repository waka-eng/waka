/**
 * WHO READS WHAT IS WRITTEN FROM A PERSON'S SAVES (review, 2026-12-29: the
 * writer of a pod's step was given the private answers under its members'
 * saves, and every podmate read what it wrote).
 *
 *   - EVERY WRITER IS LISTED with who reads its sentence. A new one fails here
 *     until somebody says who that is.
 *   - A SENTENCE OTHERS READ IS WRITTEN FROM WHAT THE COHORT SHOWS, by one
 *     function (`cohort-shown.ts`), and no file that writes for others loads a
 *     save's whole material.
 *   - EVERY FILE THAT LOADS THE WHOLE MATERIAL is listed, with why its reader
 *     is the save's owner.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source. What each
 * input and each answer really holds is in `routes/cohort-shown.db.test.ts`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('..', import.meta.url));
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory() ? files(join(dir, entry.name))
  : /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [join(dir, entry.name)] : []);
const read = (file: string) => readFileSync(join(SRC, file), 'utf8');

/** Everything a model writes, and who reads it. */
const READ_BY: Record<string, 'its owner' | 'nobody' | 'their pod'> = {
  answerConversation: 'its owner', openConversation: 'its owner', askNextQuestions: 'its owner', askReflectionQuestion: 'its owner',
  writeHunch: 'its owner', writeWeekReading: 'its owner', writeTonightLine: 'its owner', reactToSave: 'its owner', answerAsked: 'its owner',
  relateTwin: 'nobody', askReviewQuestion: 'its owner', deriveReviewAnswer: 'its owner', extractSignalCandidates: 'its owner', assessSignalSupport: 'nobody',
  judgeSignalMatch: 'nobody', distillPrinciples: 'its owner', assessPrincipleGrounding: 'nobody', judgePrincipleRelation: 'nobody', routeDeclaration: 'nobody',
  synthesizeTopOfMind: 'its owner', reviewTopOfMind: 'nobody', judgeTopOfMindCandidates: 'nobody',
  extractBroadcastCards: 'its owner', // reads only the admin's own supplied talk text/recording into an unsent draft; never reads any person's saves
  writePodStep: 'their pod',
};

/** Every file that loads or renders a save whole, and what it is for. */
const WHOLE_MATERIAL: Record<string, string> = {
  'lib/save-material.ts': 'defines it',
  'lib/asked-before.ts': 'an old question of theirs, answered to them',
  'lib/cited-saves.ts': 'the saves under a line, shown to their owner',
  'lib/conversation-context.ts': 'which of their own saves a chat may be offered',
  'lib/conversation-replies.ts': 'the same, for what opens a chat of theirs',
  'lib/earlier-statement.ts': 'an earlier line of theirs, said to them on their own home',
  'lib/felt-near.ts': 'the lines they gave a face to, on their own home',
  'lib/hunches.ts': 'a thought said to them',
  'lib/model-provider.ts': 'a type',
  'lib/past-thoughts.ts': 'whether an earlier line of theirs may be on a picture they make, said to them alone',
  'lib/principle-generation.ts': 'their own principles',
  'lib/principle-input.ts': 'their own principles',
  'lib/principle-quality.ts': 'the check of their own principles',
  'lib/save-beside.ts': 'two saves of their own',
  'lib/save-close.ts': 'a line said to them',
  'lib/save-pair.ts': 'two saves of their own',
  'lib/save-reaction-material.ts': 'the line after their own save',
  'lib/save-reactions.ts': 'the line after their own save',
  'lib/save-twins.ts': 'two saves of their own, said to nobody',
  'lib/signal-derivation.ts': 'whether WAKA leaves their own save alone, said to nobody',
  'lib/still-days.ts': 'whether their own home asks for anything today, said to nobody',
  'lib/tender-in-reading.ts': 'the same, for what was saved before',
  'lib/tender.ts': 'the same, and the saves WAKA may bring up, for the files here',
  'lib/tonight-line.ts': 'their own evening',
  'lib/top-of-mind-quality.ts': 'the check of their own reading',
  'lib/top-of-mind-synthesis.ts': 'their own reading',
  'lib/week-reading.ts': 'their own week',
  'queue/gemini.ts': 'renders what the files above hand it',
};

it('every writer is listed with who reads it', () => {
  const contract = read('lib/model-provider.ts').split('export interface ModelProvider {')[1]!.split('\n}')[0]!;
  expect([...contract.matchAll(/^ {2}(\w+)\??\(/gm)].map((match) => match[1]!).sort()).toEqual(Object.keys(READ_BY).sort());
});

it('a file that writes for others never loads a save whole, and reads it from the one place that says what is shown', () => {
  const others = Object.entries(READ_BY).filter(([, who]) => who === 'their pod').map(([name]) => name);
  const writers = files(join(SRC, 'lib')).filter((file) => others.some((name) => new RegExp(`provider\\.${name}!?\\(`).test(readFileSync(file, 'utf8')))).map((file) => relative(SRC, file));
  expect(writers).toEqual(['lib/pod-steps.ts']);
  for (const file of [...writers, 'lib/cohorts.ts', 'lib/cohort-place.ts']) expect(read(file), file).not.toMatch(/save-material|reflections|enrichment|attachments/);
  for (const file of [...writers, 'lib/cohorts.ts']) expect(read(file), file).toContain("from './cohort-shown.js'");
});

it('every file that loads or renders a save whole is listed', () => {
  const found = files(SRC).filter((file) => /\b(loadSaveMaterials|materialsForLists|loadLiftable|renderSaveMaterial)\b/.test(readFileSync(file, 'utf8'))).map((file) => relative(SRC, file)).sort();
  expect(found).toEqual(Object.keys(WHOLE_MATERIAL).sort());
});
