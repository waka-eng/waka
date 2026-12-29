/**
 * ONE OF THEIR OWN, TO ONE PERSON THEY KNOW (2026-12-29). The one way anything sends an
 * inspiration's words to somebody: the phone's own share sheet, and nothing in it but
 * those words. No name of WAKA, no link, no "sent from": it is theirs to say.
 *
 * A page of ours for the friend (`WAKA_PASS_IT_ON`) can take its place here, for every
 * button that calls this.
 *
 *   sent    they chose somebody or some app; where it went is not known to us
 *   copied  no share sheet here: the words are on the clipboard
 *   left    they closed the sheet, or nothing could be done: nothing is said or kept
 */
export type Sent = 'sent' | 'copied' | 'left';

export async function sendToOne(words: string): Promise<Sent> {
  const text = words.trim();
  if (!text) return 'left';
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ text }); return 'sent'; }
    catch (reason) { if (reason instanceof Error && reason.name === 'AbortError') return 'left'; }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'left'; }
}
