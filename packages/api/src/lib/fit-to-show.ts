/**
 * WHAT WAKA NEVER HOLDS UP FOR OTHERS TO SEE (2026-12-29).
 *
 * They press a line of theirs and WAKA holds it up in a picture, with its face as
 * it always is. WAKA itself never picks one (`PhraseChoose`), and that is what
 * keeps "죽고 싶다" out of its hands; this is only the second net, over which rows
 * are offered at all: nothing of an illness, a loss or somebody named. So an inspiration that speaks of one, anywhere in it,
 * gives the picture nothing: no line, and not its photo.
 *
 * It rests on `tooTender`. `NOT_TO_SHOW`, `BLEAK`, `NOT_A_PLACE_TO_POST` and
 * `namesSomeone` are the rules the report about a person is held to, word for
 * word: whichever of the two lands second reads them from here. Words are matched, not understood: a pain
 * said in words nobody listed gets through, and the person sees every line
 * before anybody else does. When in doubt it is left out.
 */
import { tooTender } from './asked-before-gates.js';
import { splitImageReading } from './save-material.js';

/* Not grief and not illness, and still nobody's poster unless they say so: a bad stretch of sleep, a break-up. */
export const NOT_TO_SHOW = /잠이? ?(?:안 ?[와오온]|못 ?[자잔])|못 ?잤|전 ?(?:남친|여친|남자친구|여자친구)|헤어[졌진지]|차였|\b(?:can(?:'|’)?t sleep|my ex|broke up|break-?up)\b/iu;
/** Low, sore at somebody, or sworn: theirs to say, and nothing WAKA puts in front of everybody by itself. */
export const BLEAK = /살기 ?싫|다 ?싫|(?<![반가])죽|사라지|외롭|외로|쓸쓸|우울|눈물|울었|울고|울다|엉엉|지친|지쳤|지침|힘들|힘듦|괴롭|괴로|무서|불안|자괴|자퇴|퇴사|미워|밉|꺼져|짜증|빡|시발|씨발|ㅅㅂ|ㅂㅅ|병신|좆|존나|졸라|미친|새끼|걔|쟤|그 ?(?:애|놈|년)|남친|여친|짝사랑|썸|뒷담|부장|팀장|교수|\b(?:lonely|alone again|cr(?:y|ied|ying)|exhausted|worthless|give up|hate|sad|scared|afraid|awful|miserable|fuck\w*|shit\w*|bitch|my ex|boss|professor)\b/iu;
/* Wanting out of all of it, and the illness and loss that is said without its name. */
const WANTS_OUT = /그만 ?(?:두|하|살)고 ?싶|다 ?(?:그만|놓고|놔 ?버|내려놓|포기|때려 ?치)|포기하고 ?싶|도망(?:가|치)고 ?싶|\b(?:quit|leave|done with|sick of|tired of|end) (?:it all|everything|all of it|life|living)\b|\bcan(?:'|’)?t (?:do|take) (?:this|it) any ?more\b|\b(?:want|wish|love) (?:to|i could) disappear\b/iu;
const UNWELL_OR_GONE = /아파(?!트)|앓|몸살|백혈병|뇌졸중|심근경색|검사 ?결과|암(?:이래|이라|이었|에 ?걸|환자)|무지개 ?다리|곁을 ?떠|먼저 ?떠|보내 ?(?:주|드)렸|떠난 ?지|기일|납골|산소에|발인|부고|\b(?:lost (?:my|our|her|him|the baby)|passed (?:away|on)|anniversary of (?:his|her|their) death|biopsy|stroke|leukemia|in remission|seizures?|gone (?:now|forever))\b/iu;
/* Somebody close, and missed: said of the living too, and nobody can tell which from here. */
const MISSES_KO = /(?:엄마|아빠|어머니|아버지|할머니|할아버지|외할|이모|고모|삼촌|동생|언니|오빠|누나|친구|강아지|고양이)[^.!?\n]{0,12}(?:보고 ?싶|그립|그리워|생각나서)/u;
const MISSES_EN = /\bmiss(?:ing|ed)? (?:you|him|her|them|my (?:mom|mum|dad|mother|father|grand\w+|brother|sister|friend|dog|cat|son|daughter))\b/iu;
/* Harm done to them or by them, sickrooms and funerals, said outright (a reviewer's lines, 2026-12-29). */
const SAID_OUTRIGHT = /성추행|성폭|성희롱|강간|몰카|몰래 ?찍(?:은|힌)|왕따|따돌림|(?:한테|에게) ?(?:또 ?|매일 ?)?(?:얻어 ?)?맞(?:았|고 ?(?:왔|살|있|울))|맞은 ?데|때렸|때리[고는]|목을 ?졸|(?<!멍)멍(?:이|든|들)|(?:손목|팔)을 ?(?:그었|긋)|약을?[^.!?\n]{0,8}(?:움큼|한 ?주먹|털어)|허벅지에 ?손|무섭|링거|엑스레이|혈당|인슐린|조직 ?검사|정신과|휠체어|목발|발작|식은땀|토하|토했|영정|빈소|상복|화장터|임테기|\b(?:rap(?:ed|ist)|molest\w*|grop(?:ed|ing)|overdos\w*|bull(?:y|ied|ies|ying)|bruis\w*|harass\w*|(?:cut|cutting|hurt|hurting) (?:myself|my (?:arms?|wrists?|legs?|thighs?))|(?:he|she|they|dad|mom|somebody|someone|(?:boy|girl)friend|husband|wife|father|mother|brother|sister) (?:hits?|beats?|touch(?:ed|es)|grabbed|choked|slapped|kicked) me|grabbed my throat|insulin|threw up|meds|crutches|wheelchair|coffin|obituary|the ashes|prison)\b/iu;
/* A WAY OF SPEAKING, NOT A DEATH: "배고파 죽겠다", "웃겨 죽는 줄", "dying of laughter", and
   red-bean porridge, which is spelled the same. Each only after a word that can
   mean nothing else, so "힘들어 죽겠다" and "죽고 싶다" are read as they are. */
const ONLY_SAID = /(?:배고파|배불러|웃겨|웃기|졸려|귀여워|더워|추워|심심해|궁금해|맛있어|재밌어|재미있어|신나|좋아|부러워|먹고 ?싶어|가고 ?싶어|놀고 ?싶어)(?:서)? ?죽(?:겠|는 ?줄|을 ?(?:뻔|것 ?같|거 ?같|지경)|음(?=[\s.!~ㅋㅎ]|$))|웃다가? ?죽(?:는 ?줄|을 ?뻔)|(?:팥|호박|전복|야채|흰|깨|녹두|잣)죽|죽 ?한 ?그릇|죽집|죽순|\b(?:die[ds]?|dying|dead) (?:of|from) (?:laugh\w*|laughter|hunger|boredom|cuteness)\b|\b(?:died|dying|dead) laughing\b|\bdying (?:to (?:see|try|eat|know|go|hear|visit|read)|for (?:a|some|coffee|pizza|ramen|noodles))\b|\bto die for\b/giu;
/* Nouns that end in 이, so "고양이가" is a cat and not somebody called 고양. */
const NOUN_IN_I = /(?:고양|멍멍|강아지|떡볶|어린|호랑|원숭|지팡|목걸|귀걸|놀|종|아|길|깊|높|넓|나|먹|손잡|미닫|옷걸|책꽂|연필꽂|젊은|늙은|멍청|부엉|개구|달팽|거북|올빼미|오뎅꼬치|튀김말|김말|계란말|달걀말|눈사람|쌍둥|막둥|외동|곰팡|더듬|미꾸라지|칼잡|돈벌|맛보|해돋|해넘|집들|나들|물놀|불놀|꽃놀|손톱깎|연필깎|재떨|양|제|초|차|사|틈|때|둘|셋|많|같|없|있|높낮|구두닦|창문닦|벌|뜨개질|한|두|세|기다림|그림|소리|사람)이$/u;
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

const hurts = (said: string): boolean => {
  if (MISSES_KO.test(said) || MISSES_EN.test(said)) return true;
  const text = said.normalize('NFC').replace(ONLY_SAID, '○');
  return [NOT_TO_SHOW, BLEAK, WANTS_OUT, UNWELL_OR_GONE, SAID_OUTRIGHT].some(shape => shape.test(text)) || tooTender(text);
};

/* What the check on their words does not hold, because it was written for words
   and a description names places: care, burial, and worship. */
export const NOT_A_PLACE_TO_POST = /\b(?:hospitals?|clinic|ward|pharmacy|pills?|medicine|syringe|wheelchair|ambulance|funeral|cemetery|graves?|gravestone|tomb\w*|memorial|altar|urn|coffin|church|cathedral|mosque|temple|synagogue|crucifix|rosary|protest|rally|police)\b/iu;

/** Whether a line or a photo of this inspiration may be offered for a picture others see. All of it is read, not only the line. */
export function fitToShow({ text, answers = [], readings = [] }: { text: string; /** What they answered about it. */ answers?: readonly (string | null)[]; /** What was read from its photos. */ readings?: readonly (string | null)[] }): boolean {
  const seen = readings.flatMap(reading => (reading ? [splitImageReading(reading)] : []));
  const said = [text, ...answers, ...seen.map(({ words }) => words)].flatMap(one => one ?? []);
  return !said.some(one => hurts(one) || namesSomeone(one)) && !seen.some(({ scene }) => scene !== null && NOT_A_PLACE_TO_POST.test(scene));
}
