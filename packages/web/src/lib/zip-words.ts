/**
 * ═══ THE WORDS IN A ZIP, READ ON THE DEVICE (2026-12-29) ══════════════════
 *
 * KakaoTalk hands over a .zip when a chat holds photos. The text files in it
 * are taken out here, by the browser's own unpacker, and go on as if each had
 * been chosen. Nothing else in it is opened, and nothing is sent.
 *
 * WHAT A ZIP SAYS OF ITSELF IS NEVER BELIEVED. A few kilobytes can unpack to
 * gigabytes under a header that says otherwise, so what comes out is counted
 * as it comes and stops at the limit, over all the files together. It is read
 * by parts: a zip of a thousand photos is never held in memory.
 *
 * ALL OF THE WORDS OR NONE. One text that is locked, broken or past a limit,
 * or a zip inside the zip, and none of it is read: half a chat may be the half
 * that hides who else was in it. A name that climbs out of its folder is no
 * phone's doing, and turns the whole zip away too.
 */
import { attachmentFileContentType } from "./api/file-accept";

/** As much as one text file may hold when it is chosen by itself. */
export const ZIP_MAX_UNPACKED = 25 * 1024 * 1024;
export const ZIP_MAX_ENTRIES = 10_000;
export const ZIP_MAX_TEXTS = 500;
const DIRECTORY_MAX = 4 * 1024 * 1024;
const TEXTS = new Set(["text/plain", "text/markdown", "text/csv"]);

export const isZip = (file: Pick<File, "name" | "type">): boolean => /\.zip$/i.test(file.name) || /^application\/(?:x-)?zip(?:-compressed)?$/i.test(file.type);

class ZipUnread extends Error { constructor() { super("zip_unread"); this.name = "ZipUnread"; } }
const refuse = (): never => { throw new ZipUnread(); };
const read = async (blob: Blob) => new DataView(await blob.arrayBuffer());

/** The name as it was written: UTF-8 when it says so or reads as such, else as an old Korean computer wrote it. */
function nameOf(bytes: Uint8Array): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("euc-kr").decode(bytes); }
}

const ODD_NAME = /[\u0000-\u001f]|^(?:[/\\]|[a-z]:)|(?:^|[/\\])\.\.(?:[/\\]|$)/iu;

interface Entry { name: string; packed: number; says: number; at: number; way: number; locked: boolean; when: number }

