/**
 * ═══ A FEELING IS GIVEN TO AN INSPIRATION ONLY IF IT SHOWS IT ═══
 * (2026-12-30, Law 12.) A line over two of theirs said that a cheerful post
 * they had just saved was "the same worry" as something they wrote weeks
 * before. Nobody in the post worries: the feeling came from the older one.
 * And had it been true, it still only said THAT the two are alike.
 *
 * Two checks, both pure, no model:
 *
 *   borrowsFeeling   the line says two hold one feeling ("와 같은 걱정이에요",
 *                    "the same worry as"), or that a text holds one ("이 글의
 *                    걱정", "the worry in this post"), and nothing in one of
 *                    them carries it. Untrue, so it is refused when written
 *                    AND not shown when it was written before.
 *   onlyAlike        the whole line is one statement that two are the same
 *                    ("the same question as"), true or not. Refused when
 *                    written, where another thought can take its place. Not a
 *                    reason to hide what was already said.
 *
 * WHAT CARRIES A FEELING IS READ GENEROUSLY: its own word, a near one, or a
 * sentence people say when they have it ("안 되면 어떡하지", "what if I"), in
 * either language. A doubt is left to the line. A line that names a feeling
 * without saying two share it is not judged here.
 */
import { AGO } from './save-reaction-gates.js';

interface Feeling { /** What the line calls it. */ ko: string; en: string; /** What shows it in someone's words. */ shows: RegExp }

