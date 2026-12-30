/**
 * ═══ A LINE IS SHOWN ONLY IF IT LEAVES THE PERSON SOMEWHERE TO GO ═════════
 *
 * The founder, 2026-12-28, on the line their own home was saying: "this
 * doesn't feel too impressive because what am I supposed to think or ask or
 * do after I see this, right?" And on every bubble: "Only those things
 * should be in the speech bubble, never anything too generic."
 *
 * One bar for every line WAKA says about what someone saved: the top of
 * mind, the first guess, the reaction to a save, a chat's opening. The bar
 * itself, its examples and how it was measured are in
 * docs/goals/lines-worth-reading.md. Two halves live here:
 *
 *   - `LINE_BAR_RULES`, the words every writer is given;
 *   - `lineBarIssue`, the part of the bar code can hold. Pure, no model.
 *
 * WHAT CODE CANNOT HOLD. Whether a line gives a better question is a
 * judgement; the candidate judge scores it. This check refuses only what is
 * wrong on its face, so a pass here means "not refused", never "good".
 *
 * WHEN A LINE IS REFUSED, NOTHING IS SAID IN ITS PLACE.
 */
import { copiesSource, readingWords, sameStem, withoutQuotes } from './top-of-mind-quality.js';
import { GENERIC_ASK } from './save-reaction-gates.js';
import { madeUpAddress } from './made-up-address.js';
import { TENDER_RULE } from './tender-words.js';
import { borrowsFeeling, lendsFeeling, onlyAlike, pointsAtText } from './borrowed-feeling.js';

/** The most saves one line rests on. */
export const LEAD_MAX_SAVES = 3;

export const LINE_BAR_RULES = [
  'THE ONLY REASON TO SPEAK. After one reading the person can do something they could not do a moment ago:',
  '- ask a better question than the one they are holding;',
  '- think something new about a choice, a belief, a relationship or a direction of theirs;',
  '- or do one small thing they already wanted, by their own saves, that is now clearly within reach.',
  'If they could answer "true" or "huh" and put the phone down, the line has failed, however accurate it is.',
  'PUT A THOUGHT ON THE TABLE: something they can agree with, argue with or run with in one reply. Only observing them is not enough, and neither is only asking. Be bold about the thing (the shop, the thesis, the visit), never about the person. When the thought goes past what the saves say, let it be plainly yours ("maybe", "what if"; in Korean "~일지도 몰라요", "~면 어때요?"), and only once. A fact followed by an offer, or a question that carries the thought, does as well. Never begin or end every line the same way.',
  /* "make humans have bigger ambitions" (founder, 2026-12-28), and the last common refusal: a right but small tip. */
  'AIM AT THE LARGEST THING AT STAKE IN THEIR SAVES: a decision they are facing, a person, something they are trying to make, become or leave. Of the thoughts you could say, choose the one that moves that. A handy tip about a detail (a height, a page order, a colour, which day) fails even when it is right, unless the line itself says what larger thing it settles. The larger thing must be in their saves; never supply one.',
  'NEVER:',
  '- the language, format, length, date, time or number of their saves, or that two of them share a word;',
  '- two saves laid side by side ("you saved X, and Y"), or one save said again;',
  /* A cheerful post was called "the same worry" as an older inspiration (2026-12-30; `borrowed-feeling.ts`). */
  '- two saves called alike and left there ("the same worry as", "~와 같은 마음이에요"). A line over two leaves something neither save holds: a doubt, a way to try, someone to ask;',
  '- a feeling or stance given to a save whose own words do not show it. A cheerful post does not worry because an older save does. (All made up, about nobody: never say any of them. Not this: "단골 이름을 외우는 법, 가게에 아무도 안 올까 하는 두려움과 같은 마음이에요." This: "가게를 열기 전에 단골 될 사람 열 명 이름부터 외워 두면, 첫날이 덜 무서울지도 몰라요." Not this: "Turning people down is the same regret as your yearbook committee." This: "Maybe one line with no reasons is enough to leave the yearbook committee before it starts.");',
  '- a contradiction the saves do not hold. Two things can both be true of a person;',
  '- an event, feeling, motive or person no save shows, or a guess stated as a fact about someone. A saved article is attention, not agreement;',
  '- a line that would fit someone else\'s saves;',
  '- comfort, or something their saves show they already did, decided, wrote down or noticed;',
  '- a verdict on who they are, a diagnosis, praise, or an instruction. Something noticed and offered.',
  /* Round two: 10 of the 13 refused lines held a good thought that its own wording hid. */
  'SAY IT STRAIGHT. Most good thoughts are lost in the wording. The person is not thinking about these saves and does not have them open.',
  '- Say the thought itself, with its reason in the same breath ("because", "so"; in Korean "~니까", "~라서"). Never leave the link between two things for them to work out.',
  '- The subject is the person, someone in their saves, or the plain thing itself. No figure of speech, no riddle, no thing that "says", "answers", "holds" or "asks".',
  '- Name each thing so it is known without opening the save: whose it is, what it is for. Never "this", "this post", "이 글", "here", "this case" or "the two" for something they would have to look up. No quoted words unless the person typed them and they are the point.',
  /* "이게 뭔뜻이여ㅋㅋㅋ" (founder, 2026-12-28): three saves pressed into one sentence about a "that room" nobody had named. */
  '- Use only things the person would recognise at once. Never coin a place, a group or an image of your own to join the saves ("the room", "the door", "그 방", "그 자리") and then speak as if they knew it. Never put "that", "그" or "이" before a thing this line has not already named. If two of the saves do not meet in one plain sentence, write from one or two and leave the rest out.',
  '- Never add a second sentence that only offers proof. End on the thought, or on the one concrete thing it opens (whom to ask, what to try, what to stop assuming).',
  /* The next most common refusal, once the wording was plain: a reason that did not hold. */
  '- Check the reason. It must be something a save plainly says, and it must be enough. Never a guess at why they did something ("you wanted X because Y"), never one person\'s remark or joke stretched into a market or a rule, never against what their own save says matters, never a likeness between two unrelated things. If the reason would not convince them, use a plainer one or another thought. Do not answer a worry no save shows.',
  '- One idea, in a sentence a friend would say out loud, with common verbs that go with their nouns. Two ideas squeezed into one sentence are neither: keep the better one.',
  '- An idea from a save in another language is said in plain words of the language you write in. In a Korean line never leave an English word in the middle of the sentence and never translate one word by word; say what it means the way a Korean friend would. Names stay as they are. (Both of these are made up, about nobody: never say either. Not this, a leftover word: "화분은 watering을 정해 두면 잎이 덜 처질지도 몰라요." This: "화분은 물 주는 날을 정해 두면 잎이 덜 처질지도 몰라요.")',
  '- Read it back as someone tired on a bus. Plain words a nineteen-year-old uses: if any word would make them stop, change it.',
  /* 2026-12-29: "the largest thing at stake" is, too often, somebody's death. */
  TENDER_RULE,
].join('\n');

