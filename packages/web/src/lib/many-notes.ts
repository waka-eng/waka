/**
 * ═══ MANY NOTES IN ONE PASTE, OR ONE FILE (2026-12-29) ════════════════════
 *
 * Years of what a student wrote for themselves are in one place already: the
 * chat with oneself in KakaoTalk, Apple Notes, Samsung Notes. It comes over as
 * ONE long text. This reads what is really there and says whether it is plainly
 * several notes. Rules in code, on the device; no model, and nothing is sent.
 *
 * THREE ANSWERS, AND NO FOURTH:
 *   one      it is one piece, or it may be. A poem, a lyric, a letter or an
 *            essay has blank lines in it too, so blank lines alone never prove
 *            anything; whatever is unsure is one.
 *   many     plainly several: each in its own words, for the person to look at.
 *   others   a chat with somebody else. Their words are not this person's to
 *            hand over, and which name is this person is not ours to guess, so
 *            nothing of it is offered, and nobody's name is returned.
 *
 * WHOSE WORDS (`sure`). One name in a chat is not proof: a mother who writes
 * and is never answered is one name too. It is sure only when the chat says it
 * is one with oneself, or the name is the person's own; else they are asked.
 */
import { aiChatText } from './ai-chat-share';
import { KEEP_WORDS_LIMIT } from './keep-ready';

export interface BroughtNote {
  text: string;
  /** Looks like a password, a number, an address or somebody else's lines: out until they put it in. */
  aside?: true;
}
export type Brought =
  | { kind: 'one' }
  | { kind: 'others' }
  | { kind: 'many'; notes: BroughtNote[]; sure: boolean; /** It was a chat, not a run of notes. */ chat?: true; /** Only the newest are here; older ones, or one longer than an inspiration holds, are not. */ notAll?: true };

/** As many as one import has ever brought in (`IMPORT_MAX_NOTES`). */
export const MANY_NOTES_LIMIT = 100;

/* ═══ DATES AND TIMES, AS EXPORTS WRITE THEM ═══ */
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const WEEKDAY = '(?:[월화수목금토일]요일|\\([월화수목금토일]\\)|(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|rsday|urday)?)';
const DAY = `(?:${WEEKDAY},?\\s*)?(?:\\d{4}\\s*[.\\-/년]\\s*\\d{1,2}\\s*[.\\-/월]\\s*\\d{1,2}\\s*(?:일|\\.)?|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}\\s+${MONTH},?\\s+\\d{4}|\\d{1,2}[./]\\d{1,2}[./]\\d{2,4})(?:\\s*,?\\s*${WEEKDAY})?`;
const TIME = '(?:(?:오전|오후|am|pm)\\s*)?\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*[ap]\\.?m\\.?)?';
const STAMP = `${DAY}(?:,|\\s+at)?\\s+${TIME}`;

/** A phone's line: "2024년 3월 1일 오후 3:05, 이름 : 말". */
const ON_PHONE = new RegExp(`^(${STAMP}),\\s(.{1,60}?)\\s:(?:\\s(.*))?$`, 'iu');
/** A phone's line that is nobody's: "…, 이름님이 들어왔습니다." */
const ON_PHONE_SYSTEM = new RegExp(`^${STAMP},\\s\\S.*$`, 'iu');
/** A computer's line: "[이름] [오후 3:05] 말". */
const ON_COMPUTER = new RegExp(`^\\[(.{1,60}?)\\]\\s\\[(${TIME})\\](?:\\s(.*))?$`, 'iu');
/** A day on a line of its own, bare or between dashes. */
const DAY_LINE = new RegExp(`^(?:[-─—=]{3,}\\s*)?${DAY}(?:\\s*,?\\s*(?:at\\s+)?${TIME})?(?:\\s*[-─—=]{3,})?$`, 'iu');
/** Any other app's log of people talking: a day and a time, then a name ("3/1/26, 3:05 PM - Bom: ..."), or a time, a name and the words set apart by tabs. */
const ANY_LOG = new RegExp(`^(?:\\[?${STAMP}\\]?\\s*-?\\s*([^:]{1,40}):\\s|${TIME}\\t([^\\t]{1,40})\\t)`, 'iu');
const KAKAO_HEAD = /님과 카카오톡 대화\s*$|^나와의 채팅\s*$|카카오톡 대화\s*$|^kakaotalk chats?\b/iu;
const KAKAO_SAVED = /^(?:저장한 날짜|date saved)\s*:/iu;
/** The chat with oneself, as the head of the file may call it. */
const WITH_ONESELF = /나와의 채팅|나와의 대화|나에게 보내기|chat with (?:myself|yourself)|my chatroom|memo chat/iu;
/** What an export calls whoever saved it. */
const ME = new Set(['나', '회원님', 'me', 'you', 'myself']);

