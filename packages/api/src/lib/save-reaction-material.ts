/**
 * ═══ WHAT A REACTION MAY QUOTE, AND WHICH LANGUAGE IT SPEAKS ═════════════
 *
 * The save itself is rendered by the shared `renderSaveMaterial`
 * (`save-material.ts`), the same view the reading, its judges and the hunch
 * read. These three helpers sit beside it for the save reaction only:
 *
 *   saveGround   the save's own words and what was read off it (an image's
 *                words and scene, a link's title and page): what the line's
 *                nouns must come from (`gateSaveReaction`).
 *   saveVoice    the person's OWN words only (their caption and answers),
 *                never the words in a screenshot or on a page, which are
 *                someone else's: what decides the line's language.
 *   saveExcerpt  a short excerpt of an earlier save, for noticing a
 *                connection.
 */
import { splitImageReading, type SaveMaterial } from './save-material.js';

const clip = (value: string, max: number) => value.length > max ? `${value.slice(0, max).trimEnd()}…` : value;
const tidy = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

type Parts = Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>;

function readOff(row: SaveMaterial['attachments'][number], withScene: boolean): string[] {
  if (row.type === 'image') {
    if (!row.text) return [];
    const { words, scene } = splitImageReading(row.text);
    const said = words && !/^none\.?$/i.test(words.trim()) ? words : '';
    return [said, withScene ? scene ?? '' : ''];
  }
  if (row.type === 'link') return [row.title ?? '', row.text ?? ''];
  if (row.type === 'audio') return [row.text ?? ''];
  return [row.name ?? '', row.text ?? ''];
}

export function saveGround(save: Parts): string {
  return [save.text, ...save.reflections.map(row => row.answer), ...save.attachments.flatMap(row => readOff(row, true))]
    .filter(value => value.trim()).join('\n');
}

export function saveVoice(save: Parts): string {
  return [save.text, ...save.reflections.map(row => row.answer)].filter(value => value.trim()).join('\n');
}

export function saveExcerpt(save: Parts, max = 160): string {
  if (save.text.trim()) return clip(tidy(save.text), max);
  for (const row of save.attachments) {
    const first = readOff(row, true).map(tidy).find(Boolean);
    if (first) return clip(first, max);
  }
  return '';
}