async function entriesOf(file: Blob): Promise<Entry[]> {
  /* The directory is named at the very end, before a comment of up to 64 KB. */
  const from = Math.max(0, file.size - 65_557), tail = await read(file.slice(from));
  let end = tail.byteLength - 22;
  while (end >= 0 && !(tail.getUint32(end, true) === 0x06054b50 && end + 22 + tail.getUint16(end + 20, true) === tail.byteLength)) end -= 1;
  if (end < 0) return refuse();
  const size = tail.getUint32(end + 12, true), start = tail.getUint32(end + 16, true);
  /* Parts of a set, and the kind made for more than four gigabytes, are not read. */
  if (tail.getUint16(end + 4, true) || start === 0xffffffff || size > DIRECTORY_MAX || start + size > from + end) return refuse();
  const list = await read(file.slice(start, start + size)), entries: Entry[] = [];
  for (let at = 0; at < size;) {
    if (entries.length >= ZIP_MAX_ENTRIES || at + 46 > size || list.getUint32(at, true) !== 0x02014b50) return refuse();
    const name = list.getUint16(at + 28, true), next = at + 46 + name + list.getUint16(at + 30, true) + list.getUint16(at + 32, true);
    if (next > size) return refuse();
    const time = list.getUint16(at + 12, true), day = list.getUint16(at + 14, true);
    entries.push({
      name: nameOf(new Uint8Array(list.buffer, at + 46, name)), locked: (list.getUint16(at + 8, true) & 1) === 1, way: list.getUint16(at + 10, true),
      packed: list.getUint32(at + 20, true), says: list.getUint32(at + 24, true), at: list.getUint32(at + 42, true),
      when: new Date(1980 + (day >> 9), ((day >> 5) & 15) - 1, day & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime(),
    });
    at = next;
  }
  return entries;
}

/** One text, unpacked no further than `left` bytes. */
async function unpack(file: Blob, entry: Entry, left: number): Promise<Uint8Array[]> {
  if (entry.locked || entry.way !== 0 && entry.way !== 8 || entry.at + 30 > file.size) return refuse();
  const head = await read(file.slice(entry.at, entry.at + 30));
  if (head.getUint32(0, true) !== 0x04034b50) return refuse();
  const start = entry.at + 30 + head.getUint16(26, true) + head.getUint16(28, true), end = start + entry.packed;
  if (end > file.size) return refuse();
  let at = start;
  /* A LITTLE AT A TIME: the unpacker turns whatever it is handed into words
     before it can be stopped, a thousand times over at worst. */
  const packed = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      if (at >= end) { controller.close(); return; }
      const next = Math.min(end, at + 4_096);
      controller.enqueue(new Uint8Array(await file.slice(at, next).arrayBuffer())); at = next;
    },
  }, { highWaterMark: 0 });
  const reader = (entry.way === 8 ? packed.pipeThrough(new DecompressionStream("deflate-raw")) : packed).getReader(), parts: Uint8Array[] = [];
  let counted = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    counted += value.byteLength;
    if (counted > left) { void reader.cancel().catch(() => undefined); return refuse(); }
    parts.push(value);
  }
  return counted === entry.says ? parts : refuse();
}

/** The words of a Word file: a zip whose text is one XML part. Nothing else in it is opened. */
export async function wordsInDocx(file: Blob): Promise<string> {
  const part = (await entriesOf(file)).find(({ name }) => name === "word/document.xml");
  if (!part) return refuse();
  const xml = new DOMParser().parseFromString(await new Blob(await unpack(file, part, ZIP_MAX_UNPACKED) as BlobPart[]).text(), "application/xml");
  if (xml.getElementsByTagName("parsererror").length > 0) return refuse();
  const words = (node: Node): string => {
    const name = (node as Element).localName;
    if (name === "t") return node.textContent ?? "";
    if (name === "tab") return " ";
    if (name === "br") return "\n";
    /* Struck out, or the same words again for an older Word. */
    if (name === "del" || name === "Fallback") return "";
    const inside = [...node.childNodes].map(words).join("");
    return name === "p" ? `${inside}\n` : inside;
  };
  return words(xml.documentElement).trim();
}

/**
 * The text files in a zip, each as a file of its own, and whether anything
 * else was in it. Rejects when they cannot all be read.
 */
export async function wordsInZip(file: File): Promise<{ texts: File[]; more: boolean }> {
  const entries = await entriesOf(file);
  if (entries.some(({ name }) => ODD_NAME.test(name) || isZip({ name, type: "" }))) return refuse();
  const inside = entries.filter(({ name }) => !/[/\\]$|(?:^|[/\\])(?:__MACOSX[/\\]|\.)/u.test(name));
  const typed = inside.map((entry) => ({ entry, name: entry.name.split(/[/\\]/u).at(-1)!, type: attachmentFileContentType({ name: entry.name, type: "" }) }));
  const words = typed.filter(({ type }) => type && TEXTS.has(type));
  if (words.length > ZIP_MAX_TEXTS) return refuse();
  const texts: File[] = [];
  let left = ZIP_MAX_UNPACKED;
  for (const { entry, name, type } of words) {
    const parts = await unpack(file, entry, left);
    left -= parts.reduce((all, part) => all + part.byteLength, 0);
    texts.push(new File(parts as BlobPart[], name, { type: type!, ...(Number.isFinite(entry.when) ? { lastModified: entry.when } : {}) }));
  }
  return { texts, more: words.length < inside.length };
}