/** Somebody came, went or was asked in: more than one person is here. */
const SOMEBODY = /님(?:이|께서) (?:들어왔|들어오셨|나갔|나가셨)습니다\.?$|님을 (?:초대|내보)[가-힣]*습니다\.?$|\b(?:joined|left) (?:this|the) (?:chat|chatroom|group chat)\b|\binvited\b.+\bto\b/iu;
/** A line the app wrote, or something that did not come along. */
const NOT_WORDS = /^(?:사진|동영상|이모티콘|음성\s?메시지|보이스톡|페이스톡|라이브톡|그룹콜|지도|연락처|투표|일정|선물|(?:사진|동영상) \d+장|(?:파일|지도|연락처|투표|일정|샵검색|음성메시지|동영상|선물|송금)\s?:\s?.*|(?:보이스톡|페이스톡|라이브톡|그룹콜) (?:해요|종료|시작|취소|부재중).*|(?:삭제된 메시지입니다|메시지가 삭제되었습니다|가려진 메시지입니다|채팅방 관리자가 메시지를 가렸습니다)\.?|photos?|\d+ photos|videos?|emoticons?|stickers?|voice (?:note|message|call)|(?:file|contact|map|location|poll|video)\s?:\s?.*|(?:this )?(?:message was )?deleted(?: message)?\.?|<?(?:media|사진|동영상) (?:omitted|읽지 않음|생략됨)>?|[\w-]{6,}\.(?:jpe?g|png|gif|webp|heic|mp4|mov|m4a|mp3|pdf|zip))$/iu;

const plain = (text: string) => text.replace(/\r\n?/gu, '\n').replace(/^\uFEFF/u, '').replace(/[\u00a0\u202f\u2007\u3000]/gu, ' ').replace(/[\u200b\u200e\u200f\u2066-\u2069]/gu, '');
const letters = (text: string) => (text.match(/\p{L}/gu) ?? []).length;
/** Something to read: a word, not "ㅋㅋ", a letter or a picture's name. */
const saysSomething = (text: string) => /[가-힣]{2}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]{2}|\p{Script=Latin}{3}/u.test(text) && letters(text.replace(/[ㄱ-ㅎㅏ-ㅣ]/gu, '')) >= 2 && !NOT_WORDS.test(text.trim());

const ADDRESS = /\b(?:https?:\/\/|www\.)\S+/giu;
const SECRET = /비밀\s?번호|비번|패스워드|인증\s?번호|계좌|주민\s?(?:등록)?\s?번호|여권\s?번호|카드\s?번호|와이파이|\bpass(?:word|wd|code)\b|\bpw\b|\botp\b|\bpin\b|\bcvc\b|\bwi-?fi\b|\bssn\b|\baccount number\b/iu;
/** What people also send themselves and would not want read. Named wrongly, it costs one press. */
export function looksPrivate(text: string): boolean {
  /* Part of a chat with somebody, copied into a note: their words, so not by default. */
  if (text.split('\n').some(line => ON_PHONE.test(line.trim()) || ON_COMPUTER.test(line.trim()))) return true;
  const words = text.replace(ADDRESS, ' ').replace(new RegExp(DAY, 'giu'), ' ');
  return SECRET.test(words) || /[\w.+-]+@[\w-]+\.\w/u.test(words) || (words.match(/\d[\d\- ]{5,}\d/gu) ?? []).some(run => run.replace(/\D/gu, '').length >= 8);
}