const WORRY = /걱정|불안|두려|두렵|무서|무섭|겁이|겁나|초조|조바심|염려|긴장|떨려|떨리|떨렸|떨린|망설|막막|부담|자신 ?없|자신이 없|어떡|어쩌|못 ?하면|안 ?되면|안 ?오면|(?:까|을까) ?봐|괜찮을까|늦은 (?:거|것|걸)|큰일|위험|잠이 안|worr|afraid|fear|scar[eyi]|anxi|nervous|unsure|not sure|doubt|dread|panic|stress|hesita|terrif|what if (?:i|we|it|they)|too late|too thin|not good enough|can(?:'|’)?t sleep|risk|threat|danger|concern/iu;
const DILEMMA = /고민|망설|갈등|할까|할지|갈까|갈지|될까|될지|을까|을지|말까|어느 쪽|결정|dilemma|torn|decid|decision|should i|should we|whether|or not|not sure|unsure|stuck|hesita|struggl/iu;
const LONGING = /그립|그리워|그리울|그리우|그리운|그리움|보고 ?싶|생각나|생각난|향수|옛날|그때|떠나|떠난|떠났|miss(?:ed|es|ing)?\b|longing|long for|homesick|nostalg|used to|back then|back home|far from/iu;
const LONELY = /외로|외롭|쓸쓸|혼자|아무도|고독|lonel|alone|by myself|nobody|no one|left out|isolat/iu;
const SAD = /슬프|슬퍼|슬픔|슬픈|눈물|울었|울고|우는|아프|아팠|아픈|잃|서러|서럽|속상|\bsad|grief|griev|\bcr(?:y|ied|ying)\b|tears|hurt|\blos[st]\b|heartbr|painful|died/iu;
const REGRET = /후회|미련|아쉽|아쉬|미안|할걸|을걸|했어야|죄책|부끄|창피|regret|guilt|sorry|should(?:n(?:'|’)?t)? have|ashamed|wish i had|embarrass/iu;
const ANGER = /화나|화가|화났|분노|짜증|답답|억울|싫|지긋|angry|anger|frustrat|annoy|sick of|tired of|\bhat(?:e|ed|es)\b|unfair|furious|irritat/iu;
const JOY = /설레|설렘|기쁘|기뻐|기쁨|기대|신나|신난|신났|즐겁|즐거|좋아|좋았|좋다|좋은|행복|재밌|재미|뿌듯|자랑|두근|웃|excit|\bjoy|happy|happi|\blov(?:e|ed|ely)|\bfun\b|proud|pride|can(?:'|’)?t wait|\bhope|delight|thrill|\bglad\b|laugh|best|great|beautiful|!/iu;
const WANT = /싶|바라|바람|소망|꿈|원해|원하|욕심|언젠가|목표|계획|되면 좋|으면 좋|want|wish|hope|dream|someday|one day|\bplan|goal|\bi will\b|\bi(?:'|’)ll\b|would love|ambiti|hungr/iu;
const RELIEF = /위로|안심|다행|고맙|고마|감사|편안|편해|따뜻|괜찮|comfort|relie[fv]|thank|grateful|gentle|\bwarm|\bkind(?:ness)?\b|calm|it(?:'|’)?s ok/iu;
const TIRED = /지치|지친|지쳤|지쳐|피곤|힘들|힘든|버겁|번아웃|허무|공허|tired|exhaust|burn(?:ed|t)? ?out|drain|weary|worn out|empty/iu;
const ANY = new RegExp([WORRY, DILEMMA, LONGING, LONELY, SAD, REGRET, ANGER, JOY, WANT, RELIEF, TIRED].map(row => row.source).join('|'), 'iu');

const FEELINGS: readonly Feeling[] = [
  { ko: '걱정|불안감?|두려움|무서움|조바심|초조함|긴장감?|막막함|염려', en: 'worry|worries|fears?|anxiety|anxieties|dread|nerves|unease|nervousness|concerns?', shows: WORRY },
  { ko: '고민|망설임|갈등', en: 'dilemmas?|hesitation|doubts?|struggles?', shows: new RegExp(`${DILEMMA.source}|${WORRY.source}`, 'iu') },
  { ko: '그리움|향수', en: 'longing|homesickness|nostalgia', shows: LONGING },
  { ko: '외로움|쓸쓸함|고독', en: 'loneliness|solitude', shows: LONELY },
  { ko: '슬픔|상실감|서러움|속상함', en: 'sadness|grief|sorrow|heartbreak|hurt', shows: SAD },
  { ko: '후회|미련|아쉬움|미안함|죄책감|부끄러움', en: 'regrets?|guilt|shame|embarrassment', shows: REGRET },
  { ko: '분노|답답함|짜증|억울함', en: 'anger|frustration|annoyance', shows: ANGER },
  { ko: '설렘|기쁨|기대감?|즐거움|뿌듯함|자부심', en: 'excitement|joy|thrill|delight|pride|happiness', shows: JOY },
  { ko: '바람|소망|욕심|열망|갈망', en: 'wish|wishes|desires?|yearning|ambitions?|hopes?', shows: new RegExp(`${WANT.source}|${JOY.source}`, 'iu') },
  { ko: '위로|안도감|고마움|편안함', en: 'comfort|relief|gratitude', shows: RELIEF },
  { ko: '피로감?|지침|허무함|공허함', en: 'tiredness|exhaustion|weariness|emptiness', shows: TIRED },
  { ko: '마음|심정|기분|감정|느낌', en: 'feelings?|moods?|emotions?|ache', shows: ANY },
];

/* "Don't worry", 걱정할 필요 없어요: the word is there and the feeling is not. */
const UNFELT = /(?:걱정|고민|불안|두려워|무서워|후회|망설|긴장|겁|부담)[가-힣]{0,3} ?(?:(?:필요|것|거|일)[가-힣]? ?)?(?:없|마세요|마라|말고|말아|말자|않|안 ?해)[가-힣]*|\b(?:do not|don(?:'|’)?t|no need to|never|stop|not|without|nothing to|no) (?:be |feel |have to |to )?(?:worry(?:ing)?|worries|fear(?:s|ing)?|afraid|scared|nervous|anxious|regrets?|doubts?|doubting|hesitat(?:e|ing)|stress(?:ing)?|panic|risk)\b/giu;
const LETTERS = /\p{L}/u, READABLE = /[가-힣A-Za-z]/u;
/** Whether these words show the feeling. A script this cannot read is given the benefit of the doubt. */
const carries = (feeling: Pick<Feeling, 'shows'>, text: string) => LETTERS.test(text) && !READABLE.test(text) || feeling.shows.test(text.normalize('NFC').replace(UNFELT, ' '));

/* THE PLAIN FORMS. `F` is where the feeling's own word goes. */
const TEXT_KO = '글|텍스트|문장|게시물|게시글|캡처|스크린샷|기사', TEXT_EN = 'text|post|article|screenshot|caption|quote|piece|page';
const SHARED_KO = ['(?:같은|똑같은|비슷한|닮은|하나의) (?:[가-힣]+ )?(?:F)(?![가-힣]*(?:으로|로) )(?!(?:이|은|는|가)? ?(?:아니|아닌|아닐|없)|이라기보다|이라고 하기)', '(?:F)(?:이|가|은|는|도|과|와)? ?(?:서로 |결이 )?(?:똑?같[아은다]|닮|비슷|통해요|통하|이어져|이어지|맞닿|겹쳐|겹치)', '둘 다 (?:[가-힣]+ )?(?:F)(?:이에요|예요|이네요|네요|을|를|이|가|에서)'];
const SHARED_EN = ['\\b(?:same|similar|shared|identical) (?:[a-z]+ )?(?:F)\\b', '\\bshares? (?:a|an|one) (?:[a-z]+ )?(?:F)\\b', '\\b(?:holds?|carr(?:y|ies)|echo(?:es)?|mirrors?) (?:a|an|the|that|this|one|your)? ?(?:[a-z]+ )?(?:F)\\b', '\\btwo (?:sides|halves|versions) of (?:one|the same|a) (?:[a-z]+ )?(?:F)\\b', '\\b(?:both|each) (?:(?:are|is|were|speak|talk|tell|sing|full|filled) )?(?:about|of|from|with|in) (?:the |a |an )?(?:[a-z]+ )?(?:F)\\b', '\\b(?:both|each) (?:holds?|carr(?:y|ies)|shares?|shows?|ha(?:ve|s)|feels?) (?:the |a |an |some )?(?:[a-z]+ )?(?:F)\\b', '\\b(?:F) (?:is|are) (?:the same|alike|one and the same|close to|similar)\\b'];
const HELD_BY_TEXT_KO = [`(?:이|그|저) (?:${TEXT_KO})(?:의|에 담긴|에 있는|이 말하는|에서 느껴지는) (?:[가-힣]+ )?(?:F)`];
const HELD_BY_TEXT_EN = [`\\b(?:this|that|the) (?:${TEXT_EN})(?:'|’)s (?:[a-z]+ )?(?:F)\\b`, `\\b(?:F) (?:in|of|behind|under) (?:this|that|the) (?:${TEXT_EN})\\b`];
const shape = (ko: readonly string[], en: readonly string[], feeling: Feeling) => new RegExp([...ko.map(row => row.replace(/F/gu, feeling.ko)), ...en.map(row => row.replace(/F/gu, feeling.en))].join('|'), 'iu');
const SHAPES = FEELINGS.map(feeling => ({ feeling, shared: shape(SHARED_KO, SHARED_EN, feeling), held: shape(HELD_BY_TEXT_KO, HELD_BY_TEXT_EN, feeling) }));

/* "Does not carry the worry" says the opposite. */
const DENIED = /\b(?:not|never|no longer|without|isn(?:'|’)?t|aren(?:'|’)?t|doesn(?:'|’)?t|don(?:'|’)?t) (?:(?:the|a|an|really|quite|share|carry|hold|have|echo|mirror|feel|like) )*(?:(?:same|similar|shared) )?(?:[a-z]+ )?[a-z]+/giu;

/* 닮은 게 아니라, 같은 걱정은 아니지만, 비슷하지 않아요: said not to be so. "않을까요" says that it is. */
const ANY_KO = FEELINGS.map(row => row.ko).join('|');
const DENIED_KO = new RegExp(`(?:(?:같은|똑같은|비슷한|닮은|하나의) (?:[가-힣]+ )?(?:${ANY_KO})[가-힣]*(?: [가-힣]+){0,2}?|(?:${ANY_KO})(?:이|가|은|는|도|과|와)? ?(?:[가-힣]+ ){0,3}?(?:똑?같|닮|비슷|통하|이어|맞닿|겹)[가-힣]*) ?(?:(?:게|건|것은|것이|거) ?)?(?:아니|아닌|아닐|않(?!을까)|(?:말|보|부르)[가-힣]*기(?:는|가|엔|에는)? ?(?:어렵|어려|힘들|그래))[가-힣]*`, 'gu');
/* The wind has the same word as a wish. */
const WIND = /(?:부는|불던|불어오는|찬|차가운|시원한|봄|가을|겨울|바닷|밤|산) ?바람|바람(?=(?:이|은|도|을|에)? (?:[가-힣]+ ){0,3}(?:불|부는|부네|분다|맞))/gu;
/* Over the older one, where the feeling is: "they mirror a feeling you wrote down", "적어 둔 걱정과 닮았어요". */
const LEFT_WHERE_SAID = new RegExp(`\\b(?:echo(?:es)?|mirrors?) (?:a|an|the|that) (?:[a-z]+ )?(?:${FEELINGS.map(row => row.en).join('|')}) (?:that )?you (?:once |had )?(?:wrote|written|said|put|noted|named|described)\\b|(?:적은|적어 ?둔|쓴|썼던|적었던|말한|말했던) (?:[가-힣]+ )?(?:${ANY_KO})(?:과|와|이랑|랑) (?:닮|이어|통하|맞닿)`, 'giu');

/* Said of one alone, or as something to do: "only one of them carries guilt", "the log could hold the worry for you". */
const ONE_ALONE = /\bonly (?:one|the [a-z]+)(?: of [a-z]+)? (?:holds?|carr(?:y|ies)|has|shows?)\b(?! the same)|\b(?:could|can|might|may|will|let [a-z]+) (?:hold|carry) (?!(?:the|a) (?:same|similar))/giu;

/* THE LOOSER WORDINGS (2026-12-30): one feeling "is there too", or something "is scared of the same thing".
   Read only where the whole line stops at that: "ask who else was scared of the same thing" goes on. */
const FELT: ReadonlyArray<{ ko: string; en: string; doing: string; shows: RegExp }> = [
  { ko: '걱정하는|걱정되는|불안한|불안해하는|두려운|두려워하는|무서운|무서워하는|막막한|초조한|떨리는', en: 'scared|afraid|worried|anxious|nervous|fearful', doing: 'fearing|worrying|dreading', shows: WORRY },
  { ko: '그리운|그리워하는|보고 ?싶은', en: 'homesick|nostalgic', doing: 'missing|longing', shows: LONGING },
  { ko: '외로운|쓸쓸한', en: 'lonely', doing: 'loneliness', shows: LONELY },
  { ko: '후회하는|아쉬운|미안한|부끄러운', en: 'ashamed|sorry|guilty', doing: 'regretting', shows: REGRET },
  { ko: '슬픈|서러운|속상한', en: 'sad|heartbroken', doing: 'grieving', shows: SAD },
  { ko: '지친|버거운', en: 'exhausted|worn out', doing: 'exhaustion', shows: TIRED },
];
const nounsOf = (shows: RegExp) => FEELINGS.find(row => row.shows === shows)?.ko ?? '';
const LOOSE = FELT.map(({ ko, en, doing, shows }) => ({ shows, shape: new RegExp([
  `(?:(?:${ko}) (?:마음|기분|느낌|심정)|${nounsOf(shows)})(?:이|가|은|는|도)? [^.!?]{0,20}(?:에도|에서도) (?:그대로|똑같이|고스란히) (?:있|담|남|보여|보이|느껴|들어)[가-힣]*(?: ?있[가-힣]*)?[.!]?$`,
  `\\b(?:is|are) (?:${en})(?: of| about| for| over)? the same thing\\b`, `\\bboth about (?:being (?:${en})|${doing})\\b`].join('|'), 'iu') }));

const unquoted = (line: string) => line.normalize('NFC').replace(/"[^"]*"|“[^”]*”|「[^」]*」|‘[^’]*’(?!\p{L})/gu, ' ').replace(/\s+/gu, ' ').trim();

type Shown = Pick<Feeling, 'shows'>;
/** Whether the line says that a feeling is in more than one of these, and `few` of them show it. */
function says(line: string, few: (feeling: Shown) => boolean): boolean {
  const said = unquoted(line).replace(DENIED, ' ').replace(DENIED_KO, ' ').replace(WIND, ' ').replace(ONE_ALONE, ' ').replace(LEFT_WHERE_SAID, ' ');
  if (!GOES_ON.test(said) && LOOSE.some(row => row.shape.test(said) && few(row))) return true;
  return SHAPES.some(({ feeling, shared, held }) => {
    if (!shared.test(said) && !held.test(said)) return false;
    return few(feeling);
  });
}

/** Whether the line gives a feeling to one of these that nothing in it shows. `texts`: all each one holds.
    With three it may be about two of them; with one known, that one. For a NEW line, which is asked for again. */
export const borrowsFeeling = (line: string, texts: readonly string[]): boolean =>
  texts.length > 0 && says(line, feeling => texts.filter(text => carries(feeling, text)).length < Math.min(2, texts.length));
/** The same of a STORED line, which nothing replaces (2026-12-30): only where one of them shows the feeling and it is
    handed to another that does not. Where NONE names it ("아버지 외투랑 빈 의자가 같은 슬픔을 말해요") it is WAKA's reading of
    what is shown, and can be the best kind of line there is. */
export const lendsFeeling = (line: string, texts: readonly string[]): boolean =>
  texts.length > 1 && says(line, feeling => texts.filter(text => carries(feeling, text)).length === 1);

/** Whether the line has the wording at all, whatever it is about. Only then are the words worth reading. */
export const claimsFeeling = (line: string): boolean => borrowsFeeling(line, ['', '']);
/** The same question asked of the database, loosely: every line `claimsFeeling` says yes to holds one of these. */
export const MAY_CLAIM_FEELING = '같|비슷|닮|하나의|둘 다|통하|통해|이어|맞닿|겹|그대로|똑같이|고스란히|(이|그|저) (글|텍스트|문장|게시|캡처|스크린샷|기사)|same|similar|shared?|identical|both|each|hold|carr(y|ies)|echo|mirror|two |alike|close to|text|post|article|screenshot|caption|quote|piece|page';

/* Said to be the same, and the sentence ends there. */
const THING_KO = `${FEELINGS.map(row => row.ko).join('|')}|질문|이야기|얘기|말|생각|뜻|주제|문제|태도|메시지`, THING_EN = `${FEELINGS.map(row => row.en).join('|')}|questions?|ideas?|points?|story|stories|thoughts?|themes?|messages?|arguments?|attitudes?|spirit|thing|lesson`;
const ENDS_ALIKE = new RegExp(`(?:같은|똑같은|비슷한|닮은|하나의) (?:[가-힣]+ )?(?:${THING_KO})(?:이에요|예요|이네요|네요|이죠|죠|을 해요|를 해요|을 담고 있어요|를 담고 있어요)[.!]?$|(?:와|과|이랑|랑|서로) (?:똑같|닮았|비슷|통하|통해|이어)[가-힣]*(?: ?있어요)?[.!]?$`, 'u');
const STARTS_ALIKE = new RegExp(`\\b(?:is|are|feels?(?: like)?|holds?|shares?|carr(?:y|ies)|has|have|asks?|makes?|tells?) (?:both |all )?(?:really |just |about )?(?:the|a|an) (?:very )?(?:same|similar|shared) (?:[a-z]+ )?(?:${THING_EN})\\b`, 'iu');
/* What makes it more than that: a guess, an offer, a reason, a step. */
const GOES_ON = /일지도|지도 몰라|면 어때|면 어떨|니까|아서|어서|라서|(?:하|보|되|으)?면 |때문|지 않을까|대신|먼저|\bmaybe\b|\bperhaps\b|\bmight\b|\bcould\b|\bwhat if\b|\bbecause\b|\bso\b|\bif\b|\bwhich means\b|\binstead\b|\bbut\b|\bwould\b|\bcan\b|[?？:;]/iu;

/** Whether the whole line says only that two are alike. */
export function onlyAlike(line: string): boolean {
  const said = unquoted(line);
  /* That something from months ago has come back is news: they may have forgotten it (`save-echoes.ts`). */
  if (AGO.test(said) || GOES_ON.test(said) || /[.!。] \S/u.test(said)) return false;
  return ENDS_ALIKE.test(said) || STARTS_ALIKE.test(said);
}

/** WAKA talking of what they saved as a document ("이 글의", "this text says"). It is met beside
    the thing itself, and a friend names what it is about. Not a photo, a person or a place. */
const POINTS_AT_TEXT = new RegExp(`(?<![가-힣])이 (?:${TEXT_KO})(?:의|은|는|이|가|도|과|와|에는|에서는) |\\bthis (?:${TEXT_EN})(?:(?:'|’)s\\b| (?:is|says|shows|talks|tells|argues|shares|has|holds|asks|and)\\b)|\\b(?:in|of) this (?:${TEXT_EN})\\b`, 'iu');
export const pointsAtText = (line: string): boolean => POINTS_AT_TEXT.test(unquoted(line));
