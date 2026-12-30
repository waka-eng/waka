/**
 * A ZIPPED CHAT, OPENED ON THE DEVICE (2026-12-29, `lib/zip-words`, `siftNotes`).
 *
 * KakaoTalk hands over a .zip when a chat holds photos. What is held here: it
 * opens as the plain file would, a chat with somebody else in it stays out
 * however it is split, nothing is sent by looking, and a zip made to hurt is
 * turned away by what comes out of it and not by what it says of itself.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, to see that the network is
 * never used; for Word files `DOMParser`, by jsdom's; and in one test `DecompressionStream`, by the real one with a
 * count on what comes out. The zips are real ones, built below byte by byte,
 * and are unpacked by the platform. Every chat and name is made up.
 */
import { deflateRawSync } from 'node:zlib';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { siftNotes } from '../src/lib/day-one-import';
import { ZIP_MAX_ENTRIES, ZIP_MAX_TEXTS, ZIP_MAX_UNPACKED, wordsInDocx, wordsInZip } from '../src/lib/zip-words';

interface Put { name: string | number[]; body?: string | Uint8Array; stored?: boolean; says?: number; locked?: boolean; way?: number }
function zip(puts: Put[], name = 'KakaoTalk_Chats.zip', type = 'application/zip'): File {
  const parts: Uint8Array[] = [], list: Uint8Array[] = [];
  let at = 0;
  for (const put of puts) {
    const named = typeof put.name === 'string' ? new TextEncoder().encode(put.name) : new Uint8Array(put.name);
    const body = typeof put.body === 'string' ? new TextEncoder().encode(put.body) : put.body ?? new Uint8Array();
    const packed = put.stored ? body : new Uint8Array(deflateRawSync(body)), way = put.way ?? (put.stored ? 0 : 8);
    const head = new DataView(new ArrayBuffer(30)), row = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x04034b50, true); head.setUint16(8, way, true); head.setUint16(26, named.length, true);
    row.setUint32(0, 0x02014b50, true); row.setUint16(8, put.locked ? 1 : 0, true); row.setUint16(10, way, true);
    row.setUint16(14, (2026 - 1980) << 9 | 3 << 5 | 1, true);
    row.setUint32(20, packed.length, true); row.setUint32(24, put.says ?? body.length, true); row.setUint16(28, named.length, true); row.setUint32(42, at, true);
    parts.push(new Uint8Array(head.buffer), named, packed); list.push(new Uint8Array(row.buffer), named);
    at += 30 + named.length + packed.length;
  }
  const size = list.reduce((all, part) => all + part.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(10, puts.length & 0xffff, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new File([...parts, ...list, new Uint8Array(end.buffer)] as BlobPart[], name, { type });
}

const MINE = '나와의 채팅 님과 카카오톡 대화\n저장한 날짜 : 2026년 12월 20일 오후 2:11\n\n2026년 3월 1일 오후 3:05, 한봄 : 국은 눈을 감고 간을 봐야 맛을 안다\n2026년 3월 1일 오후 9:40, 한봄 : 사진\n2026년 4월 9일 오전 11:00, 한봄 : 창가 자리에서만 생각이 난다';
const WITH_SOMEBODY = '2026년 3월 1일 오후 3:05, 한봄 : 국이 맑더라\n2026년 3월 1일 오후 3:06, 도윤 : 잠이 안 와';
const PHOTO = { name: 'a1b2.jpg', body: new Uint8Array(400).fill(7), stored: true };
const words = async (file: File) => { const found = await siftNotes([file], '한봄'); return found.notes.map(note => note.text); };

const fetched = vi.fn();
beforeEach(() => { fetched.mockReset(); vi.stubGlobal('fetch', fetched); });
afterEach(() => { expect(fetched, 'looking into a zip sent something').not.toHaveBeenCalled(); vi.unstubAllGlobals(); });

describe('a Word file', () => {
  beforeEach(() => { vi.stubGlobal('DOMParser', new JSDOM('').window.DOMParser); });
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const docx = (inside: string) => zip([PHOTO, { name: 'word/document.xml', body: `<?xml version="1.0"?><w:document ${W}><w:body>${inside}</w:body></w:document>` }], 'talk.docx');

  it('gives its paragraphs, one to a line, without what was struck out', async () => {
    expect(await wordsInDocx(docx('<w:p><w:r><w:t>김민수: 첫 고객 </w:t></w:r><w:r><w:t>열 명</w:t></w:r></w:p><w:p><w:del><w:r><w:delText>지운 말</w:delText></w:r></w:del><w:r><w:t>둘째</w:t><w:br/><w:t>줄</w:t></w:r></w:p>')))
      .toBe('김민수: 첫 고객 열 명\n둘째\n줄');
  });
  it('is turned away when it is not one, or its words are broken', async () => {
    await expect(wordsInDocx(zip([{ name: 'a.txt', body: '글' }], 'talk.docx'))).rejects.toThrow('zip_unread');
    await expect(wordsInDocx(docx('<w:p>'))).rejects.toThrow('zip_unread');
  });
});

describe('a zip a phone hands over', () => {
  it('opens as the plain file does, and says the photos stay out', async () => {
    const plain = await siftNotes([new File([MINE], 'KakaoTalk_Chats.txt', { type: 'text/plain' })], '한봄');
    const zipped = await siftNotes([zip([{ name: 'KakaoTalk_Chats.txt', body: MINE }, PHOTO])], '한봄');
    expect(plain.notes).toHaveLength(2);
    expect(zipped.notes).toEqual(plain.notes);
    expect(zipped).toMatchObject({ rest: [], others: false, nothing: false, wordsOnly: true });
    expect(plain.wordsOnly).toBeUndefined();
  });
  it('opens when the words are only stored, in a folder, or the zip has no type', async () => {
    expect(await words(zip([{ name: 'chats/talk.txt', body: MINE, stored: true }], 'talk.ZIP', ''))).toHaveLength(2);
  });
  it('one note in it is shown before it is saved, and never goes on as a file', async () => {
    expect(await siftNotes([zip([{ name: 'one.txt', body: '국은 눈을 감고 간을 본다' }])])).toMatchObject({ rest: [], notes: [{ text: '국은 눈을 감고 간을 본다' }] });
  });
  it('what looks private in it is put aside, as in a chat', async () => {
    expect((await siftNotes([zip([{ name: 'a.txt', body: '와이파이 비번 dodo1234' }])])).notes).toEqual([{ text: '와이파이 비번 dodo1234', aside: true }]);
  });
  it('reads names and words an old Korean computer wrote', async () => {
    /* "국은.txt" and "국은 간을 본다", as cp949. */
    const cp949 = [0xb1, 0xb9, 0xc0, 0xba, 0x20, 0xb0, 0xa3, 0xc0, 0xbb, 0x20, 0xba, 0xbb, 0xb4, 0xd9];
    const { texts } = await wordsInZip(zip([{ name: [0xb1, 0xb9, 0xc0, 0xba, 0x2e, 0x74, 0x78, 0x74], body: new Uint8Array(cp949) }]));
    expect(texts[0]!.name).toBe('국은.txt');
    expect(await words(zip([{ name: 'old.txt', body: new Uint8Array(cp949) }]))).toEqual(['국은 간을 본다']);
  });
  it('a computer’s own leavings in it are nobody’s, and are not spoken of', async () => {
    const found = await siftNotes([zip([{ name: 'talk.txt', body: MINE }, { name: '__MACOSX/._talk.txt', body: 'x' }, { name: '.DS_Store', body: 'x' }])], '한봄');
    expect(found.notes).toHaveLength(2);
    expect(found.wordsOnly).toBeUndefined();
  });
  it('only photos: there are no words to bring', async () => {
    expect(await siftNotes([zip([PHOTO])])).toMatchObject({ rest: [], notes: [], nothing: true });
  });
  it('a file beside it is not held back by it', async () => {
    const pdf = new File([new Uint8Array(8)], 'letter.pdf', { type: 'application/pdf' });
    expect(await siftNotes([zip([{ name: 'a.txt', body: 'x', locked: true }]), pdf])).toMatchObject({ rest: [pdf], unread: true });
  });
});

describe('somebody else’s words in it', () => {
  const out = { rest: [], notes: [], others: true };
  it('keep all of it out', async () => {
    expect(await siftNotes([zip([{ name: 'talk.txt', body: WITH_SOMEBODY }, PHOTO])], '한봄')).toMatchObject(out);
    expect(await siftNotes([zip([{ name: 'mine.txt', body: MINE }, { name: 'talk.txt', body: WITH_SOMEBODY }])], '한봄')).toMatchObject(out);
  });
  it('also when each part of the chat holds one of them alone', async () => {
    const [one, other] = WITH_SOMEBODY.split('\n').map(line => [line, line.replace('3:0', '4:0'), line.replace('3:0', '5:0')].join('\n'));
    expect(await siftNotes([zip([{ name: 'talk-1.txt', body: one }, { name: 'talk-2.txt', body: other }])], '한봄')).toMatchObject(out);
  });
});

describe('a zip that will not be read, in one sentence', () => {
  const refused = async (file: File) => {
    await expect(wordsInZip(file)).rejects.toThrow('zip_unread');
    expect(await siftNotes([file], '한봄')).toMatchObject({ rest: [], notes: [], unread: true, others: false, nothing: false });
  };
  it('unpacks past the limit, whatever it says of itself', async () => {
    const file = zip([{ name: 'big.txt', body: new Uint8Array(ZIP_MAX_UNPACKED + 1).fill(97), says: 12 }]);
    expect(file.size).toBeLessThan(100_000);
    await refused(file);
  });
  it('stops soon after the limit, and does not unpack it all first', async () => {
    let out = 0;
    const Real = globalThis.DecompressionStream;
    vi.stubGlobal('DecompressionStream', class { constructor(way: CompressionFormat) {
      const real = new Real(way);
      return { writable: real.writable, readable: real.readable.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(part, to) { out += part.byteLength; to.enqueue(part); } })) } as unknown as DecompressionStream;
    } });
    await refused(zip([{ name: 'big.txt', body: new Uint8Array(ZIP_MAX_UNPACKED * 8).fill(97), says: 12 }]));
    /* twice over: `refused` opens it twice */
    expect(out).toBeLessThan(2 * (ZIP_MAX_UNPACKED + 16 * 1024 * 1024));
  });
  it('unpacks past the limit only when all its texts are counted together', async () => {
    const half = new Uint8Array(ZIP_MAX_UNPACKED / 2 + 1).fill(97);
    await refused(zip([{ name: 'a.txt', body: half }, { name: 'b.txt', body: half }]));
  });
  it('says a length its words do not have', () => refused(zip([{ name: 'a.txt', body: MINE, says: 3 }])));
  it('is locked, or packed some other way', async () => {
    await refused(zip([{ name: 'a.txt', body: MINE, locked: true }]));
    await refused(zip([{ name: 'a.txt', body: MINE, way: 12 }]));
  });
  it('holds a zip, beside good words or alone', async () => {
    const inner = new Uint8Array(await zip([{ name: 'talk.txt', body: WITH_SOMEBODY }]).arrayBuffer());
    await refused(zip([{ name: 'inner.zip', body: inner }]));
    await refused(zip([{ name: 'a.txt', body: MINE }, { name: 'more/inner.ZIP', body: inner }]));
  });
  it('has a name that climbs out of its folder, starts at the root, or hides a letter', async () => {
    for (const name of ['../a.txt', 'x/../../a.txt', '..\\a.txt', '/etc/a.txt', 'C:\\a.txt', 'a.txt\u0000.jpg']) await refused(zip([{ name, body: MINE }]));
  });
  it('holds too many things, or too many texts', async () => {
    await refused(zip(Array.from({ length: ZIP_MAX_ENTRIES + 1 }, () => ({ name: 'p.jpg', stored: true }))));
    await refused(zip(Array.from({ length: ZIP_MAX_TEXTS + 1 }, (_, n) => ({ name: `${n}.txt`, body: 'a' }))));
  });
  it('is no zip, is empty, or is cut short', async () => {
    const whole = zip([{ name: 'a.txt', body: MINE }]);
    await refused(new File(['not one'], 'a.zip')); await refused(new File([], 'a.zip'));
    await refused(new File([whole.slice(0, whole.size - 30)], 'a.zip'));
    await refused(new File([whole.slice(40)], 'a.zip'));
  });
});

it('a file no save takes goes on to be told of, and does not end the press in silence', async () => {
  const program = new File([new Uint8Array(8)], 'setup.exe', { type: 'application/x-msdownload' }), empty = new File([], 'empty.txt', { type: 'text/plain' });
  expect(await siftNotes([program, empty])).toMatchObject({ rest: [program, empty], notes: [] });
});
