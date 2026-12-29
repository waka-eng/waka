/**
 * ═══ WHAT MAY STAND ON A PAGE SOMEBODY POSTS ══════════════════════════════
 *
 * The report about a person (docs/goals/a-report-about-me.md) is written in
 * one call and settled here, in code, before anybody sees it. Pure: no model,
 * no database.
 *
 *   - EVERY LINE IS THEIRS, WORD FOR WORD: cut from something they typed or
 *     answered, beginning at a word. Never from a page, a picture's words, a
 *     quoted line, or what came in from another app.
 *   - THE TITLE is the one thing WAKA words. It must rest on two of their
 *     inspirations, take a particular word from one of them, and not be a
 *     name for a kind of person or a title anybody could have.
 *   - WHEN NO TITLE STANDS, one of their own phrases is the title.
 *   - LOSS, HEALTH, WHAT THE LAW CALLS SENSITIVE, AND ANOTHER PERSON BY NAME
 *     are on no page, and neither is anything cut from an inspiration that
 *     speaks of them.
 *   - NO NUMERAL on any page: no date, no time, no count, theirs included.
 *   - A SCREENSHOT, SOMEONE ELSE'S POST OR A PHOTO OF A PERSON is never
 *     chosen for them. They may choose any photo of theirs themselves.
 *
 * What is refused is left out, with why, and nothing is said in its place.
 * WHAT CODE CANNOT HOLD: whether a title is good, and whether two lines
 * really disagree. A pass here means "not refused".
 */
import { answerLineKey } from '../../../web/src/lib/same-thought.js';
import type { ReportAsk, ReportPage, ReportSeason, ReportSlot } from '../../../web/src/lib/report-parts.js';
import { tooTender } from './asked-before-gates.js';
import { besideAddress } from './quoted-save.js';
import { MAX_TEXT_CHARS } from './inspiration-limits.js';
import { aboutSomebody, BLEAK, offEnds, readsAsWant, SAYS_DONE } from './report-phrases.js';
import { splitImageReading } from './save-material.js';
import { unquoted } from './save-reaction-material.js';
import { BANNED_WORDS } from './save-reaction-gates.js';
import { cleanEdges, letters, longEnough } from './shared-words.js';
import { breaksKoreanStyle, quotedSpans, readingWords, sameStem, usesDash } from './top-of-mind-quality.js';

/** One inspiration, as much of it as a page may need. */
export interface ReportSave {
  id: string;
  savedAt: Date;
  /** `inspirations.text`. */
  text: string;
  /** Their answers to what WAKA asked about it (`reflections`). */
  answers?: readonly string[];
  /** `inspirations.source` and `arrived_via`: an agent's words, and what came in from another app, are not theirs. */
  source?: 'app' | 'agent';
  arrivedVia?: 'share' | 'import' | 'chat' | null;
  /** Its image attachments; `reading` is the effective description, null until it is ready. */
  photos?: ReadonlyArray<{ id: string; reading: string | null }>;
}

/** A line and the inspiration it is cut from. */
export interface Cut { text: string; from: string }
/**
 * WHAT THE ONE CALL RETURNS. Every part may be null: nothing is said where
 * there is nothing. `titles` best first; the ones not used are what a "no" or
 * "another title" turns to, at no cost.
 */
export interface ReportDraft {
  titles: Array<{ title: string; restsOn: string[] }>;
  things: Cut[];
  work: { name: string; line: string | null; from: string } | null;
  turn: { then: Cut; now: Cut } | null;
  want: Cut | null;
  pair: { one: Cut; other: Cut } | null;
  /** Inspirations that name, or are about, another particular person, or are somebody else's words. */
  aboutOthers: string[];
}

export type TitleIssue = 'empty' | 'long' | 'mark' | 'numeral' | 'rests' | 'not_theirs' | 'anybody' | 'kind_of_person' | 'instruction' | 'copy' | 'tender' | 'names_someone' | 'refused';
export type LineIssue = 'unknown_save' | 'not_theirs' | 'empty' | 'long' | 'numeral' | 'tender' | 'names_someone' | 'about_others' | 'refused' | 'too_close' | 'no_wish' | 'said_twice';

/* ═══ HOW MUCH IS READ ══════════════════════════════════════════════════
   This runs on the thread that answers everybody, so what is read is bounded
   and each inspiration is read once, however many lines are held to it. */

