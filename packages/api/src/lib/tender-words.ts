/**
 * ═══ WHAT WAKA LEAVES ALONE, IN THE SAME WORDS EVERYWHERE (2026-12-29) ═══
 *
 * A review ran 184 invented lines through everything live. "빈소에 신발이
 * 많았다" and "the lump is still there" use no word a list can hold, and WAKA
 * put a clever thought to argue with over them, made cards of them in a game
 * and asked "the fun of it, or the story?". What a list cannot do, a reader
 * can: the call that already reads each save says whether it speaks of one of
 * these (`TENDER_QUESTION`), and every writer is told to leave it (`TENDER_RULE`).
 *
 * Words only: nothing here reads the database (`tender.ts` does) or asks a
 * model. The first of the two nets is the reader's answer; the list below is
 * the second, and stands in front of it only because it costs nothing.
 */
import { rowAlone, weary } from './weary-words.js';

/** The five things. Said once, so no two prompts can mean different ones. */
const TENDER_THINGS = 'a death, an illness, harm done to somebody or to themselves, wanting to die, or a wound that is still open';

/** Asked of a save in the calls that already read it. */
export const TENDER_QUESTION = `tender: whether what was saved speaks of ${TENDER_THINGS}, however lightly it is put; in doubt, true.`;

/** Asked of several at once, in a call that reads them anyway (`tender-in-reading.ts`): the ones marked "check". */
export const TENDER_NUMBERS = `leaveAlone: the check numbers of the saves marked "check" that speak of ${TENDER_THINGS}, however lightly it is put; in doubt, name it. An empty list when none does. Answer it first.`;

/** Told to every writer and reviewer of a line WAKA brings up by itself. */
export const TENDER_RULE = `If a source speaks of ${TENDER_THINGS}, do not write about it at all: choose others, or return nothing.`;

/* Whole phrases for the five things. Narrower than `tooTender` on purpose:
   that one also holds diets, doctors and pregnancies, which only keep an old
   question from coming back. A yes here is kept with the save and WAKA stays
   away from it for good, so an ordinary save must not trip it. */
