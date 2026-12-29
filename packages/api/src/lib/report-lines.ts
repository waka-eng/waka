/**
 * ═══ THEIR OWN LINES, TO PICK FROM (docs/goals/a-report-about-me.md) ═══
 *
 * For the film of their season the person picks every line before anything plays.
 * This finds what they may pick: short things they typed, whole and word for word.
 * Pure: no model, no database, nothing kept, and nothing about how it looks.
 *
 *   - THEIRS: never a quoted line, a pasted chat, or an answer WAKA worded and they
 *     only pressed. What came in from another app, a list, an agent or a talk is not
 *     read at all (`reports.ts`).
 *   - NOTHING OF PAIN: an inspiration that speaks of it anywhere gives no line
 *     (`fit-to-show.ts`, the rule of the picture with their words).
 *   - SOMEBODY BY NAME comes after everything else, marked, so it is asked about.
 *   - NO NUMERAL: no date, no time, no count.
 *
 * WHAT CODE CANNOT HOLD: pain said in words nobody listed, a bare name, and a line of
 * somebody else's typed with no sign of it (a lyric). So nothing is chosen for them.
 */
import type { FilmLine } from '../../../web/src/lib/report-parts.js';
import { answerLineKey } from '../../../web/src/lib/same-thought.js';
import { namesSomeone } from '../../../web/src/lib/names-someone.js';
import { hurts, isHard, NOT_A_PLACE_TO_POST } from './fit-to-show.js';
import { MAX_TEXT_CHARS } from './inspiration-limits.js';
import { besideAddress } from './quoted-save.js';
import { isChore, kindOf, offEnds, plainLine, readsAsWant, SAYS_DONE } from './report-phrases.js';
import { splitImageReading } from './save-material.js';
import { unquoted } from './save-reaction-material.js';
import { letters } from './shared-words.js';
import { quotedSpans, readingWords, sameStem } from './top-of-mind-quality.js';

/** One inspiration of theirs, as much of it as a line may need. */
export interface ReportSave {
  id: string;
  savedAt: Date;
  /** `inspirations.text`. */
  text: string;
  /** What they were asked about it, and answered (`reflections`). */
  answers?: ReadonlyArray<{ question: string; answer: string }>;
  /** Its image attachments; `reading` is the effective description, null until it is ready. */
  photos?: ReadonlyArray<{ id: string; reading: string | null }>;
}

/* ═══ HOW MUCH IS READ ══════════════════════════════════════════════════
   This runs on the thread that answers everybody, so what is read is bounded
   and each inspiration is read once, however many lines are cut from it. */

/** Of one inspiration, or one answer: how much of it lines are cut from. */
export const REPORT_LETTERS_READ = 800;
/** Of all of them, newest first: how much is looked at at all. */
export const REPORT_LETTERS_IN_ALL = 1_000_000;
/** Lines to pick from, and of one inspiration at most. */
export const REPORT_LINES_OFFERED = 24, REPORT_LINES_OF_ONE = 2;

const allSaid = (save: ReportSave): string[] => [save.text, ...(save.answers ?? []).map(one => one.answer), ...(save.photos ?? []).map(photo => photo.reading ?? '')];
/** The newest of these, as many as may be read. `saves` newest first. */
export function readable(saves: readonly ReportSave[]): ReportSave[] {
  let left = REPORT_LETTERS_IN_ALL;
  const past = saves.findIndex(save => (left -= allSaid(save).reduce((sum, said) => sum + said.length, 0)) < 0);
  return past < 0 ? [...saves] : saves.slice(0, past);
}
/** What was worked out about an inspiration, for as long as it is held in memory. */
function once<T>(work: (save: ReportSave) => T): (save: ReportSave) => T {
  const known = new WeakMap<ReportSave, { is: T }>();
  return save => { let had = known.get(save); if (!had) known.set(save, had = { is: work(save) }); return had.is; };
}
/** As much of a piece as lines are cut from, up to the end of its last whole sentence: half a sentence is not their line. */
function start(piece: string): string {
  if (piece.length <= REPORT_LETTERS_READ) return piece;
  const read = piece.slice(0, REPORT_LETTERS_READ);
  return read.slice(0, Math.max(...['\n', '.', '!', '?', '。', '！', '？', '…'].map(mark => read.lastIndexOf(mark))) + 1);
}

