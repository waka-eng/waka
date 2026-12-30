/**
 * AN IPHONE IS ASKED FOR PICTURES WITHOUT HEIC (2026-12-29).
 *
 * What a file field accepts decides what an iPhone hands over. With HEIC on
 * the list, a camera photo comes as HEIC, and since iOS 17 even a JPEG or a
 * PNG screenshot is turned into one on the way (WebKit bug 303803). No Chrome
 * and no Android draws HEIC, so the picture was blank on a laptop and for
 * everybody it was shared with. Without it the picker still shows every photo
 * and hands over a JPEG or the PNG it was. Anywhere else the full list stays:
 * there it is what lets a HEIC file be picked at all.
 */
export function picturesForThisPhone(accept: string, who?: Device): string {
  return onAnIphone(who) ? accept.split(',').filter(one => !/hei[cf]$/.test(one)).join(',') : accept;
}

type Device = Pick<Navigator, 'userAgent' | 'maxTouchPoints'>;
/** An iPhone or an iPad. An iPad says it is a Mac, and no Mac has a touch screen. */
export function onAnIphone(who: Device | undefined = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  return who !== undefined && (/\b(?:iPhone|iPad|iPod)\b/.test(who.userAgent) || (/\bMacintosh\b/.test(who.userAgent) && who.maxTouchPoints > 1));
}