function offered(texts: string[], sure: boolean): Brought {
  const seen = new Set<string>(), notes: BroughtNote[] = [];
  let long = false;
  for (const raw of texts) {
    const text = raw.trim();
    if (!saysSomething(text) && !/^https?:\/\/\S+$/iu.test(text) || seen.has(text)) continue;
    seen.add(text);
    if (text.length > KEEP_WORDS_LIMIT) { long = true; continue; }
    notes.push({ text, ...(looksPrivate(text) ? { aside: true as const } : {}) });
  }
  if (!notes.length) return { kind: 'one' };
  const newest = notes.slice(-MANY_NOTES_LIMIT);
  return { kind: 'many', notes: newest, sure, ...(long || newest.length < notes.length ? { notAll: true as const } : {}) };
}

/* ═══ A CHAT ═══ */
interface Said { who: string; when: string; lines: string[] }

function rowsOfCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  const endCell = () => { rows.at(-1)!.push(cell); cell = ''; };
  for (let at = 0; at < text.length; at += 1) {
    const one = text[at]!;
    if (quoted) { if (one !== '"') cell += one; else if (text[at + 1] === '"') { cell += '"'; at += 1; } else quoted = false; }
    else if (one === '"') quoted = true;
    else if (one === ',') endCell();
    else if (one === '\n') { endCell(); rows.push([]); }
    else cell += one;
  }
  endCell();
  return rows.filter(row => row.some(value => value.trim()));
}

function readChat(text: string): { said: Said[]; head: string; company: boolean } | null {
  if (/^"?(?:date|날짜)"?,"?(?:user|사용자|이름)"?,"?(?:message|메시지|내용)"?/iu.test(text)) {
    const said = rowsOfCsv(text).slice(1).filter(row => row.length >= 3).map(row => ({ who: row[1]!.trim(), when: row[0]!.trim().slice(0, 16), lines: row.slice(2).join(',').split('\n') }));
    return said.length ? { said: said.filter(row => !SOMEBODY.test(row.lines.join(' '))), head: '', company: said.some(row => SOMEBODY.test(row.lines.join(' '))) } : null;
  }
  const lines = text.split('\n'), begins = lines.find(line => line.trim())?.trim() ?? '';
  const headed = KAKAO_HEAD.test(begins) || KAKAO_SAVED.test(begins);
  if (!headed && !DAY_LINE.test(begins) && !ON_PHONE.test(begins) && !ON_COMPUTER.test(begins)) return null;
  const said: Said[] = [], head: string[] = [];
  let day = '', current: Said | null = null, company = false, way: 'phone' | 'computer' | null = null;
  for (const raw of lines) {
    const line = raw.trimEnd(), phone: RegExpExecArray | null = way === 'computer' ? null : ON_PHONE.exec(line), computer: RegExpExecArray | null = way === 'phone' ? null : ON_COMPUTER.exec(line);
    const found = phone ?? computer;
    if (found) {
      way ??= phone ? 'phone' : 'computer';
      current = phone ? { who: phone[2]!.trim(), when: phone[1]!, lines: [phone[3] ?? ''] } : { who: computer![1]!.trim(), when: `${day} ${computer![2]}`, lines: [computer![3] ?? ''] };
      said.push(current);
    } else if (DAY_LINE.test(line.trim()) && (way !== null || /^[-─—=]{3}/u.test(line.trim()) || headed)) { day = line.trim(); current = null; }
    else if (SOMEBODY.test(line)) { company = true; current = null; }
    else if (way !== 'computer' && ON_PHONE_SYSTEM.test(line)) current = null;
    else if (current) current.lines.push(line);
    else if (way === null) head.push(line);
  }
  /* A line that only looks like one: two, or a head that says what it is. */
  return said.length && (headed || said.length > 1) ? { said, head: head.join('\n'), company } : null;
}

