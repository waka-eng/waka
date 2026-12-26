/**
 * ═══ ONE BOX: WHERE THE WORDS GO (founder, 2026-12-26) ═══════════════════
 *
 * "One box, save by default; a question mark or an open chat sends to chat."
 * Home's bar is the one place to type. What is typed is SAVED unless it is a
 * question put to WAKA, and this is the whole of how that is told: the words
 * end in a question mark, half-width or full-width, in either language.
 *
 * WHAT IS NOT GUESSED. A Korean question ending with no mark ("…할까",
 * "…인가요") is not read as one: the same endings close statements and
 * quotes, and a wrong guess sends a thought somewhere it was not meant to
 * go. A mark in the middle (a quote followed by more words, a link's query)
 * is a save; so is a link standing alone, whatever it ends in; so is a
 * quoted question, whose last character is its closing quote.
 *
 * THE RULE ONLY CHOOSES A DEFAULT. The bar shows which it is before the
 * press, and one press there turns it over (`HomeBar`).
 */
export type BarSend = 'save' | 'chat';

/** One address and nothing else: no space in it, and it opens like a link. */
const A_LINK_ALONE = /^(?:https?:\/\/|www\.)\S+$/i;

/** Where words typed in home's bar go when nobody has said otherwise. */
export function barSendFor(text: string): BarSend {
  const words = text.trim();
  if (!/[?？]$/.test(words)) return 'save';
  /* A mark with nothing asked before it is not a question. */
  if (!/[^?？\s]/.test(words)) return 'save';
  if (A_LINK_ALONE.test(words)) return 'save';
  return 'chat';
}
