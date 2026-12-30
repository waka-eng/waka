/**
 * A TRANSCRIPT WITH TIMES, AS TIMED LINES (goal `the-week-comes-home`, plan
 * F3). Read here, in the organizer's browser, so the file itself and the names in
 * it never leave the page: only seconds and words are sent, and with each line
 * whether the talk's speaker said it, where the file tells people apart. The
 * organizer says which voice is the speaker's (`TalkRecording.tsx`); that a line
 * was somebody else's is all that is said of anybody else.
 *
 * THE FORMATS. DOCUMENTED by Tiro (seen as search extracts of its docs on
 * 2026-12-28; the pages themselves were not reachable from the build, and no
 * real Tiro file has been tried):
 *   - Markdown from `tiro notes transcript --format md`: `### 00:12` over a
 *     paragraph, then `**Name**: words`
 *     (docs.tiro.ooo/en/developers/cli/quickstart); and `**[Name, 00:00]**
 *     words` (api-docs.tiro.ooo/cli/quickstart).
 *   - JSON from `--format json` and the MCP tool: `paragraphs[]` with
 *     `timeFrom`, `timeTo` (clock times, or null) and `segments[].content`
 *     (docs.tiro.ooo/en/developers/mcp/tools/get-transcript).
 *   - JSON of the notes API: `content[]` with the same times and
 *     `diarizedSegments[].content` or `transcript.content`; `locked` ones are
 *     masked and are left out (docs.tiro.ooo/api-reference/note/list-note-paragraphs).
 * Tiro's voice-file API gives words with no times, and its app exports PDF and
 * Word: neither can be read here.
 * ASSUMED, not from Tiro: SRT and WebVTT as the world writes them, and plain
 * text whose lines start with a time (`00:12 words`, `[00:12] Name: words`).
 *
 * A file with no times is refused, never guessed. A label is anything short
 * that opens a line and ends in a colon: better to lose "One thing:" than to
 * send the name of a student who asked a question. So is a short line alone
 * beside its time, in a file that keeps its words on the lines under it. A name SAID in the talk is
 * part of the words and stays.
 */
export interface TimedLine { from: number; to: number; text: string; /** the name over these words in the file: never sent */ voice?: string }
export interface Voice { name: string; /** how it begins, to know it by */ first: string }
export interface TalkTranscript { lines: TimedLine[]; /** the clock time of the first words, when the file says it */ firstSaidAt: number | null; /** the people the file tells apart, who said most first; none when it does not */ voices: Voice[] }

/** Nothing in the file says when things were said, or not often enough to place a mark. */
export class TranscriptTimesError extends Error { constructor() { super("transcript_has_no_times"); this.name = "TranscriptTimesError"; } }

export const TRANSCRIPT_ACCEPT = ".md,.txt,.json,.srt,.vtt,text/plain,text/markdown,text/vtt,application/json";
export const isTranscript = (file: File) => /\.(md|markdown|txt|json|srt|vtt)$/i.test(file.name) || /^text\/|^application\/json/.test(file.type);

/* The server's own limits (`lib/talk-transcript.ts` there). */
const MAX_FILE_BYTES = 8 * 1024 * 1024, MAX_SECONDS = 3 * 60 * 60, MAX_LINES = 12_000, LINE_MAX_CHARS = 5_000;

interface Part { voice: string | null; text: string; /** opens after an empty line, or with a dash: not the words before it going on */ apart?: boolean }
interface Said { from: number; to: number | null; parts: Part[] }

