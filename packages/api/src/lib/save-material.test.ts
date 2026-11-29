/** ONE RENDERING OF A SAVE (insight goal, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY: nothing; the renderer is pure. The loader runs on
 * real SQL in hunches.db.test.ts and top-of-mind-reader.db.test.ts. */
import { describe, expect, it } from 'vitest';
import { hasSaveMaterial, renderSaveMaterial, saveSourceTexts, splitImageReading, type SaveMaterial } from './save-material.js';

const base: SaveMaterial = { id: 's1', createdAt: new Date('2026-11-20T09:00:00Z'), kind: 'note', text: '', prompt: null, reflections: [], attachments: [] };

describe('renderSaveMaterial', () => {
  it('shows the date, kind, question, words and reflections', () => {
    const out = renderSaveMaterial({ ...base, text: 'I want a job where nobody needs me after six.',
      prompt: 'What do you keep coming back to?', reflections: [{ question: 'Why now?', answer: 'Because the evenings went missing.' }] }, 400);
    expect(out.split('\n')).toEqual([
      'saved 2026-11-20 · note',
      'asked: What do you keep coming back to?',
      'their words: I want a job where nobody needs me after six.',
      'their reflection: Because the evenings went missing. (answering: Why now?)',
    ]);
  });

  it('reads an image saved alone: its words and what it shows', () => {
    const out = renderSaveMaterial({ ...base, kind: 'image', attachments: [{ type: 'image', title: null, hostname: null, name: 'a.jpg',
      text: 'Words: nothing is finished\nImage: a cracked bowl mended with gold' }] }, 400);
    expect(out).toContain('image words: nothing is finished');
    expect(out).toContain('image shows: a cracked bowl mended with gold');
    expect(hasSaveMaterial({ ...base, kind: 'image', attachments: [{ type: 'image', title: null, hostname: null, name: null, text: null }] })).toBe(false);
  });

  it('reads a link by its title and page, and a recording by its start', () => {
    const out = renderSaveMaterial({ ...base, kind: 'mixed', attachments: [
      { type: 'link', title: 'Why the best engineers delete code', hostname: 'example.test', name: null, text: 'Deleting is a skill. '.repeat(40) },
      { type: 'audio', title: null, hostname: null, name: null, text: 'I think I want a slower year.' },
    ] }, 400);
    expect(out).toContain('link: Why the best engineers delete code (example.test)');
    expect(out).toContain('page: Deleting is a skill.');
    expect(out).toContain('recording: I think I want a slower year.');
  });

  it('never exceeds its budget, and spends it on the person first', () => {
    const long = 'word '.repeat(400);
    const out = renderSaveMaterial({ ...base, text: long, attachments: [{ type: 'link', title: 'T', hostname: null, name: null, text: long }] }, 400);
    expect(out.length).toBeLessThanOrEqual(400);
    expect(out).toContain('their words: word');
    expect(out).toContain('…');
  });

  it('gives the checks exactly the person\'s words, answers and ready readings', () => {
    expect(saveSourceTexts({ ...base, text: 'Mine.', reflections: [{ question: 'q', answer: 'Answer.' }],
      attachments: [{ type: 'link', title: 'Title only', hostname: null, name: null, text: null }] })).toEqual(['Mine.', 'Answer.']);
  });
});

describe('splitImageReading', () => {
  it('reads both labels in either order, tolerating markdown', () => {
    expect(splitImageReading('**Image:** a bench\n**Words:** before they decide')).toEqual({ words: 'before they decide', scene: 'a bench' });
    expect(splitImageReading('A plain description without labels.')).toEqual({ words: null, scene: 'A plain description without labels.' });
  });
});

/* One predicate (code review, 2026-11-29): whatever the rendering writes, the
   presence check counts, a reflection with a blank answer included. */
describe('hasSaveMaterial and renderSaveMaterial agree', () => {
  it('neither counts a reflection whose answer is only spaces', () => {
    const save = { id: 's', createdAt: new Date('2026-11-01'), kind: 'note' as const, text: '', prompt: null,
      reflections: [{ question: 'Why the river?', answer: '   ' }], attachments: [] };
    expect(renderSaveMaterial(save, 400)).not.toContain('their reflection');
    expect(hasSaveMaterial(save)).toBe(false);
    const answered = { ...save, reflections: [{ question: 'Why the river?', answer: 'The sound.' }] };
    expect(renderSaveMaterial(answered, 400)).toContain('their reflection: The sound.');
    expect(hasSaveMaterial(answered)).toBe(true);
  });
});