function fromChat(chat: NonNullable<ReturnType<typeof readChat>>, myName?: string | null): Brought {
  const names = [...new Set(chat.said.map(row => row.who))];
  if (names.length !== 1) return { kind: 'others' };
  /* SENT IN THE SAME MINUTE IS ONE NOTE: a link and what they thought of it, or
     one thought over three presses of send. */
  const notes: string[] = [];
  let when: string | null = null;
  for (const row of chat.said) {
    const words = row.lines.join('\n').trim();
    if (!words || NOT_WORDS.test(words)) continue;
    if (row.when === when && notes.length) notes[notes.length - 1] += `\n${words}`; else notes.push(words);
    when = row.when;
  }
  const who = names[0]!.toLowerCase(), mine = myName?.trim().toLowerCase();
  const result = offered(notes, !chat.company && (WITH_ONESELF.test(chat.head) || ME.has(who) || Boolean(mine) && who === mine));
  /* A chat that holds nothing of theirs to bring is not a note either. */
  return result.kind === 'many' ? { ...result, chat: true } : { kind: 'many', notes: [], sure: true, chat: true };
}

/** People talking, in a log this does not know how to take apart, or one that
    begins in the middle: more than one name over most of its lines. A note that
    quotes a line of a chat is still a note. */
function peopleTalking(text: string): boolean {
  const lines = text.split('\n').filter(line => line.trim()), names = new Map<string, number>();
  let named = 0;
  for (const line of lines) {
    const at = line.trim(), found = ON_PHONE.exec(at)?.[2] ?? ON_COMPUTER.exec(at)?.[1] ?? ANY_LOG.exec(at)?.slice(1).find(Boolean);
    if (found) { named += 1; names.set(found, (names.get(found) ?? 0) + 1); }
  }
  return names.size > 1 && named > 2 && named * 2 > lines.length && [...names.values()].some(times => times > 1);
}

/* ═══ NOTES ONE AFTER ANOTHER ═══ */
const DIVIDER = /^\s*(?:-{3,}|_{3,}|={3,}|—{2,}|⸻+|─{3,}|━{3,}|~{3,})\s*$/u;
const MARKED = /^\s*[-*•·‣▪◦–]\s+(?=\S)/u;
const TICKED = /^\s*(?:[-*•]\s*)?(?:\[[ xX✓]?\]|[☐☑☒✅✔])\s*/u;
const NUMBERED = /^\s*\d{1,2}[.)]\s+\S/u;
/** A piece that goes on from the one before: one text, not several. */
const GOES_ON = /^(?:그런데|그렇지만|하지만|그러나|그래서|그러면|그러니까|따라서|또한|또,|그리고|즉|결국|한편|반면|이처럼|이렇듯|마지막으로|먼저,|첫째|둘째|셋째|however|but|and|so|then|therefore|thus|moreover|furthermore|yet|still,|finally|first(?:ly)?,|second(?:ly)?,|third(?:ly)?,|in conclusion|on the other hand|meanwhile)(?![\p{L}])/iu;
const ESSAY_HEAD = /^(?:서론|본론|결론|머리말|맺음말|들어가며|나가며|초록|참고\s?문헌|abstract|introduction|conclusion|references|chapter \d+|제?\s?\d+\s?[장절])(?![\p{L}])/iu;
const LETTER = /^(?:dear |to\.? |.{1,12}(?:에게|께)[,.]?$)|(?:드림|올림|보냄)\.?$|^(?:love|sincerely|yours|best),?$/iu;