const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d)(?:[.,]\d{1,3})?`;
const seconds = (h: string | undefined, m: string, s: string) => Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s);

/** Few short words with no sentence in them: who is speaking, not what is said. */
const isLabel = (text: string) => text.length <= 40 && !/[.?!,。？！]/.test(text) && text.split(/\s+/).length <= 4;
const nameOf = (label: string) => label.replaceAll("*", "").replace(/[:：]\s*$/, "").replace(/\s+/g, " ").trim() || null;
/** The words of one line without marks of layout, and the name before them. */
function wordsOf(line: string): Part {
  const text = line.replace(/^\s*(?:[>#-]+\s+)*/, "");
  const bold = /^\*\*([^*]{1,80})\*\*\s*[:：]?/.exec(text);
  if (bold && (/[:：]\s*$/.test(bold[0]) || bold[0].length === text.trimEnd().length)) return { voice: nameOf(bold[1]!), text: text.slice(bold[0].length).replaceAll("**", "").trim() };
  const plain = text.replaceAll("**", ""), colon = /：|:(?!\d|\/\/)/.exec(plain.slice(0, 42));
  return colon && isLabel(plain.slice(0, colon.index).trim()) ? { voice: nameOf(plain.slice(0, colon.index)), text: plain.slice(colon.index + 1).trim() } : { voice: null, text: plain.trim() };
}
/** A row with no name on it is nobody's: the one named above may have stopped. In a caption it is that caption going on (`readCues`). Rows with no name go on with each other, up to an empty
 * line, and never past the dash of another. */
function add(to: Part[], row: string, voice: string | null = null, apart = false): void {
  const part = wordsOf(row), last = to.at(-1), named = part.voice ?? voice, opens = apart || /^\s*[-–—]\s/.test(row);
  if (last && named === last.voice && (named !== null || !opens)) last.text += ` ${part.text}`;
  else to.push({ voice: named, text: part.text, ...(opens ? { apart: true } : {}) });
}

/* ---- SRT and WebVTT ---- */
function readCues(rows: string[]): Said[] {
  const cue = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}(?:\s|$)`), said: Said[] = [];
  let now: Said | null = null, over: string | null = null, closed = false;
  for (const [at, row] of rows.entries()) {
    const times = cue.exec(row);
    if (times) { over = null; closed = false; }
    if (times) said.push(now = { from: seconds(times[1], times[2]!, times[3]!), to: seconds(times[4], times[5]!, times[6]!), parts: [] });
    else if (!row.trim()) now = null;
    /* a cue's own number, when no empty line stands before it */
    else if (now && !(/^\s*\d+\s*$/.test(row) && cue.test(rows[at + 1] ?? ""))) for (const one of row.split(/(?=<v[\s.])/)) {
      /* a <v Name> holds until it is closed, over as many rows as it takes */
      const spoken = now.parts.at(-1)?.voice ?? null;
      over = nameOf(/^<v[^\s<>]*\s([^<>]{1,80})>/.exec(one)?.[1] ?? "") ?? over;
      add(now.parts, one.replace(/<[^<>]*>/g, ""), over ?? (closed || /^\s*[-–—]\s/.test(one) ? null : spoken));
      if (one.includes("</v>")) { over = null; closed = true; }
    }
  }
  return said;
}