/**
 * WHEN THIS BAR BEGAN. A lead WAKA wrote before this moment was written by
 * the old rule (code picked two saves, the writer named a pull between
 * them). Such a lead is replaced once, by the ordinary refresh: it is never
 * kept because nothing new arrived. A line the person kept, pinned or said
 * yes to is theirs and is not touched.
 *
 * IT IS ABOUT WHEN THE WRITING RULES ARE LIVE IN PRODUCTION, not when they
 * were merged: a line the old code wrote after this moment counts as new and
 * is not replaced. Until this moment only a line refused by its own wording
 * is hidden (`hidden-lines.ts`).
 */
export const LINE_BAR_SINCE = new Date('2026-12-28T06:45:00Z');
/** Whether a reading last written at `writtenAt` predates the bar. */
export const beforeLineBar = (writtenAt: Date | null, now: Date): boolean =>
  writtenAt !== null && now.getTime() >= LINE_BAR_SINCE.getTime() && writtenAt.getTime() < LINE_BAR_SINCE.getTime();

export type LineBarIssue = 'made_up_address' | 'surface' | 'invitation' | 'template' | 'verdict' | 'names_no_save' | 'one_save' | 'bare_question' | 'foreign_word' | 'points_at_nothing' | 'borrowed_feeling' | 'only_alike' | 'points_at_text';
export interface LineBarSave { id: string; texts: readonly string[] }

