/**
 * What a decorated picture can be made of: the person's own lines, whole, and
 * their own photos. Read once the plain picture stands, a few at a time.
 * Newest first and in no other order: which of them is used is theirs to press.
 */
import { onlyAttachments } from '../components/SavedPhoto';
import { fetchAttachmentUrl, fetchInspiration, type ApiInspiration } from './api';
import type { Inspiration } from './data';
import { phraseOf, type Phrase } from './phrase-of';

export interface OwnPhrase extends Phrase { id: string }
export interface OwnPhoto { id: string; /** The inspiration it came with. */ from: string; ms: number }

/** Written by the person. Beside a link the words may be the page's, and an agent's are its own. */
const theirs = ({ source, kind, preview, attachments }: Inspiration) => source === 'app' && kind !== 'audio' && preview.trim() !== '' && !onlyAttachments(preview, attachments) && attachments.every(item => item.type === 'image');
const cut = (preview: string) => /…$/.test(preview);
/** True when a line of theirs can stand in a picture, as far as the list knows. */
export const hasPhrase = (rows: readonly Inspiration[]) => rows.some(row => theirs(row) && phraseOf(row.preview.replace(/[^.!?。]*…$/, '')) !== null);

/** Newest first. A picture with words in it is a page or a chat: they would fight the line, and may be somebody else's. */
export function ownPhotos(rows: readonly Inspiration[]): OwnPhoto[] {
  return [...rows].filter(row => row.source === 'app').sort((a, b) => b.capturedMs - a.capturedMs)
    .flatMap(row => row.attachments.filter(item => item.type === 'image' && !item.readLine).map(item => ({ id: item.id, from: row.id, ms: row.capturedMs })));
}

const HARD_ENOUGH = 24;
export type PhraseReader = ReturnType<typeof phraseReader>;
export function phraseReader(rows: readonly Inspiration[], profile?: string) {
  const opened = new Map<string, Promise<ApiInspiration | null>>();
  let missed = false;
  const open = (id: string) => {
    const had = opened.get(id) ?? fetchInspiration(id, profile ? { profile } : {}).catch(() => { opened.delete(id); missed = true; return null; });
    opened.set(id, had);
    return had;
  };
  /** Down a list, three at a time, until there are enough. */
  function few<Row, One>(order: readonly Row[], read: (row: Row) => Promise<One | null>, same: (a: One, b: One) => boolean) {
    const found: One[] = [];
    let next = 0, reading: Promise<void> = Promise.resolve();
    /* After that many with nothing to offer, there is nothing to offer. */
    const ended = () => next >= order.length || (!found.length && next >= HARD_ENOUGH);
    return { ended, ready(count: number): Promise<readonly One[]> {
      reading = reading.then(async () => {
        /* Asked again after nothing came at all: from the start. */
        if (missed && !found.length) { next = 0; missed = false; }
        while (found.length < count && !ended()) {
          const some = order.slice(next, next + 3), came = await Promise.all(some.map(read));
          next += some.length;
          for (const one of came) if (one && !found.some(had => same(had, one))) found.push(one);
        }
      });
      return reading.then(() => [...found]);
    } };
  }
  const own = [...rows].filter(theirs).sort((a, b) => b.capturedMs - a.capturedMs).filter(row => cut(row.preview) || phraseOf(row.preview) !== null);
  const lines = few(own, async ({ id }): Promise<OwnPhrase | null> => {
    const whole = await open(id);
    /* Unsaid by the server is no. And a line of WAKA's they took in a chat is not one they wrote. */
    const phrase = whole?.fitToShow && whole.conversationOrigin?.authorship !== 'adopted' ? phraseOf(whole.text) : null;
    return phrase && { id, ...phrase };
  }, (a, b) => a.text === b.text);
  const pictures = ownPhotos(rows), photos = few(pictures, async photo => ((await open(photo.from))?.fitToShow ? photo : null), (a, b) => a.id === b.id);
  return { ready: lines.ready, ended: lines.ended, photos: photos.ready, photosEnded: photos.ended,
    /** The photo a line was saved with. */
    photoOf: (from: string) => pictures.find(photo => photo.from === from) ?? null };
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