/* ═══ WHOSE WORDS ═══════════════════════════════════════════════════════ */

/** More addresses than this is a list of links, not something they said. */
const LINKS = 12;
/* "Bom: …" twice, "[봄] [오후 3:02] …", or one "ChatGPT said:": a chat was pasted, and no rule says which half is theirs. */
const SPEAKS = /^(?:\[[^\]\n]{1,24}\] ?\[[^\]\n]{1,16}\]|(?!https?:)[^\s:：]{1,20}(?: [^\s:：]{1,12})? ?[:：]\s*\S)/gmu;
const AI_SPEAKS = /^(?:[^\n:：]{0,24}\bsaid|[^\n:：]{1,20}의 말|chatgpt|claude|gemini|copilot|perplexity|grok|assistant) ?[:：]/imu;
export const isPastedChat = (text: string): boolean => AI_SPEAKS.test(text) || (text.match(SPEAKS)?.length ?? 0) > 1;
/** One of the answers WAKA offered under its question, pressed: `pickedAnswer` keeps those offered in brackets after it. */
export function pressed({ question, answer }: { question: string; answer: string }): boolean {
  const from = question.lastIndexOf(' [');
  return from >= 0 && question.endsWith(']') && ` / ${question.slice(from + 2, -1)} / `.includes(` / ${answer.trim()} / `);
}
/** What they typed, each piece apart, so no line runs from one into the next. A run of spaces is one, and of line ends one, so no rule below walks a long gap again and again. */
export const ownPieces = once((save): readonly string[] => {
  const read = start(save.text), links = read.match(/https?:|www\./giu)?.length ?? 0;
  return [links > LINKS || isPastedChat(read) ? '' : unquoted(besideAddress(read)), ...(save.answers ?? []).filter(one => !pressed(one)).map(one => start(one.answer))]
    .map(piece => piece.normalize('NFC').replace(/\s+/gu, gap => gap.includes('\n') ? '\n' : ' ').trim()).filter(piece => letters(piece) > 0);
});

/* ═══ NOTHING OF PAIN ═══════════════════════════════════════════════════ */

/** Looked at whole, past where lines are cut from. One longer than anybody can save here is not looked at, so nothing is cut from it. */
const unread = (said: string) => said.length > MAX_TEXT_CHARS;
const wasHard = once(save => allSaid(save).some(said => !unread(said) && isHard(said)));
/** An inspiration no line is cut from, whatever the line itself says: one cut from a hard day is still about it. */
export const untouchable = once(save => allSaid(save).some(said => unread(said) || hurts(said)));

/** How far back a hard stretch still counts, and how much of it makes one: two inspirations of loss or illness, and those at least a quarter of what they saved in the time. One sad day in a full season is not one. */
const HARD_MS = 45 * 24 * 60 * 60 * 1000;
export function hardStretch(saves: readonly ReportSave[], now: Date): boolean {
  const lately = saves.filter(save => now.getTime() - save.savedAt.getTime() < HARD_MS), hard = lately.filter(wasHard).length;
  return hard > 1 && hard * 4 >= lately.length;
}

/* ═══ A PHOTO ═══════════════════════════════════════════════════════════ */

const NOT_A_PHOTO = /\b(?:screenshots?|screen ?(?:shot|capture|recording)s?|screen of|app|apps|interface|web ?(?:site|page)|browser|chat|messages?|messenger|conversation|dm|tweet|posts?|feed|story|reel|video|movie|film still|subtitle|caption|meme|comic|cartoon|webtoon|manga|anime|illustration|drawing|painting|artwork|diagram|chart|slide|infographic|poster|flyer|advert\w*|logo|document|e-?mail|article|newspaper|magazine|book|page|certificate|ticket|id card|passport|bank|invoice|prescription|qr)\b|스크린샷|캡처|화면|채팅|대화창|게시물|포스터|문서|만화|그림/iu;
const SOMEBODY = /\b(?:person|people|persons|man|men|woman|women|boys?|girls?|child|children|kids?|bab(?:y|ies)|friends?|couple|family|crowd|face|faces|selfie|portrait|student|students|someone|somebody|he|she|they are|player|players|singer|actor|actress|celebrity)\b|사람|얼굴|아이|친구|여자|남자|인물/iu;
const IS_A_PHOTO = /\b(?:photo(?:graph)?s?|picture taken|snapshot)\b|사진/iu;
/** More words than a shop's sign has: a receipt, a letter, a page. It may hold an address or a card number. */
const SIGN_LETTERS = 24;

