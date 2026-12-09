import { describe, expect, it } from 'vitest';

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
