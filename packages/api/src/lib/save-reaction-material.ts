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
 *                never the words in a screenshot, on a page or in a line
 *                quoted with `>`, which are someone else's: what decides
 *                the line's language and whether a stance is theirs.
 *   saveExcerpt  a short excerpt of an earlier save, for noticing a
 *                connection.
 */
import { splitImageReading, type SaveMaterial } from './save-material.js';
import { besideAddress, onlyAddress, quotedText } from './quoted-save.js';
import { letters } from './shared-words.js';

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

/** An emoji, a letter ("꿈" is a word, "k" is not), "ㅋㅋ", a picture or a page nothing was read from:
 * there is nothing in it to answer. What its vector is near is chance, and
 * what a model says of it would fit anything. It is only saved. */
export const saysNothing = (save: Parts) => letters(saveGround(save)) < 2 && !/[가-힣\p{Script=Han}]/u.test(saveGround(save));

/** A link's address is nobody's words. Its letters are Latin, so a Korean
 * student who saved a bare link was read as writing English, and the Korean
 * line about the page was refused both times: no link of theirs was ever
 * answered (rehearsal, 2026-12-28). */
const ADDRESS = /\b(?:https?:\/\/|www\.)[^\s<>"'）)가-힣]+/giu;

/** A line quoted with `>` is someone else's: a pasted AI reply (a shared
 * chat arrives that way, `aiChatShare` on the web), a passage from a book.
 * It is ground the line may name, never the person's voice. */
export function unquoted(text: string): string {
  return text.split('\n').filter(line => !line.startsWith('>')).join('\n');
}

export function saveVoice(save: Parts): string {
  /* A voice note is the person speaking (`gemini.ts`, signal extraction): the
     reaction is only ever made for their own saves, and no door takes an
     audio file, so its transcript is their voice too. */
  return [unquoted(save.text).replace(ADDRESS, ''), ...save.reflections.map(row => row.answer),
    ...save.attachments.flatMap(row => row.type === 'audio' ? [row.text ?? ''] : [])].filter(value => value.trim()).join('\n');
}

/** What the link of a save that is only a link calls itself, else null. */
export function onlyLinkTitle(save: Parts): string | null {
  const title = save.attachments.find(row => row.type === 'link' && row.title?.trim())?.title;
  return title && onlyAddress(save.text) ? quotedText(save.text, title) : null;
}

export function saveExcerpt(save: Parts, max = 160): string {
  const titled = onlyLinkTitle(save);
  if (titled) return clip(titled, max);
  if (save.text.trim()) return clip(tidy(save.text), max);
  for (const row of save.attachments) {
    const first = readOff(row, true).map(tidy).find(Boolean);
    if (first) return clip(first, max);
  }
  return '';
}

/** How much of one is shown beside another, and so how much of it can be lit. */
export const SHOWN_SAVE_CHARS = 600;
/** The same as it is shown to the person, without the address pasted beside
    their words. A model is still given the text whole (`saveExcerpt`). */
export const shownExcerpt = (save: Parts, max = 160) => saveExcerpt({ ...save, text: besideAddress(save.text) }, max);

/** Whose words `saveExcerpt` returns: the person's own text ('own'), words
    really in what they saved (read off a picture, a link's title or page, a
    recording: 'read'), or a machine's description of a picture that holds
    no words ('scene'). Null when the excerpt is empty. A scene is nobody's
    words, so code never matches it against another save (`shared-words.ts`). */
export function saveExcerptSource(save: Parts): 'own' | 'read' | 'scene' | null {
  if (onlyLinkTitle(save)) return 'read';
  if (save.text.trim()) return 'own';
  for (const row of save.attachments) {
    const at = readOff(row, true).map(tidy).findIndex(Boolean);
    if (at >= 0) return row.type === 'image' && at === 1 ? 'scene' : 'read';
  }
  return null;
}