/* ---- Markdown and plain text ---- */
const HEADS = [
  /* ### 00:12 */ new RegExp(String.raw`^\s*#{1,6}\s*\**\[?${TIME}\]?\**(?=\s|$)`),
  /* **[Name, 00:00]** */ new RegExp(String.raw`^\s*\**\[[^\[\]]{1,80}?,\s*${TIME}\]\**(?=\s|$)`),
  /* [00:12] or (00:12) */ new RegExp(String.raw`^\s*(?:[-*>]\s+)?\**[\[(]${TIME}(?:\s*[-–~]\s*[\d:.,]{4,12})?[\])]\**(?=\s|:|$)`),
  /* 00:12 */ new RegExp(String.raw`^\s*(?:[-*>]\s+)?\**${TIME}\**(?:\s*[-–~]\s*[\d:.,]{4,12})?(?=\s|$)`),
];
function readHeads(rows: string[]): Said[] {
  /* The file's own way of writing a time is its first: a time in any other form is part of the words. */
  const head = HEADS.find((form) => form === HEADS[0] || form === HEADS[1] ? rows.some((row) => form.test(row)) : false)
    ?? rows.map((row) => HEADS.find((form) => form.test(row))).find(Boolean);
  if (!head) return [];
  const said: Array<Said & { beside: string; voice: string | null }> = [];
  let empty = false;
  for (const row of rows) {
    const times = head.exec(row), from = times ? seconds(times[1], times[2]!, times[3]!) : 0, now = said.at(-1);
    /* a time that runs backwards is words ("00:12 is when it broke"), not a new line */
    if (times && from >= (now?.from ?? 0)) said.push({ from, to: null, parts: [], voice: head === HEADS[1] ? nameOf(/\[([^\[\]]{1,80}),/.exec(times[0])?.[1] ?? "") : null, beside: row.slice(times[0].length).replace(/^\s*:\s/, " ").trim() });
    else if (now && row.trim() && !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(row)) add(now.parts, row, null, empty);
    empty = !row.trim();
  }
  /* `00:12 Name` with the words on the rows under it, when that is how most of the file is written */
  const named = (one: (typeof said)[number]) => Boolean(one.parts.length && one.beside && isLabel(one.beside)), names = said.filter(named).length * 2 >= said.length;
  return said.map((one) => {
    const over = names && named(one) ? nameOf(one.beside) : one.voice, parts: Part[] = [];
    if (one.beside && !(names && named(one))) add(parts, one.beside);
    /* the first row under a time goes on with what stood beside it, when no name and no empty line stand between */
    for (const part of one.parts) if (part.voice === null && !part.apart && parts.length && parts.at(-1)!.voice === null) parts.at(-1)!.text += ` ${part.text}`; else parts.push(part);
    return { from: one.from, to: null, parts: parts.map((part, at) => (at === 0 && !part.voice ? { ...part, voice: over } : part)) };
  });
}

/* ---- JSON ---- */
const record = (value: unknown) => (value && typeof value === "object" ? value as Record<string, unknown> : {});
const contentOf = (value: unknown): string => (typeof value === "string" ? value : typeof record(value).content === "string" ? record(value).content as string : "");
const personOf = (value: unknown): string | null => {
  const one = record(value), who = typeof one.speaker === "string" ? { name: one.speaker } : record(one.speaker);
  return nameOf([who.name, who.personName, who.displayName, who.label].find((name): name is string => typeof name === "string" && name.trim() !== "")?.slice(0, 80) ?? "");
};
const instant = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : Number.NaN);
function readParagraphs(file: unknown): { said: Said[]; firstSaidAt: number | null } {
  const rows = [file, record(file).paragraphs, record(file).content].find(Array.isArray) as unknown[] | undefined;
  const timed = (rows ?? []).map(record).filter((one) => one.locked !== true && Number.isFinite(instant(one.timeFrom)));
  const first = timed.reduce((least, one) => Math.min(least, instant(one.timeFrom)), Infinity);
  const zoned = timed.every((one) => /(?:Z|[+-]\d{2}:?\d{2})$/.test(one.timeFrom as string));
  return { firstSaidAt: timed.length && zoned ? first : null, said: timed.map((one) => {
    const parts = [one.segments, one.diarizedSegments].find((list) => Array.isArray(list) && list.length) as unknown[] | undefined, end = instant(one.timeTo);
    return { from: (instant(one.timeFrom) - first) / 1000, to: Number.isFinite(end) ? (end - first) / 1000 : null, parts: parts ? parts.map((part) => ({ voice: personOf(part), text: contentOf(part) })) : [{ voice: null, text: contentOf(one.transcript) }] };
  }) };
}

