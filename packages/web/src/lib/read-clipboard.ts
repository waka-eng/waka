/**
 * WHAT IS ON THE CLIPBOARD, IN ONE READ (2026-12-29). An iPhone gives it once
 * for one press, after its own "Paste" is pressed. This asked a second time
 * for the words; the second was refused, and "paste" pasted nothing.
 */
import { wordsAreTheCopy } from './pasted';

export async function readClipboard(): Promise<{ pictures: File[]; words: string }> {
  const pictures: File[] = [];
  let words = '', html = '';
  for (const item of await navigator.clipboard.read()) for (const type of item.types) {
    if (type.startsWith('image/')) pictures.push(new File([await item.getType(type)], '', { type }));
    /* an address copied in Safari may come as nothing but an address */
    else if (type === 'text/plain' || (type === 'text/uri-list' && !words)) words = (await (await item.getType(type)).text()).trim();
    /* what tells words copied with a picture of them from a picture with its own markup (`pasted`) */
    else if (type === 'text/html') html = await item.getType(type).then((part) => part.text()).catch(() => '');
  }
  return { pictures: wordsAreTheCopy({ words, html }) ? [] : pictures, words };
}
