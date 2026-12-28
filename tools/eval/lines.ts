/**
 * PACKETS FOR JUDGING LINES WITHOUT A PAID CALL (docs/goals/lines-worth-reading.md).
 *
 *     npx tsx tools/eval/lines.ts <step> <dev|held> --dir=/abs/work/dir
 *
 * Steps, in order. Each writes text files a reader answers by hand (or a
 * stand-in reader does); nothing here opens a network connection or a
 * database, and no key is read.
 *   index    what each person's patterns are, and which saves sit close
 *   write    the exact instruction and material the code sends, per line type
 *   judge    the written lines, shuffled and unlabelled, beside the saves
 *   score    the judges' answers, as pass rates and agreement
 *
 * THE WRITER HERE IS A STAND-IN, never the production model, so a rate from
 * this tool says which instruction is better, not how good production is.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { DEV_PEOPLE, HELD_OUT_PEOPLE, type LinePerson } from '../../packages/api/test/fixtures/lines-people/index.js';
import { saveWords, type PersonaSave } from '../../packages/api/test/fixtures/wow-personas/index.js';
import { renderSaveMaterial, type SaveMaterial } from '../../packages/api/src/lib/save-material.js';

export const args = process.argv.slice(2);
export const flag = (name: string) => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
export const DIR = resolve(flag('dir') ?? 'work/lines-eval');
export const PACKETS = resolve(DIR, 'packets');
export const ANSWERS = resolve(DIR, 'answers');
mkdirSync(PACKETS, { recursive: true }); mkdirSync(ANSWERS, { recursive: true });

export const peopleOf = (set: string): readonly LinePerson[] => set === 'held' ? HELD_OUT_PEOPLE : DEV_PEOPLE;
export const refOf = (index: number) => `S${index + 1}`;
export function materialOf(save: PersonaSave, id: string): SaveMaterial {
  const typed = save.kind === 'note' || save.kind === 'onboarding' ? save.text : save.text ?? '';
  const base = { id, createdAt: new Date(save.at), kind: (save.kind === 'screenshot' ? 'image' : save.kind === 'voice' ? 'audio' : save.kind === 'link' ? 'link' : 'note') as SaveMaterial['kind'],
    text: typed, prompt: save.kind === 'onboarding' ? save.question : null, reflections: [] };
  const attachment = (type: 'image' | 'link' | 'audio', text: string, title: string | null = null, hostname: string | null = null) => ({ type, text, title, hostname, name: null });
  return { ...base, attachments: save.kind === 'screenshot' ? [attachment('image', `Words: ${save.words}\nImage: ${save.scene}`)]
    : save.kind === 'link' ? [attachment('link', `${save.title}\n\n${save.excerpt}`, save.title, new URL(save.url).hostname)]
    : save.kind === 'voice' ? [attachment('audio', save.transcript)] : [] };
}
export const savesBlock = (person: LinePerson, chars = 700) => person.saves.map((save, index) => `[${refOf(index)}] ${renderSaveMaterial(materialOf(save, refOf(index)), chars)}`).join('\n\n');
export const readAnswer = <T>(name: string): T => JSON.parse(readFileSync(resolve(ANSWERS, name), 'utf8')) as T;
export const packet = (name: string, body: string) => { const path = resolve(PACKETS, name); writeFileSync(path, body); console.log(path, Math.round(body.length / 1000) + 'k'); };
export { saveWords, existsSync, resolve };

if (args[0] === 'index') {
  const set = args[1]!;
  packet(`0-index-${set}.md`, `You are indexing what ${peopleOf(set).length} invented people saved. Do two things for each person. Use only the saves below. Do not open any other file.

1. patterns: 4 to 8 short patterns their saves show (3 to 5 when they have fewer than 10 saves). Each is one plain English sentence of at most 16 words about what this person keeps returning to, in the third person without a name, and the refs of every save that shows it (one to six refs; at least two patterns must rest on two or more saves). Every save should be under at least one pattern.
2. near: 4 to 8 pairs of saves that are related in meaning but do not say the same thing, the pairs a search by meaning would put near each other. Not near-duplicates, not unrelated. Prefer pairs saved on different days.

Write ONLY this JSON to ${resolve(ANSWERS, `0-index-${set}.json`)}:
{"<person id>":{"patterns":[{"statement":"...","saves":["S1","S4"]}],"near":[["S1","S4"]]}}

` + peopleOf(set).map(person => `# person ${person.id}\n\n${savesBlock(person, 500)}`).join('\n\n\n'));
}