export type PhotoIssue = 'unread' | 'not_a_photo' | 'holds_words' | 'somebody' | 'tender';
/**
 * MAY THIS PHOTO GO BEHIND THE LINE UNASKED? Known from the description made when it
 * was saved, which says first what the image is ("a screenshot of an app", "a
 * photograph") and writes out its words. Where that is missing, old or unsure: no.
 */
export function photoIssue(photo: { reading: string | null }): PhotoIssue | null {
  if (!photo.reading?.trim()) return 'unread';
  const { words, scene } = splitImageReading(photo.reading);
  if (!scene) return 'unread';
  if (NOT_A_PLACE_TO_POST.test(scene)) return 'tender';
  if (NOT_A_PHOTO.test(scene) || !IS_A_PHOTO.test(scene)) return 'not_a_photo';
  if (SOMEBODY.test(scene)) return 'somebody';
  if (words && !/^none\.?$/iu.test(words.trim()) && letters(words) > SIGN_LETTERS) return 'holds_words';
  return null;
}

const photoOf = once(save => save.photos?.find(photo => !photoIssue(photo))?.id ?? null);

/* ═══ A LINE ════════════════════════════════════════════════════════════ */

/* Words anybody's line could be made of. One of nothing else says nothing of whose it is. */
const ANYBODY = new Set((`나 내 나의 너 우리 겨울 봄 여름 가을 계절 밤 새벽 아침 저녁 오후 낮 하루 오늘 내일 어제 요즘 매일 일상 시간 순간 기억 추억 기록 조각 조각들 이야기 생각 생각들 마음 감정 감성 취향 추구미 무드
청춘 스물 스무살 시작 끝 처음 마지막 다시 그리고 여전히 아직 여기 어딘가 사이 틈 너머 속 안 위 길 여정 여행 산책 걷기 걷는 밤산책 꿈 꿈꾸는 희망 행복 사랑 위로 쉼 휴식 여유 고요 고요한 조용한 따뜻한 작은 소소한 특별한 평범한
빛 빛나는 별 달 하늘 바다 비 눈 바람 구름 노을 온도 색 색깔 향기 계속 자꾸 좋아하는 좋아하는것 좋은 것 것들 날 날들 있는 없는 오는 한 한잔 잔 커피 음악 사진 성장 변화 발견 도전 용기 자유 나만의 온전한 진짜 그냥 후 전 중 의 와 과`)
  .split(/\s+/u));
const ANYBODY_EN = new Set(`a an the of in on at to for and or my me i you your our we us it is are was be this that these those after before with without still again always never just only
winter spring summer autumn fall season night nights day days morning evening dawn dusk midnight today time moment moments memory memories story stories life living days year chapter
quiet small little slow soft warm bright simple golden blue good new old things thing stuff something everything nothing someone everyone
dream dreams dreaming hope love light lights stars star moon sky sea rain snow wind sunset journey path way road walk walks walking begin beginning beginnings start end ending first last
heart mind soul mood vibe vibes feeling feelings thoughts thinking coffee music photos youth young growth change home world becoming being`.split(/\s+/u));
const anybodys = (word: string) => ANYBODY.has(word) || ANYBODY_EN.has(word) || ANYBODY.has(word.replace(/(?:은|는|이|가|을|를|에|의|로|도|만|과|와|들)$/u, ''));
/* Points at something nobody will see. */
const POINTS = /^(?:이거|이건|이게|저거|저건|그거|그건|그게|그래서|그런데|근데|또|그리고|여기|거기|this|that|it|these|those|so|and|but|he|she|they)(?![가-힣A-Za-z])/iu;
const DANGLES = /(?:은|는|을|를|의|에|와|과|랑|고|서|면|며|니까|지만|는데|은데|던|한|할|and|but|the|a|of|to|with|because|so|when|if)$/iu;
/* Spellings that are wrong whatever is meant: such a line comes last. */
const SLIP = /일어 ?버[리렸림]|됬|되요|되서|안되(?=[^가-힣]|$)|않되|않돼|않 ?했|않 ?하|안았(?:다|어|음)|몇일|왠만|왠지몰|웬지|금새|어의 ?없|설겆이|할께|갈께|줄께|볼께|올께|해야되|먹어야되|역활|희안|오랫만|챙피|찌게|육계장|떡볶기|떢볶이|김치찌게|구지 |궂이|일부로|어떻해|어떡게|문안하|들어나|바램이|뵈요|뵜|쫌|잇다|잇어|잇음|잇네|햇다|햇어|햇음|갓다|갓어|왓다|왓어|엇다|엇어|엇음|엿다|네요ㅛ|[가-힣][ㄱ-ㅎㅏ-ㅣ](?=[가-힣])|\b(?:teh|recieve|definately|seperate|tommorow|tomorow|untill|wich|becuase|alot|thier|freind|beleive|wierd|realy|goin|dont|cant|wont|didnt|isnt|im|ive)\b/iu;

