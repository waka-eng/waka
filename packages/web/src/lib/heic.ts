/**
 * AN IPHONE'S OWN PHOTO, IN ANY BROWSER. Safari draws HEIC; no other browser
 * does, and what was saved from an iPhone stood blank there. Asked once, and
 * only when there is a HEIC photo to show: this browser is handed a tiny one
 * and either draws it or does not. Never read from the browser's name.
 *
 * A saved photo's JPEG is the server's (`fetchAttachmentUrl`). One not saved
 * yet is looked at through `seenPicture`: sent as it would be uploaded, its
 * place and device off, and given back small. Nothing of it is stored.
 */
import { useEffect, useState } from 'react';

import { cleanedForUpload } from './clean-upload';
import { fetchSeenPicture } from './api/attachments';

const TINY = 'data:image/heic;base64,AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABhm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAOZpcHJwAAAAxWlwY28AAAATY29scm5jbHgAAgACAAaAAAAADGNsbGkAywBAAAAAFGlzcGUAAAAAAAAAMAAAACAAAAAJaXJvdAAAAAAQcGl4aQAAAAADCAgIAAAAcWh2Y0MBA3AAAACwAAAAAAAe8AD8/fj4AAALA6AAAQAXQAEMAf//A3AAAAMAsAAAAwAAAwAecCShAAEAI0IBAQNwAAADALAAAAMAAAMAHqAUIEHBzCOIe5FlU3AgIGAIogABAAlEAcBhcshEU2QAAAAZaXBtYQAAAAAAAAABAAEGgQIDBYaEAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAAboAAAB4AAAAAW1kYXQAAAAAAAAAiAAAAHQoAa+j2oBGfgsqXiqnMelLf0GcDwU3GtNMb6tC9QVSLMw7RMJ+nYNbQ26exScjEh7EtFgimFnyoiy1kQtL9fWVuFTTRqRV2K0DamxWPFHUk1Kc16b5X2l+wX//1N2uDW/oIi/j/7T6r2LyYfQCnfwpmNX4/w==';
/** `SEEN_BYTES` on the server. */
const SEEN_BYTES = 4_400_000;
const WAIT_MS = 3_000;

let draws: Promise<boolean> | undefined;
export function drawsHeic(): Promise<boolean> {
  return draws ??= new Promise(resolve => {
    const image = new Image(), late = setTimeout(() => resolve(false), WAIT_MS);
    const say = (does: boolean) => { clearTimeout(late); resolve(does); };
    image.onload = () => say(image.naturalWidth > 0);
    image.onerror = () => say(false);
    image.src = TINY;
  });
}

const isHeic = (picture: Blob) => /^image\/hei[cf]$/i.test(picture.type);
/** Each photo is asked for once, however many places show it. */
const seen = new WeakMap<Blob, Promise<Blob | null>>();
const have = new WeakMap<Blob, Blob>();
function seenPicture(picture: Blob): Promise<Blob | null> {
  let asked = seen.get(picture);
  if (!asked) {
    asked = (async () => {
      const clean = await cleanedForUpload(picture);
      return clean.size > SEEN_BYTES ? null : fetchSeenPicture(clean);
    })().then(made => { if (made) have.set(picture, made); return made; }, () => { seen.delete(picture); return null; });
    seen.set(picture, asked);
  }
  return asked;
}
/** What was already shown of a photo this browser cannot draw, else the photo. */
export const drawnAs = (picture: Blob): Blob => have.get(picture) ?? picture;

/** An address for a picture held here and not saved yet. `failed`: this browser has no way to show it. */
export function usePictureUrl(picture: Blob | undefined): { url: string; failed: boolean; onError: () => void } {
  const [state, setState] = useState({ url: '', failed: false });
  useEffect(() => {
    setState({ url: '', failed: false });
    if (!picture || typeof URL.createObjectURL !== 'function') return;
    let made = '', gone = false;
    const show = (blob: Blob) => { if (!gone) setState({ url: made = URL.createObjectURL(blob), failed: false }); };
    if (!isHeic(picture)) show(picture);
    else void drawsHeic().then(async does => {
      const blob = does ? picture : gone ? null : await seenPicture(picture);
      if (blob) show(blob); else if (!gone) setState({ url: '', failed: true });
    });
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [picture]);
  return { ...state, onError: () => setState({ url: '', failed: true }) };
}
