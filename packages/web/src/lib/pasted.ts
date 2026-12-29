/**
 * WORDS COPIED WITH A PICTURE OF THEM ARE WORDS (2026-12-29).
 *
 * Excel, PowerPoint and Word put a picture of what was copied beside its
 * words, and every field here took the picture and dropped the words. A
 * picture copied from a web page brings something beside it too: its own
 * markup, its address, its alternative text; and a file copied from a folder
 * brings its name. Those say nothing the picture does not, so it is still a
 * picture. One rule, asked by every place that takes a paste.
 */
const ADDRESS = /^(?:https?|blob|data|file):\S+$/i;

export function wordsAreTheCopy({ words, html = '', names = [] }: { words: string; html?: string; names?: readonly string[] }): boolean {
  const lines = words.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length || lines.every((line) => ADDRESS.test(line) || names.includes(line))) return false;
  if (!/<img\b/i.test(html)) return true;
  /* only a picture in the markup: the words beside it are its alternative text */
  const page = new DOMParser().parseFromString(html, 'text/html');
  page.querySelectorAll('style, script, title').forEach((node) => node.remove());
  return Boolean(page.body.textContent?.trim());
}

/** The files a paste is about: none when it is about its words, which then go
    in by the field's own hand. */
export function pastedFiles(data: DataTransfer | null | undefined): File[] {
  const files = [...(data?.files ?? [])];
  if (!files.length) return files;
  const read = (type: string) => { try { return data!.getData(type) ?? ''; } catch { return ''; } };
  return wordsAreTheCopy({ words: read('text/plain'), html: read('text/html'), names: files.map((file) => file.name) }) ? [] : files;
}
