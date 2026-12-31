import type { ApiAttachmentSummary } from './api';
import { formatMessage, t, type SupportedLocale } from './locales';
import { timeOf } from './words';

/* Letters after an address with no space are theirs, unless they follow a path mark. */
const ADDRESS = /(?:https?:\/\/|\bwww\.)[^\s<>"'가-힣]+(?:(?<=[/=_-])[가-힣][^\s<>"']*)?/giu;
const hostOf = (address: string) => { try { return new URL(/^www\./i.test(address) ? `https://${address}` : address).hostname; } catch { return ''; } };
const SAYS = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
/**
 * AN ADDRESS IS NOBODY'S WORDS (2026-12-28; the server's half is
 * `quoted-save.ts`). A save that is only a link is said by what the link calls
 * itself once that is known; with anything written beside it, one emoji
 * included, it is said by that (`besideAddress`). Null when there is nothing better than the text.
 */
function onlyLinkTitle(text: string, attachments: readonly Pick<ApiAttachmentSummary, 'type' | 'label'>[]): string | null {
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
  return hosts.length && !SAYS.test(text.replace(ADDRESS, '')) ? hosts : null;
};

/* What an address at the end of a line is still part of: "제일 좋은 곳은 https://…",
   "read this at https://…", "나중에 읽을 것: https://…". */
const LEADS_IN = /(?:[:：→]|[가-힣](?:은|는|을|를|에서)|(?:^|\s)(?:is|are|was|were|at|from|via|see|visit|the|a|an|with|called))\s*$/iu;
/* And what follows one that opens it: "https://… 에서 봤다". */
const FOLLOWS_ON = /^\s*(?:(?:은|는|이|가|을|를|에|에서|의|로|으로|와|과|랑|도|만)(?=\s|$)|(?:is|was|has|says|said|and|or|by)\b|[,;=→])/iu;
/**
 * THEIR WORDS WITHOUT THE ADDRESS PASTED BESIDE THEM (seven months of use,
 * 2026-12-28: WAKA said "…제일 좋았다 https://…"). It goes when it stands
 * apart, on its own line or at either end of one; the link is still there as
 * its own card. In the middle of a sentence, or where the sentence leads into
 * it, it is what the sentence says and stays whole. The same rule, word for
 * word, in `quoted-save.ts`.
 */
export function besideAddress(text: string): string {
  if (!new RegExp(ADDRESS.source, 'iu').test(text) || onlyHosts(text)) return text;
  const lines: string[] = [];
  for (const line of text.split('\n')) {
    let rest = line, went = false;
    for (;;) {
      const found = [...rest.matchAll(ADDRESS)], first = found[0], last = found[found.length - 1];
      if (!first || !last) break;
      const before = rest.slice(0, last.index), after = rest.slice(last.index! + last[0].length);
      const opens = rest.slice(0, first.index), follows = rest.slice(first.index! + first[0].length);
      if (!SAYS.test(after) && !LEADS_IN.test(SAYS.test(before) ? before : lines[lines.length - 1] ?? '')) rest = before;
      else if (!SAYS.test(opens) && /^\s/u.test(follows) && !FOLLOWS_ON.test(follows)) rest = follows;
      else break;
      went = true;
    }
    if (went) rest = rest.replace(/[\s(<\[“"'·|–—-]+$/u, '').trimStart();
    if (!went || rest) lines.push(rest);
  }
  return lines.join('\n').trim();
}

/** The same for a text whose attachments may not be here: its title, else its site, never the address. */
export const linkCalls = (text: string, attachments: readonly Pick<ApiAttachmentSummary, 'type' | 'label'>[] = []) =>
  onlyLinkTitle(text, attachments) ?? (onlyHosts(text) ? linkLabels(attachments)[0] ?? onlyHosts(text)![0]?.replace(/^www\./i, '') : null) ?? besideAddress(text);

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
  if (text.trim()) return onlyLinkTitle(text, attachments) ?? (onlyHosts(text) ? linkLabels(attachments)[0] : null) ?? besideAddress(text);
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

/** The same, of a save on a list: a moment saved with no words says when it was
    pressed. `alone`: no name of the session stands over it, so that is said too. */
export function calledOnList(locale: SupportedLocale, save: { preview: string; attachments: readonly Pick<ApiAttachmentSummary, 'type' | 'label'>[]; fromProgram?: { title: string; at?: string } }, alone = false): string {
  const from = save.fromProgram;
  if (!from?.at || save.attachments.length || save.preview !== 'Inspiration') return shownPreview(locale, save.preview, save.attachments);
  return alone ? momentCalled(locale, from)! : momentAt(locale, from.at);
}
const momentAt = (locale: SupportedLocale, at: string) => formatMessage(locale, 'worldSavePreviewMoment', { time: timeOf(Date.parse(at), locale) });
/** The session and the time a moment was saved in it, on its own page; null for any other save. */
export const momentCalled = (locale: SupportedLocale, from: { title: string; at?: string } | undefined): string | null => from?.at ? `${from.title} · ${momentAt(locale, from.at)}` : null;