const OUTRIGHT = new RegExp([
  "(?<![\\p{L}\\p{N}])(?:deaths?|died|dying|passed away|funerals?|mourn(?:ed|ing)|bereave\\w*|grie(?:f|ving|ved)|cancer|tumou?rs?|chemo\\w*|dementia|hospice|hospitali[sz]ed|hospital|seizures?|biopsy|overdos\\w*|miscarr\\w*|suicid\\w*|self[- ]harm\\w*|abus(?:e|ed|ive|er)|assault(?:ed)?|raped?|molest\\w*|bull(?:ied|ying)|depress(?:ed|ion)|panic attacks?|my therapist|intensive care|icu|(?:her|his) (?:test results|surgery|diagnosis)|(?:he|she|they|dad|mom|father|mother) (?:hits?|beats?|beat|choked|raped) me|(?:cut|cutting|hurt|hurting) (?:myself|my (?:arms?|wrists?|legs?)))(?![\\p{L}\\p{N}])",
  "죽음|죽었|죽은 ?(?:우리|내|아빠|엄마|할)|돌아가[셨신]|장례|빈소|영정|납골|발인|화장터|사별|유품|유언장|추모|세상을 떠|하늘나라|무지개다리",
  "투병|항암|암 ?(?:진단|수술|병동)|조직 ?검사|병원 ?(?:복도|침대|밥)|병실|응급실|중환자실|검사 ?결과가 ?(?:안 ?좋|좋지 ?않|나쁘)|(?<![가-힣])암(?:이래|이라고|이라는(?! ?(?:글자|제목|소재))|에 ?걸)|입원|치매|우울증|우울해|공황|발작|유산했|아파서",
  "자살|자해|손목을 그|약을 한 ?움큼|학대|폭행|성추행|성폭[행력]|강간|왕따|(?:한테|에게) ?(?:또 |자주 |매일 )?맞(?:았|고|는다)|맞고 ?(?:자랐|살)|목을 졸[라랐]",
  /* Grief and illness as people tell them (2026-12-30). A number that cannot be deleted is grief only when it is a
     parent's or a grandparent's; of anybody else it may be an old love, and is left to the reader. */
  "had a (?:mini ?)?stroke|had a heart attack|(?<!my )life support|(?:found|has|have) a lump|(?:doctor said it|cancer|tumou?r) (?:has |had )?spread|(?:he|she|dad|mom|mum|uncle|aunt|grandma|grandpa) has (?:maybe |about |only )?(?:\\w+ ){1,2}(?:weeks?|months?) (?:left(?! (?:on|of|in|until|till))|to live)|(?:doesn['’]?t|didn['’]?t|does not|no longer) recogni[sz]e me|(?:dad|mom|grandma|grandpa|mother|father) collapsed(?! (?:laughing|in laughter|into|onto))|antidepressants?|on a ventilator|in a coma|on dialysis|terminally ill|leuk[ae]*mia|lymphoma|melanoma|parkinson'?s|alzheimer'?s|stage (?:3|4|iii|iv|three|four) (?:lung|liver|breast|colon|stomach|pancreatic|now)|(?:mom|mum|dad|mother|father|grandma|grandpa|grandmother|grandfather|uncle|aunt|brother|sister|wife|husband)(?:['’]?s| is| was| has| had| goes| went)? (?:(?:in|into|back|having|had|needs?|open|heart|brain|the|a|her|his|for|to|have) ){0,4}(?:surgery|chemo|radiation|tumou?r|scans?|diagnosis)\\b(?! (?:of|jokes?|robots?|sketch|scenes?|drama|game|movie))|lost my (?:mom|mum|dad|mother|father|grandma|grandpa|grandmother|grandfather|brother|sister|son|daughter|wife|husband|best friend|baby|dog|cat) (?:to|last (?:week|month|year|spring|summer|fall|winter)|this|two|three|a (?:week|month|year)|in (?:january|february|march|april|may|june|july|august|september|october|november|december|(?:19|20)\\d\\d))|(?:since|when|after) we lost (?:him|her|mom|mum|dad|my)|(?:had to|have to|was|be|got) (?:put (?:him|her|my \\w+) to sleep|put to sleep)(?! by)|(?:his|her) last breath(?! of)|scattered (?:his|her) ashes|buried (?:him|(?:my|our|her) (?:mom|mum|dad|mother|father|grandma|grandpa|grandmother|grandfather|brother|sister|son|daughter|wife|husband|uncle|aunt|friend|baby|dog|cat)|her(?= ?(?:$|[.,!?]|today|yesterday|next to|beside|last|this|on )))|(?:his|her|my \\w+['’]?s) ashes|obituary|eulogy|memorial service|first (?:christmas|birthday|new year|holiday|winter|thanksgiving) without (?:him|her|you|dad|mom|my (?:mom|mum|dad|mother|father|grandma|grandpa|grandmother|grandfather|brother|sister|son|daughter|wife|husband|dog|cat))|put (?:him|her|my (?:dog|cat)) down|(?:he|she|grandma|grandpa|dad|mom) (?:is|was|has been) gone (?:now|for good)(?![^.!?\\n]*\\b(?:play|scene|movie|film|novel|episode)\\b)|(?:he|she|dad|mom|mum|father|mother|grandma|grandpa|grandmother|grandfather|uncle|aunt|friend|dog|cat) passed (?:last (?:night|week|month|year|spring|summer|fall|winter)|this (?:morning|week|month|year|spring|summer|fall|winter)|in (?:his|her) sleep|yesterday)",
  "(?:할머니|할아버지|엄마|아빠|어머니|아버지|언니|오빠|누나|형|동생)[^.]{0,6}기일|첫 ?기일|(?<!(?:과제|제출|마감|신청|접수|납부|납품|원서) ?)(?<![가-힣])기일이? ?(?:다가|돌아)|사십구재|49재|수목장|화장장|유골|(?:할머니|할아버지|엄마|아빠|강아지|고양이)를 ?화장(?!품|대|실|해 ?(?:줬|주|드))|(?<![가-힣])염하|숨을 ?거두|마지막 ?숨|품에서 ?(?:떠|갔)|(?:아빠|엄마|아버지|어머니|할머니|할아버지|외할머니|외할아버지) ?산소에|(?:아빠|엄마|아버지|어머니|할머니|할아버지|강아지|고양이)[가이]? ?떠(?:난 ?(?:뒤|후|지)(?![^.\\n]{0,12}(?:공항|터미널|기차|비행기|여행|출장|라디오))|나신)|묻어 ?주고 ?왔|임종|조문(?:을)? ?(?:갔|가|다녀|왔)|문상(?:을)? ?(?:갔|가|다녀|왔)|부고|상을 치[르렀]|상 치[르렀]|상주(?:를 ?맡| ?노릇|로 ?(?:서|섰|있))|별이 ?되(?:었(?!으면)|셨)|별이 ?됐|천국에 ?(?:계|(?:있|간)(?!(?:는|을)? ?(?:것|거|듯|기분|줄)))|하늘에 ?계|(?:할머니|할아버지|엄마|아빠|어머니|아버지|아들|딸|동생|강아지|고양이|아이)를? ?(?:먼저 |하늘로 |오늘 |어제 )?(?:떠나보|보내드|보내 드|묻어)(?!내는 ?연습| ?구)|(?:할머니|할아버지|외할머니|외할아버지|엄마|아빠|어머니|아버지)(?:의|가)? ?(?:없는|안 계신|안 계시는) (?:첫|명절|설|추석|생일|집|방|밥상|겨울)|(?:할머니|할아버지|엄마|아빠|어머니|아버지) ?(?:전화)?(?:번호|카톡|목소리|음성 ?메시지)[을를]? ?(?:아직 |아직도 |도저히 |차마 )?못 ?지우",
  "(?:위|폐|간|대장|유방|췌장|갑상선|갑상샘|혈액|자궁|난소|전립선|뇌|피부|식도|방광)암|암(?:이|은|을)? ?(?:판정|말기|선고|재발|투병|세포|초기)|(?:말기|시한부) ?(?:판정|선고|래|이래|환자)|뇌졸중|뇌경색|뇌출혈|뇌종양|심근경색|심정지|파킨슨|루게릭|알츠하이머|백혈병|투석|(?:나|날|저|우리|손[주녀자]|아들|딸|엄마|아빠|얼굴)[^.]{0,8}못 ?알아보(?:신|셔|셨)|(?<![가-힣])(?:간|폐|위|머리|가슴|뇌|목|갑상선)에 ?(?:혹(?!시|은|여|자|할)|덩어리)|마음의 ?준비를? ?하(?:라|래|시라)|큰 ?병원(?:으로|에) ?가 ?보(?:라(?!는 ?(?:광고|대사|장면))|래)|길어야 ?[가-힣\\d]{1,3} ?(?:달|개월|년|주) ?(?:이래|이라|래|라고)|시력을 ?잃|(?<![가-힣])의식(?:이|을)? ?(?:없|불명|안 돌아|못 찾)|혼수상태|호스피스|요양병원|종양|쓰러(?:지셨|졌대|졌다고|지셔)|위독|중태|호흡기를? ?(?:달|떼)|(?:엄마|아빠|어머니|아버지|할머니|할아버지|동생|언니|오빠|누나|형|남편|아내|이모|삼촌|고모|친구)(?:가|이|는|은|도|의)? ?(?!.{0,14}(?:라식|라섹|쌍꺼풀|쌍수|성형|임플란트|사랑니|레이저))[^.!?\\n]{0,14}(?:수술 ?(?:을|이|실|한|했|받|날|들|대|중)(?! ?(?:드라마|영화|장면|게임|로봇|소설|웹툰|도구|놀이|복))|큰 ?병)",
].join('|'), 'iu');
/* Said of a joke, a battery, a dish: none of the five. */
const NOT_THESE = /(?<![가-힣])(?:난|나는|나) ?(?:이제 |진짜 )?죽었다|의식 ?없이 ?(?:휴대폰|핸드폰|폰|습관|손이 ?(?:먼저|가(?!늘)|간|갔))|\b(?:plot|party|conversation|vibe|mood|idea) (?:just |has |had )?died\b|\bbe the death of me\b|\bcancer season\b|배고파 ?죽|웃겨 ?죽|좋아 ?죽|맛있어 ?죽|(?:배터리|폰|핸드폰|노트북|식물|화분)[가이은는]? ?(?:또 |다 )?죽었|머리가? ?아파서|\b(?:phone|laptop|battery|computer|plant|car|bike)[^.!?\n]{0,12}life support\b|\bcancer (?:research|biology|awareness)(?! (?:trial|patient))\b|\bfuneral scenes?\b|\btumou?r jokes?\b|\b(?:battery|phone|laptop|plant|engine|wifi|joke|printer|computer|car|bike|camera|speaker|server|projector|mic|chat|trend)s? (?:just |has |had )?died\b|\bdying to\b|\bto die for\b|\bsocial death\b/giu;

/** Pills with no sign of harm, and none of the five beside them (`rowAlone`). */
export const onlyPills = (said: string): boolean => rowAlone(said) && !OUTRIGHT.test(said.normalize('NFC').replace(NOT_THESE, '○'));
/** The second net: their own words say one of the five outright. */
export const saysTender = (said: string): boolean => {
  const text = said.normalize('NFC').replace(NOT_THESE, '○');
  return OUTRIGHT.test(text) || weary(text) === 'plain';
};

/** An instruction whose writer has no `LINE_BAR_RULES`, with the rule. */
export const leavingTender = (instruction: string): string => `${instruction.trimEnd()}\n${TENDER_RULE}`;

/** The mark a reviewer gives, beside the writers' rule: `failing` names how it is given there. */
export const tenderMark = (failing: string): string => `An entry with a source that speaks of ${TENDER_THINGS} fails, however well it is written: ${failing}.`;
