/**
 * COPY WORDS THAT ARE STILL COMING (2026-12-29). An iPhone lets a page write to
 * the clipboard only inside the press, and the key it is to copy has to be made
 * by the server first. So the clipboard is handed a promise in the press, and
 * the words when they come. Where a promise is not taken, they are written when
 * they are there. False when nothing was copied; it never throws.
 */
export async function copyWhenReady(words: Promise<string>): Promise<boolean> {
  try {
    if (typeof ClipboardItem === 'function' && typeof navigator.clipboard?.write === 'function') {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': words.then(said => new Blob([said], { type: 'text/plain' })) })]);
      return true;
    }
  } catch { /* the plain way, below */ }
  try { await navigator.clipboard.writeText(await words); return true; } catch { return false; }
}