const wide = (text: string) => /[가-힣]/u.test(text) ? 1 : 1.7;
const rowsOf = (block: string) => block.split('\n').map(line => line.trim()).filter(Boolean);
/** Things a note has and a verse does not: a link, a figure, a list, "a: b". */
const noted = (block: string) => /https?:\/\/|\d|^\s*[-*•·‣▪☐☑]|\S:\s|[=→]|@/mu.test(block);
/** A name on the first line and more under it, as Apple Notes and Samsung Notes keep one. */
function titled(block: string): boolean {
  const [first, ...rest] = rowsOf(block);
  if (!first || !rest.length || first.length > 22 * wide(first) || /[.!?…,~]$/u.test(first) || MARKED.test(first)) return false;
  return rest.some(line => MARKED.test(line) || TICKED.test(line) || NUMBERED.test(line) || line.length >= Math.max(20 * wide(line), first.length * 1.5));
}
const verse = (block: string) => { const rows = rowsOf(block); return rows.length > 1 && !titled(block) && !noted(block) && rows.every(line => line.length <= 32 * wide(line)); };
type Shape = 'link' | 'list' | 'titled' | 'verse' | 'line' | 'passage';
function shapeOf(block: string): Shape {
  const rows = rowsOf(block);
  if (/^https?:\/\/\S+$/iu.test(rows[0]!) || rows.length === 1 && /https?:\/\//iu.test(rows[0]!)) return 'link';
  if (titled(block)) return 'titled';
  if (rows.length > 1 && rows.filter(line => MARKED.test(line) || TICKED.test(line) || NUMBERED.test(line)).length >= rows.length - 1) return 'list';
  if (verse(block)) return 'verse';
  return block.length > 90 * wide(block) ? 'passage' : 'line';
}
const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** One text, whatever stands between its parts. */
function isOneText(blocks: string[]): boolean {
  if (blocks.some(block => GOES_ON.test(block) || ESSAY_HEAD.test(block) || /^\p{Ll}/u.test(block) && !/^https?:/iu.test(block) && /\p{Script=Latin}/u.test(block[0]!))) return true;
  if (LETTER.test(rowsOf(blocks[0]!)[0]!) || LETTER.test(rowsOf(blocks.at(-1)!).at(-1)!)) return true;
  /* A refrain. */
  const heard = new Map<string, number>();
  for (const [at, block] of blocks.entries()) for (const line of new Set(rowsOf(block))) {
    if (letters(line) < 4) continue;
    if (heard.has(line) && heard.get(line) !== at) return true;
    heard.set(line, at);
  }
  if (blocks.filter(verse).length > blocks.length / 2) return true;
  if (middle(blocks.map(block => block.length / wide(block))) > 260) return true;
  return false;
}

function plainlySeveral(text: string): string[] | null {
  if (aiChatText(text)) return null;
  const lines = text.split('\n'), trimmed = lines.filter(line => line.trim());
  const pieces = (parts: string[]) => parts.map(part => part.replace(/^\s*\n/u, '').trim()).filter(Boolean);

  /* A day over each: a diary, or notes copied with their dates. The day stays with the words under it. */
  if (DAY_LINE.test(trimmed[0]?.trim() ?? '')) {
    const dated: string[] = [];
    for (const line of lines) if (DAY_LINE.test(line.trim())) dated.push(line); else dated[dated.length - 1] += `\n${line}`;
    const kept = pieces(dated);
    if (kept.length > 1 && kept.every(part => rowsOf(part).length > 1)) return kept;
  }

  /* A line drawn between them. (Stars are left alone: a story breaks with those.) */
  if (lines.filter(line => DIVIDER.test(line)).length > 1) {
    const cut = pieces(text.split(/\n/u).reduce<string[]>((parts, line) => { if (DIVIDER.test(line)) parts.push(''); else parts[parts.length - 1] += `${line}\n`; return parts; }, ['']));
    return cut.length > 2 && !isOneText(cut) ? cut : null;
  }

  /* A list, each of it a thought: no name over it, nothing to tick, no numbers. Short things under one another are one list. */
  if (MARKED.test(trimmed[0] ?? '') && trimmed.length > 2) {
    const items: string[] = [];
    for (const line of trimmed) if (/^\s{2,}/u.test(line) || !MARKED.test(line)) items[items.length - 1] += `\n${line.trim()}`; else items.push(line.replace(MARKED, ''));
    if (items.length > 2 && !items.some(item => TICKED.test(item)) && !trimmed.some(line => TICKED.test(line)) && middle(items.map(item => item.length / wide(item))) >= 14 && !isOneText(items)) return items;
    return null;
  }

  /* Only space between them. Two empty lines, or more, where one is used inside a note, is a person putting notes apart. */
  const far = pieces(text.split(/\n(?:[ \t]*\n){2,}/u)), apart = far.length > 2 ? far : pieces(text.split(/\n[ \t]*\n/u));
  if (apart.length < 3 || isOneText(apart)) return null;
  const shapes = apart.map(shapeOf), kinds = new Set(shapes);
  /* One name standing alone over all of it, or one subject carried from part to part (a recipe, a report). */
  if (shapes[0] === 'line' && !/[.!?…]$/u.test(apart[0]!) && !noted(apart[0]!) && apart[0]!.length <= 22 * wide(apart[0]!)) return null;
  const subjects = apart.map(wordsOf);
  if (subjects.every((words, at) => at === 0 || [...words].some(word => subjects[at - 1]!.has(word)))) return null;
  /* Most have a name over them; or they are three different kinds of thing, as notes are and the parts of one text are not. */
  if (shapes.filter(shape => shape === 'titled').length * 3 >= apart.length * 2) return apart;
  if (kinds.size > 2 && (kinds.has('link') || kinds.has('list'))) return apart;
  if (far.length > 2 && kinds.size > 1 && apart.filter(noted).length * 2 >= apart.length) return apart;
  return null;
}

/** Chats in these, and not all by one hand: one chat saved in parts, or two chats,
    may each hold one name and still be two people's. */
export function morePeople(texts: string[]): boolean {
  return new Set(texts.flatMap(text => readChat(plain(text).trim())?.said.map(row => row.who) ?? [])).size > 1;
}

/** What is in this text. `myName`: what the person is called here, to know their own chat by. */
export function readBrought(input: string, myName?: string | null): Brought {
  const text = plain(input).trim();
  if (text.length < 20) return { kind: 'one' };
  const chat = readChat(text);
  if (chat) return fromChat(chat, myName);
  if (peopleTalking(text)) return { kind: 'others' };
  const several = plainlySeveral(text);
  const found: Brought = several ? offered(several, true) : { kind: 'one' };
  return found.kind === 'many' && found.notes.length < 2 ? { kind: 'one' } : found;
}

/* ═══ WHICH OF THEM SPEAKS FOR THE REST ═════════════════════════════════════
   WAKA thinks out loud about the last one saved, beside the few before it. So
   the two most likely to meet go last: the pair that shares the rarest words,
   passing over one note kept twice, which says the same and joins nothing.
   The rest keep their order, oldest first. Nothing is claimed by this; whether
   the two really meet is decided where it always is. */
const COMMON = new Set(['나', '내', '너', '네', '그', '이', '저', '거', '것', '게', '더', '안', '못', '때', '수', '한', '다', '또', '왜', '뭐', '오늘', '내일', '어제', '그냥', '진짜', '정말', '너무', '나는', '내가', '우리', '하는', '있는', '없는', '같은', '그런', '이런', '하고', '해서', '했다', '있다', '없다', '싶다', '같다', '이거', '그거', '사람', '생각',
  'this', 'that', 'with', 'have', 'from', 'what', 'when', 'just', 'like', 'they', 'them', 'your', 'about', 'there', 'would', 'been', 'were', 'will', 'more', 'some', 'then', 'than', 'really', 'today', 'think', 'people']);
const wordsOf = (text: string) => new Set((text.replace(ADDRESS, ' ').toLowerCase().match(/[가-힣]{2,}|\p{Script=Latin}{4,}/gu) ?? []).filter(word => !COMMON.has(word)).map(word => /[가-힣]/u.test(word) ? word.replace(/(?<=.)(?:에서|에게|으로|까지|부터|처럼|[은는이가을를에의도로와과만])$/u, '').slice(0, 2) : word.slice(0, 6)).filter(word => !COMMON.has(word)));
export function pairLast(notes: string[]): string[] {
  const words = notes.map(wordsOf), count = new Map<string, number>();
  for (const set of words) for (const word of set) count.set(word, (count.get(word) ?? 0) + 1);
  let best = 0, pair: [number, number] | null = null;
  for (let later = notes.length - 1; later > 0; later -= 1) for (let earlier = later - 1; earlier >= 0; earlier -= 1) {
    let shared = 0, same = 0;
    for (const word of words[later]!) if (words[earlier]!.has(word)) { shared += 1 / count.get(word)!; same += 1; }
    if (same > 2 && same > 0.6 * Math.min(words[later]!.size, words[earlier]!.size)) continue;
    if (shared > best) { best = shared; pair = [earlier, later]; }
  }
  /* None meet: the newest that says something, not a link or a list, is the one to speak of. */
  const said = [...notes].reverse().find(note => !/^https?:|^\s*[-*•·☐☑]/mu.test(note) && letters(note) > 7);
  if (!pair && said) return [...notes.filter(note => note !== said), said];
  return pair ? [...notes.filter((_, at) => !pair!.includes(at)), notes[pair[0]]!, notes[pair[1]]!] : notes;
}