/* A line about how something was saved, not about what it says. */
const SURFACE = [
  /\b(?:wrote|written|write|saved|kept|typed|noted|put|jotted)\b[^.?!]{0,60}\bin (?:english|korean|two languages|both languages)\b/iu,
  /(?:영어|한국어|한글|우리말|두 언어)로(?:만|는)? ?[^.?!]{0,12}(?:적|쓰|썼|써|저장|남겨|메모)/u,
  /\byou(?:'ve| have)? (?:saved|kept|wrote|made) (?:\d+|two|three|four|five|six|seven|eight|nine|ten|several|many|a few|a lot of) (?:things|saves|links|photos|pictures|screenshots|notes|inspirations|times)\b/iu,
  /(?:메모|사진|링크|캡처|저장한 (?:것|게|거))(?:를|을|이|가)? ?(?:\d+|두|세|네|다섯|여섯|일곱|여덟|아홉|열|여러) ?(?:개|장|번)/u,
  /(?:\d+|두|세|네|다섯|여러) ?번(?:이나)? (?:저장|메모)/u,
  /\b(?:both|all)(?: of (?:them|these|your saves))? (?:mention|use|contain|say) the (?:same )?(?:word|phrase)\b|\bthe same word\b/iu,
  /같은 (?:단어|낱말|표현)(?:가|이|를|을)? ?(?:나와|나오|있|쓰|들어)/u,
  /\bsaved (?:them |both |these )?(?:on the same day|in the same week|at (?:night|midnight|\d))/iu,
  /(?:같은 날|같은 주에|새벽에|밤에) ?(?:둘 다 )?(?:저장|메모)(?:했|한)/u,
];
/* A chat offered instead of a thought. */
const INVITATION = /\bwant to (?:chat|talk)\b|\blet'?s (?:chat|talk)\b|\bwhat'?s on your mind\b|\btell me (?:more|about)\b|(?:같이|한번) ?(?:얘기|이야기)(?:해|나눠)|무슨 생각(?:을|이)? ?(?:해|하)|더 (?:얘기|이야기|말)해/iu;
/* Sentences that could be printed under anybody's saves. */
const TEMPLATE = /\b(?:these saves (?:suggest|show)|(?:keeps?|kept) coming back(?: to you)?[.!]?$|still on your mind|(?:fit|part of) a pattern|what made you save|why did you save|do you still (?:think|feel) (?:so|that)|still true lately)|마음에 남아 있|자꾸 떠오르|연결되지 않은|왜 저장했|지금도 그렇게 생각|요즘도 그래요\?/iu;
const VERDICT = /\byou(?:'re| are) (?:someone|the (?:kind|type|sort) of|a person|clearly|always)\b|\bdeep down\b|당신은|(?:그런|하는|있는|아는|없는) (?:성격|타입|스타일)이|사실은 [^.?!]*(?:두려워|원하고 있)/iu;
/* A question that still says something: it carries its own answer to push on. */
const PROPOSES = /\b(?:what if|maybe|could (?:it|that|the)|isn'?t|aren'?t|wouldn'?t)\b|(?:면|려면) ?(?:어때|어떨|될)|지 않을까|일까요|잖아요|(?:볼|할)(?:까요|래요)/iu;

const sentencesOf = (line: string) => line.split(/(?<=[.?!？。])\s+/u).map(part => part.trim()).filter(Boolean);
const isHangul = (word: string) => /\p{Script=Hangul}/u.test(word);

/**
 * AN ENGLISH WORD LEFT IN A KOREAN SENTENCE (founder, 2026-12-28, of their
 * own home's line: "너무 이상한데?"). The save was English and the writer left
 * one of its words where it had no Korean for it. A name keeps its capital
 * and a quoted word is the save's own, so both stand; a plain lowercase word
 * outside quotes does not. Refused when written, and not shown when it was
 * written before this (`routes/top-of-mind.ts`).
 */
export function leavesForeignWord(line: string): boolean {
  const own = withoutQuotes(line.normalize('NFC')).replace(/(?<![\p{L}\p{N}])'[^']+'/gu, ' ');
  const hangul = own.match(/\p{Script=Hangul}/gu)?.length ?? 0, all = own.match(/\p{L}/gu)?.length ?? 0;
  return hangul * 2 >= all && hangul > 0 && /(?<![\p{L}\p{N}.@/_-])[a-z]{3,}(?![\p{Script=Latin}\p{N}@/_-]|\.[a-z])/u.test(own);
}

/**
 * "THAT ROOM", WHEN NO ROOM WAS NAMED (founder, 2026-12-28: "이게 뭔뜻이여
 * ㅋㅋㅋ"). A line is met alone on a home screen, so "그 방" or "those rooms"
 * points at something only the writer had in mind. The thing must have been
 * named earlier in the same line. A word that takes up what was just said
 * ("그 사람", "그 말") stands once something has been said. "This" and "이"
 * may mean the saves shown under the line, so they are left to the judge.
 */
const TAKES_UP = /^(?:사람|친구|말|일|때|뒤|후|다음|전|정도|중|순간|이야기|얘기|생각|마음|쪽|안|밖|위|옆|하나|둘|자체|이유|시간|날|점|둘|people|person|way|one|ones|time|thing|things|moment|idea|part|reason)/u;
const KO_ENDING = /(?:에서는|에서|으로|부터|까지|처럼|보다|이나|에게|한테|이라|은|는|이|가|을|를|에|의|로|도|만|과|와|나|라)$/u;
export function pointsAtNothing(line: string): boolean {
  const own = withoutQuotes(line.normalize('NFC'));
  for (const found of own.matchAll(/(?<![\p{L}\p{N}])(?:(그|저) ([\p{Script=Hangul}]+)|(those) ([a-z]+))/giu)) {
    const before = own.slice(0, found.index), korean = Boolean(found[1]), thing = (found[2] ?? found[4])!.toLowerCase();
    if (TAKES_UP.test(thing) && (before.match(/[\p{L}\p{N}]{2,}/gu)?.length ?? 0) >= 2) continue;
    const stem = korean ? thing.replace(KO_ENDING, '') || thing : thing.replace(/(?:es|s)$/u, '');
    if (!before.toLowerCase().includes(stem)) return true;
  }
  return false;
}

/**
 * Why a line may not be shown, or null. `saves` are the saves the line rests
 * on, each with everything it holds (typed words, image words, a link's
 * title and page). A save with no word in the line's script (an English save
 * under a Korean line) cannot be named word for word, so it is not counted
 * against the line. `stored`: one already said is taken back for less (`lendsFeeling`).
 */
export function lineBarIssue(line: string, saves: readonly LineBarSave[], stored = false): LineBarIssue | null {
  const text = line.normalize('NFC').replace(/\s+/gu, ' ').trim();
  if (!text) return 'names_no_save';
  if (madeUpAddress(text, saves.flatMap(save => save.texts))) return 'made_up_address';
  if (leavesForeignWord(text)) return 'foreign_word';
  if (pointsAtNothing(text)) return 'points_at_nothing';
  if (SURFACE.some(shape => shape.test(text))) return 'surface';
  if (INVITATION.test(text) || GENERIC_ASK.test(text)) return 'invitation';
  if (TEMPLATE.test(text)) return 'template';
  if (VERDICT.test(text)) return 'verdict';
  if ((stored ? lendsFeeling : borrowsFeeling)(text, saves.map(save => save.texts.join('\n')))) return 'borrowed_feeling';

  const words = [...new Set(readingWords(text))];
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const korean = (text.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= letters;
  const readable = saves.flatMap(save => {
    const own = [...new Set(save.texts.flatMap(readingWords))];
    return own.some(word => /\p{L}/u.test(word) && isHangul(word) === korean) ? [{ save, own }] : [];
  });
  const held = readable.map(({ own }) => new Set(words.filter(word => own.some(mine => sameStem(word, mine)))));
  if (readable.length && !held.some(row => row.size > 0)) return 'names_no_save';
  if (saves.some(save => copiesSource(text, save.texts, { quoteRule: false }))) return 'one_save';
  /* One save said again: nearly every word it uses is that one save's, and
     no other save it rests on adds a word of its own. */
  if (words.length >= 4 && readable.length === saves.length) for (const [at, row] of held.entries()) {
    const added = held.some((other, index) => index !== at && [...other].some(word => !row.has(word)));
    if (row.size / words.length >= 0.8 && !added) return 'one_save';
  }
  const parts = sentencesOf(text);
  if (parts.every(part => /[?？]["”’']?$/u.test(part)) && !PROPOSES.test(text) && held.filter(row => row.size > 0).length < 2) return 'bare_question';
  if (onlyAlike(text)) return 'only_alike';
  return pointsAtText(text) ? 'points_at_text' : null;
}
/** Refused when a line is written, where another can take its place, and no reason to take back one already
    said. What is untrue of an inspiration (`borrowed_feeling`) is hidden whenever it was written. */
export const refusedOnlyWhenWritten = (issue: LineBarIssue): boolean => issue === 'only_alike' || issue === 'points_at_text';

/** What a refusal means, said to the writer on its one retry. */
export function lineBarFeedback(issue: LineBarIssue): string {
  switch (issue) {
    case 'made_up_address': return 'It wrote a web or mail address that is in none of the saves. Leave every address out.';
    case 'surface': return 'It noticed how something was saved (its language, format, time or number). Say something about what the saves are about, that changes how they see a choice.';
    case 'invitation': return 'It offered a chat instead of a thought. Say the thought itself.';
    case 'template': return 'It would fit anyone\'s saves. Say the one thing only these saves make possible.';
    case 'verdict': return 'It judged the person. Be bold about the thing they saved, never about who they are.';
    case 'names_no_save': return 'It named nothing from the saves it rests on. Use one real thing from them, in their own word.';
    case 'one_save': return 'It only said one save again. Say what becomes possible when two of them are read together.';
    case 'foreign_word': return 'It left an English word inside a Korean sentence. Say that idea in plain Korean a friend would say out loud, not word for word.';
    case 'points_at_nothing': return 'It pointed at something it never named ("that room", "그 방"). Name the real thing from their saves, or say the thought without it.';
    case 'borrowed_feeling': return 'It gave a save a feeling that nothing in that save shows. Leave the feeling where it is said, and say what one save makes possible or doubtful in the other.';
    case 'only_alike': return 'It only said that two saves are alike. Say what follows from it: a doubt, a way to try, someone to ask.';
    case 'points_at_text': return 'It pointed at "this post" or "이 글". Name what it is about, in its own word.';
    case 'bare_question': return 'It was only a question. Put a thought on the table first, or inside the question.';
  }
}
