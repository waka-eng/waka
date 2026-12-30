/**
 * WHICH WORDS REACHED A STUDENT IS TOLD TO NOBODY (goal `broadcast-lists`,
 * "Lines from a talk"). The phrase they pressed is kept with their save, and
 * no organizer, admin, speaker, classmate or total may read it. This names
 * every file of the API that touches it, so that a new one fails here until
 * somebody has read it and written down whose eyes it is for. That the answers
 * organizers and classmates get do not change when somebody presses is proven
 * against real rows in `program-evening.db.test.ts`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). It mocks nothing: it reads the files.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const TOUCHES: Record<string, string> = {
  'db/schema-broadcasts.ts': 'the column',
  'db/schema-deleted.ts': 'their own Trash, for its month',
  'lib/deleted-shelf.ts': 'their own Trash, for its month',
  'lib/pressed-phrase.ts': 'the press itself',
  'lib/broadcast-lists.ts': 'written with the save; read back to its owner beside it (`savedFromProgram`)',
  'lib/save-material.ts': 'what a thought of their own is made from',
  'lib/signal-derivation.ts': 'what a thought of their own is made from',
  'queue/gemini.ts': 'what a thought of their own is made from',
  'lib/model-provider.ts': 'what a thought of their own is made from',
  'routes/lists.ts': 'their own press',
  'routes/inspirations-capture.ts': 'their own save',
  'routes/inspirations-editing.ts': 'gone when they rewrite the save',
  'routes/inspirations-validation.ts': 'their own save',
};
const NAMES = /pressedPhrase|pressed_phrase|pressedIn\b|pressPhrase|\bpressed\??: (?!`)|\{ pressed\b|\.pressed\b|dropLostPhrase/u;
const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((one) => one.isDirectory() ? files(join(dir, one.name)) : /(?<!\.test)\.ts$/u.test(one.name) ? [join(dir, one.name)] : []);
const read = (file: string) => readFileSync(join(SRC, file), 'utf8');

it('only the files named here touch the phrase a student pressed', () => {
  expect(files(SRC).filter((file) => NAMES.test(readFileSync(file, 'utf8'))).map((file) => relative(SRC, file)).sort()).toEqual(Object.keys(TOUCHES).sort());
});

it('in the file organizers read their lists from, it is in the save and in its owner\'s own read, and nowhere else', () => {
  const parts = read('lib/broadcast-lists.ts').split(/^(?=export |async function |function )/mu).filter((part) => NAMES.test(part)).map((part) => /(?:function|interface) (\w+)/u.exec(part)![1]);
  expect(parts.sort()).toEqual(['SaveFromProgram', 'recordBroadcastItemSaveInTx', 'savedFromProgram']);
});

it('nothing takes the whole row of a save of a line, but its owner\'s export', () => {
  for (const file of files(SRC)) {
    const text = readFileSync(file, 'utf8'), name = relative(SRC, file);
    expect(text.match(/\.select\(\)\s*\.from\(broadcastItemSaves\)/u), name).toBeNull();
    expect(text.match(/(?:to_jsonb|row_to_json)\(\s*(?:broadcast_item_saves|s|added)\s*\)/u), name).toBeNull();
    if (name !== 'lib/profile-export.ts') expect(text.match(/whole\(t\.broadcastItemSaves/u), name).toBeNull();
  }
});