/** Of one inspiration, or one answer: how much of it lines are cut from. */
export const REPORT_LETTERS_READ = 800;
/** Of all of them, newest first: how much is looked at at all. */
export const REPORT_LETTERS_IN_ALL = 1_000_000;
const sizeOf = (save: ReportSave) => [save.text, ...(save.answers ?? []), ...(save.photos ?? []).map(photo => photo.reading ?? '')].reduce((sum, said) => sum + said.length, 0);
/** The newest of these, as many as may be read. `saves` newest first. */
export function readable(saves: readonly ReportSave[]): ReportSave[] {
  let left = REPORT_LETTERS_IN_ALL;
  const past = saves.findIndex(save => (left -= sizeOf(save)) < 0);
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
/** More addresses than this is a list of links, not something they said. */
const LINKS = 12;
const wordsOf = (text: string) => { const read = start(text); return (read.match(/https?:|www\./giu)?.length ?? 0) > LINKS ? '' : unquoted(besideAddress(read)); };
/* A run of spaces is one, and of line ends one, so no rule below walks a long gap again and again. */
const tidy = (pieces: readonly string[]) => pieces.map(piece => piece.normalize('NFC').replace(/\s+/gu, gap => gap.includes('\n') ? '\n' : ' ').trim()).filter(piece => letters(piece) > 0);

/* ═══ WHOSE WORDS ═══════════════════════════════════════════════════════ */

/** What they typed or answered themselves, each piece apart, so no line runs from one into the next. */
export const ownPieces = once((save): readonly string[] => save.source === 'agent' ? [] : tidy([...(save.arrivedVia === 'share' ? [] : [wordsOf(save.text)]), ...(save.answers ?? []).map(start)]));

/** What came in from another app: perhaps somebody else's words, so never used unasked. */
export const sharedPieces = once((save): readonly string[] => save.source === 'agent' || save.arrivedVia !== 'share' ? [] : tidy([wordsOf(save.text)]));
/** Its pieces with every gap one space, and what stands in quote marks in each. */
const flatten = (pieces: readonly string[]) => pieces.map(piece => ({ flat: piece.replace(/\n/gu, ' '), quoted: quotedSpans(piece).map(said => said.replace(/\n/gu, ' ')) }));
const ownFlat = once(save => flatten(ownPieces(save))), sharedFlat = once(save => flatten(sharedPieces(save)));

/* What may be left hanging off the end of a cut: "수영장" out of "수영장은". */
const TAIL = /^(?:은|는|이|가|을|를|에|의|로|으로|도|만|과|와|랑|이랑|나|이나|에서|까지|부터|처럼|보다|에게|한테|이라|라|라서|이라서|인데|인|이고|고)?(?=[\s.,!?…~)"'”’]|$)/u;
/* ㅋㅋ and ㅠ after a word are not part of it. */
const LETTER = /(?![ㄱ-ㅎㅏ-ㅣ])[\p{L}\p{N}]/u;
/** Where in their words this line stands, whole words only and not inside quote marks. */
function foundIn(line: string, save: ReportSave, shared = false): boolean {
  const text = line.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (!longEnough(text)) return false;
  return (shared ? sharedFlat(save) : ownFlat(save)).some(({ flat, quoted }) => {
    let at = flat.indexOf(text);
    while (at >= 0 && !cleanEdges(flat, at, at + text.length)) at = flat.indexOf(text, at + 1);
    if (at < 0) return false;
    const end = at + text.length;
    if (at > 0 && LETTER.test(flat[at - 1]!) && LETTER.test(flat[at]!)) return false;
    if (LETTER.test(flat[end - 1]!) && LETTER.test(flat[end] ?? ' ') && !TAIL.test(flat.slice(end, end + 8))) return false;
    return !quoted.some(said => said.includes(text));
  });
}

/* ═══ WHAT IS NEVER ON A PAGE ═══════════════════════════════════════════ */

/* Nouns that end in 이, so "고양이가" is a cat and not somebody called 고양. */
const NOUN_IN_I = /(?:고양|강아지|떡볶|어린|호랑|원숭|지팡|목걸|귀걸|놀|종|아|길|깊|높|넓|나|먹|손잡|미닫|옷걸|책꽂|연필꽂|젊은|늙은|멍청|부엉|개구|달팽|거북|올빼미|오뎅꼬치|튀김말|김말|계란말|달걀말|눈사람|쌍둥|막둥|외동|곰팡|더듬|미꾸라지|칼잡|돈벌|맛보|해돋|해넘|집들|나들|물놀|불놀|꽃놀|손톱깎|연필깎|재떨|양|제|초|차|사|틈|때|둘|셋|많|같|없|있|높낮|구두닦|창문닦|벌|뜨개질|한|두|세|기다림|그림|소리|사람)이$/u;
const KIN = '(?:씨|쌤|선배|후배|언니|오빠|누나|교수님|과장님|팀장님)';
const PLAIN_BEFORE = /(?:는|은|던|한|의|네|떤|운|된|할|집|교|리|과|들|촌|님|방|반|층|알바|회사|가게|카페|동네|학교|동아리)$/u;
/**
 * ANOTHER PERSON BY NAME. Nothing in the product held this before, and code
 * can hold only the common shapes: a handle, a name with 이가 or 씨 after it, a
 * capital after "with". The writer marks the rest (`aboutOthers`), and the
 * person reads every page before anybody else does.
 */
export function namesSomeone(text: string): boolean {
  if (/(?:^|[^\p{L}\p{N}])@[\p{L}\p{N}_.]{2,}/u.test(text)) return true;
  for (const found of text.matchAll(/(?<![가-힣])([가-힣]{2,3}이)(?:가|랑|는|한테|네|도|를|의)?(?![가-힣])/gu)) {
    if (/이(?:가|랑|는|한테|네|를|의)$/u.test(found[0]) && !NOUN_IN_I.test(found[1]!)) return true;
  }
  for (const found of text.matchAll(new RegExp(`(?<![가-힣])([가-힣]{2,3}) ?${KIN}(?![가-힣]{2})`, 'gu'))) if (!PLAIN_BEFORE.test(found[1]!)) return true;
  return /\b(?:with|and|told|called|miss|love|for|to|by) (?!(?:I|God|Seoul|Korea|Instagram|English|Korean|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b)[A-Z][a-z]{2,}\b/u.test(text);
}

const NUMERAL = /\p{N}/u;
export const keyOf = (text: string) => answerLineKey(text.normalize('NFC'));

/* ═══ THE TITLE ═════════════════════════════════════════════════════════ */

export const TITLE_MAX = { hangul: 8, latin: 22, words: 4 } as const;
export const hangulOf = (text: string) => { let count = 0; for (let at = 0; at < text.length; at += 1) { const code = text.charCodeAt(at); if (code >= 0xac00 && code <= 0xd7a3) count += 1; } return count; };

/* Words any title could be made of. A title of nothing else could stand over anybody's winter. */
const ANYBODY = new Set((`나 내 나의 너 우리 겨울 봄 여름 가을 계절 밤 새벽 아침 저녁 오후 낮 하루 오늘 내일 어제 요즘 매일 일상 시간 순간 기억 추억 기록 조각 조각들 이야기 생각 생각들 마음 감정 감성 취향 추구미 무드
청춘 스물 스무살 시작 끝 처음 마지막 다시 그리고 여전히 아직 여기 어딘가 사이 틈 너머 속 안 위 길 여정 여행 산책 걷기 걷는 밤산책 꿈 꿈꾸는 희망 행복 사랑 위로 쉼 휴식 여유 고요 고요한 조용한 따뜻한 작은 소소한 특별한 평범한
빛 빛나는 별 달 하늘 바다 비 눈 바람 구름 노을 온도 색 색깔 향기 계속 자꾸 좋아하는 좋아하는것 좋은 것 것들 날 날들 있는 없는 오는 한 한잔 잔 커피 음악 사진 성장 변화 발견 도전 용기 자유 나만의 온전한 진짜 그냥 후 전 중 의 와 과`)
  .split(/\s+/u));
const ANYBODY_EN = new Set(`a an the of in on at to for and or my me i you your our we us it is are was be this that these those after before with without still again always never just only
winter spring summer autumn fall season night nights day days morning evening dawn dusk midnight today time moment moments memory memories story stories life living days year chapter
quiet small little slow soft warm bright simple golden blue good new old things thing stuff something everything nothing someone everyone
dream dreams dreaming hope love light lights stars star moon sky sea rain snow wind sunset journey path way road walk walks walking begin beginning beginnings start end ending first last
heart mind soul mood vibe vibes feeling feelings thoughts thinking coffee music photos youth young growth change home world becoming being`.split(/\s+/u));

/* A label for a sort of person: the card this must never be. */
const KIND_OF_PERSON = /(?:사람|인간|타입|스타일|덕후|장인|요정|천재|마스터|주의자|수집가|탐험가|몽상가|산책자|기록자|올빼미|집순이|집돌이|[EI][NS][FT][JP])$|\b(?:lover|dreamer|explorer|collector|seeker|wanderer|thinker|maker|creator|soul|girl|boy|person|type|owl|main character|[EI][NS][FT][JP])$/iu;
const INSTRUCTION = /(?:하자|보자|가자|해라|하라|세요|어요|아요|해요|니다|파이팅|화이팅|힘내)[!.]?$|^(?:be|stay|keep|go|let(?:'|’)?s|never|don(?:'|’)?t|just|do|find|follow|live|make)\b/iu;

const tokens = (title: string) => title.toLowerCase().match(/[\p{L}]+/gu) ?? [];
export const anybodys = (word: string) => ANYBODY.has(word) || ANYBODY_EN.has(word) || ANYBODY.has(word.replace(/(?:은|는|이|가|을|를|에|의|로|도|만|과|와|들)$/u, ''));

/** Why this title may not stand, or null. */
export function titleIssue(proposed: { title: string; restsOn: readonly string[] }, saves: ReadonlyMap<string, ReportSave>, held: { refused?: ReadonlySet<string>; aboutOthers?: ReadonlySet<string> } = {}): TitleIssue | null {
  const title = proposed.title.normalize('NFC').replace(/\s+/gu, ' ').trim(), said = tokens(title);
  if (!letters(title)) return 'empty';
  if (NUMERAL.test(title)) return 'numeral';
  if (/[^\p{L}\p{M} ?'’]/u.test(title)) return 'mark';
  if (hangulOf(title) > TITLE_MAX.hangul || said.length > TITLE_MAX.words || (!hangulOf(title) && letters(title) > TITLE_MAX.latin)) return 'long';
  if (held.refused?.has(keyOf(title))) return 'refused';
  if (KIND_OF_PERSON.test(title)) return 'kind_of_person';
  if (INSTRUCTION.test(title)) return 'instruction';
  if (new RegExp(BANNED_WORDS.source, 'iu').test(title) || breaksKoreanStyle(title) || usesDash(title)) return 'copy';
  if (tooTender(title)) return 'tender';
  if (namesSomeone(title)) return 'names_someone';
  if (said.every(anybodys)) return 'anybody';
  const rests = [...new Set(proposed.restsOn)].map(id => saves.get(id));
  if (rests.length < 2 || rests.some(save => !save || !ownPieces(save).length)) return 'rests';
  if (rests.some(save => held.aboutOthers?.has(save!.id) || untouchable(save!))) return 'tender';
  /* A word only this person's inspirations put there. */
  const particular = said.filter(word => !anybodys(word));
  const theirs = rests.flatMap(save => ownPieces(save!)).join('\n').toLowerCase(), words = readingWords(theirs);
  const named = particular.some(word => (hangulOf(word) ? new RegExp(`(?<![가-힣])${word}`, 'u').test(theirs) : false) || words.some(mine => (hangulOf(word) ? word.length >= 2 : true) && sameStem(word, mine)));
  return named ? null : 'not_theirs';
}

/* ═══ A LINE ════════════════════════════════════════════════════════════ */

/* Not grief and not illness, and still nobody's poster unless they say so: a bad stretch of sleep, a break-up. */
const NOT_TO_SHOW = /잠이? ?(?:안 ?[와오온]|못 ?[자잔])|못 ?잤|전 ?(?:남친|여친|남자친구|여자친구)|헤어[졌진지]|차였|\b(?:can(?:'|’)?t sleep|my ex|broke up|break-?up)\b/iu;

/** An inspiration no line is cut from, whatever the line itself says: a page cut from a hard day is still about it. Looked at whole, past where lines are cut from; one longer than anybody can save here is not looked at, so nothing is cut from it. */
export const untouchable = once((save): boolean =>
  [save.text, ...(save.answers ?? []), ...(save.photos ?? []).map(photo => photo.reading ?? '')].some(said => said.length > MAX_TEXT_CHARS || tooTender(said) || NOT_TO_SHOW.test(said)));
/** Something in it is low, sworn, or sore at somebody (`BLEAK`). */
export const isLow = once(save => ownPieces(save).some(piece => BLEAK.test(piece)));

/** How far back a hard stretch still counts, and how much of it makes one: two inspirations no line is cut from, and those at least a quarter of what they saved in the time. One sad day in a full season is not one. */
const HARD_MS = 45 * 24 * 60 * 60 * 1000;
export function hardStretch(saves: readonly ReportSave[], now: Date): boolean {
  const lately = saves.filter(save => now.getTime() - save.savedAt.getTime() < HARD_MS), hard = lately.filter(untouchable).length;
  return hard > 1 && hard * 4 >= lately.length;
}

const LINE_MAX = { thing: [16, 32], name: [22, 44], line: [48, 100], turn: [28, 60], want: [26, 52], pair: [36, 76] } as const;
type LineRole = keyof typeof LINE_MAX;

/** What the words of a line are, whoever asks: the report, its other titles and its film all hold the same lines. */
const linesOf = once(() => new Map<string, { tender: boolean; someone: boolean; own: boolean }>());
function about(text: string, save: ReportSave) {
  const known = linesOf(save);
  let had = known.get(text);
  if (!had) known.set(text, had = { tender: tooTender(text), someone: namesSomeone(text), own: foundIn(text, save) });
  return had;
}

export interface Held { refused?: ReadonlySet<string>; aboutOthers?: ReadonlySet<string> }
/** `asking`: the person themselves is choosing it, so what may be about or from somebody else is allowed here and asked about (`askOf`). */
export function lineIssue(cut: Cut, role: LineRole, saves: ReadonlyMap<string, ReportSave>, held: Held = {}, asking = false): LineIssue | null {
  const save = saves.get(cut.from), text = cut.text.normalize('NFC').trim();
  if (!save) return 'unknown_save';
  if (letters(text) < 2) return 'empty';
  const [hangul, latin] = LINE_MAX[role];
  if (hangulOf(text) ? letters(text) > hangul : letters(text) > latin) return 'long';
  if (NUMERAL.test(text)) return 'numeral';
  if (held.refused?.has(keyOf(text))) return 'refused';
  if (untouchable(save)) return 'tender';
  const is = about(text, save);
  if (is.tender) return 'tender';
  if (!asking && held.aboutOthers?.has(save.id)) return 'about_others';
  if (!asking && is.someone) return 'names_someone';
  return is.own || (asking && foundIn(text, save, true)) ? null : 'not_theirs';
}
/** What to ask before this line is on anything somebody else sees. */
export function askOf(cut: Cut, save: ReportSave, held: Held = {}): ReportAsk | null {
  if (namesSomeone(cut.text) || held.aboutOthers?.has(save.id)) return 'someone';
  return !foundIn(cut.text, save) && foundIn(cut.text, save, true) ? 'post' : null;
}

/* ═══ A PHOTO ═══════════════════════════════════════════════════════════ */

const NOT_A_PHOTO = /\b(?:screenshots?|screen ?(?:shot|capture|recording)s?|screen of|app|apps|interface|web ?(?:site|page)|browser|chat|messages?|messenger|conversation|dm|tweet|posts?|feed|story|reel|video|movie|film still|subtitle|caption|meme|comic|cartoon|webtoon|manga|anime|illustration|drawing|painting|artwork|diagram|chart|slide|infographic|poster|flyer|advert\w*|logo|document|e-?mail|article|newspaper|magazine|book|page|certificate|ticket|id card|passport|bank|invoice|prescription|qr)\b|스크린샷|캡처|화면|채팅|대화창|게시물|포스터|문서|만화|그림/iu;
/* What the check on their words does not hold, because it was written for words
   and a description names places: care, burial, and worship. */
const NOT_A_PLACE_TO_POST = /\b(?:hospitals?|clinic|ward|pharmacy|pills?|medicine|syringe|wheelchair|ambulance|funeral|cemetery|graves?|gravestone|tomb\w*|memorial|altar|urn|coffin|church|cathedral|mosque|temple|synagogue|crucifix|rosary|protest|rally|police)\b/iu;
const SOMEBODY = /\b(?:person|people|persons|man|men|woman|women|boys?|girls?|child|children|kids?|bab(?:y|ies)|friends?|couple|family|crowd|face|faces|selfie|portrait|student|students|someone|somebody|he|she|they are|player|players|singer|actor|actress|celebrity)\b|사람|얼굴|아이|친구|여자|남자|인물/iu;
const IS_A_PHOTO = /\b(?:photo(?:graph)?s?|picture taken|snapshot)\b|사진/iu;
/** More words than a shop's sign has: a receipt, a letter, a page. It may hold an address or a card number. */
const SIGN_LETTERS = 24;

export type PhotoIssue = 'unread' | 'from_elsewhere' | 'not_a_photo' | 'holds_words' | 'somebody' | 'tender';
/**
 * MAY THIS PHOTO BE CHOSEN FOR THEM? Known from what is stored: how the
 * inspiration came in, and the description made when it was saved, which says
 * first what the image is ("a screenshot of an app", "a photograph") and
 * writes out its words. Where that is missing, old or unsure the answer is no.
 * It is only about what is OFFERED: the person may put any photo of theirs on
 * a page with their own hand.
 */
export function photoIssue(save: ReportSave, photo: { reading: string | null }): PhotoIssue | null {
  if (save.source === 'agent' || save.arrivedVia === 'share') return 'from_elsewhere';
  if (!photo.reading?.trim()) return 'unread';
  if (untouchable(save)) return 'tender';
  const { words, scene } = splitImageReading(photo.reading);
  if (!scene) return 'unread';
  if (NOT_A_PLACE_TO_POST.test(scene)) return 'tender';
  if (NOT_A_PHOTO.test(scene) || !IS_A_PHOTO.test(scene)) return 'not_a_photo';
  if (SOMEBODY.test(scene)) return 'somebody';
  if (words && !/^none\.?$/iu.test(words.trim()) && letters(words) > SIGN_LETTERS) return 'holds_words';
  return null;
}
const firstPhoto = once(save => save.photos?.find(photo => !photoIssue(save, photo))?.id ?? null);
export const photoOf = (save: ReportSave | undefined): string | null => save ? firstPhoto(save) : null;

/* ═══ THEIR OWN PHRASES, WITH NO MODEL ══════════════════════════════════ */

/* Points at something the page will not show. */
export const POINTS = /^(?:이거|이건|이게|저거|저건|그거|그건|그게|그래서|그런데|근데|또|그리고|여기|거기|this|that|it|these|those|so|and|but|he|she|they)(?![가-힣A-Za-z])/iu;
export const DANGLES = /(?:은|는|을|를|의|에|와|과|랑|고|서|면|며|니까|지만|는데|은데|던|한|할|and|but|the|a|of|to|with|because|so|when|if)$/iu;
/* SLIPS THAT ARE NEVER ANYTHING ELSE. A title is one line in letters the size
   of a hand, so a line with one of these is not offered as one ("일어버림" was).
   Only spellings that are wrong whatever is meant: a slip that is also a word
   cannot be told apart cheaply, and the person can press any words on a page
   and put them right. */
const SLIP = /일어 ?버[리렸림]|됬|되요|되서|안되(?=[^가-힣]|$)|않되|않돼|않 ?했|않 ?하|안았(?:다|어|음)|몇일|왠만|왠지몰|웬지|금새|어의 ?없|설겆이|할께|갈께|줄께|볼께|올께|해야되|먹어야되|역활|희안|오랫만|챙피|찌게|육계장|떡볶기|떢볶이|김치찌게|구지 |궂이|일부로|어떻해|어떡게|문안하|들어나|바램이|뵈요|뵜|쫌|잇다|잇어|잇음|잇네|햇다|햇어|햇음|갓다|갓어|왓다|왓어|엇다|엇어|엇음|엿다|네요ㅛ|[가-힣][ㄱ-ㅎㅏ-ㅣ](?=[가-힣])|\b(?:teh|recieve|definately|seperate|tommorow|tomorow|untill|wich|becuase|alot|thier|freind|beleive|wierd|realy|goin|dont|cant|wont|didnt|isnt|im|ive)\b/iu;
export const likelySlip = (text: string): boolean => SLIP.test(text);

/** A piece in the short parts a line may be: at its marks, its line ends and its dashes. */
export const partsOf = (piece: string): string[] => piece.split(/[\n.!?。！？…]+|(?<=\S)[,;:]\s+|\s+[-–—]\s+/u);
const phrasesOf = (pieces: readonly string[]) => pieces.flatMap(partsOf).flatMap(part => {
  const text = offEnds(part, /[\s"'“‘(]/u, /[\s"'”’)~ㅋㅎㅠㅜ^]/u), size = hangulOf(text) ? letters(text) : letters(text) / 2;
  return size < 4 || size > 18 || !text.includes(' ') || DANGLES.test(text) || POINTS.test(text) || !readingWords(text).some(word => !anybodys(word)) ? [] : [{ text, size, key: keyOf(text) }];
});
const ownOnes = once(save => phrasesOf(ownPieces(save))), sharedOnes = once(save => phrasesOf(sharedPieces(save)));
/** Whole short things they said, the kind that can stand alone, best first. `asking`: also what has to be asked about, for the person's own choosing. */
export function ownPhrases(saves: readonly ReportSave[], held: Held = {}, asking = false): Cut[] {
  const byId = new Map(saves.map(save => [save.id, save])), said = new Set<string>(), out: Array<Cut & { rank: number; at: number }> = [];
  for (const save of saves) for (const { text, size, key } of asking ? [...ownOnes(save), ...sharedOnes(save)] : ownOnes(save)) {
    if (said.has(key) || lineIssue({ text, from: save.id }, 'name', byId, held, asking)) continue;
    said.add(key);
    /* Near ten letters fills a page best; one with a photo of its own comes first among equals. */
    out.push({ text, from: save.id, rank: Math.abs(size - 10) - (photoOf(save) ? 3 : 0) + (likelySlip(text) ? 20 : 0), at: save.savedAt.getTime() });
  }
  return out.sort((a, b) => a.rank - b.rank || b.at - a.at).map(({ text, from }) => ({ text, from }));
}

/* ═══ WHAT HAS NOT HAPPENED YET ═════════════════════════════════════════ */

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const WANTING = /싶|야지|야겠|좋겠|언젠가|언젠간|직접|배우|배워|만들|^(?:열|하나|한번|해|하|보고|졸업|내년|올해)|^(?:want|wanna|love|hope|someday|open|make|build|write|learn|really|just|still)$/iu;
/** A want of more letters than this is no line, and after this many that have come true no older one is looked for. */
const WANT_READ = 200, WANTS_LOOKED_AT = 12;
/** The words of what says something was done. */
const doneWords = once(save => [...new Set(ownPieces(save).filter(piece => SAYS_DONE.test(piece)).flatMap(piece => readingWords(piece)))]);
/* Words of one stem begin with the same two letters, which costs nothing to see. */
const alike = (one: string, other: string) => one.charCodeAt(0) === other.charCodeAt(0) && one.charCodeAt(1) === other.charCodeAt(1) && sameStem(one, other);
/**
 * ONE WANT OF THEIRS THAT HAS NOT HAPPENED, whole and word for word, or null:
 * what they handed WAKA to hold first (`handed`, by inspiration), then the
 * newest of the last year whose own words plainly say it (`report-phrases.ts`).
 * Never one that is dark, about somebody else, or that something they saved
 * since says is done. With none the person is asked for one, and it is never
 * guessed at.
 */
export function lastScene(saves: readonly ReportSave[], { handed = [], held = {} }: { handed?: readonly string[]; held?: Held } = {}): Cut | null {
  const byId = new Map(saves.map(save => [save.id, save])), newest = Math.max(0, ...saves.map(save => save.savedAt.getTime()));
  const rest = saves.filter(save => !handed.includes(save.id) && newest - save.savedAt.getTime() < YEAR_MS).sort((a, b) => b.savedAt.getTime() - a.savedAt.getTime());
  let looked = 0;
  for (const save of [...handed.flatMap(id => byId.get(id) ?? []), ...rest]) {
    const pieces = ownPieces(save), given = handed.includes(save.id);
    if (isLow(save)) continue;
    const said = pieces.flatMap(piece => piece.split(/(?<=[.!?。！？…])\s+|\n+/u)).map(one => one.trim()).filter(Boolean);
    for (const one of said) {
      /* Longer than the line may be: no rule below has to read it. */
      if (one.length > WANT_READ) continue;
      const text = offEnds(one, /["'“‘(]/u, /[\s"'”’).!~…ㅋㅎㅠㅜ^]/u);
      /* Handed over, it is a want because they said so; the rest still has to hold. */
      const alone = readsAsWant(one);
      /* What refuses it beside the others refuses every one of them. */
      if (alone && !readsAsWant(one, said.filter(other => other !== one).join(' '))) break;
      if (!alone && !(given && said.length === 1 && !/[?？]/u.test(one) && !aboutSomebody(one))) continue;
      if (lineIssue({ text, from: save.id }, 'want', byId, held)) continue;
      const of = readingWords(text).filter(word => !anybodys(word) && !WANTING.test(word));
      if (saves.some(later => later.id !== save.id && later.savedAt >= save.savedAt && doneWords(later).some(word => of.some(mine => alike(mine, word))))) {
        if ((looked += 1) >= WANTS_LOOKED_AT) return null;
        continue;
      }
      return { text, from: save.id };
    }
  }
  return null;
}

/* ═══ THE REPORT ════════════════════════════════════════════════════════ */

/** Words in their place on a page, and the inspirations they rest on: one, or for a title of WAKA's two. */
export interface SettledLine { slot: ReportSlot; words: string; from: string[] }
export interface SettledPage { page: ReportPage; lines: SettledLine[]; /** The inspirations it opens. */ from: string[]; /** An attachment id, or null for none. */ photo: string | null }
export interface SettledReport {
  pages: SettledPage[];
  /** Titles the writer gave that stand and were not used. */
  spareTitles: Array<{ words: string; from: string[] }>;
  leftOut: Array<{ part: keyof ReportDraft; text: string; why: TitleIssue | LineIssue }>;
}

const TURN_APART_MS = 14 * 24 * 60 * 60 * 1000;
/** Pages of their own phrases in one report. */
const WORKS = 3;
/** What has been on their mind LATELY is what a season is made of. */
const LATELY_MS = 120 * 24 * 60 * 60 * 1000;
/** A season is made of what they saved in it, or near it. */
export const lately = (saves: readonly ReportSave[]): ReportSave[] => {
  const newest = Math.max(0, ...saves.map(save => save.savedAt.getTime()));
  return saves.filter(save => newest - save.savedAt.getTime() < LATELY_MS);
};
const WISHES = /싶|좋겠|있으면|있었으면|할래|하고 말|만들|(?:할|볼|갈|살|둘|열|될|칠|쓸|만들)래|열 거|언젠가|해보|해 보|되고|바라|\b(?:want|wish|would|someday|one day|hope|going to|gonna|make|build|open|start|if only|there should)\b/iu;

/** The pages, from what the call returned (or from nothing, when it never came) and what is stored. */
export function settleReport({ draft, saves, name, season, refused = [] }: {
  draft: ReportDraft | null; saves: readonly ReportSave[]; name: string; season: ReportSeason;
  /** Everything they ever answered 아니에요 to. It never comes back. */ refused?: readonly string[];
}): SettledReport {
  const byId = new Map(saves.map(save => [save.id, save])), held = { refused: new Set(refused.map(keyOf)), aboutOthers: new Set(draft?.aboutOthers ?? []) };
  const leftOut: SettledReport['leftOut'] = [], used = new Set<string>(), hung = new Set<string>();
  const take = (part: keyof ReportDraft, cut: Cut, role: LineRole): boolean => {
    const why = lineIssue(cut, role, byId, held) ?? (used.has(keyOf(cut.text)) ? 'said_twice' : null);
    if (why) leftOut.push({ part, text: cut.text, why });
    return !why;
  };
  const say = (...cuts: Cut[]) => cuts.forEach(cut => used.add(keyOf(cut.text)));
  /** A photo from these first, then the newest there is; never one twice. */
  const hang = (first: readonly string[], anyOther: boolean): string | null => {
    const order = [...first.map(id => byId.get(id)), ...(anyOther ? [...saves].sort((a, b) => b.savedAt.getTime() - a.savedAt.getTime()) : [])];
    for (const save of order) { const id = save && !held.aboutOthers.has(save.id) ? photoOf(save) : null; if (id && !hung.has(id)) { hung.add(id); return id; } }
    return null;
  };

  /* With too little of late, of all they have. */
  const late = lately(saves), near = ownPhrases(late, held), phrases = near.length >= 4 || late.length === saves.length ? near : ownPhrases(saves, held);
  const titles = (draft?.titles ?? []).flatMap(one => {
    const why = titleIssue(one, byId, held);
    if (why) leftOut.push({ part: 'titles', text: one.title, why });
    if (why) return [];
    /* Two are kept: the one whose word it takes, and another. */
    const said = tokens(one.title).filter(word => !anybodys(word)), takes = (id: string) => ownPieces(byId.get(id)!).some(piece => said.some(word => piece.toLowerCase().includes(word) || readingWords(piece).some(mine => sameStem(word, mine))));
    const from = [...new Set(one.restsOn)];
    return [{ title: one.title.normalize('NFC').replace(/\s+/gu, ' ').trim(), from: [...from.filter(takes), ...from.filter(id => !takes(id))].slice(0, 2) }];
  });
  const plain = phrases.find(one => !likelySlip(one.text)) ?? phrases[0];
  const chosen = titles[0] ?? (plain ? { title: plain.text, from: [plain.from] } : null);
  const pages: SettledPage[] = [];
  if (!chosen) return { pages, spareTitles: [], leftOut };
  used.add(keyOf(chosen.title));

  const work = draft?.work, workName = work ? { text: work.name, from: work.from } : null;
  const workStands = workName && take('work', workName, 'name') ? workName : null;
  const workLine = workStands && work?.line && take('work', { text: work.line, from: work.from }, 'line') ? { text: work.line, from: work.from } : null;
  /* The work keeps its own photo, so the poster takes another. */
  const workPhoto = workStands ? hang([workStands.from], false) : null;
  const posterPhoto = hang(chosen.from, true);

  const things: Cut[] = [];
  for (const one of draft?.things ?? []) if (things.length < 3 && take('things', one, 'thing')) { things.push(one); say(one); }
  pages.push({ page: { kind: 'poster', title: chosen.title, name, season, things: things.map(one => one.text.trim()) }, photo: posterPhoto, from: [...new Set([...chosen.from, ...things.map(one => one.from)])],
    lines: [{ slot: 'title', words: chosen.title, from: chosen.from }, ...things.map((one, at) => ({ slot: `things${at}` as ReportSlot, words: one.text.trim(), from: [one.from] }))] });
  const line = (slot: ReportSlot, cut: Cut): SettledLine => ({ slot, words: cut.text.trim(), from: [cut.from] });
  const addWork = (name: Cut, under: Cut | null, photo: string | null) => pages.push({ page: { kind: 'work', name: name.text.trim(), ...(under ? { line: under.text.trim() } : {}) }, photo, from: [name.from], lines: [line('name', name), ...(under ? [line('line', under)] : [])] });

  if (workStands) { say(workStands, ...(workLine ? [workLine] : [])); addWork(workStands, workLine, workPhoto); }
  /* What stands under the empty frame: the writer's, or a phrase of theirs that says so itself. */
  const own = draft?.want ? null : lastScene(saves, { held }), wish = draft?.want ?? (own && !used.has(keyOf(own.text)) ? own : null);
  /* Phrases of theirs are works too, those with a photo of their own first. Never one that says the poster, or a page still to come, again, and never two from one inspiration. */
  const spoken = new Set([wish?.from, draft?.turn?.then.from, draft?.turn?.now.from, ...(draft?.pair ? [draft.pair.one.from, draft.pair.other.from] : []), workStands?.from]);
  const onPoster = [chosen.title, ...things.map(one => one.text)].map(keyOf);
  if (chosen.from.length === 1) spoken.add(chosen.from[0]);
  const fresh = phrases.filter(one => !spoken.has(one.from) && !onPoster.some(said => keyOf(one.text).includes(said) || said.includes(keyOf(one.text))));
  const pictured = (one: Cut) => { const own = photoOf(byId.get(one.from)); return Boolean(own && !hung.has(own)); };
  for (const one of [...fresh.filter(pictured), ...fresh.filter(each => !pictured(each))]) {
    /* A slip in letters this size is only for somebody with nothing else. */
    if (pages.length > WORKS || (pages.length > 1 && likelySlip(one.text))) continue;
    if (spoken.has(one.from)) continue;
    spoken.add(one.from); say(one); addWork(one, null, hang([one.from], false));
  }

  const turn = draft?.turn;
  if (turn && take('turn', turn.then, 'turn') && take('turn', turn.now, 'turn')) {
    if (byId.get(turn.now.from)!.savedAt.getTime() - byId.get(turn.then.from)!.savedAt.getTime() < TURN_APART_MS) leftOut.push({ part: 'turn', text: turn.now.text, why: 'too_close' });
    else { say(turn.then, turn.now); pages.push({ page: { kind: 'turn', then: turn.then.text.trim(), now: turn.now.text.trim() }, lines: [line('then', turn.then), line('now', turn.now)], from: [turn.then.from, turn.now.from], photo: null }); }
  }
  const want = wish;
  if (want && take('want', want, 'want')) {
    if (!ownPieces(byId.get(want.from)!).some(piece => WISHES.test(piece))) leftOut.push({ part: 'want', text: want.text, why: 'no_wish' });
    else { say(want); pages.push({ page: { kind: 'want', thing: want.text.trim() }, lines: [line('thing', want)], from: [want.from], photo: null }); }
  }
  const pair = draft?.pair;
  if (pair && pair.one.from !== pair.other.from && take('pair', pair.one, 'pair') && take('pair', pair.other, 'pair')) {
    pages.push({ page: { kind: 'pair', one: pair.one.text.trim(), other: pair.other.text.trim() }, lines: [line('one', pair.one), line('other', pair.other)], from: [pair.one.from, pair.other.from], photo: null });
  }
  return { pages, spareTitles: titles.slice(1, 4).map(one => ({ words: one.title, from: one.from })), leftOut };
}

/** What the title can be instead, theirs every one, best first: the writer's that were not used, then phrases. The person chooses, so one that names somebody is here, marked. */
export function otherTitles(saves: readonly ReportSave[], now: string, spare: ReadonlyArray<{ words: string; from: string[] }>, refused: readonly string[] = []): Array<{ words: string; from: string[]; ask: ReportAsk | null }> {
  const byId = new Map(saves.map(save => [save.id, save])), said = new Set([keyOf(now)]), held = { refused: new Set(refused.map(keyOf)) };
  return [...spare.map(one => ({ ...one, ask: null })), ...ownPhrases(saves, held, true).map(cut => ({ words: cut.text, from: [cut.from], ask: askOf(cut, byId.get(cut.from)!) }))]
    .filter(one => { const key = keyOf(one.words); if (said.has(key) || held.refused.has(key)) return false; said.add(key); return true; })
    /* What needs asking comes after everything that does not. */
    .sort((a, b) => Number(Boolean(a.ask)) - Number(Boolean(b.ask))).slice(0, 12);
}
