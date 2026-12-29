/**
 * What a decorated picture can be made of: the person's own lines, whole, and
 * their own photos. Read once the plain picture stands, a few at a time.
 */
import { onlyAttachments } from '../components/SavedPhoto';
import { fetchAttachmentUrl, fetchInspiration, type ApiInspiration } from './api';
import type { Inspiration } from './data';
import { phraseOf, type Phrase } from './phrase-of';

export interface OwnPhrase extends Phrase { id: string }
/** An inspiration the thought in the bubble stands on, and what it quoted from it. */
export interface Near { id: string; quote?: string | null }

/** Written by the person. Beside a link the words may be the page's, and an agent's are its own. */
const theirs = ({ source, kind, preview, attachments }: Inspiration) => source === 'app' && kind !== 'audio' && preview.trim() !== '' && !onlyAttachments(preview, attachments) && attachments.every(item => item.type === 'image');
const cut = (preview: string) => /…$/.test(preview);
/** True when a line of theirs can stand in a picture, as far as the list knows. */
export const hasPhrase = (rows: readonly Inspiration[]) => rows.some(row => theirs(row) && phraseOf(row.preview.replace(/[^.!?。]*…$/, '')) !== null);

/** Newest first. A picture with words in it is a page or a chat: they would fight the line, and may be somebody else's. */
export function ownPhotos(rows: readonly Inspiration[], most = 12): { id: string; from: string }[] {
  return [...rows].filter(row => row.source === 'app').sort((a, b) => b.capturedMs - a.capturedMs)
    .flatMap(row => row.attachments.filter(item => item.type === 'image' && !item.readLine).map(item => ({ id: item.id, from: row.id }))).slice(0, most);
}

const HARD_ENOUGH = 24;
export type PhraseReader = ReturnType<typeof phraseReader>;
/** The words written with the photo, then what the thought stands on, then newest first; `ready(n)` reads until there are that many. */
export function phraseReader(rows: readonly Inspiration[], near: readonly Near[], beside: string | null, profile?: string) {
  const own = [...rows].filter(theirs).sort((a, b) => b.capturedMs - a.capturedMs), quotes = new Map(near.map(({ id, quote }) => [id, quote] as const)), stoodOn = near.map(({ id }) => id);
  const rank = (row: Inspiration) => (row.id === beside ? -1 : quotes.has(row.id) ? stoodOn.indexOf(row.id) : near.length);
  const order = own.map((row, at) => ({ row, at })).sort((a, b) => rank(a.row) - rank(b.row) || a.at - b.at).map(({ row }) => row).filter(row => cut(row.preview) || phraseOf(row.preview) !== null);
  const found: OwnPhrase[] = [];
  let next = 0, missed = false, reading: Promise<void> = Promise.resolve();
  const opened = new Map<string, Promise<ApiInspiration | null>>();
  const open = (id: string) => {
    const had = opened.get(id) ?? fetchInspiration(id, profile ? { profile } : {}).catch(() => { opened.delete(id); missed = true; return null; });
    opened.set(id, had);
    return had;
  };
  const read = async ({ id }: Inspiration): Promise<OwnPhrase | null> => {
    const whole = await open(id);
    /* A line of WAKA's they took in a chat is not a line they wrote. */
    const phrase = whole?.fitToShow && whole.conversationOrigin?.authorship !== 'adopted' ? phraseOf(whole.text, quotes.get(id)) : null;
    return phrase && !found.some(had => had.text === phrase.text) ? { id, ...phrase } : null;
  };
  return {
    found,
    /** A photo stands behind WAKA only when nothing written with it is a hard thing. The server says which; unsaid is no. */
    fit: async (id: string) => (await open(id))?.fitToShow === true,
    ready(count: number): Promise<OwnPhrase[]> {
      reading = reading.then(async () => {
        /* Asked again after nothing came at all: from the start. */
        if (missed && !found.length) { next = 0; missed = false; }
        /* After that many with nothing to hold up, there is nothing to hold up. */
        while (found.length < count && next < order.length && (found.length || next < HARD_ENOUGH)) {
          const some = order.slice(next, next + 3);
          next += some.length;
          for (const phrase of await Promise.all(some.map(read))) if (phrase && !found.some(had => had.text === phrase.text)) found.push(phrase);
        }
      });
      return reading.then(() => found);
    },
  };
}

/** Taken as bytes, since a picture drawn from another site's address can never be handed on. */
export async function openPhoto(id: string): Promise<HTMLImageElement> {
  const bytes = await fetch((await fetchAttachmentUrl(id)).split('#')[0]!);
  if (!bytes.ok) throw new Error('The photo did not come');
  return drawable(await bytes.blob());
}
export async function drawable(blob: Blob): Promise<HTMLImageElement> {
  const link = URL.createObjectURL(blob), image = new Image();
  image.src = link;
  try { await image.decode(); return image; } finally { URL.revokeObjectURL(link); }
}
