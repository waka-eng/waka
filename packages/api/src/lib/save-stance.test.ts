import { describe, expect, it } from 'vitest';

import { saveVoice, unquoted } from './save-reaction-material.js';
import { judgeSaveReaction } from './save-reaction-gates.js';
import { countStances, gateStance, ownWordCount, readAmbition } from './save-stance.js';

describe('a save\'s stance, held to the person\'s own words', () => {
  it('keeps what they did or mean when they said it in their own words', () => {
    expect(gateStance('did', 'Turned down the platform-team offer.')).toBe('did');
    expect(gateStance('means', 'I want to build one chair a year by hand.')).toBe('means');
    expect(gateStance('did', '피아노 그만뒀다')).toBe('did');
  });

  it('calls a bare link, a picture or a word admiration whatever the model said', () => {
    expect(gateStance('did', 'https://example.com/slow-carpenter')).toBe('admires');
    expect(gateStance('means', '')).toBe('admires');
    expect(gateStance('did', 'wow https://example.com')).toBe('admires');
    expect(ownWordCount('He spent years https://x.y/z on it')).toBe(5);
  });

  it('drops anything but the three words, and keeps admiration as it is', () => {
    expect(gateStance('loves', 'I quit my job to build boats')).toBeNull();
    expect(gateStance(undefined, 'I quit my job')).toBeNull();
    expect(gateStance('admires', '')).toBe('admires');
  });
});

describe('a principle read by what its saves are to the person', () => {
  it('is lived when what they did is a real share of it', () => {
    expect(readAmbition({ did: 2, means: 0, admires: 3 })).toBe('lived');
    expect(readAmbition({ did: 1, means: 1, admires: 0 })).toBe('lived');
  });

  it('is reached for when it rests on admiration or intention alone', () => {
    expect(readAmbition({ did: 0, means: 1, admires: 5 })).toBe('reaching');
    expect(readAmbition({ did: 1, means: 0, admires: 4 })).toBe('reaching');
  });

  it('is never called reached for for want of reading', () => {
    expect(readAmbition({ did: 0, means: 0, admires: 1 })).toBe('unread');
    expect(readAmbition(countStances([null, undefined, 'admires']))).toBe('unread');
    expect(countStances(['did', 'admires', 'admires', null, 'x'])).toEqual({ did: 1, means: 0, admires: 2 });
  });
});

/* A shared AI chat arrives with the AI's lines quoted (`aiChatText`, web).
   Quoted lines are someone else's: they are never the person's voice, so a
   model's paragraph cannot make a save read as something the person did. */
describe('a quoted line is not the person\'s voice', () => {
  const parts = (text: string) => ({ text, reflections: [], attachments: [] });
  it('leaves only the person\'s own lines', () => {
    expect(saveVoice(parts('Should I take it?\n\n> Take the job, you clearly want to lead.\n> It pays more.'))).toBe('Should I take it?\n');
    expect(unquoted('> all of it quoted')).toBe('');
  });
  it('lets a stance stand only on what the person wrote', () => {
    expect(gateStance('did', saveVoice(parts('> I rebuilt the whole hull myself over a winter.')))).toBe('admires');
    expect(gateStance('did', saveVoice(parts('I rebuilt the hull.\n> Nice work.')))).toBe('did');
  });
  it('hears a voice note as the person\'s own words, and a page or a picture as not', () => {
    const spoken = { text: '', reflections: [], attachments: [{ type: 'audio', text: 'Found rot under the forward thwart. Good, something I can actually fix.' }] };
    expect(gateStance('did', saveVoice(spoken as never))).toBe('did');
    const page = { text: '', reflections: [], attachments: [{ type: 'link', title: 'Refastening a hull', text: 'Work one plank at a time and never pull every fastener.' }] };
    expect(gateStance('did', saveVoice(page as never))).toBe('admires');
  });
  /* A Korean student who saved a bare link was read as writing English by the
     letters of its address, so every Korean line about the page was refused. */
  it('never hears a link\'s address as the person\'s language', () => {
    expect(saveVoice(parts('https://example.com/night-bus-map'))).toBe('');
    expect(saveVoice(parts('www.example.com/a 이거 읽어 보기'))).toBe(' 이거 읽어 보기');
    expect(saveVoice(parts('https://example.com/a를 봤다'))).toBe('를 봤다');
    const said = { line: '막차를 놓친 사람들이 진짜 노선도를 그리는지도 몰라요.', anchor: '막차', connectsTo: [] };
    const link = { text: 'https://example.com/night-bus-map', reflections: [], attachments: [] };
    expect(judgeSaveReaction(said, { ground: `${link.text}\n막차가 끊긴 뒤의 도시`, voice: saveVoice(link), preferredLocale: 'ko-KR', recent: [], earlierCount: 0 })).toMatchObject({ line: said.line });
  });
});
