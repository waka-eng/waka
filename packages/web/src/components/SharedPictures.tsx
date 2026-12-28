/**
 * THE PICTURES A SHARE BROUGHT, in WAKA's bubble, before anything is saved:
 * exactly what "Just save it" will keep (`ShareArrival`, `share-worker`).
 */
import { useEffect, useState } from 'react';

import { t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { inspectInspirationPhoto, PhotoRefused } from '../lib/inspiration-photo';
import { inspirationInputMedia } from '../lib/inspiration-input';
import { KEEP_FILE_LIMIT } from '../lib/keep-ready';
import type { InspirationDraftMedia } from '../lib/inspiration-draft-store';
import { takeSharedPictures } from '../lib/shared-pictures';
import type { SharedPayload } from './ShareArrival';

/**
 * Take the waiting pictures up and check them by their bytes, as every picture
 * WAKA is given is checked. At most what one save holds, a link in the words
 * counted; `trouble` says why anything was left behind.
 */
export async function takeSharedOffer(payload: SharedPayload, text: string): Promise<{ pictures: InspirationDraftMedia[]; trouble: MessageKey | null }> {
  const files = payload.pictures ? await takeSharedPictures(payload.pictures) : [];
  let trouble: MessageKey | null = payload.missed === 'full' ? 'worldShareNoSpace' : payload.missed || !files ? 'worldShareMissed'
    : payload.left === 'large' ? 'worldPhotoTooLarge' : payload.left === 'many' ? 'worldComposerTooManyFiles' : null;
  const pictures: InspirationDraftMedia[] = [];
  for (const file of files ?? []) {
    try {
      const blob = await inspectInspirationPhoto(file);
      pictures.push({ id: crypto.randomUUID(), type: 'image', ...(blob.name ? { name: blob.name.slice(0, 255) } : {}), blob });
    } catch (reason) { trouble = reason instanceof PhotoRefused ? reason.reason : 'worldShareMissed'; }
  }
  const places = KEEP_FILE_LIMIT - inspirationInputMedia(text, []).length;
  if (pictures.length > places) trouble ??= 'worldComposerTooManyFiles';
  return { pictures: pictures.slice(0, places), trouble };
}

export function SharedPictures({ pictures, locale }: { pictures: InspirationDraftMedia[]; locale: SupportedLocale }): JSX.Element | null {
  if (!pictures.length) return null;
  return <span className="waka-share-pictures" data-one={pictures.length === 1 || undefined}>
    {pictures.map((picture) => <SharedPicture key={picture.id} picture={picture} locale={locale} />)}
  </span>;
}
function SharedPicture({ picture, locale }: { picture: InspirationDraftMedia; locale: SupportedLocale }): JSX.Element | null {
  const [url, setUrl] = useState('');
  const [undrawn, setUndrawn] = useState(false);
  useEffect(() => {
    if (!picture.blob) return;
    const made = URL.createObjectURL(picture.blob);
    setUrl(made); setUndrawn(false);
    return () => URL.revokeObjectURL(made);
  }, [picture.blob]);
  /* A HEIC on a phone that cannot draw one: it still saves, and says so. */
  if (undrawn) return <span className="jar-char-bubble-of">{t(locale, 'worldComposerPhotoPreviewFailed')}</span>;
  return url ? <img src={url} alt={t(locale, 'worldPhotoSpoken')} onError={() => setUndrawn(true)} /> : null;
}
