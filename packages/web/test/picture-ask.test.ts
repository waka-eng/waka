/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * Nothing is mocked: the phone is an argument.
 *
 * With HEIC on the list an iPhone hands over HEIC, even for a PNG screenshot,
 * and no Chrome or Android draws it (2026-12-29).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { FILE_ACCEPT } from '../src/lib/api/file-accept';
import { PHOTO_ACCEPT } from '../src/lib/inspiration-photo';
import { picturesForThisPhone } from '../src/lib/picture-ask';

const phone = (userAgent: string, maxTouchPoints = 5) => ({ userAgent, maxTouchPoints });
it('asks an iPhone or an iPad for pictures every phone and laptop can draw', () => {
  for (const who of [phone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) CriOS/138'), phone('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.5 Safari/605.1.15')]) {
    expect(picturesForThisPhone(PHOTO_ACCEPT, who)).toBe('image/jpeg,image/png,image/webp,image/gif,image/avif');
    const files = picturesForThisPhone(FILE_ACCEPT, who);
    expect(files).not.toMatch(/hei[cf]/);
    expect(files).toContain('application/pdf');
  }
});
it('leaves the whole list where it is what lets a HEIC be picked', () => {
  for (const who of [phone('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0), phone('Mozilla/5.0 (Windows NT 10.0)', 10), phone('Mozilla/5.0 (Linux; Android 15)')]) expect(picturesForThisPhone(PHOTO_ACCEPT, who)).toBe(PHOTO_ACCEPT);
  expect(PHOTO_ACCEPT).toContain('.heic');
});
it('is asked where both lists are made', () => {
  for (const file of ['lib/inspiration-photo.ts', 'lib/api/file-accept.ts']) expect(readFileSync(join(__dirname, '../src', file), 'utf8')).toMatch(/ACCEPT = picturesForThisPhone\(/);
});
