/**
 * WORDS THAT ARE NEVER SAID BACK (2026-12-29). Someone writes of dying, of a
 * loss, of a bad day, and the least WAKA can do is not repeat it to them. The
 * server steps aside for these (`tooTender`); home needs to know before any
 * server has answered.
 *
 * WORN OUT, OR NOT LIVING, IS READ FROM THE SERVER'S OWN LIST, not a copy of it:
 * `weary-words.ts` imports nothing. Both its answers count here. Words that only
 * may mean it are not lit up over somebody either.
 *
 * `HARD_DAY`, `TENDER` AND `SOUNDS_ALIKE` HAVE A TWIN in `packages/api/src/lib/too-tender.ts`,
 * which cannot be read from here, and are its very text. Held so by `own-words.test.ts`.
 * `SORE` is home's own, and wide on purpose: a line not repeated costs one
 * plain sentence, and a line repeated to someone who is crying costs them.
 */
import { weary } from '../../../api/src/lib/weary-words';

const HARD_DAY = /\b(?:died|passed away|funeral|grie(?:f|ving)|panic attack|can(?:'|’)?t (?:cope|breathe|go on)|breaking down|sobbing|cried all|hospice|miscarr\w*|abus(?:e|ed|ive)|assault\w*|hopeless|worst (?:day|week))\b|돌아가셨|장례|세상을 떠|하늘나라|공황|숨이 안 쉬|숨을 못 쉬|무너질 것|무너졌|(?:계속|밤새|펑펑|엉엉) ?울|버틸 수가 없|못 버티|견딜 수가 없|너무 (?:힘들|괴로|외로)|유산했|최악|(?:다|완전|전부) ?망했|학대|폭행|맞고 ?(?:자랐|살)/iu;
const TENDER = /\b(?:death|dead|die|dies|dying|died|mourn\w*|bereave\w*|grief|griev\w*|funeral|widow\w*|cancer|tumou?r|chemo\w*|diagnos\w*|disease|illness|sick(?:ness)?|surgery|hospital|hospice|clinic|doctor|therap\w*|medicat\w*|medicine|pills?|symptoms?|pain|ill|dementia|suicid\w*|self[- ]harm|abus\w*|assault\w*|divorc\w*|miscarr\w*|pregnan\w*|weight|diet|calories|panic|anxi\w*|insomnia|burn(?:ed|t)? ?out)\b|죽음|죽은|죽었|죽고|돌아가신|돌아가셨|장례|제사|사별|유품|유언|추모|애도|상실|떠나보내|떠나 보내|암(?:이|을|에|은|으로)? ?(?:진단|수술|투병|병동)|투병|항암|진단|질병|질환|병원|병실|수술|입원|퇴원|치료|상담사|의사 선생|처방|증상|통증|아픈|아프|아팠|치매|자살|자해|학대|폭행|이혼|유산했|임신|몸무게|체중|다이어트|칼로리|공황|불면|번아웃|우울/iu;
const SOUNDS_ALIKE = /(?:반죽(?!은 ?(?:듯|상태|채|거나|사람|목숨|몸))|(?<![가-힣])(?:(?:인조|천연|합성|통) ?)?가죽|(?:단?호박|단?팥|전복|야채|소고기|녹두|옥수수|쌀|잣|흰|깨)죽|폭죽)(?=은|이|을|에|과|도|만|으|의|인|\s|$)|(?<![가-힣])(?:바람|입김|피리|풍선|휘파람|나팔)(?:이|을|도|만)? ?불면(?!증)|아프(?:리카|간)|(?:경|국)제사(?!상)|영상실|연애도|(?:혼|각|투)자해|수입원|회사별|자유언론|(?:입|방|유|대)학대/gu;
/* Being left, failing, hating, being angry or alone, one's own looks, no money, and swearing. */
const SORE = /헤어졌|헤어지|헤어진|이별|차였|차인 ?거|바람 ?(?:폈|피)|울었|울고|울다|울 ?뻔|눈물|불합격|탈락|떨어졌|잘렸|해고|(?:^|[^의])외로[워운웠움]|외롭|쓸쓸|서럽|서러|괴롭|괴로|힘들|힘든|지쳤|지친|지친다|무서|무섭|두렵|두려|싫다|싫어|싫은|미워|미웠|밉다|망했|망한|망쳤|실패|왕따|따돌|창피|쪽팔|부끄러|죄책|후회|한심|비참|무시당|혼났|혼자(?:서)? ?(?:남|밥|였|인)|나만 ?(?:빼|없|몰|안|왜)|보고 ?싶|그립|그리워|죽이|죽여|죽겠|패버|꺼져|씨발|시발|씨바|ㅅㅂ|ㅂㅅ|ㅈㄴ|개새|새끼|병신|존나|좆|지랄|엿 ?같|여드름|살쪘|살 ?쪄|뚱뚱|못생|돈이? ?없|빚|월세|거지같|\b(?:broke up|breakup|dumped|fired|laid off|rejected|failed|failure|failing|cry|cries|cried|crying|tears|alone|lonely|loneliness|miss (?:him|her|you|them|us)|hate[sd]?|scared|afraid|ashamed|embarrass\w*|humiliat\w*|useless|worthless|stupid|idiot|loser|regret\w*|exhausted|hurts?|cheated|acne|ugly|fat|broke|debt|kill\w*|fuck\w*|shit\w*|bitch\w*|asshole|bastard)\b/iu;
/** Everyday words with one of those inside: hoping, shaping dumplings, the tax office, a kitten, winter. */
const NOT_SORE = /(?:희|소|열|전)망(?:했|한)|빚(?:었|어|던)|(?:만두|송편|도자기|그릇|흙)(?:을|를)? ?빚(?:는|다)|(?:세|법|업)무서|새끼 ?(?:고양이|강아지|오리|손가락|발가락|줄)|(?:겨|거|서|저|방)울(?=고|다)|바람 ?피(?=하|해)/gu;
/** Dying, a loss, being ill or worn out; not a hard day's words. What is asked of a question WAKA offered: "보고 싶은 전시가 또 있어?" and
    "What if it failed?" are small talk there, and `SORE` is wide on purpose for what somebody wrote of themselves. */
export const isLoss = (text: string): boolean => {
  const read = text.replace(SOUNDS_ALIKE, '○');
  return weary(text) !== null || HARD_DAY.test(read) || TENDER.test(read);
};
/** Whether these words are left unsaid by anyone but the person who wrote them. */
export const isHard = (text: string): boolean => {
  const read = text.replace(SOUNDS_ALIKE, '○');
  return weary(text) !== null || HARD_DAY.test(read) || TENDER.test(read) || SORE.test(read.replace(NOT_SORE, '○'));
};
