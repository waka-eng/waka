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
import { holdSharedPictures } from '../lib/shared-pictures';
import { HomeActionIcon } from './HomeActionIcon';
import type { SharedPayload } from '../lib/shares-waiting';

/**
 * Read the waiting pictures and check them by their bytes, as every picture
 * WAKA is given is checked. At most what one save holds, a link in the words
 * counted; `trouble` says why anything was left behind.
 */
export async function readSharedOffer(payload: SharedPayload, text: string, profileId: string): Promise<{ pictures: InspirationDraftMedia[]; trouble: MessageKey | null }> {
  const files = payload.pictures ? await holdSharedPictures(payload.pictures, profileId) : [];
  let trouble: MessageKey | null = payload.missed === 'others' ? 'bringOthers' : payload.missed === 'nothing' ? 'bringNothing' : payload.missed === 'full' ? 'worldShareNoSpace' : payload.missed || !files ? 'worldShareMissed'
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
  const [undrawn, setUndrawn] = useState<ReadonlySet<Blob>>(() => new Set());
  if (!pictures.length) return null;
  return <>
    <span className="waka-share-pictures" data-one={pictures.length === 1 || undefined}>
      {pictures.map((picture) => <SharedPicture key={picture.id} picture={picture} locale={locale} undrawn={Boolean(picture.blob && undrawn.has(picture.blob))}
        onUndrawn={() => { const { blob } = picture; if (blob) setUndrawn(was => new Set([...was, blob])); }} />)}
    </span>
    {/* A HEIC in a browser that cannot draw one: it still saves, and that is said once. */}
    {pictures.some(({ blob }) => blob && undrawn.has(blob)) ? <span className="jar-char-bubble-of">{t(locale, 'worldComposerPhotoPreviewFailed')}</span> : null}
  </>;
}
function SharedPicture({ picture, locale, undrawn, onUndrawn }: { picture: InspirationDraftMedia; locale: SupportedLocale; undrawn: boolean; onUndrawn: () => void }): JSX.Element | null {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!picture.blob) return;
    const made = URL.createObjectURL(picture.blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [picture.blob]);
  if (undrawn) return <span className="waka-share-undrawn" role="img" aria-label={t(locale, 'worldPhotoSpoken')}><HomeActionIcon kind="photo" /></span>;
  return url ? <img src={url} alt={t(locale, 'worldPhotoSpoken')} onError={onUndrawn} /> : null;
}
