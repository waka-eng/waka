/**
 * ═══ A SAVE, AS PLAIN MATERIAL A MODEL CAN READ ══════════════════════════
 *
 * The minimal renderer the save reaction needs: the person's words, their
 * answers, and what was read off each attachment (an image's words and
 * scene, a link's title and excerpt, the start of a transcript, a file's
 * name), plus the question WAKA asked when the save was an answer to it.
 *
 * SWAP NOTE: a shared `renderSaveMaterial` is planned on
 * `insight/reader-sees-saves` and was not on dev when this was written
 * (2026-11-28). This module keeps the same name and a plain input so the
 * shared one can replace it with a one-line import change.
 */
export interface SaveMaterialAttachment {
  type: 'link' | 'image' | 'audio' | 'file';
  status: string | null;
  text: string | null;
  title?: string | null;
  description?: string | null;
  siteName?: string | null;
  hostname?: string | null;
  name?: string | null;
}
export interface SaveMaterialInput {
  text: string;
  /** The question WAKA asked, when the save answered one (onboarding). */
  prompt?: string | null;
  reflections?: Array<{ question: string; answer: string | null }>;
  attachments?: SaveMaterialAttachment[];
}

const clip = (value: string, max: number) => value.length > max ? `${value.slice(0, max).trimEnd()}…` : value;
const tidy = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim();

/** "Words: …" and "Image: …" are the two parts an image reading is stored as. */
function imageParts(text: string): { words: string; scene: string } {
  const words = /(?:^|\n)\s*[*#_>]*\s*words\s*[*_]*\s*:\s*(.*?)(?=\n\s*[*#_>]*\s*image\s*[*_]*\s*:|$)/is.exec(text)?.[1] ?? '';
  const scene = /(?:^|\n)\s*[*#_>]*\s*image\s*[*_]*\s*:\s*(.*?)(?=\n\s*[*#_>]*\s*words\s*[*_]*\s*:|$)/is.exec(text)?.[1] ?? '';
  if (!words && !scene) return { words: '', scene: tidy(text) };
  return { words: /^none\.?$/i.test(tidy(words)) ? '' : tidy(words), scene: tidy(scene) };
}

/** One attachment's readable lines; nothing when nothing was read. */
function attachmentLines(row: SaveMaterialAttachment): string[] {
  const ready = row.status === 'ready' && row.text?.trim() ? row.text : '';
  if (row.type === 'link') {
    const title = tidy(row.title), site = tidy(row.siteName) || tidy(row.hostname);
    const excerpt = tidy(ready) || tidy(row.description);
    return [
      ...(title ? [`Link title: ${clip(title, 200)}${site ? ` (${clip(site, 60)})` : ''}`] : site ? [`Link from: ${clip(site, 60)}`] : []),
      ...(excerpt ? [`Link excerpt: ${clip(excerpt, 500)}`] : []),
    ];
  }
  if (row.type === 'image') {
    if (!ready) return [];
    const { words, scene } = imageParts(ready);
    return [...(words ? [`Words in the image: ${clip(words, 400)}`] : []), ...(scene ? [`The image shows: ${clip(scene, 300)}`] : [])];
  }
  if (row.type === 'audio') return ready ? [`Voice recording starts: ${clip(tidy(ready), 400)}`] : [];
  return tidy(row.name) ? [`File: ${clip(tidy(row.name), 120)}`] : [];
}

export function renderSaveMaterial(input: SaveMaterialInput): string {
  const answers = (input.reflections ?? []).filter(row => row.answer?.trim()).slice(-3);
  return [
    ...(input.prompt?.trim() ? [`WAKA asked: ${clip(tidy(input.prompt), 300)}`] : []),
    ...(input.text.trim() ? [`Their words: ${clip(input.text.trim(), 1_500)}`] : []),
    ...answers.map(row => `Asked "${clip(tidy(row.question), 200)}", they answered: ${clip(tidy(row.answer), 400)}`),
    ...(input.attachments ?? []).slice(0, 4).flatMap(attachmentLines),
  ].join('\n');
}

/** A short excerpt of an earlier save, for noticing a connection. */
export function saveExcerpt(input: SaveMaterialInput, max = 160): string {
  if (input.text.trim()) return clip(tidy(input.text), max);
  const first = (input.attachments ?? []).flatMap(attachmentLines)[0];
  return first ? clip(first, max) : '';
}

/** The save's own words and what was read off it: what a reaction may quote. */
export function saveGround(input: SaveMaterialInput): string {
  return [input.text, ...(input.reflections ?? []).map(row => row.answer ?? ''),
    ...(input.attachments ?? []).flatMap(row => {
      const ready = row.status === 'ready' ? row.text ?? '' : '';
      const read = row.type === 'image' && ready ? Object.values(imageParts(ready)).join('\n') : ready;
      return [row.title ?? '', row.description ?? '', row.name ?? '', read];
    })]
    .filter(Boolean).join('\n');
}

/** The words a person or an author wrote, without a machine's description of
    a picture: what decides which language a reaction is said in. */
export function saveVoice(input: SaveMaterialInput): string {
  return [input.text, ...(input.reflections ?? []).map(row => row.answer ?? ''),
    ...(input.attachments ?? []).flatMap(row => {
      const ready = row.status === 'ready' ? row.text ?? '' : '';
      if (row.type === 'image') return [ready ? imageParts(ready).words : ''];
      return [row.title ?? '', row.description ?? '', ready];
    })]
    .filter(Boolean).join('\n');
}