export function readTranscript(file: string): TalkTranscript {
  const text = file.replace(/^\uFEFF/, "").replaceAll("\0", ""), rows = text.split(/\r\n|\r|\n/);
  let parsed: unknown;
  /* "[00:12] words" opens like JSON and is not */
  if (/^\s*[[{]/.test(text)) try { parsed = JSON.parse(text); } catch { parsed = undefined; }
  const { said, firstSaidAt } = parsed !== undefined ? readParagraphs(parsed)
    : { said: rows.some((row) => row.includes("-->")) ? readCues(rows) : readHeads(rows), firstSaidAt: null };

  const order = said.map((one) => ({ ...one, parts: one.parts.map((part) => ({ ...part, text: part.text.replace(/\s+/g, " ").trim() })).filter((part) => part.text)
    .reduce<Part[]>((kept, part) => { const last = kept.at(-1); if (last && last.voice === part.voice) last.text += ` ${part.text}`; else kept.push({ ...part }); return kept; }, []) })).sort((a, b) => a.from - b.from);
  const lines = order.flatMap((one, at): TimedLine[] => {
    const chars = one.parts.reduce((sum, part) => sum + part.text.length, 0);
    if (!chars) return [];
    /* With no end of its own a line lasts until the next, but never much longer than its words take to say. */
    const next = order.slice(at + 1, at + 50).find((later) => later.from > one.from)?.from ?? Infinity;
    const end = one.to !== null && one.to > one.from ? one.to : Math.min(next, one.from + 30 + chars / 2);
    /* Several people under one time: each has the share of it that their words take. */
    let before = 0;
    return one.parts.map((part) => {
      const at = (share: number) => one.from + ((end - one.from) * share) / chars, from = Math.floor(at(before)), to = Math.ceil(at(before += part.text.length));
      return { from, to: Math.max(from + 1, to), text: part.text, ...(part.voice ? { voice: part.voice } : {}) };
    });
  });
  if (!lines.length || lines.some((line) => line.text.length > LINE_MAX_CHARS)) throw new TranscriptTimesError();
  if (lines.length > MAX_LINES || lines.some((line) => line.from > MAX_SECONDS)) throw new Error("talk_length");
  /* A colon here and there is a way of speaking. Names are over most of what is said, or the file has none. */
  const told = order.filter((one) => one.parts.length), named = told.filter((one) => one.parts.some((part) => part.voice)).length * 2 >= told.length, chars = new Map<string, number>();
  if (named) for (const line of lines) if (line.voice) chars.set(line.voice, (chars.get(line.voice) ?? 0) + line.text.length);
  return { firstSaidAt, lines: lines.map(({ voice, ...line }) => ({ ...line, to: Math.min(line.to, MAX_SECONDS + 60), ...(named && voice ? { voice } : {}) })),
    voices: [...chars].sort((a, b) => b[1] - a[1]).map(([name]) => ({ name, first: lines.find((line) => line.voice === name)!.text })) };
}

/** What is said with a name and is not in it. */
const TITLES = /(?:^|\s)(?:대표|교수|박사|이사|작가|감독|기자|변호사|선생|원장|사장|팀장|소장|의원|총장|학장|센터장|본부장|부사장|창업자|dr|prof|professor|ceo|cto|coo|founder|mr|ms|mrs)(?:님)?(?=\s|$)|님(?=\s|$)/gu;
/** The one voice with the whole name of the talk's speaker, or null: "Kim" can be anybody beside "Kim Park". */
export function voiceOf(voices: readonly Voice[], speaker: string): string | null {
  const whole = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").replace(TITLES, " ").replace(/\s+/g, " ").trim(), wanted = whole(speaker);
  const same = voices.filter(({ name }) => wanted.length > 1 && whole(name) === wanted);
  return same.length === 1 ? same[0]!.name : null;
}

/** What is sent: no name, only whether the speaker said it. A line nobody is named over stays unknown. */
export const linesToSend = (transcript: TalkTranscript, speaker: string | null) => transcript.lines.map(({ voice, ...line }) => (voice && transcript.voices.length ? { ...line, bySpeaker: voice === speaker } : line));

/** Its letters, however they were saved: Windows still writes Korean text in its own code. */
export function lettersOf(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("euc-kr", { fatal: true }).decode(bytes); }
}

export async function readTalkTranscript(file: Blob): Promise<TalkTranscript> {
  if (file.size > MAX_FILE_BYTES) throw new Error("talk_length");
  return readTranscript(lettersOf(new Uint8Array(await file.arrayBuffer())));
}
