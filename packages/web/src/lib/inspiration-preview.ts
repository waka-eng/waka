import type { ApiAttachmentSummary } from './api';
import { t, type SupportedLocale } from './locales';

/* Letters after an address with no space are theirs, unless they follow a path mark. */
const ADDRESS = /(?:https?:\/\/|\bwww\.)[^\s<>"'가-힣]+(?:(?<=[/=_-])[가-힣][^\s<>"']*)?/giu;
const hostOf = (address: string) => { try { return new URL(/^www\./i.test(address) ? `https://${address}` : address).hostname; } catch { return ''; } };
/**
 * AN ADDRESS IS NOBODY'S WORDS (2026-12-28; the server's half is
 * `quoted-save.ts`). A save that is only a link is said by what the link calls
 * itself once that is known; anything written beside it, one emoji included,
 * and it is said as written. Null when there is nothing better than the text.
 */
export function onlyLinkTitle(text: string, attachments: readonly Pick<ApiAttachmentSummary, 'type' | 'label'>[]): string | null {
  const hosts = onlyHosts(text);
  if (!hosts) return null;
  const bare = (name: string) => name.replace(/^www\./i, '').toLowerCase();
  return linkLabels(attachments).find(label => !hosts.some(host => bare(host) === bare(label))) ?? null;
}
const linkLabels = (attachments: readonly Pick<ApiAttachmentSummary, 'type' | 'label'>[]) => attachments.filter(item => item.type === 'link')
  .map(item => item.label.trim()).filter(label => label && !/^https?:\/\//i.test(label));
/** The sites of a text that is addresses and nothing they said; null when they said anything. */
const onlyHosts = (text: string) => {
  const hosts = (text.match(ADDRESS) ?? []).map(hostOf);
  return hosts.length && !/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text.replace(ADDRESS, '')) ? hosts : null;
};

/** The same for a text whose attachments may not be here: its title, else its site, never the address. */
export const linkCalls = (text: string, attachments: readonly Pick<ApiAttachmentSummary, 'type' | 'label'>[] = []) =>
  onlyLinkTitle(text, attachments) ?? (onlyHosts(text) ? linkLabels(attachments)[0] ?? onlyHosts(text)![0]?.replace(/^www\./i, '') : null) ?? text;

/** THE STORED NAME, NEVER THE DRAWN ONE (2026-12-28): this label is English
 * on purpose. It is written into loaded rows and compared against
 * (`onlyAttachments`), so it must not change when the language does. A place
 * that DRAWS it goes through `shownPreview` below.
 *
 * A LINK THAT NEVER SAID ITS TITLE IS ITS SITE (2026-12-28), as one saved
 * with no text always was: a list row stood as the whole address.
 *
 * A readable label when the author saved media without a note. Never turn
 * filenames, object keys or model descriptions into the person's own words. */
export function inspirationPreview(text: string, attachments: Pick<ApiAttachmentSummary, 'type' | 'label'>[] = []) {
  if (text.trim()) return onlyLinkTitle(text, attachments) ?? (onlyHosts(text) ? linkLabels(attachments)[0] : null) ?? text;
  const counts = {image:0,audio:0,link:0,file:0};
  for (const item of attachments) counts[item.type] += 1;
  if (attachments.length === 1 && attachments[0]?.type === 'link') {
    const label = attachments[0].label;
    if (/^https?:\/\//i.test(label)) {
      try { return new URL(label).hostname; } catch { return 'Saved link'; }
    }
    return label.trim() || 'Saved link';
  }
  return [counts.image ? `${counts.image === 1 ? 'Photo' : `${counts.image} photos`}` : '',
    counts.audio ? `${counts.audio === 1 ? 'Recording' : `${counts.audio} recordings`}` : '',
    counts.link ? `${counts.link === 1 ? 'Link' : `${counts.link} links`}` : '',
    counts.file ? `${counts.file === 1 ? 'File' : `${counts.file} files`}` : ''].filter(Boolean).join(' · ') || 'Inspiration';
}

const KIND = /^(?:(Photo|Recording|Link|File)|\d+ (photo|recording|link|file)s)$/;
const WORD = { photo: 'worldSavePreviewPhoto', recording: 'worldSavePreviewRecording', link: 'worldSavePreviewLink', file: 'worldSavePreviewFile' } as const;

/**
 * WHAT A SAVE WITH NO WORDS IS CALLED ON SCREEN (2026-12-28, founder, circling
 * "Inspiration" in a Korean list). `inspirationPreview` names such a save in
 * English ("Photo", "3 photos", "Saved link", "Inspiration") and that name is
 * stored on the row, so a Korean list, search and card showed English, with a
 * count ("states render, numerals never"). Every place that draws a preview
 * passes it through here: the stored name is said in the reader's language,
 * as what it is and not how many (사진, 녹음, 링크, 파일); anything else, which
 * is the person's own words, a link's title or its host, is returned as is.
 *
 * Give the save's attachments wherever they are known: then only a preview
 * that really is the stored name is translated, and a person who wrote the
 * one word "Photo" keeps it. Without them (a citation, an evidence row) the
 * shape of the name decides.
 */
export function shownPreview(locale: SupportedLocale, preview: string, attachments?: readonly Pick<ApiAttachmentSummary, 'type' | 'label'>[]): string {
  if (attachments && preview !== inspirationPreview('', [...attachments])) return preview;
  if (preview === 'Inspiration') return t(locale, 'worldSavePreviewNothing');
  if (preview === 'Saved link') return t(locale, 'worldSavePreviewLink');
  const parts = preview.split(' · ').map(part => KIND.exec(part));
  if (!parts.length || parts.some(part => !part)) return preview;
  return parts.map(part => t(locale, WORD[(part![1] ?? part![2])!.toLowerCase() as keyof typeof WORD])).join(' · ');
}