const keyOf = (text: string) => answerLineKey(text.normalize('NFC'));
const hangulOf = (text: string) => { let count = 0; for (let at = 0; at < text.length; at += 1) { const code = text.charCodeAt(at); if (code >= 0xac00 && code <= 0xd7a3) count += 1; } return count; };
/** As letters of Korean, which say about twice as much. */
const sizeOf = (text: string) => hangulOf(text) ? letters(text) : letters(text) / 2;

interface Candidate { words: string; from: string; says: string; kind: FilmLine['kind']; rank: number; at: number }
/** Every short thing they said, best first, by what costs little to see. Whether one may be shown is asked when it is reached (`stands`): two dozen are, of what can be thousands. */
function candidates(saves: readonly ReportSave[]): Candidate[] {
  const out: Candidate[] = [], collate = new Intl.Collator().compare;
  for (const save of saves) {
    for (const piece of ownPieces(save)) for (const part of piece.split(/[\n.!?。！？…]+|(?<=\S)[,;:]\s+|\s+[-–—]\s+/u)) {
      const words = offEnds(part, /[\s"'“‘(~^]/u, /[\s"'”’)~ㅋㅎㅠㅜ^]/u), size = sizeOf(words);
      if (size < 2 || size > 18 || /\p{N}/u.test(words)) continue;
      const plain = plainLine(words), kind = kindOf(plain);
      if (DANGLES.test(plain) || POINTS.test(plain)) continue;
      /* With no heading to say what it is, it has to be worth reading by itself. */
      if (!kind && (size < 4 || !plain.includes(' ') || isChore(plain) || !readingWords(plain).some(word => !anybodys(word)))) continue;
      /* Near nine letters reads best going by. A place says most in fewest words, and a photo of its own helps it. */
      out.push({ words, from: save.id, says: keyOf(plain), kind, at: save.savedAt.getTime(),
        rank: Math.abs(size - 9) - (photoOf(save) ? 3 : 0) + (SLIP.test(words) ? 20 : 0) + (kind === 'place' ? -3 : kind ? 0 : 6) + (namesSomeone(words) ? 40 : 0) });
    }
  }
  return out.sort((a, b) => a.rank - b.rank || b.at - a.at || collate(a.words, b.words));
}
/** Nothing of pain in all that was said there, nor in the line once cut, and not all of it inside quote marks. */
const stands = (words: string, save: ReportSave): boolean => !untouchable(save) && !hurts(words) && !ownPieces(save).some(piece => quotedSpans(piece).some(said => said.replace(/\n/gu, ' ').includes(words)));

/* ═══ WHAT HAS NOT HAPPENED YET ═════════════════════════════════════════ */

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const WANTING = /싶|야지|야겠|좋겠|언젠가|언젠간|직접|배우|배워|만들|^(?:열|하나|한번|해|하|보고|졸업|내년|올해)|^(?:want|wanna|love|hope|someday|open|make|build|write|learn|really|just|still)$/iu;
/** Wants to choose the last scene from. */
const WANTS_OFFERED = 4;
/** A want of more letters than this is no line, and after this many that have come true no older one is looked for. */
const WANT_READ = 200, WANTS_LOOKED_AT = 12;
/** The words of what says something was done. */
const doneWords = once(save => [...new Set(ownPieces(save).filter(piece => SAYS_DONE.test(piece)).flatMap(piece => readingWords(piece)))]);
/* Words of one stem begin with the same two letters, which costs nothing to see. */
const alike = (one: string, other: string) => one.charCodeAt(0) === other.charCodeAt(0) && one.charCodeAt(1) === other.charCodeAt(1) && sameStem(one, other);
/**
 * THEIR WANTS THAT HAVE NOT HAPPENED, whole and word for word, newest first: of the
 * last year, whose own words plainly say it (`report-phrases.ts`). Never one that is
 * dark, about somebody else, or that something they saved since says is done.
 */
function wantsOf(saves: readonly ReportSave[]): Array<{ words: string; from: string }> {
  const newest = Math.max(0, ...saves.map(save => save.savedAt.getTime())), out: Array<{ words: string; from: string }> = [];
  let done = 0;
  for (const save of saves.filter(one => newest - one.savedAt.getTime() < YEAR_MS).sort((a, b) => b.savedAt.getTime() - a.savedAt.getTime())) {
    const said = ownPieces(save).flatMap(piece => piece.split(/(?<=[.!?。！？…])\s+|\n+/u)).map(one => one.trim()).filter(Boolean);
    for (const one of said) {
      /* Longer than the line may be: no rule below has to read it. */
      if (one.length > WANT_READ) continue;
      const words = offEnds(one, /["'“‘(]/u, /[\s"'”’).!~…ㅋㅎㅠㅜ^]/u);
      if (sizeOf(words) > 26 || /\p{N}/u.test(words) || !readsAsWant(one)) continue;
      /* What refuses it beside the others refuses every one of them. */
      if (!readsAsWant(one, said.filter(other => other !== one).join(' '))) break;
      if (namesSomeone(words) || !stands(words, save)) continue;
      const of = readingWords(words).filter(word => !anybodys(word) && !WANTING.test(word));
      if (saves.some(later => later.id !== save.id && later.savedAt >= save.savedAt && doneWords(later).some(word => of.some(mine => alike(mine, word))))) {
        if ((done += 1) >= WANTS_LOOKED_AT) return out;
        continue;
      }
      out.push({ words, from: save.id });
      if (out.length >= WANTS_OFFERED) return out;
      break;
    }
  }
  return out;
}

/* ═══ WHAT THEY MAY PICK ════════════════════════════════════════════════ */

/** What has been on their mind LATELY is what a season is made of; older ones only fill what is left. */
const LATELY_MS = 120 * 24 * 60 * 60 * 1000;
/** At most `REPORT_LINES_OFFERED`: what they want first, then the best, one of each inspiration before a second of any. */
export function linesToPick(saves: readonly ReportSave[]): FilmLine[] {
  const byId = new Map(saves.map(save => [save.id, save])), newest = Math.max(0, ...saves.map(save => save.savedAt.getTime()));
  const picked: Array<FilmLine & { says: string }> = [];
  const add = (words: string, from: string, says: string, kind: FilmLine['kind'], want: boolean) => picked.push({ from, words, kind, photo: photoOf(byId.get(from)!), ask: namesSomeone(words) ? 'someone' : null, want, says });
  for (const { words, from } of wantsOf(saves)) { const plain = plainLine(words); add(words, from, keyOf(plain), kindOf(plain), true); }
  const all = candidates(saves);
  for (const [since, most] of [[newest - LATELY_MS, 1], [newest - LATELY_MS, REPORT_LINES_OF_ONE], [0, 1], [0, REPORT_LINES_OF_ONE]] as const) for (const one of all) {
    if (picked.length >= REPORT_LINES_OFFERED) break;
    if (one.at < since || picked.filter(had => had.from === one.from).length >= most || picked.some(had => had.says.includes(one.says) || one.says.includes(had.says))) continue;
    if (stands(one.words, byId.get(one.from)!)) add(one.words, one.from, one.says, one.kind, false);
  }
  return picked.map(({ says: _, ...line }) => line);
}
