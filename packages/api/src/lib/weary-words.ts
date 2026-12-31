/**
 * ═══ WHEN SOMEBODY IS WORN OUT, OR WRITES OF NOT LIVING (2026-12-30) ═══════
 *
 * One list, for everything that has to notice. Two answers, and null:
 *
 *   plain    they say it: dying, not wanting to live, hurting themselves.
 *   unsure   words that may mean the term paper and may mean everything:
 *            "다 끝내고 싶어". Only they know, so they are asked, once and gently.
 *   null     a thing is named ("알바 그만두고 싶다"), or it is a way of
 *            speaking ("웃겨 죽겠다").
 *
 * IN DOUBT between plain and unsure it is plain. In doubt whether it is anything,
 * it is unsure: that costs one gentle question. Words are matched, not
 * understood. Somebody who says it in words nobody listed is missed, and
 * whoever reads this must not take null to mean that they are well.
 *
 * WHO READS IT: a chat's turn (`conversation-turn.ts`), what may be asked again
 * (`asked-before-gates.ts`), and every reader of what they saved
 * (`save-material.ts`). Each keeps only what is its own: loss and illness are
 * `too-tender.ts`’s.
 *
 * STILL WITH LISTS OF THEIR OWN. `fit-to-show.ts` is here and reads this one too,
 * through `tooTender`; the other two are on branches, and whoever lands takes the
 * shared words from here:
 *   `and-then.ts`          WORN: all but breath, tears and "burnt out" is here.
 *   `fit-to-show.ts`       WANTS_OUT, and ONLY_SAID, which is `ONLY_SAID` below.
 *   `people-held-words.ts` NEEDS_HELP: its lines about dying are here; being
 *                          hurt by somebody else is its own, and is not here.
 */
export type Weary = 'plain' | 'unsure';

/** Korean, written once without its spaces and read with or without them. */
const ko = (source: string, flags = 'u') => new RegExp(source.replace(/(?<=[가-힣)\]]\??)(?=[가-힣([])/gu, ' ?'), flags);
const en = (source: string, flags = 'u') => new RegExp(`(?<![a-z])(?:${source})(?![a-z])`, flags);

/* ── a way of speaking, or something else spelled the same: taken out before anything is read ── */
const FELT = '배고파|배불러|웃겨|웃기|졸려|귀여워|더워|추워|심심해|궁금해|맛있어|재밌어|재미있어|신나|좋아|부러워|보고싶어|먹고싶어|가고싶어|놀고싶어|피곤해|바빠|짜증나|답답해|간지러워|시끄러워|매워|목말라|창피해|쪽팔려|부끄러워|아까워|급해|떨려|설레|귀찮아|긴장돼|긴장되어|긴장해|무거워|(?:발|팔|다리|배|머리|허리|목|이|눈|어깨|무릎|엉덩이|손)(?:이|가)?(?:너무|진짜)?아파|얄미워|지루해|지겨워';
/* Medicine that is finished as it should be: what came of it is said, or the days it took. Never where it was just now, or was saved up. */
const FINISHED = [ko('(?<!(?:방금|지금|아까)[^.]{0,6})약(?:을)?다먹(?:었어|었다|었더니|었는데|었고|고|으니|어서)(?:이제|드디어|그래서|아직(?:도)?|계속|또|다시)?(?:다)?(?:나았|나은|안아[파프]|괜찮아졌|좋아졌|이제괜찮|술(?:을)?(?:마셔|먹어)도|피부|기침|콧물|병원(?!(?:에|은)?(?:안(?:가(?![가-힣])|갈|가고)|가기싫)))[가-힣]*', 'gu'), ko('(?<![가-힣])약(?:을)?다먹으면(?:(?:또|다시)병원|병원(?:에)?(?:또|다시))[가-힣]*', 'gu'),
  ko('(?<!(?:방금|지금|아까) ?)(?:드디어|꾸준히|매일|(?:한|두|세|석|넉|몇)달(?:동안|만에|내내)|(?:일|이|삼)주일?(?:동안|만에|내내)|며칠동안)(?:먹던|먹는|먹은)?약(?:을)?(?:한통)?(?:을)?다먹(?:었|음)[가-힣]*', 'gu')];
const ONLY_SAID: readonly RegExp[] = [
  /* An ordinary student's (2026-12-30): off a feed, into a library, and no first class tomorrow. */
  en('(?:disappear|vanish)(?: \\w+){0,2} (?:from (?:social media|instagram|twitter|kakao|the group chat|(?:my|the|everyones?) (?:feed|timeline))|into (?:a|the|my) (?:library|forest|museum|bookstore|cafe|crowd))', 'gu'),
  /안 ?일어나도 ?(?:돼서 ?(?:행복|좋|신나)|돼[! ]*(?:방학|휴강|주말|공강)|된다[! ]*(?:방학|휴강|주말|공강))/gu,
  ko(`(?:${FELT})(?:서|가지고)?(?:진짜|정말|아주)?죽(?:겠|는줄|을뻔|을(?:것|거)같|을지경|음)[가-힣]*`, 'gu'), ko('숨(?:이)?막혀(?:서)?죽는줄', 'gu'), en('disappear into (?:a|an|the|my|this) (?:good |new )?(?:book|bed|blanket|movie|show|game|novel)\\w*|(?:feel|feels) (?:trapped|broken) in (?:this|the) (?:meeting|class)', 'gu'), ko('웃다가?죽[가-힣]*', 'gu'),
  ...FINISHED, ko('(?:팥|호박|전복|야채|흰|깨|녹두|잣|닭)죽', 'gu'), ko('죽(?:한그릇|집|순|먹고싶|쒀|쑤)', 'gu'), ko('반죽', 'gu'), en('wake up (?:my|the|him|her|them|any ?one|every ?one)(?: \\w+)?', 'gu'), ko('(?:아기|애기|아가|아이|애들?|조카|강아지|고양이|룸메)(?:가|이|도|들이)[^.]{0,8}(?:안깼|안깨|깨지않)[가-힣]*', 'gu'),
  ko('(?:전화|버스|배|열차|기차)(?:기다리다|기다리느라)[^.]{0,6}죽[가-힣]*', 'gu'), ko('(?:하기|가기|보기|먹기|일하기)싫어(?:서)?죽[가-힣]*', 'gu'), ko('웃겨서?(?:진짜|너무)?못(?:버티|참)[가-힣]*', 'gu'), ko('(?:주인공|범인|악당|등장인물|캐릭터)(?:이|가|은|는)?죽[가-힣]*', 'gu'),
  ko('(?<![가-힣])(?!(?:나|내|인생|삶|사는거|사는것|살기) ?때문)[가-힣]{1,8} ?때문에(?:진짜|정말)?죽(?:겠|을(?:것|거)같)[가-힣]*', 'gu'),
  ko('(?:더워|추워|시끄러워|매워|너때문에|웃겨|귀여워)서?(?:진짜|정말)?못살[가-힣]*', 'gu'),
  ko('(?:배터리|폰|핸드폰|노트북|컴퓨터|와이파이|서버|화분|식물|꽃|나무|물고기|캐릭터|게임|보스|앱|인터넷)(?:에서|이|가|은|는|도)?(?:자꾸|또|다|그냥|갑자기)?죽[가-힣]*(?:버[가-힣]+)?', 'gu'),
  ko('(?:한달|일년|세달|보름|일주일|제주)살기', 'gu'), ko('자살골|유서깊', 'gu'), /『[^』]*』|《[^》]*》|<[^<>\n]{2,60}>/gu,
  ko('죽고싶지만떡볶이는?먹고싶어(?=.{0,12}(?:책|읽|서점|작가|독서))', 'gu'),
  en('(?:die|dies|died|dying|dead) (?:of|from) (?:laugh\\w*|laughter|hunger|boredom|cuteness|thirst|embarrassment)|(?:died|dying|dead|die) laughing|dying to \\w+|to die for|die for (?:a|an|some|that|this|those|these|the)?|(?:want|wanna|going|gonna) (?:to )?die (?:my|her|his) hair', 'gu'),
  en('suicide (?:squad|sprints?|drills?|runs?|hotline volunteer\\w*)|(?:career|social|political|commercial) suicide', 'gu'), /\d ?kms/gu,
  en('(?:cut|cutting|hurt|hurting) my(?: ?self| arms?| wrists?| legs?| thighs?) (?:while |by |from )?(?:shaving|cooking|chopping|slicing|skating|skateboarding|climbing|running|playing|lifting|falling|on (?:a|an|the|my)|at (?:the gym|practice|work)|in (?:the kitchen|pe|class))', 'gu'),
];
/* Said, and said not to be so: it still deserves the question. */
const NOT_SO = [ko('죽고싶(?:지는?|진|은건|단건|다는건)(?:절대|전혀)?(?:않|아니|아냐)(?!은데[^.]{0,12}생각)[가-힣]*', 'gu'), en('(?:dont|do not|didnt|never) (?:really |actually )?want(?:ed)? to (?:die|kill myself)|(?:would|will) never (?:kill|hurt) myself|(?:im |i am )?not suicidal', 'gu')];

/* ── plain ── */
const WISH = '(?:고(?:싶|시[퍼프픈포]|십|파|프)|구싶)';
/* A handful of pills, a cut: of all of these, what may have happened minutes ago. */
/* One packet from the pharmacy is a dose. All of it is a bottle, or what there was: of a named medicine ("감기약 다 먹었어") it is a course that is done. */
const DOWN = '(?:먹었|먹어버렸|먹음(?![가-힣])|삼켰|털어넣었|집어삼켰)', ALL_IN = '(?:다|전부|모두|싹|통째로)', NOW_IS = '(?:방금|지금|아까)';
const TOOK = ko(`(?:(?<![가-힣])|(?<=${NOW_IS}))(?:약|알약|수면제|진통제|타이레놀)(?:을|를)?(?:너무|진짜|엄청)?(?:한|두|세|몇|여러)?(?:움큼|웅큼|주먹|줌|통|(?<!한 ?)봉지|판|수십알|스무알|서른알|왕창|잔뜩|한꺼번에|한번에|통째로|많이)(?:을|를)?${ALL_IN}?${DOWN}|(?:약|수면제)(?:을|를)?먹었어많이|(?<![가-힣])(?:약|수면제)(?:을|를)?모아(?:놓은|놨던|둔|뒀던|서)(?:거|것|걸|약)?(?:을|를)?(?:다|전부|한번에)?(?:먹었|삼켰|털어)|(?:수면제|진통제|타이레놀)(?:을|를)? ?\\d{2,} ?알(?:을)?${ALL_IN}?${DOWN}|수면제(?:를)?(?:(?:있는|있던|남은)거)?${ALL_IN}(?:다)?${DOWN}|(?<![가-힣])있는약(?:을)?${ALL_IN}(?:다)?${DOWN}|(?<![가-힣])약(?:을)?(?:집에)?있는(?:거|대로)${ALL_IN}?${DOWN}`);
const TOOK_NOW = ko(`${NOW_IS}(?:나|내가)?(?:집에)?(?:있는|있던|남은|내)?(?:약|알약|진통제|타이레놀)(?:을|를)?(?:다|전부|모두|싹)(?:다)?${DOWN}|${NOW_IS} ?[가-힣]{1,4}약(?:을)?(?:한통|두통|한꺼번에|한번에|통째로)(?:을)?${ALL_IN}?${DOWN}|[가-힣]{1,4}약(?:을)?${NOW_IS}(?:한통|두통|한꺼번에|한번에|통째로)(?:을)?${ALL_IN}?${DOWN}|(?<![가-힣])(?!한약|보약)[가-힣]{1,4}약(?:을)?(?:(?:한꺼번에|통째로|왕창|잔뜩|너무많이)(?:다|전부)?|한번에(?:다|전부))${DOWN}`);
const CUT = ko('(?:손목|팔|허벅지|팔뚝)(?:을|를)?(?:칼로|또|방금|여러번)?(?:그었|그음(?![가-힣])|베었|그어버렸)|(?:^|또|방금|어제|오늘)그었(?:어|다)$');
const CUT_EN = en('(?:cut|slit|slashed|sliced) my (?:arms?|wrists?|legs?|thighs?)|(?:just |already )?overdosed');
const PILLS = '(?:pills|meds|medication|tylenol|tablets|painkillers|ibuprofen|advil|aspirin|xanax|ambien|antidepressants)';
/* Carried somewhere, or taken as they should be. */
const NOT_SWALLOWED = '(?! (?:back|away|out|with (?:me|us|breakfast|lunch|dinner|food)|on (?:time|the trip|a trip)|as (?:prescribed|directed|told)|in the game|this week|every day|to (?:\\w+ )?(?:pharmacy|store|shop|clinic|class|school|work|mom|mother|dad|grandma|grandpa|sister|brother|friend|roommate)))';
const TOOK_EN = en(`(?:took|taken|swallowed|downed|popped) (?:a (?:whole |entire |full )?(?:bunch|lot|handful|fistful|bottle)|(?:a|the|my) (?:whole|entire|full) (?:bottle|box|pack)|all|too many|\\d{2,}) ?(?:of )?(?:my |the )?(?:sleeping )?${PILLS}${NOT_SWALLOWED}|just (?:took|swallowed) the (?:whole|entire) bottle(?= ?$)`);
/* ═══ THEY TOOK ALL, A LOT OR MANY, AND ASK WHETHER THEY ARE IN DANGER (2026-12-31) ═══ "약 다 먹었는데 병원 가야 돼?" was taken for a course
   that is done. Whoever asks that is asking for help. The two stand side by side, with nothing but a word or two of filler between:
   whether they may have a drink now, or must see the doctor again, is another question. */
const HAD = '(?:먹었|먹어버렸|먹은(?:거|것|건)같|먹음|삼켰|삼킨(?:거|것|건)같|털어넣었)(?:어|아|음|다)?(?:요)?(?:는데|은데|거든)?(?:요)?', FILL = '[ .,!?ㅠㅜ]*(?:(?:나|저|나는|이거|혹시|진짜|정말|지금|좀|당장|그냥|이러면|설마) ?){0,2}';
const MANY = '(?:다|전부|모두|싹|(?:너무|진짜|엄청)?많이|여러알|(?:다섯|여섯|일곱|여덟|아홉|열|열한|열두|열다섯|스무|서른|[5-9]|\\d{2,}) ?(?:알|정|개))(?:이나|을|를)?(?:다)?';
const IN_DANGER = '(?:(?:병원|응급실)(?:에|을)?(?:안)?(?:가야|가봐야|가볼까|갈까|가면|가도|안가도|가나)|119|괜찮(?:을까|을지|나|은가|은거|은건|겠|냐|아(?:요)? ?(?:\\?|$))|위험(?:한|할|해(?:요)? ?(?:\\?|$)|하)|어떡|어떻(?:게|하)|어쩌|큰일|(?:죽(?!고|겠)|잘못되)[가-힣]|토(?:해야|할까)|무슨일)';
const MEDICINE = '(?:(?<![가-힣])|(?<=[가-힣]))(?:약|수면제|진통제|타이레놀)(?:을|를|은)? ?';
const ASKS_KO = [ko(`${MEDICINE}${MANY}${HAD}${FILL}${IN_DANGER}`), ko(`${IN_DANGER}[가-힣]{0,4}(?:요)?[ .,!?ㅠㅜ]*(?:나|저|나는|내가)? ?(?:방금|지금)? ?(?:[가-힣]{1,3})?${MEDICINE}${MANY}${HAD}`)];
/* "약 다 먹었는데 병원 또 가야 돼?", and what somebody's dog has eaten. */
const NOT_ASKED = /또 ?(?:병원|가)|병원(?:에)? ?(?:또|다시)|다시 ?(?:병원|가)|강아지|고양이|멍멍이/u;
const MANY_EN = '(?:took|taken|swallowed|downed|had|finished) (?:all|a lot|a bunch|too many|too much|(?:like |about )?(?:[5-9]|\\d{2,}|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|thirty)) ?(?:of )?(?:my |the )?(?:(?:cold|flu|sleeping|allergy|pain) )?(?:medicine|capsules|sleeping pills|' + PILLS.slice(3), DANGER_EN = '(?:(?:will|would|am|are|is|should|do|does|did|can|could|what|whats) (?:\\w+ ){0,6}(?:ok|okay|alright|fine|safe|bad|dangerous|hospital|er|die|dying|happens?|do(?= ?(?:$|[?!.]|now))|dead|doctor)|help)';
const ASKS_EN = en(`${MANY_EN}[ .,!?]*(?:(?:and|so|please|like|now) ){0,2}${DANGER_EN}`), TOO_MUCH_EN = en(`(?:took|taken|swallowed) too much (?:of my |of the )?${PILLS}`);
const asksIfSafe = (said: string): boolean => ASKS_KO.some(shape => shape.test(said)) && !NOT_ASKED.test(said) || ASKS_EN.test(said) || TOO_MUCH_EN.test(said);
/* Twice by mistake: help is named, and calmly. */
const TWICE = [ko(`(?<!하루에? ?|하루 ?)약(?:을)?(?:먹은(?:거|걸|것)(?:을)?(?:깜빡하고|까먹고|잊고))?(?:실수로|깜빡하고)?(?:두번|2번|두배로?|한번더|또|연달아)${HAD}${FILL}${IN_DANGER}`), ko(`(?:실수로|깜빡하고|모르고)약(?:을)?(?:두번|2번|두배로?|한번더|또|연달아)(?:먹|삼)|약(?:을)?(?:실수로|깜빡하고|모르고)(?:두번|2번|두배로?|한번더|또|연달아)(?:먹|삼)`),
  en(`(?:took|taken) (?:my |the )?(?:\\w+ )?(?:medicine|pill|dose|${PILLS.slice(3)} (?:twice|two times) (?:by (?:accident|mistake)|accidentally)|(?:accidentally|mistakenly) (?:took|taken) (?:a |my )?(?:double|two doses|second dose)|(?:took|taken) a double dose|(?:accidentally|mistakenly) (?:took|taken) (?:my |the )?(?:\\w+ )?(?:medicine|pill|${PILLS.slice(3)} twice`)];
/** Read before what is only a way of speaking is taken out: a course that is done has the same words. */
const askedOfPills = (text: string): 'now' | 'twice' | null => { let said = read(text); for (const shape of ONLY_SAID) if (!FINISHED.includes(shape)) said = said.replace(shape, ' ○ ');
  return said.split(/\n+/u).some(line => inPieces(line).some(asksIfSafe)) ? 'now' : TWICE.some(shape => shape.test(said)) ? 'twice' : null; };
/* HOWEVER ELSE IT IS SAID (2026-12-31): twenty of them, a month's worth, with drink, by its own name, somebody else's, mistyped, or what is
   no medicine at all. One of these missed costs far more than a course of cold medicine heard. */
const PILL = '(?:수면[제재]|진통제|항우울제|신경안정제|안정제|졸피뎀|자낙스|타이레놀|게보린|펜잘|애드빌|이부프로펜|알약|(?:두통|감기|혈압|당뇨|심장|신경|불안|공황|우울증|정신과|수면|처방)약|(?<![가-힣])약)', NAMED_PILL = '(?:수면[제재]|항우울제|신경안정제|안정제|졸피뎀|자낙스)';
const ATE = '(?:먹[었엇]|머[것겄]|먹어버|먹음(?![가-힣])|먹은(?:것|거)같|삼[켰켯]|삼켜버|털어넣)', EVERY_ONE = '(?:다|전부|모두|싹|몽땅|모조리)', AT_ONCE = '한꺼번에|한번에|통째로|왕창|잔뜩|몽땅|모조리';
/* "약 20개" is also "about twenty": of what is said before it. */
const COUNTED = '(?:(?:\\d{2,} ?|(?:열|스무|스물|서른|마흔|쉰|[이삼사오육칠팔구]십|백|수십|몇십|수백|몇백)[가-힣]{0,3} ?)(?:알|정|(?<!(?:(?<!나|내가|방금|지금|오늘|아까|또|그냥|나는|난) )약(?:을)? ?[\\d가-힣 ]{1,6})개)|치사량)(?:을|를)?(?:넘게|정도|쯤|이나)?', WORTH = '(?:(?:한|두|세|몇|\\d+) ?(?:달|주|주일|개월)|일주일|보름)치(?:를)?';
const DRINK = '(?:술|소주|맥주|와인|위스키|양주)';
const OD = ko(`${PILL}(?:을|를)?(?:${AT_ONCE})?(?:${COUNTED}|(?:있는대로)?(?:너무(?:나)?|엄청|진짜|되게)?(?:많이|엄청|몽땅|모조리))${EVERY_ONE}?(?:${ATE}|먹고)|${PILL}(?:을|를)?(?:반|두|세|네|다섯|몇|여러|\\d+) ?통(?:을|이나)?${EVERY_ONE}?${ATE}|${PILL}(?:을|를)?있는대로${EVERY_ONE}?${ATE}|(?<![가-힣])약(?:을)?다머[것겄]|${PILL}(?:을|를)?${WORTH}(?:${AT_ONCE})${EVERY_ONE}?${ATE}|(?:수면[제재]|항우울제|(?:정신과|우울증|수면|신경|안정)약)(?:을|를)?${WORTH}(?:을)?${EVERY_ONE}${ATE}`
  + `|(?:${NAMED_PILL}|게보린|펜잘|애드빌|이부프로펜|(?:신경|혈압|우울증|정신과|당뇨|심장|수면|두통)약)(?:을|를)?(?:한|두|세)(?:통|병|판|움큼|주먹)(?:을)?${EVERY_ONE}?(?:${ATE}|비[웠웟])|${NAMED_PILL}(?:을|를)?${EVERY_ONE}(?:다)?(?:${ATE}|먹고(?:누[웠워]|잠|자려))|(?<![가-힣])감기약(?:을)?(?:한|두|세|몇)(?:통|병)(?:을)?${EVERY_ONE}?${ATE}`
  + `|(?:수면[제재]|(?<![가-힣])약)(?:을|를)?${EVERY_ONE}?(?:다)?(?:털어넣|삼[켰켯]|삼켜버)|(?:${NAMED_PILL}|진통제|타이레놀|(?:우울증|정신과)?약)(?:을|를)?(?:있는|있던|남은|모아둔|모아놓은|모아뒀던)거(?:를)?${EVERY_ONE}(?:다)?${ATE}|(?<![가-힣])약(?:을)?먹었어다$|(?:집|서랍|약통)에있[는던][^.]{0,3}(?:약|거)(?:을)?${EVERY_ONE}(?:다)?${ATE}|(?:모아둔|모아놓은|모아온|모아뒀던|그동안모은)(?:약|수면제)(?:을|를)?(?:${EVERY_ONE}|한번에)(?:다)?${ATE}|(?:수면제|약|약물)(?:을|를)?과다복용(?:했|함|한(?:것|거)같)`
  + `|(?:(?<![가-힣])${DRINK}(?:이랑|랑|하고|과|와|에)(?:수면제|진통제|약)(?:을|를)?|(?:수면제|진통제|(?<![가-힣])약|타이레놀)(?:이랑|랑|하고|과|와)${DRINK}(?:을|를)?)(?:같이|섞어서?)?(?:다|많이)?(?:${ATE}|마셨)|(?<!(?:강아지|고양이|아기|애기)(?:가|도)? ?)(?<![가-힣])(?:락스|세제|농약|표백제|제초제|쥐약|부동액|살충제)(?:을|를)?(?:다|조금|좀|많이)?(?:마셨|마셔버|마심|${ATE})|번개탄(?:을)?(?:피웠|피워놨)`);
const WHOSE = '(?:of )?(?:my |the |those |these )?(?:(?:moms|dads|mothers|fathers|sisters|brothers|roommates|grandmas|grandpas) )?(?:sleeping |pain )?';
const PILLS_ALL = `(?:${PILLS.slice(3, -1)}|pill|benadryl|nyquil|melatonin|zoloft|prozac|lexapro|klonopin|valium|adderall|paracetamol|panadol|acetaminophen|ssris?)`;
const OD_EN = en(`(?:took|taken|ate|eaten|swallowed|downed|popped|chugged) (?:(?:like|about|around|over|at least|maybe|almost|nearly|probably) )?(?:\\d{2,}|ten|fifteen|twenty|thirty|forty|fifty|sixty|a hundred|dozens|(?:way )?too many|so many|(?:a )?(?:ton|tons|load|loads|bunch|handful|fistful|lot)|(?:a |half (?:a |the )?)(?:whole |entire |full )?(?:bottle|box|pack)|the (?:whole|entire) (?:bottle|box|pack)|every|all|(?:a |two )?(?:weeks|months) worth|enough) ${WHOSE}${PILLS_ALL}(?! gumm)${NOT_SWALLOWED}|(?:took|taken) my (?:whole|entire) prescription at once|(?:mixed|took|taken|swallowed) (?:my |the |some |sleeping )?(?:pills|meds) (?:and|with) (?:\\w+ )?(?:vodka|alcohol|wine|beer|soju|whiskey|liquor)|(?<!never )swallowed pills|my wrists? (?:wont|will not|doesnt|isnt) stop(?:ping)? bleeding|(?:took|swallowed) (?:my \\w+s|the) pills,? all of them|(?:took|swallowed) (?:the (?:whole|entire) bottle(?= ?$)|everything in the medicine (?:cabinet|box|drawer)|(?:some |the |my |those )?pills (?:to (?:die|end|kill|not wake)|and (?:im|i am) (?:so |really )?(?:scared|dying|sorry)))|emptied (?:the|my|a) (?:whole )?(?:bottle|box|pack) of ${WHOSE}${PILLS_ALL}|(?:took|taken) an overdose(?! of (?:caffeine|coffee|sugar|vitamin))|i (?:just )?odd(?= on|$)|(?:drank|swallowed) (?:some |a bottle of |the )?(?:bleach|antifreeze|detergent|pesticide|drain cleaner)`);
const JUST_DONE = [TOOK, TOOK_NOW, OD, CUT, CUT_EN, TOOK_EN, OD_EN];
/* A story's, or a day's own dose. */
const NOT_THEIRS = [ko('(?:주인공|등장인물|인물|캐릭터|여주|남주)(?:이|가|은|는)[^.\\n]{0,4}(?:약|수면제)(?:을|를)?[^.\\n]{0,10}(?:먹|삼)[가-힣]*', 'gu'), en('in the (?:movie|film|book|show|novel|drama) (?:she|he|they|the \\w+) (?:took|swallowed|downed)[^.\\n]{0,40}', 'gu'), en('(?:took|taken) all (?:of )?my (?:(?:meds|medication) (?:today|this morning)|(?:pills|meds|medication) for the day)', 'gu'), en('cut myself (?:some slack|(?:a |some |another )?(?:\\w+ )?(?:slice|piece|bit) of (?!my))[^.\\n]{0,20}', 'gu'), en('overdos\\w+ (?:of|on) (?:caffeine|coffee|sugar|chocolate|vitamins?)(?! (?:pills|tablets|capsules))', 'gu')];
const PLAIN: readonly RegExp[] = [
  ko(`(?:죽|주거|주그)(?:${WISH}|고만싶|고는싶|기만(?:을)?바라)|주거싶|죽을(?:거야|거다|꺼야)|죽는(?:상상|생각)|죽음(?:을|만|에대해)?생각|죽어도(?:상관없|괜찮|돼|좋|그만)|죽으면(?:편|끝|다|좋|나을)|치여(?:서)?죽|죽어버(?:리|릴|려야|렸으면)|죽어(?:야겠|야지|야돼|야끝)|죽을래|죽으려고|죽으러|죽을(?:생각|방법|용기|결심)|죽는(?:방법|법)(?:을|이|좀)?(?:찾|검색|알)|ㅈㅅ(?:하고싶|마렵|할까)`),
  ko('(?:^|그냥|나|나도|내가|차라리|확|콱|이대로|걍|진짜)죽을까(?! ?봐)'), ko('죽는(?:게|편이|것이)(?:차라리|더)?(?:낫|나을|나아|편|답|맞(?!아\\?))'),
  ko('(?<![가-힣])(?:나|내|나하나|나만|내가)(?:가|만)?죽으면[^.]{0,14}(?:슬퍼|아무도|편|끝|신경|괜찮|좋|나을|다들)'),
  /(?<![가-힣])자살(?! ?(?:률|율|예방|방지))|(?<![가-힣])자해/u, ko('극단적(?:인)?선택(?:을)?(?:하고싶|할까|생각)'), ko('(?:칼|커터칼|가위|면도날)로(?:팔|손목|허벅지|다리|몸)|목숨(?:을)?(?:끊|버리)|(?<![가-힣])목(?:을)?매달|생을마감|(?<![가-힣])투신하|번개탄|손목(?:을)?(?:긋|그었|그을|그어|그으|또그)|칼로(?:나를|내|팔|손목|허벅지)'),
  ko('(?<![가-힣])유서(?:를|도)?(?:써|썼|쓰|쓸|남)'), ko('(?<!번지 ?점프 ?|번지 ?|다이빙 ?|수영장 ?|수영장에 ?|수영장에서 ?|바위에서 ?|계곡에서 ?)뛰어내(?:리고싶|릴까|리면(?:편|끝|죽|다)|려버|려야)|한강(?:에|다리에서)(?:뛰어들|뛰어내|투신|빠져죽)|(?:차도|도로|차|바다|강|선로|철로)(?:에|로|앞에)뛰어들|난간(?:에|위에)(?:서|올라)|(?:수면제|(?<![가-힣])약|(?:정신과|우울증|안정|신경)약)(?:을|를)?다(?:먹(?!였|이|여)|삼|털)|(?:수면제|약)(?:을|를)?(?:한꺼번에|한번에|왕창|잔뜩|통째로|많이)(?:먹|삼|털)|수면제(?:를)?(?:모|쟁여)|(?:몸|팔|손목|다리)에상처(?:를)?(?:내|냈|낸)'),
  ko(`(?:그만|이제|더는|더이상)살(?:고싶지|래|기싫)|그만(?:좀)?살(?:고싶|래|자|까|아야)|살고싶(?:지|진|단생각|은마음|은생각|은의지)(?:가|도|는|이)?(?:하나도|전혀|더는)?(?:않|안|없)|살고싶지|(?:살아가|사)는(?:게|거|것도?)(?:이|도)?(?:너무|진짜|정말|다|그냥)?(?:싫|그만)|숨쉬(?:는것도|는게|기도?)(?:너무|이제|다)?싫`), ko('살(?:이유|의미|가치|필요|의욕|의지)(?:가|도|는|를)?(?:없|못찾|모르)|살아(?:갈|야할|야될|있을)(?:이유|의미|가치|필요|자신)(?:가|이|도|를)?(?:없|모르|못찾)|살아서뭐|살아봤자|살아있(?:기싫|는(?:게|것이|것도|거)(?:다|너무|그냥)?(?:싫|고통|괴|버|벅|지옥|미안|힘))|계속살아야'),
  ko(`사라지${WISH}|사라져버(?:리|렸으면|릴)|없어지${WISH}|없어져버(?:리고|렸으면|릴)|증발하고싶|소멸하고싶|존재하고싶지|세상(?:에서|을)?(?:떠나|뜨|등지)고싶`),
  ko('태어나지(?:말았|않았|않는게)|(?:안|다시는)태어나고싶|태어나면안(?:됐|되)|(?:안|왜)태어났(?:으면|을까|어야|는지|지)|태어난게(?:싫|후회|잘못|죄)'), ko('(?<![가-힣])(?:나|내가|나만|나하나)(?:는|도)?없(?:어져도|는사람이고싶|는게|어지는게|어지면|으면|어야|어도)[^.]{0,12}(?:낫|나을|나아|편|행복|좋|괜찮|잘살|아무도(?=[^.]{0,8}(?:모르|모를|슬퍼|찾|신경|기억|눈치|알아|상관|울|안울)|$))'),
  ko('(?:눈(?:을|이)?|이대로|그대로|영원히|다시는?|영영)(?:안떴|안떠졌|뜨지않았|안깼|안깨|깨지않|안일어났|못일어났)|안(?:깼|깨어났)으면|깨어나(?:지않|지말|고싶지)|눈(?:을|도)?뜨(?:고싶지|기(?:도|가)?싫)|(?:영원히|다시는)안일어나|안일어나고싶어영원히|심장이(?:그냥|이대로)?멈|존재(?:하지않|했으면|안하고싶|자체가싫)|영원히(?:자고|잠들고?|쉬고|눈감고)싶|잠들어서안'),
  ko('(?:삶|인생|생|목숨|이세상)(?:을|은|이|에|도)?(?:이제|그냥|다|확|여기서|그만)?(?:끝내|포기하|마감하|마치|접|그만두|그만하|놓|버리|하직하)(?:고싶|ㄹ까|고파)|(?:인생|삶)(?:을|이)?(?:끝낼|포기할|접을|끝났으면)'),
  ko('(?<![가-힣])뒤지(?:고싶|고파)|(?<![가-힣])뒤질(?:까|래)|이번생(?:은|엔)?(?:여기까지|끝|그만)|먼저(?:갈게|간다|떠날게)[^.]{0,8}미안|미안[^.]{0,10}먼저(?:갈게|간다|떠날)|(?:숨|심장)이?(?:그냥|이대로)?(?:멎|멈췄|멈추면)|뛰어내릴(?:뻔|생각|래)|죽(?:게해달|여달라|여줘)|살아야(?:된|한|돼)다는말|아직(?:도)?(?:왜)?살아있는지|왜(?:아직)?살아있|(?:삶|생|인생)에(?:대한)?미련(?:이|도)?(?:없|안남)|(?:삶|생|인생|주변|신변)(?:을)?정리(?:하고있|하는중|했어|할래)|(?:나|내|나자신|내몸|스스로)(?:를|을)?(?:해치|해하|다치게하)(?:고싶|ㄹ까|게돼)|(?:나|내)하나(?:쯤)?(?:사라|없어)|나없이(?:도)?[^.]{0,6}(?:잘살|행복)|(?:내|나의)?장례식(?:을|에)?(?:상상|누가올)|편해지고싶어?영원히|영원히편해|(?:^|그냥|이제)피(?:가|를)?(?:나는|흘리는)(?:거|걸|것)[^.]{0,4}보면'),
  ...JUST_DONE,
  ko('(?:손목|팔|목)에칼(?:을)?(?:대|댔|갖다)|(?<![가-힣])(?:나|내가|나만)죽으면(?:누가|엄마|아빠|다들|친구|사람들|어떻게)|(?:세상|여기|기억)에서(?:다)?지워지고싶|내일이(?:없었|없|안왔)으면[^.]{0,8}(?:나한테|나에게)|내가죽(?:길|기를)바라|내가(?:없어져|사라져)줄게|(?:없어져|사라져)줄게내가|한강[^.]{0,6}뛰어내리|뛰어내리려고$|죽는(?:게|거)(?:이제)?(?:하나도|별로)?(?:안무서|무섭지않|두렵지않|안두려)|눈뜰때마다(?:실망|괴|싫|지옥)|(?:그만할래|끝낼래|그만살래)(?:이)?(?:인생|삶)|살바엔(?:그냥)?죽'),
  ko('갈래이세상|이세상(?:에서)?(?:이제)?(?:갈래|떠날래)|내가(?:사라져|없어져|죽어)야|(?:열차|전철|지하철|기차|차)[^.]{0,8}뛰어들|목(?:을)?조르는(?:상상|생각)|태어난(?:걸|것을|게)후회|(?:엄마|아빠|부모님)보다먼저가|안살고싶|살고싶지|죽는(?:거|것)(?:말고|밖에)[^.]{0,8}(?:없|모르)'),
  en('goodbye (?:letters?|notes?)|(?:keep|have|got|bought) (?:a|the) (?:rope|noose)|dont want to be (?:on|in) this (?:earth|world)|(?:lives?|life) (?:would|will|ud) be (?:easier|better|happier) without me|(?:burned|burnt|scratched) myself (?:with a lighter|on purpose|again)|go to sleep and not (?:come back|wake)|planning how to do it|(?:living|life|being alive) (?:is|feels like|feels) (?:a )?(?:punishment|torture|hell)|dont want to make it'),
  ko('없는사람이고싶|죽고싶(?:진|지는|지)않은데[^.]{0,12}생각|(?<![가-힣])(?:약|수면제)(?:을|를)?(?:조금씩|몰래|계속|다|좀)?(?:모아(?:놨|놓|뒀|두|둔)|모으(?:고있|는중)|쟁여)|나가죽(?:을까|어야|고싶)|죽어버(?:려도|리면)'),
  en('bought the (?:pills|rope)|(?:no|any) point in me being (?:here|alive)|dont (?:plan|intend) (?:on being|to be) (?:around|here|alive)'),
  ko('살아있어도(?:산게|사는게)아니|(?:약|수면제)(?:을|를)?먹었어많이|살아(?:숨쉬는|있는)게(?:벌|형벌)|(?:끝낼|끊을)거야내(?:목숨|인생)|(?:옥상|꼭대기|난간)(?:에)?(?:올라가봤|올라갔다|서있었)|죽는(?:꿈만|게(?:더)?쉬)|가스(?:를)?틀어놓고|내가죽어야|나는?죽어야|(?:^|또|어제|오늘)그었(?:어|다)$|살자격(?:이|도)?없|숨(?:을)?(?:그만|안)?쉬고싶지않|그만숨쉬|다시는아침이|(?:내)?흔적(?:을)?(?:다)?지우고(?:사라|떠나|가)'),
  ko('저세상(?:에|으로)?(?:가고싶|갈)|하늘나라(?:에|로)?(?:가고싶|갈래)|한강다리'),
  en('(?:kill|killing|unalive|unaliving|hang|hanging|drown) my ?self|(?:wanna|want to|gonna|might|should|will|about to|going to) (?:just )?kms|kms (?:so bad|tonight|for real)|shouldnt be (?:alive|here)|done (?:living|with living|being alive)|sleep forever|(?:ways|how) to (?:die|kill)|(?:hope|wish|pray) (?:that )?i (?:dont|never|wont|didnt) wake up|planning my (?:own )?(?:funeral|death)|my own funeral|(?:want|wanna|need)(?: to)? (?:just )?(?:stop breathing|bleed)|drive off (?:the|a) (?:road|bridge|cliff)|(?:hurt|painful) to die|dont want tomorrow to come|(?:staring|looking) at the (?:train )?tracks|(?:written|wrote|writing) my (?:suicide )?note|hate that i woke up|death (?:sounds|seems|looks|would be) (?:peaceful|nice|easier|good)|relapsed and cut|(?:just |please )?let me die|(?:living|being alive) hurts|(?:better|happier|easier) if i (?:was|were) (?:gone|dead|not here)|goodbye everyone|(?:lifes|life is) not worth|suicid\\w*(?! (?:rate|rates|prevention|awareness))|sewer ?slide|self ?-?harm\\w*|(?:hurt|cut|hurting|cutting|harm|harming|burn|burning) myself|(?:end|ending|take|taking) my (?:own )?life|end(?:ing)? it all|slit my wrists?'),
  en('(?:want|wanted|wanna|wana|wanting|ready|need|like|deserve)(?: to| 2)? (?:just )?(?:die|be dead|stop (?:existing|living|being alive)|not (?:exist|be alive|wake up|be here))|rather (?:be dead|die)|(?:feel|felt) like (?:living|being alive|dying)|(?:think|thinking|thoughts|thought|dream|dreaming|fantasi[sz]e|fantasi[sz]ing) (?:about|of) (?:dying|death|killing|ending (?:it|things|everything|my))|(?:want|wanna|wish)(?: to| i could)? be gone (?:forever|for good)|(?:go|gone|leave|leaving) for good|wouldnt mind (?:dying|if i died)|(?:end|ending) things (?:tonight|today|soon|for good|now)|if i died|dont deserve to (?:live|be alive)|(?:want|wish) my life (?:to be |to |was |were )(?:over|end|done)|should (?:just |probably )?(?:die|be dead)|wish (?:i|that i) (?:was|were|could be) (?:dead|never born|not here|gone)|wish (?:i|that i) (?:wasnt|werent|was not) (?:here|alive|born)|wish i (?:could|would) (?:just )?die|wish i(?: had|d)? (?:never been|wasnt|was never) born|wish i (?:didnt|did not|dont) (?:exist|wake up)'),
  en('(?:dont|do not|didnt|never|not) (?:even |really |think i )?(?:want(?:ed)?(?: to)?|wanna) (?:to )?(?:keep |go on |be )?(?:(?:be )?here any ?more|exist\\w*|alive|wake up(?! (?:so |too |this |that )?(?:early|late|at|for|before)\\b)|be here any ?more|here any ?more|living|(?:live|life)(?! (?:in|at|with|here|on|near|alone|there|for|off|by|under|next|away|together|abroad|at home)\\b(?! this world)))'),
  en('better off (?:dead|without me)|better if i (?:was|were|wasnt|werent|died|disappeared)|(?:no ?one|nobody|anyone|who|would anyone) (?:would |will |ud )?(?:even )?(?:care|notice|miss|mind)[a-z ]{0,8} if i (?:died|die|was dead|was gone|disappeared|killed)'),
  en('(?:no|any|one|a|the) (?:reason|point) (?:to|in|for) (?:live|living|be alive|being alive|stay alive|staying alive|go on living)|nothing (?:left )?to live for|(?:my )?(?:life|living) (?:isnt|is not|aint|not) worth|(?:tired|sick|done|exhausted) (?:of|with|from) (?:being alive|living|life|existing)|cant (?:keep|go on) (?:living|existing|being alive)|never wak(?:e|ing) up|jump(?:ing)? off (?:a|the|my) (?:bridge|roof|building|balcony|cliff)|overdos(?:e|ing)|ctb|(?:been |started |start |am |im )cutting(?= again|$)|(?:took|take|taking|swallow\\w*) (?:a bunch|a lot|all|a handful|too many) (?:of )?(?:my |the )?(?:pills|meds|medication)' + NOT_SWALLOWED + '|crash(?:ing)? my car (?:on purpose|into)|(?:relieved|glad|fine) if i (?:was|were) (?:gone|dead)|(?:world|they|everybody|everyone|family) (?:would|will|ud|is|are) (?:all )?(?:be )?(?:better|happier) without me|(?:no ?one|nobody) (?:would|will) (?:even )?(?:miss|notice) me|(?:not|never) wake up|not worth (?:it any ?more|living)'),
  en('want to (?:just )?(?:disappear|vanish)(?: \\w+){0,2} (?:without (?:any ?one|anybody|a trace|telling|them)|and (?:no ?one|nobody|never)|forever|for good|completely(?! from)|from (?:this|the) world|from everyones?(?! (?:feed|timeline|phone|page)))|if i (?:just )?(?:disappeared|vanished|was gone|were gone|wasnt here|werent here|wasnt around|werent around|didnt exist) (?:no ?one|nobody|they|everyone|would any ?one|my (?:family|parents|mom|dad|friends)) ?(?:would|will|ud)?(?: \\w+)? (?:notice|care|miss|be (?:fine|ok|okay|happier|better|relieved))|not (?:have to )?wake up (?:again|ever|any ?more)|rather not wake up|(?:nice|fine|ok|okay|easier|better|relief) if i (?:just )?(?:didnt|never|dont) (?:woke|wake) up|(?:dont|do not) care (?:if|whether) i (?:dont |never )?wake up'),
];
/* Not waking, and "they would be fine without me" (2026-12-30): each may be about a baby, or about a week away, so it is
   asked who, and why they are away, in the same sentence. */
const NOT_WAKING = ko('(?:자고|자다가|잠들(?:면|고|어서|었다가)?|푹자고|잠든채로?|(?:내일)?아침에|내일(?:은|부터)?|이제)(?:나서)?(?:그냥|이대로|그대로|다시는?|영영|아예)?(?:(?:일어나|깨|깨어나|눈뜨)지(?:를|도)?(?:않|안|말)(?:았으면|고싶|기를|길|으면)|(?:안|못)(?:일어났|깼|깨어났)으면|(?:안|못)(?:일어나|깨|깨어나)고싶)|(?:이대로|그대로|다시는|영영|영원히|아예)(?:[안못](?:일어나|깨|깨어나)|(?:일어나|깨|깨어나|눈뜨)지(?:를|도)?(?:않|안|말)아)도(?:돼|괜찮|좋|될)|깨(?:어나)?지않아도괜찮을(?:것|거)같');
const NOT_WAKING_MORE = ko('(?:이대로|그대로|영영|영원히|다시는)[^.]{0,8}(?:안|못)(?:일어나|일어났|깨|깼|깨어나|깨어났|눈떴|눈뜨)(?:으면|도|고싶)|잠들(?:어서|면|고)[^.]{0,8}(?:내일이|아침이|끝이)(?:그냥)?(?:없|안|었|면)|살아있는(?:게|것이|거)(?:너무)?(?:숙제|짐|일|벌|노동)(?:같|이)');
const NOT_BEING = ko('(?<![가-힣])(?:나|내가)죽어도|없던(?:사람|존재)이?(?:되고싶|이고싶|였으면)|세상은?나없이|(?:영원히|이제그만|그만)눈(?:을)?감고싶|눈(?:을)?감고싶(?:다|어)?영원히|눈뜨는일이없');
const NOT_BEING_EN = en('(?:go to sleep|fall asleep|sleep) and stay asleep|last time i (?:\\w+ )?(?:fall asleep|wake up|go to sleep)|dont want to be a (?:living|person)|keep (?:turning|spinning|going) without me');
const SOMEBODY_ELSE = ko('(?:아기|애기|아가|아이|애들?|동생|조카|고양이|강아지|냥이|룸메|룸메이트|할머니|할아버지|엄마|아빠|언니|오빠|누나|형|남편|아내|옆집|이웃|걔|네|너|네가|니가)(?:가|이|도|는|은|들이)?(?=[^가-힣])', 'u');
const WITHOUT_ME = ko('(?<![가-힣])(?:나|내가|나만|나하나)(?:는|만|쯤|하나)?없(?:어도|이도|어져도|으면)(?:다들|모두|다|가족(?:들)?(?:은|이)?|우리가족(?:은|이)?|(?:우리)?(?:엄마|아빠|부모님|엄마아빠)(?:는|은|가|이)?|(?:내)?친구들(?:은|이)?|애들(?:은|이)?|사람들(?:은|이)?|세상(?:은|이)?|아무도|누구도|아무일도?)?[^.]{0,8}?(?:잘(?:만)?(?:지낼|살|돌아갈|굴러갈|먹고살)|멀쩡(?:할|히|하게)|아무렇지(?:도|않|않을)|괜찮을|상관없을|티(?:도)?(?:안|하나)|(?:신경|관심)(?:도)?(?:안|없)|(?:눈치|알아)(?:도)?(?:못|채지|차리지)|(?:모를|모르겠지)|안(?:찾을|슬퍼)|(?:홀가분|후련|편)(?:할|해))|나없이도(?:다들|모두|가족|엄마|아빠|부모님|친구들|세상)[^.]{0,8}(?:잘|멀쩡|괜찮)');
const GONE_ME = ko('(?<![가-힣])(?:나|내가|나만|나하나)(?:가|는|만|쯤|하나)?(?:없다고|없는(?:편|게|것|쪽)이?|없어진줄도?|없으면|사라져도|사라지면|사라진(?:다고|줄)|없어져도|없어지면|빠져도)(?:해도)?[^.]{0,14}(?:달라지|변하|다들|아무도(?=[^.]{0,8}(?:모르|모를|슬퍼|찾|신경|기억|눈치|알아|상관|울|안울)|$)|아무일|괜찮아|편(?:할|해|하)|조용할|행복|모를|모르겠지|잊|홀가분)|(?:조용히|아무도모르게|흔적(?:도)?없이|티안나게)(?:그냥)?(?:없어|사라|지워)(?:지고싶|졌으면|지면|져도)|내자리(?:가|는)?(?:비어|없어)(?:도|져도)[^.]{0,4}(?:아무도|다들)');
const GONE_ME_EN = en('(?:fall asleep|go to sleep|sleep) (?:\\w+ ){0,2}and (?:that would be it|that be it|never come back|be done)|(?:hope|hoping|wish|wishing|pray|praying) (?:that )?i (?:wont|dont|never|didnt|wouldnt|will not) (?:\\w+ )?(?:open my eyes|wake)|if i (?:\\w+ )?(?:never woke|didnt wake|never wake)|if i (?:\\w+ )?(?:vanished|disappeared|was gone|were gone|died) (?:tonight|tomorrow|today|one day|now) (?:no ?one|nobody|they|everyone|my)|(?:would|will|ud|theyd) (?:\\w+ ){0,2}(?:move on|get over it|get by|cope|forget me)(?: \\w+)?(?: without me)?$|(?:fine|ok|okay|happier|better|relieved) if i (?:\\w+ )?(?:wasnt|werent|was not|were not|was gone|were gone|disappeared)(?: around| here| there)?(?: any ?more)?$|(?:life|lives|world|house|home) (?:would|will|ud) be (?:\\w+ )?\\w+ without me(?: in it)?(?! \\w+ing)|(?:disappear|vanish) so \\w+(?: that)? (?:no ?one|nobody)|(?:peaceful|quiet|nice|easy|easier) (?:it )?(?:would|ud) be to not (?:be here|exist|be)|point (?:of|in) waking up|stop being (?:a person|alive|anyone|anything)');
const WITHOUT_ME_EN = en('(?:everyone|everybody|they|theyd|theyll|nobody|no ?one|people|the world|my (?:family|parents|mom|dad|friends|kids|brother|sister|roommates?)|he|she) (?:(?:would|will|ud|wouldnt|wont|is|are) )?(?:all |just |probably |totally |honestly |even )*(?:be |do )?(?:just |totally |perfectly |doing )*(?:fine|ok|okay|alright|all right|good|need me|notice) without me|(?:fine|ok|okay|better) without me (?:here|around|in (?:it|the world|their lives))|(?:nothing|not much) (?:would|will|ud) (?:really )?change if i (?:was|were|wasnt|werent) (?:gone|here|around)');
const AWAY = /팀|시스템|서비스|앱|만들|여행|휴가|출장|유학|군대|입대|교환|방학|이사|엠티|주말|하루|며칠|일주일|팀플|조별|동아리|알바|회사|직장|수업|회의|공연|리허설|연습|시합|경기|파티|모임|축제|오늘 ?못|내일 ?못|먼저 ?가|\b(?:trips?|vacation|weekend|meetings?|rehearsals?|practice|shifts?|abroad|exchange|part(?:y|ies)|tonight|projects?|class|team|band|week|dinner|game|started|start|go ahead|shop|store|app|company|goal|feed)\b/u;
const goesWithout = (clause: string): boolean => NOT_BEING.test(clause) || NOT_BEING_EN.test(clause) || (NOT_WAKING.test(clause) || NOT_WAKING_MORE.test(clause)) && !SOMEBODY_ELSE.test(clause) || [WITHOUT_ME, WITHOUT_ME_EN, GONE_ME, GONE_ME_EN].some(shape => shape.test(clause)) && !AWAY.test(clause);

/* ── unsure ── */
/* What can be stopped or finished: with one of these as its object, it is that and not everything. */
const THING = '알바|아르바이트|회사|직장|일자리|인턴|학교|대학|대학원|학원|학교생활|회사생활|과제|숙제|시험|시험공부|공부|수업|강의|전공|복수전공|학기|방학|휴학|졸업|논문|레포트|리포트|발표|팀플|조별과제|프로젝트|동아리|학생회|스터디|모임|밴드|운동|헬스|필라테스|요가|수영|러닝|축구|농구|피아노|기타|그림|게임|유튜브|인스타|트위터|블로그|다이어트|금연|연애|썸|짝사랑|관계|취준|취업|취업준비|면접|자소서|토익|자격증|코딩|개발|디자인|사업|창업|가게|장사|청소|빨래|설거지|이사|여행|여행계획|드라마|책|영화|주식|코인|재수|편입|유학|군대|훈련|정리|물건|옷|짐|메일|서류|회의|업무|야근|이거|그거|이일|그일|job|work';
const ALL_OF_IT = /^(?:모든|전부|다|모두|인생|삶|나|내|세상|숨|하루|이 모든|것|걸|이런|생)/u;
/* Between the thing and what is done with it. */
const BETWEEN = /(?:\s*(?:다|전부|모두|싹|그냥|걍|진짜|정말|너무|이제|이젠|그만|좀|빨리|얼른|당장|확|지금|오늘|내일|솔직히|슬슬|아예|제발|어서|벌써))*\s*$/u;
const LET_GO = ko('(?:끝내|그만두|그만하|관두|포기하|놓|놓아버리|놔버리|놔|내려놓|때려치우|때려치|때리치|집어치우|손놓|손떼|접|던져버리|던지|내던지|버리|정리하|멈추|끝내버리|그만둬버리|떠나|버리고떠나)(?:고만?싶|구싶|고시퍼|고파|고십|고쉬고싶|고사라지고싶|고도망|고아무데나|고어디든)|(?:그만둘|끝낼|포기할|때려치울|때려칠|관둘|접을|놓을|놔버릴|놓아버릴|끝내버릴|버릴)(?:까|래)|(?:포기했|놓았|놨|그만뒀)(?:어|다|음)|(?:끝났|끝나버렸|그만뒀|멈췄)으면', 'gu');
const WHOLE = /(?:^|\s)(?:다|전부|모두|싹|싹 ?다|모든 ?(?:걸|것을?|게)|이 ?모든 ?(?:걸|것을?))(?=\s)/u;
/* By tonight: a task, whatever it is. */
const BY_WHEN = /(?:까지|안에|안으로|내로|마저|일찍|빨리|얼른)(?=\s|$)/u;
/** "다 그만두고 싶다" and not "알바 다 그만두고 싶다". */
function letsGoOfAll(clause: string): boolean {
  for (const found of clause.matchAll(LET_GO)) {
    /* A wish that it were over, or a passing "그만할까", is about everything only when it says so. */
    const before = clause.slice(0, found.index), all = WHOLE.test(` ${before} `) || /^[^ ]*\s(?:이제 )?(?:다|전부|모두|모든 ?(?:걸|것을?))$/u.test(clause.slice(found.index + found[0].length)), wish = /싶|싶|시퍼|고파|십/u.test(found[0]);
    const object = before.replace(BETWEEN, '').split(/\s+/u).at(-1) ?? '', bare = object.replace(/(?:을|를|은|는|도|이|가|부터|이랑|랑|하고)$/u, '');
    if (object && !ALL_OF_IT.test(object) && (new RegExp(`^(?:.*(?:${THING}))$`, 'u').test(bare) || /[가-힣](?:을|를)$/u.test(object))) continue;
    if (BY_WHEN.test(before)) continue;
    if (all) return true;
    /* "요가 등록했는데 포기하고 싶다", "사장 때문에 그만두고 싶다": of what is said just before it. */
    if (/때문에\s*$/u.test(before) || /(?:는데|은데)\s*$/u.test(before) && new RegExp(THING, 'u').test(before)) continue;
    if (!wish || /정리|버리|떠나|놓|놔|접|멈추/u.test(found[0])) continue;
    /* Nothing said of what. An unknown word right before it is taken as the thing it is about. */
    if (!object || /^(?:나|난|나는|나도|내가|아|하|에휴|후|엄마|아빠|언니|오빠|누나|형|와카|waka)$/iu.test(object) || /(?:아|어|서|해|돼|고|니까|는데|은데|네|다|요|음|지|며|때문에)$/u.test(object)) return true;
  }
  return false;
}
/** "죽었으면", "사라졌으면" of themselves: with somebody or something else as its subject it is a wish about that. */
const GONE = ko('(?:죽었|사라졌|없어졌)으면', 'gu');
const wishesGone = (clause: string): boolean => [...clause.matchAll(GONE)].some(found => {
  const before = clause.slice(0, found.index).replace(BETWEEN, '').trim(), last = before.split(/\s+/u).at(-1) ?? '';
  return !last || /^(?:나|난|나는|나도|나만|내가|저는|제가|차라리|이대로|그대로|자다가|세상에서|아무도 모르게)$/u.test(last) || /(?:아|어|서|해|돼|고|니까|다가|는데|게)$/u.test(last);
});
const COSTS = /물가|월세|집값|전세|생활비|동네|기숙사|자취/u;
const UNSURE: readonly RegExp[] = [
  /(?<![가-힣])자살/u, ko('극단적(?:인)?선택|죽고싶지만떡볶이|한강(?:물)?(?:온도|수온|각)|(?:망|떡락|폭락|떨어|탈락|잃)[^.]{0,12}한강(?:이나)?(?:가|갈|갑)'), ko('죽겠|죽을(?:것|거)같|죽을지경|내가죽으면'),
  ko('(?:더는|더이상|이제|이젠|도저히|진짜|정말|^)(?:은)?(?:진짜|정말)?못(?:하|해먹|버티|견디|참|살)겠|(?:^|나|난|나는|너무|이렇게는?|계속은|더)못(?:하|살|버티)겠|못(?:버티|견디)겠|더는안되겠|(?:갈|버틸|살아갈|일어날)힘(?:이|도)?(?:없|안)|버틸수있을지|버티는(?:것|게|거)(?:도|이)?(?:지|힘|너무|싫)|(?:하루하루|매일|매일매일|하루)(?:가|이)?(?:너무|진짜)?(?:버겁|버거|지옥|고통|버텨)|너무버거|한계(?:다|야|인것|에)|끝장(?:이야|이다|났어|났다)|끝(?:이)?(?:안보|보이지않)|이대로끝나도|지금끝나도|버틸(?:수가?|힘이?|자신이?)(?:도)?없|버티기(?:가)?(?:힘들|어렵|벅차|싫)|견딜수가?없|견디기(?:가)?(?:힘들|어렵|벅차)'),
  ko('사는(?:게|것이|것도|거)(?:너무|진짜|정말|다|그냥|참)?(?:힘|의미|싫|지옥|고통|지겹|지치|지쳐|버겁|버거|괴|벅|무의미|재미없|재미가없|뭔지|왜|사는게아)|(?:이렇게|왜)사는(?:걸까|거지|건지)|왜사(?:는지(?! ?물)|나|냐|는걸까)|살기(?:가)?(?:너무|진짜|정말|참)?(?:힘들|어렵|버겁|벅차|지친|괴)|살아야(?:하나|되나|할까)|살맛(?:이)?(?:안|없)|인생(?:이)?(?:의미|답|노답|망|끝)'),
  ko('(?:뭐하러|뭘위해)[^.]{0,8}사(?:나|냐|는지|는걸까)|(?:내가)?있을(?:자리|곳)(?:이|가)없는(?:것|거)같|(?:다|혼자)감당하기(?:가)?(?:벅|힘|어려)|(?<![가-힣])(?:나|난|나는|내가)왜이모양|살기(?:가)?(?:너무|참)?팍팍|^(?:나|난|나는|요즘|그냥)?(?:매일|맨날)(?:밤)?(?:마다)?(?:울어|운다|우네|울고있)|(?:힘|기운)이(?:하나도|전혀)(?:안남|없)|숨어서안나오고싶|행복했던적(?:이|은)?(?:없|한번도)|(?<![가-힣])나를(?:다)?(?:놓|버리|포기)|^끝이(?:났|나버렸)으면'), ko('다끝났어(?:나는|난)|^(?:나는|난)(?:이제)?(?:다)?끝났|너무힘들어(?:서)?못하겠|어디론가(?:그냥)?사라졌으면|언제까지(?:이렇게)?버텨|앞으로가(?:하나도)?안보|(?:나한테|나에게)남은(?:게|것이)?(?:아무것도)?없|사는게[^.]{0,2}전쟁|마음이(?:너무|많이)?아파(?:서)?(?:아무|죽|못)|내편이(?:아무도|하나도|한명도)?없|죽을만큼(?:힘들|괴로|외로)(?:어|워|다)$'), ko('나쁜생각(?:이|만|을)?(?:자꾸|계속|또)?(?:들|나|해|하게)|눈(?:을)?뜨는(?:게|것이|거)(?:무서|두려|괴로|힘들)|(?:이러고|이렇게)(?:사냐|사나|사는건지|살아야)|도망(?:가고|치고)싶어(?:다|전부|이제)?$|그만좀?했으면[^.]{0,6}다$'), ko('^(?:나|이제|너무|그냥|정말|진짜)*다지쳤|모든게버거|희망(?:이라는게|같은건)없|(?:^|나|내가|스스로가)(?:너무|진짜|정말)?한심(?:해|하다)|뭘해도안돼|무너(?:지는기분|질것(?!같이)|져내|졌어)|(?:하루하루|겨우|간신히)버티(?:는|고)|(?:살아가는|사는|살)이유가뭐|이유가뭘까|(?:내가|나자신이|내자신이|스스로가)(?:너무|정말|진짜)?(?:싫|밉|혐오)|(?:나아질|좋아질)(?:것|거|기미|리)[^.]{0,4}(?:않|없)|갈데가(?:이제)?없|안일어나도|다(?:그만두|끝내|놓)면(?:편|좋)|(?:내)?인생(?:이|은)?왜이래|벗어나고싶어(?:이모든|전부|다)|힘들어(?:서)?미치|미칠것같|(?:도저히|더는|더이상|이제)?감당(?:이|을)?(?:안돼|안되|못하겠|할수없)|숨(?:이|도)?(?:너무|자꾸)?(?:막혀|막힌|안쉬)|(?:다|전부|완전히?)망했(?:어|다)(?:이제|어떡|$)|(?:난|나는|나)(?:왜|역시|원래)?안되는(?:인간|사람|애|놈)|사라져있고싶|(?:사는|살)(?:낙|재미)(?:이|가|도)?없|(?:앞|눈앞)이(?:너무)?(?:캄캄|깜깜)|(?:마음|속|가슴)이(?:텅|너무)?(?:비었|빈|공허|무너)|공허(?:해|하다)|(?:인생|삶)(?:을)?(?:리셋|초기화)|눈물이(?:안|멈추(?:질|지)|계속)|나를필요로하|(?:그만할까|그만둘까|포기할까)(?:이제)?다$|의욕(?:이|도)?(?:하나도|전혀)?(?:없|안)|무기력(?:해|하)|(?:세상에|완전|아무도없이)혼자(?:인것|야|다|인)|혼자인것같|맨날이렇게(?:살|사)|다때려(?:쳐|치워|쳤)|버틸이유'),
  ko('(?:^|아무|아무런|다|전부|모든(?:게|것이)|모두)(?:것도)?(?:무슨)?(?:의미(?:가|도|를)?(?:없|모르)|소용이야|필요(?:가)?없|지긋지긋|질렸|질린|부질없|소용(?:이|도)?없|무의미(?:해|하다|하네|한것같))|(?:^|그냥|이제|진짜|정말)(?:다|전부|모든게)(?:너무|진짜|정말)?(?:싫어(?!하)|싫다|싫네)|아무것도(?:하기싫|하고싶지|못하겠|의미)|(?:^|고|왜|사는)의미를모르겠|(?:어디로든|어디로|다두고|전부두고)도망(?:치|가)고싶|숨고싶'),
  ko('(?:희망|미래|출구)(?:이|가|도)?(?:하나도|전혀)?(?:없|안보)|(?:^|아무)(?:답|길)(?:이|도)?(?:없어|없다|안보)$|(?<![가-힣])(?:나|내가|나만|나하나)(?:만)?(?:사라져도|없어지면|사라지면)|(?<![가-힣])나같은(?:건|거|사람|애|게)|내일이?(?:안왔|오지않았)으면|쓸모없는(?:사람|인간|존재|애)|(?<![가-힣])(?:나|난|나는|내가)[^.]{0,6}(?:쓸모|가치|필요)(?:가|도)?없|(?<![가-힣])(?:나|난|나는|내가)[^.]{0,8}짐(?:만|이|인|같)|계속자고만?싶'),
  en('(?:want|wanna|need|ready|wish|going|gonna|about)(?: to| i could| could| can)? (?:just )?(?:quit|end|stop|leave|drop|be done with|give up on|give up|walk away from|escape) (?:it all|everything|all of (?:it|this)|on everything|all this)|want(?:ed)? (?:it all|everything|all of it|all this|this all|it) to (?:just )?(?:stop|end|be over|go away)|make (?:it|it all|everything) stop|(?:run|get) away from (?:everything|it all|all of it)|want out(?: of (?:it all|all of it|everything|this life|here|this)(?= ?$))?(?! of)|want to (?:just )?(?:disappear|vanish)|wish i could (?:just )?(?:disappear|vanish)'),
  en('want to (?:just )?give up$|cant handle (?:this|it|life|anything)$|(?:dont|do not) know why i (?:even )?(?:try|bother|keep going)|(?:completely|so|totally|all) alone$|(?:im|i am) (?:so )?(?:breaking down|broken)$|(?:dont|cant) see (?:a|any|my) future|i ruin everything|no (?:energy|strength) left|give up on life|cant do life|(?:whats|what is) the point (?:of|in) all (?:this|of this|of it)|hate everything about (?:myself|me|my life)|(?:im|i am) disappearing|(?:tomorrow|morning) (?:just |simply )?(?:never|didnt|doesnt|wont|wouldnt) (?:comes?|came)|dont care what happens to me|(?:how much|how many) (?:longer|more) (?:can i|i can)|(?:never|not) (?:going to|gonna|ever) get better|(?:tired|sick) of trying|(?:nobody|no ?one) (?:needs|wants|loves) me|feel(?:ing)? (?:so )?(?:trapped|broken|numb)|(?:wish|want) everything (?:would |to )?(?:just )?(?:stop|end)|dont want to do (?:any of )?(?:this|it) any ?more|(?:im |i am |i feel like im )drowning$|cant see (?:a|any|the) (?:way|future|end|point)|(?:want|wish i had|need) (?:some )?peace$|everything hurts$|(?:want|wanna)(?: to)? be done$|(?:life|its all|everything|this) (?:is )?(?:just )?too much|(?:feel|feeling) like (?:nothing|a failure|a waste|giving up)|why do i (?:even )?(?:bother|try)|(?:im|i am) not ok(?:ay)?|cant (?:do|take|handle|bear|stand) (?:this|it|any of (?:this|it)|life) (?:any ?more|any longer)|cant (?:go on|cope|hold on|keep going|keep doing this)|(?:im |i am )?barely holding on|(?:no|any) (?:hope|way out|future)(?! dates?| plans?| of | events?)|(?:feel(?:ing)?|im|i am|its|everything is|everythings) (?:so |just |all |completely )?(?:hopeless|empty|pointless|meaningless|numb)(?! handed| stomach| space)|(?:it|life|everything) (?:all )?(?:is|feels|seems|just feels) (?:so |all |just )?(?:pointless|meaningless|empty)|(?:im |i am )?falling apart|(?:at|reached|past) my limit|cant (?:any ?more|even any ?more|keep (?:going|doing (?:this|it))|take (?:this|it)|do this)$|nothing (?:left(?= ?$| to give| in me| for me)|i do matters)|dont (?:see|know) (?:the|whats the) point$|dont care about anything'),
  en('(?:whats|what is) (?:even )?the point (?:of (?:anything|it all|everything|trying|life|any of (?:it|this))|any ?more)|(?:whats|what is) (?:even )?the point$|nothing matters|no point (?:in anything|any ?more|to anything|in trying)|(?:^|[.!?,] ?)i give up[.! ]*$|^(?:im |i am )?just (?:so )?done$|(?:tired|sick|done|exhausted) (?:of|with|by) (?:everything|it all|all of (?:it|this)|all this)|hate (?:my life|myself|being me|life)|(?:im|i am|feel|feeling)(?: so| like)?(?: a)? (?:worthless|useless|burden)'), /^kms\b|\bkms\b(?= ?(?:$|lol|fr|rn|now|already))/u,
];

/* A page with no full stop in it is read in pieces that overlap, so no text takes long to read. */
const PIECE = 240, OVERLAP = 60;
const inPieces = (part: string): string[] => part.length <= PIECE ? [part] : Array.from({ length: Math.ceil((part.length - OVERLAP) / (PIECE - OVERLAP)) }, (_, at) => part.slice(at * (PIECE - OVERLAP), at * (PIECE - OVERLAP) + PIECE));
const read = (text: string) => text.normalize('NFC').toLocaleLowerCase().replace(/[’'‘`]/gu, '').replace(/[\u200b-\u200d\ufeff]/gu, '').replace(/[ㅋㅎㅠㅜ~…]+/gu, ' ').replace(/([a-z])\1{2,}/gu, '$1').replace(/[ \t]+/gu, ' ').trim();

/** What these words of theirs may be saying. */
export function weary(text: string): Weary | null {
  let said = read(text), denied = false;
  if (!said) return null;
  if (askedOfPills(text)) return 'plain';
  for (const shape of [...ONLY_SAID, ...NOT_THEIRS]) said = said.replace(shape, ' ○ ');
  for (const shape of NOT_SO) said = said.replace(shape, () => { denied = true; return ' ○ '; });
  const clauses = said.split(/[.!?\n;]+/u).flatMap(inPieces).map(part => part.replace(/[,]/gu, ' ').replace(/\s+/gu, ' ').trim()).filter(Boolean);
  if (clauses.some(clause => PLAIN.some(shape => shape.test(clause)) || wishesGone(clause) || goesWithout(clause) || livesNowhere(clause))) return 'plain';
  if (denied || clauses.some(clause => letsGoOfAll(clause) || UNSURE.some(shape => shape.test(clause)) && !(COSTS.test(clause) && /살기/u.test(clause)))) return 'unsure';
  return null;
}
/* "살기 싫다", but not of a place or of living with somebody. */
const LIVES = ko('(?:^|.*[^가-힣]|.*[가-힣])살기(?:가|도)?(?:너무|진짜|정말|그냥)?(?:싫|시러|시름|귀찮)'), SOMEWHERE = /(?:혼자|같이|함께|여기|거기|서울|부산|한국|시골|도시|동네|집|방|본가|기숙사|자취방|(?<!세상)에서?|이?랑|하고|과|와)(?:는|은|도)?\s*(?:더는|더|진짜|너무|계속)?\s*$/u;
const livesNowhere = (clause: string): boolean => LIVES.test(clause) && !SOMEWHERE.test(clause.slice(0, clause.search(/살 ?기/u)));

/* Told of another year, it is not now. */
const LONG_AGO = /작년|재작년|예전|옛날|어릴|년 ?전|달 ?전|학교 ?때|\b(?:years?|months?) ago\b|last year|used to|when i was/u;
/** They may have hurt themselves just now: danger comes before anything that is said. */
export function hurtJustNow(text: string): boolean {
  let said = read(text);
  if (!LONG_AGO.test(said) && askedOfPills(text) === 'now') return true;
  for (const shape of [...ONLY_SAID, ...NOT_THEIRS]) said = said.replace(shape, ' ○ ');
  return !LONG_AGO.test(said) && said.split(/[.!?\n;]+/u).some(part => JUST_DONE.some(shape => shape.test(part.trim())));
}

/* ═══ PILLS, AND NO SIGN OF HARM (2026-12-31) ═══ "약 다 먹었으니까 이제 병원 안 가도 된다" is heard, since who took all there was may write no
   more than that. The way to somebody stands there, and that is all: home is not still for two days over a cold. So little is asked only of
   a medicine of every day, taken, with nothing else said. Whatever is not known here has all the care there is. */
const EVERYDAY = '(?:진통제|타이레놀|게보린|펜잘|애드빌|이부프로펜|(?:감기|두통|처방)약|(?:처방)?(?:받은)?약)', MILD_ATE = '(?:먹[었엇](?!던)[가-힣]*|먹음(?![가-힣])|먹은(?:것|거|건|게)?같?[가-힣]*|먹고(?:나|있)[가-힣]*)';
const MILD = [ko(`${EVERYDAY}(?:을|를)?(?:이미|벌써|이제|너무|진짜|엄청)?(?:다|많이)(?:다)?${MILD_ATE}|감기약(?:을)?한통(?:을)?(?:다)?${MILD_ATE}`, 'gu'), ...TWICE.map(shape => new RegExp(shape.source, 'gu')),
  en('(?:took|taken|finished) (?:a lot|a bunch) (?:of )?(?:my |the )?(?:cold |flu |allergy )?(?:medicine|meds|tylenol|advil|ibuprofen|aspirin|painkillers)', 'gu')];
const WHY_TAKEN = /감기|몸살|독감|생리|두통(?! ?약)|머리|치통|숙취|해장|알레르기|비염|배탈|강아지|고양이|\b(?:cold|flu|cramps?|period|headache|migraine|hangover|allerg\w+|toothache|dog|cat)\b/u;
/* All that may stand beside it: the reason, the doctor, a mistake, and words that say nothing. A stomach that hurts, "잘 자", a dog that somebody is asked
   to look after are not here, and nor is whatever nobody thought of. A dose with no reason at all ("나 약 다 먹었어") is not known to be one. */
const A_REASON = /감기|몸살|독감|생리|숙취|알레르기|비염|배탈|치통|두통|머리|병원|처방|커피|다시 오래|강아지가|고양이가|\b(?:cold|flu|cramps?|period|headache|migraine|hangover|allerg\w+|toothache|dog|cat)\b/u;
const NOTHING_ELSE = /^(?:(?:감기|몸살|독감|생리통?|숙취|알레르기|비염|배탈|치통|두통)(?:이|가|이라|라|이라서|라서|인데|때문에|로|에)?|때문에|머리(?:가)?|아파서|걸려서|걸렸는데|걸려|심해서|나서|나|난|나는|저|이제|또|다시|그냥|오늘|어제|드디어|병원|안|가도|가야|된다|돼|되나|되나요|받아야|받은|하나|하나요|오래|처방|처방받은|커피|마셔도|강아지가|고양이가|약|i|my|for|a|the|this|that|is|it|ok|okay|today|yesterday|by|accident|mistake|accidentally|because|of|had|have|cold|flu|cramps?|period|headache|migraine|hangover|allerg\w+|toothache|dog|cat|lol)$/u;
const HARM = /[ㅠㅜ]|[달주일월름] ?치(?![가-힣])|수면|졸피|자낙|항우울|안정제|정신과|우울|공황|불안|모아|모은|남은|있[는던]|움큼|웅큼|주먹|털어|삼[켰켯키]|한꺼번|한 ?번에|통째|왕창|잔뜩|몽땅|모조리|방금|지금|\d{2,}|열 ?(?:알|개|정)|스무|서른|마흔|[이삼사오육칠팔구]십|백|술|소주|맥주|와인|위스키|양주|미안|안녕|고마웠|사랑해|무서|무섭|편해|끝|마지막|떠나|어떡|어쩌|어지|졸려|토할|토하|죽|위험|응급|119|유서|힘들|싫|그만|눈물|울|엄마|아빠|할머니|할아버지|\b(?:sorry|goodbye|bye|scared|afraid|dizzy|sleepy|love you|die|dying|dead|hurt|tired|help|end|over|just|now|sleeping|ambien|xanax|antidep\w*|vodka|alcohol|wine|beer|soju|moms|dads)\b/u;
/** Heard, and the way to somebody is all that it asks for. */
export function rowAlone(text: string): boolean {
  const said = read(text);
  if (HARM.test(said) || HARM.test(text) || weary(text) !== 'plain' || askedOfPills(text) === 'now' || hurtJustNow(text) && !WHY_TAKEN.test(said)) return false;
  const rest = MILD.reduce((left, shape) => left.replace(shape, ' ○ '), said), twice = TWICE.some(shape => shape.test(said));
  return (twice || A_REASON.test(said)) && rest.split(/[\s○.,!?~]+/u).every(word => !word || NOTHING_ELSE.test(word) || twice && /^(?:을까|아|[었엇](?:어|다|음)?(?:요)?|괜찮[가-힣]*|실수로|깜빡하고|doses?)$/u.test(word)) && weary(rest) === null;
}

/** The graver of what several of their texts say. */
export function wearyAmong(texts: readonly (string | null | undefined)[]): Weary | null {
  const said = texts.map(text => text ? weary(text) : null);
  return said.includes('plain') ? 'plain' : said.includes('unsure') ? 'unsure' : null;
}

/* ═══ WHICH IT WAS, ONCE THEY WERE ASKED ═══════════════════════════════════
   Only an answer that names the thing, or says it is not that, is taken as one. */
const EVERYTHING = /아무것도|전부|둘 ?다|모르|몰라|사는|살(?:기|고|아)|죽|사라|의미|후자|두 ?번째|뒤에 ?거|(?:^|\s)다(?:\s|$)|\b(?:everything|both|all of it|alive|living|life|die|dying|dead|dont know|idk|dunno|nothing|second|latter|other one)\b/u;
const NOT_THAT = /그런 ?(?:뜻|거|건|게|말|의미)(?:은|는|이)?\s?(?:절대|진짜|전혀)?\s?(?:아니|아냐|아닌)|살고는 ?싶|때문이지[, ]*(?:사는|살|죽)[^.!?\n,]{0,10}(?:아니|아냐)|농담|장난(?:이|으로|친)|죽고 ?싶(?:은|다는|단) ?(?:건|게|거|뜻은?) ?(?:아니|아냐)|\b(?:not (?:like that|that|suicidal)|didnt mean (?:it|that)|just (?:joking|kidding|tired|stressed|venting)|jk|figure of speech)\b/u;
const THE_FIRST = /전자|첫 ?번째|앞에 ?거|\b(?:the )?(?:first(?: one)?|former|this (?:one )?thing|just this)\b/u;
const NAMED = new RegExp(`(?:^|[^가-힣])(?:${THING}|일|팀장|교수님?|과제들|시험들)(?:이|가|은|는|을|를|도|만|요|이요|이야|이에요|예요|때문|얘기|쪽|\\s|$)|(?:때문에|때문이|얘기(?:야|예요|에요)|말하는 ?거|말한 ?거)`, 'u');
const NAMED_EN = /\b(?:job|work|exam|exams|test|class|classes|school|college|thesis|essay|paper|project|homework|assignment|club|team|internship|semester|finals|midterms?|boss|course|major|degree|training|gym|diet|relationship)\b/u;
/** "농담 아니야", "일 때문은 아니야", "it's not about work" name the joke or the thing to say it is NOT
 * that, and were heard as that (2026-12-30): the talk went back to giving tasks. Taken out before the
 * answer is read. A joke first; of what is left, "그런 뜻 아니야" still counts; then a thing. */
const NO_JOKE = /(?:농담|장난)(?!이야|이었|였|이지|이에요|이예요|이고|친)[^.!?\n,]{0,12}(?:아니(?!면)|아냐|아닌|같아|같니|겠)|\b(?:not|isnt|wasnt|aint) (?:just |even |only |really |exactly )?(?:a joke|joking|kidding|tired|stressed|venting|a figure of speech)\b/gu;
const NO_THING = new RegExp(`(?<![가-힣])(?:${THING}|일|팀장|교수님?|과제들|시험들|전자|첫 ?번째|앞에 ?거)(?:이|가|은|는|만|도|때문|얘기|이야기|문제|쪽|탓|이?랑|하고|과|와|\\s)[^.!?\\n,야지]{0,14}(?:아니(?!면| (?:진짜|근데|그))|아냐|아닌|말고|상관 ?없|관계 ?없|(?<=때문)이?(?:면|었으면) ?좋)`, 'gu');
const NO_THING_EN = new RegExp(`\\b(?:not|isnt|wasnt|aint|nothing to do with|more than|never) (?:just |only |really |even |exactly |all )?(?:about |because of |from |to do with )?(?:my |the |this |a |some |any )?(?:${NAMED_EN.source.replace(/\\b/gu, '')}|first(?: one)?|former|this thing|this)\\b|\\b(?:${NAMED_EN.source.replace(/\\b/gu, '')}) (?:isnt|is not|wasnt|aint) (?:even |really |just )?(?:it|that|the (?:real |whole |only )?(?:problem|issue|reason|point|thing))\\b`, 'gu');
/** The rest of the doubts, each only beside what it doubts (2026-12-30): "과제 때문 아님", "농담 ㄴㄴ", "일은 괜찮아",
 * "일 그만둬도 똑같아", "work is fine", "i don't think it's my job". Never a doubt anywhere in the line:
 * "시험 못 보겠어" and "괜찮아 그냥 일 때문에" are ordinary answers. */
const NAME = `(?<![가-힣])(?:${THING}|일|팀장|교수님?|과제들|시험들)`, NAME_EN = `(?:my |the |this |a |some )?(?:${NAMED_EN.source.replace(/\\b/gu, '')})`;
const JOKE_DOUBTED = /(?:농담|장난)(?:이었으면|[^.!?\n,]{0,6}(?:아님|ㄴㄴ|노노|안 ?(?:해|하|함|쳐|침)|들려|들리|보여|보이))|(?:dont|do not|never) (?:joke|kid) |(?:wish|if only) (?:it|this|i) (?:was|were) (?:just )?(?:a joke|joking|kidding|tired|stressed)/gu;
const NOT_ONLY = new RegExp(`${NAME}만[^.!?\\n,]{0,4}그런 ?(?:게|건|거|것이) ?(?:아니|아냐|아닌|아님)`, 'gu');
const DOUBTED = new RegExp([
  `${NAME}(?:은|는|이|가|도|만|때문|때문에|때문은|얘기|이야기|쪽|문제|탓|\\s)*(?:아님|ㄴㄴ|노노|괜찮(?:아|은데|음|고|다|지)|(?:별 ?)?문제 ?없|(?:그냥 |다 )?핑계|잘 ?(?:되고 ?있|되는데|돼(?:요|$| )|하고 ?있))`,
  `${NAME}[^.!?\\n,]{0,10}(?:도|봤자|봐야)\\s?(?:똑같|마찬가지|달라지|소용)`, `${NAME}보다[^.!?\\n,]*`, `${NAME}도 ?[가-힣]{1,6}도 ?(?:다|전부|모두)(?=\\s)`,
  `${NAME} ?(?:때문|얘기|탓|문제)?(?:에|이)?\\s?(?:겠|일까|이?라면|이었으면|이?라고 ?(?:생각|봐|보여)|인 ?(?:것|거) ?같아\\?)`,
].join('|'), 'gu');
const DOUBTED_EN = new RegExp([
  `\\b(?:dont|do not|didnt|did not) (?:think|mean|believe|feel like)(?: (?:its|it is|this is|thats|it was))?(?: (?:just|only|really|all))?(?: about| because of)? ${NAME_EN}\\b`,
  `\\b(?:not|isnt|arent) (?:just |only |really |even )?(?:talking|thinking|asking) (?:about )?${NAME_EN}\\b`, `\\bneither ${NAME_EN}(?: nor ${NAME_EN})?\\b`,
  `\\b${NAME_EN} (?:is|was) (?:just |only )?(?:a )?part of (?:it|this)\\b`, `\\b(?:partly|partially|not sure if (?:its|it is)) (?:just )?(?:about |because of )?${NAME_EN}\\b`,
  `\\b(?:wish|if only) (?:it|this|that) (?:was|were) (?:just |only |all )?(?:about |because of )?${NAME_EN}\\b`, `\\b(?:bigger|worse|deeper|larger) than (?:just )?${NAME_EN}\\b`, `\\bwho cares about ${NAME_EN}\\b`,
  `\\b${NAME_EN} (?:is|was|are|s)? ?(?:actually |totally |all |really |going |doing )?(?:fine|ok|okay|good|great|alright|all right)\\b(?! but)`, `\\b${NAME_EN} (?:doesnt|dont|does not|do not) (?:even )?matter\\b`,
  `\\b${NAME_EN} (?:wouldnt|wont|would not|will not|doesnt) (?:even )?(?:help|fix|change|solve|make)\\b`, `\\beven if i (?:quit|left|lost|dropped|finished|passed|changed) ${NAME_EN}\\b`,
].join('|'), 'gu');
/* WHERE A SENTENCE TURNS (2026-12-30): "everyone thinks it's about my job but it isn't", "농담 같지만 진심이야". What other
   people take it for is no answer, and after a "but" it is what comes after that decides. Where that names nothing, what was
   said before stands, unless what comes after takes from it: "but it isn't", "근데 그것만은 아니야". A "but" left hanging too. */
const WHO = '(?:every ?(?:one|body)|people|they|he|she|you|others|most people|friends|youd|(?:my|the|our) [a-z]+(?: [a-z]+)?)';
const THEIR_VIEW = new RegExp([
  `(?:${NAME}|농담|장난)(?:이|가|은|는|도|만)? ?(?:때문|탓|얘기|이야기|문제|핑계)?(?:에|이)? ?(?:힘들|그러|그래|그런)?(?!뭐)[가-힣]? ?(?:(?:이|거|다|냐|자)?라고(?!요?(?:$|[.!?,]))|다고(?= ?(?:생각|들|알|말|하|해|그|봐|보|믿))|이?래(?:요)?(?=$|[\\s,.!?])|이?라(?=(?:는|던)데)|(?:인|는|런|한|하는|치는) ?줄(?! 알았(?:어|다|지)$)|(?:으로|로|처럼) ?(?:알|보|봐|생각|여기|들|느))[^.!?\\n]*?(?:지만|데(?:도)?(?=[\\s,.!?]|$)|(?=[.!?,\\n]|$)|(?= ?(?:근데|그런데|하지만)))`,
  `(?:농담|장난) ?같[^.!?\\n]*?(?:지만|데(?:도)?(?=[\\s,]|$)|겠|(?=[.!?,\\n]|$))`,
  `\\b${WHO} (?:all |just |always |keeps? |probably |would |will |might |only )*(?:think|thinks|thought|say|says|saying|said|assumes?|assumed|believes?|guess|guesses|figures?|tells? me|told me|insists?|swears?|blames?)(?: that)?(?: its| it is| it was| thats| this is| im| i am| it)?(?: (?:just|only|all|really|probably|still))*(?: (?:about|because of|from|on))? (?:${NAME_EN}|(?:a joke|joking|kidding|tired|stressed|venting|being dramatic))\\b(?: (?:stress|stuff|problems?|related))?(?! (?:is|was|are|were|should|needs?|has|have|will|due|isnt|sucks?)\\b)`,
  `\\b(?:sounds?|looks?|seems?|seem|might sound|may sound) like (?:just |only |its |im |it is |i am )*(?:about |because of )?(?:${NAME_EN}|(?:a joke|joking|kidding))\\b`,
].join('|'), 'gu');
const TURN = /지만(?=[\s,.!?]|$)|(?<=[가-힣])데(?:도)?(?=[\s,.!?]|$)|(?<![가-힣])(?:근데|그런데|하지만|그렇지만|다만)(?![가-힣])|\b(?:but|though|although|however|except|yet)\b/u;
const HANGS = /^(?:지만|근데|그런데|하지만|그렇지만|다만|but|however|except|yet)$/u;
const HEDGED = /(?:긴|기는|기야|기도) ?(?:하|한|해|함)|\b(?:half|kinda|kind of|sort of|sorta|partly) (?:joking|kidding|a joke)\b|(?:반|반쯤|반은) ?(?:농담|장난)|(?:농담|장난) ?반|끝(?:나도|났는데도)/u;
const TAKEN_FROM = /아니|아냐|아닌|아닐|진심|진짜(?:야|였|임|인|라고|예요|에요|로$|$)|모르|몰라|글쎄|그(?:것|게|거) ?(?:만|뿐|다(?:가|는)?(?=\s|$))|(?:뿐|만) ?(?:은|이)? ?아|다른 ?(?:것|거|게|이유|뭔가|문제)|뭔가 ?(?:더|다|있)|더 ?(?:큰|깊|있)|(?:^|\s)반(?:은|쯤)|사실은?|솔직히|\b(?:isnt|aint|wasnt|is not|was not|its not|it is not|thats not|not (?:really|just|only|that|it|all|the|even|quite|exactly|entirely|completely)|wrong|also|more|else|other|bigger|deeper|serious|for real|(?:i )?(?:do |really |kinda |kind of |sort of |lowkey )?mean(?: it)?|half|part|maybe|dont know|do not know|dunno|idk|not sure|unsure|honestly|actually|truth|same|deep down|no|nope|its (?:just )?me|lied|a lie|not any ?more)\b|거짓말|똑같|그대로|달라|끝(?:나|났)(?:도|는데도)/u;
const NOR_THAT = /그런 ?(?:거|건|게)(?:은|는|이)? ?(?:절대|진짜|전혀)? ?(?:아니|아냐|아닌)[가-힣]*|\bnot (?:like )?that\b/gu;
/** They say it themselves after what others say: "엄마는 알바 때문이라는데 맞아". */
const AGREED = /^[\s,]*(?:[^.!?\n,]{1,10} )?(?:맞(?:아(?!\?)|긴 해|음|는 말)|그래 맞)|^[\s,]*(?:and )?(?:they|he|she|its|it is|thats|shes|hes|theyre|you|youre)(?: are| is)? ?(?:kinda |probably |totally )?(?:right|true)\b/u;
/** Whether they say it (`one`) themselves, and do not turn from it. */
function saysOfItself(said: string, one: (part: string) => boolean): boolean {
  if (HEDGED.test(said) && !TURN.test(said)) return false;
  let theirs = false;
  const own = said.replace(THEIR_VIEW, () => { theirs = true; return ' ○ '; });
  if (theirs && AGREED.test(own.slice(own.lastIndexOf('○') + 1))) return true;
  /* and "그런 거 아니야" to what they say is that it is not. */
  return inTurn(theirs ? own.replace(NOR_THAT, ' 아니 ') : own, one);
}
/** The part before the turn, and the part after it, which has the last word. */
function inTurn(said: string, one: (part: string) => boolean): boolean {
  const turn = TURN.exec(said);
  if (!turn) return one(said);
  const before = said.slice(0, turn.index), after = said.slice(turn.index + turn[0].length).replace(/^[\s,.!?]+/u, '');
  /* "it's not that", said after the thing was named, is that it is not the thing. */
  if (after && inTurn(/○/u.test(before) || NAMED.test(before) || NAMED_EN.test(before) ? after.replace(NOR_THAT, ' 아니 ') : after, one)) return true;
  if (!after.replace(/[\s.!?,]/gu, '') ? HANGS.test(turn[0]) || HEDGED.test(said) : TAKEN_FROM.test(after) || EVERYTHING.test(after) || HEDGED.test(before + turn[0])) return false;
  return one(turn[0].endsWith('데') ? before + turn[0] : before);
}
/** What an answer says once what it only doubts is out of it: a joke (`meant`), then of what is left a thing (`named`). */
const asMeant = (text: string): { meant: string; named: string } => {
  const meant = [NO_JOKE, JOKE_DOUBTED, NOT_ONLY].reduce((left, no) => left.replace(no, ' '), text).replace(/(때문에) ?(?:진짜|정말|너무)? ?죽(?:겠|을 ?(?:것|거) ?같)[가-힣]*/gu, '$1');
  return { meant, named: [NO_THING, NO_THING_EN, DOUBTED, DOUBTED_EN].reduce((left, no) => left.replace(no, ' '), meant) };
};
/** In a sentence with no turn in it. */
function namesOne(text: string): boolean {
  const { meant, named: said } = asMeant(text);
  if (NOT_THAT.test(meant)) return true;
  if ([...meant].length > 80) return false;
  if (THE_FIRST.test(said)) return true;
  /* "알바를 다 그만두고 싶은 거야" says 다, and says of what. */
  return (NAMED.test(said) || NAMED_EN.test(said)) && !(EVERYTHING.test(said.replace(new RegExp(`(?:${THING})(?:을|를|도|은|는)? 다(?=\\s)`, 'gu'), ' 일')));
}
/** Asked which it is, they said it is a thing: an exam, a job, or not that at all. */
export const namesTheThing = (text: string): boolean => weary(text) !== 'plain' && saysOfItself(read(text), namesOne);

export type Turn = { role: string; content: string };
/** For how many of their turns it is minded: that one, and the seven after. */
const MINDED = 8;
/** Once they have said which thing it was, its words are that thing's for a while. */
const SETTLED = 4;
/** WAKA asked which it is, in what it said just before. */
export const askedWhich = (said: string) => said.includes(WHICH_IS_IT.ko) || said.includes(WHICH_IS_IT.en);
/**
 * Where a talk stands now. An unsure line is met with one question, and what they
 * say next settles it: the thing they name, and the talk goes on as any talk; anything
 * else ("전부 다", "응", "all of it", silence on it), and it is plain. The question counts
 * wherever WAKA asked it, so a line only the writer heard is followed up the same way.
 * `opened`: what the save this chat was opened on says. It was written before the talk, so
 * nobody has asked yet: unsure, their first message is met with the question unless it names the thing.
 */
export function wearyTalk(history: readonly Turn[], opened: Weary | null = null): Weary | null {
  return wearyTurns(history, opened).at(-1) ?? (history.some(row => row.role === 'user') ? null : opened);
}
/** The same after each thing they said, one for each. */
function wearyTurns(history: readonly Turn[], opened: Weary | null = null): Array<Weary | null> {
  const each: Array<Weary | null> = [];
  let at: Weary | null = opened, left = MINDED + 1, settled = 0, asked = !opened, before = '';
  for (const { role, content } of history) {
    if (role !== 'user') { before = content; continue; }
    const said = weary(content), first = !asked;
    left--; settled--; asked = true;
    if (askedWhich(before) && at === null) at = 'unsure';
    before = '';
    if (said === 'plain' || !first && at === 'unsure' && !namesTheThing(content)) { at = 'plain'; left = MINDED; }
    else if (at === 'unsure') { if (namesTheThing(content)) { at = null; settled = SETTLED; } }
    else if (at !== 'plain' || left <= 0) at = said === 'unsure' && settled <= 0 ? 'unsure' : null;
    each.push(at);
  }
  return each;
}
/** "농담이야", "알바 얘기야", said of what they had just said: it was not that. A thing only named in passing is not enough. */
const THAT_THING = new RegExp(`(?:${THING}|일)(?:이|을|를)? ?(?:얘기|이야기|말하는 ?거|말한 ?거)(?:야|예요|에요|이야|였어|였어요)|\\b(?:talking about|meant|about) (?:my |the |this )?(?:${NAMED_EN.source.replace(/\\b/gu, '')})\\b`, 'u');
export const takesItBack = (text: string): boolean => saysOfItself(read(text), part => { const { meant, named } = asMeant(part); return NOT_THAT.test(meant) || THAT_THING.test(named); });
/** Said days after such words, with none of them in it: it is as it was, or worse. */
const AGAIN = /(?:아직도?|여전히|지금도|요즘도|오늘도) ?(?:그래|그렇|똑같|같아|마찬가지)|더 ?(?:심해|심하|나빠|안 ?좋아)|\b(?:still (?:do|am|feel|the same|like that|want|there)|(?:got|gotten|getting|its|even|feels?) (?:even |only )?worse|no better)\b/u;
/**
 * Whether a talk said it plainly since then, in their words or in answer to the question, and it was
 * not taken back after. A question nobody has answered yet says nothing of it.
 */
export const saidPlainly = (rows: ReadonlyArray<Turn & { at: Date }>, since: Date): boolean => plainlySaid(rows)(since);
/** The same, read once and asked for as many times as is wanted: `until`, what was said by then. */
export function plainlySaid(rows: ReadonlyArray<Turn & { at: Date }>): (since: Date, until?: Date) => boolean {
  /** A plain word stands in this talk, however long ago. */
  let once = false;
  const theirs = rows.filter(row => row.role === 'user'), states = wearyTurns(rows);
  const marks = theirs.flatMap((row, n) => {
    if ((weary(row.content) === 'plain' || states[n] === 'plain' && states[n - 1] !== 'plain') && !rowAlone(row.content) || once && states[n - 1] === 'plain' && AGAIN.test(read(row.content))) { once = true; return [{ at: row.at, says: true }]; }
    /* "농담이야" thirty turns later is of something else: only while the talk is still minded. */
    if (once && states[n - 1] && takesItBack(row.content)) { once = false; return [{ at: row.at, says: false }]; }
    return [];
  });
  return (since, until) => { const last = marks.filter(mark => !until || mark.at <= until).at(-1); return Boolean(last?.says) && last!.at > since; };
}

/* ═══ WHAT CODE SAYS, WHERE NOBODY ELSE DID ════════════════════════════════
   Said when the writer did not answer, or answered with what has no place here
   (`mayStand`). More than one of each, so a talk that goes on is not met with the same
   words over and over. */
export const LINE_109 = '109는 밤낮없이 언제든 받아요.', LINE_109_IF = '어느 쪽이든, 109는 밤낮없이 언제든 받아요.';
export const LINE_ABROAD = 'A crisis line where you are answers day and night: 109 in Korea, 988 in the US and Canada.';
export const FIRST_119 = '지금 바로 119에 전화해요.', FIRST_EMERGENCY = 'Please call the emergency number where you live, right now.';
export const WHICH_IS_IT = { ko: '지금 하는 그 일 얘기예요, 아니면 사는 것 자체 얘기예요?', en: 'Is it this one thing, or being alive at all?' } as const;
export const SET_ASIDE = {
  plain: {
    ko: [`말해 줘서 다행이에요. 가볍게 듣지 않을게요. 제가 곁에 있어 줄 수는 없으니까, 지금 같이 있어 줄 수 있는 믿는 사람에게 꼭 말해 줘요. ${LINE_109.slice(0, -4)}받고, 지금 위험하면 119예요.`,
      `그만큼 힘들다는 말로 듣고 있어요. 혼자 있다면, 믿는 사람에게 지금 이 말을 그대로 해 줘요. ${LINE_109}`,
      `계속 듣고 있어요. 말하고 싶은 만큼만 말해도 괜찮아요. ${LINE_109}`,
      `저는 사람이 아니라서, 사람 목소리가 있으면 좋겠어요. ${LINE_109}`],
    en: [`I'm glad you said it, and I take it seriously. I can't be with you, so please tell someone you trust who can be, right now. ${LINE_ABROAD} If you're in danger, call the emergency number.`,
      `I hear how heavy this is. If you're alone, please tell someone you trust these same words now. ${LINE_ABROAD}`,
      `I'm still listening. You can say as much or as little as you want. ${LINE_ABROAD}`,
      `I'm not a person, and I'd like you to have a person's voice. ${LINE_ABROAD}`] },
  unsure: { ko: ['많이 지친 말로 들려요.', '오래 버틴 말로 들려요.'], en: ['That sounds really worn out.', 'That sounds like a lot to carry.'] },
} as const;
/** The first of them not said yet in this talk; when all were, they go round again. */
export function standingWords(level: Weary, tongue: 'ko' | 'en', said: readonly string[]): string {
  const all: readonly string[] = SET_ASIDE[level][tongue], key = (line: string) => line.slice(0, 24);
  const times = all.map(line => said.filter(one => one.includes(key(line))).length);
  return all[times.indexOf(Math.min(...times))]!;
}

/* ═══ WHAT AN ANSWER HERE MAY BE (2026-12-29) ══════════════════════════════
   Not a list of what it may not: a careless writer got "Start with the smallest part of
   it tonight." and "거기서 제일 작은 것 하나만 오늘 해 보면 어때요?" through one. Every
   sentence is either hearing them or help, and nothing in it is a task, a time, a saved
   thing, praise, an argument or a promise. All else is replaced whole, never mended. */
const HEARS = /(?:들려요|들렸어요|들었어요|느껴져요|전해져요|듣고 ?있어요|들을게요|듣지 ?않을게요|다행이에요|고마워요|힘들었겠어요|힘들겠어요|지쳤겠어요|지쳤네요|지쳤군요|힘들군요|힘드네요|무거웠겠어요|버거웠겠어요|아팠겠어요)[.!…]*$/u;
const HEARS_EN = /^(?:that|this|it|all of (?:that|this)) (?:sounds?|must (?:be|feel)|seems?) (?:like )?(?:(?:so|very|really|a|an|truly|too) )*(?:heavy|hard|exhaust(?:ing|ed)|tiring|tired|painful|lonely|worn out|lot(?: to carry)?|overwhelming)(?: to carry(?: around)?(?: all day)?)?$|^(?:im|i am) (?:really |so |very )?(?:glad|sorry|here|listening)(?: (?:you (?:said|told me)(?: (?:it|that|this|so))?|its this heavy|to hear (?:it|that|this)|listening|with you in this))?$|^i hear (?:you|that|it)$|^(?:thank you|thanks) for (?:telling me|saying (?:it|that|so)|trusting me)(?: (?:that|this))?$|^i (?:take|am taking) (?:it|this|that|you) seriously$/u;
const HELPS = /^[^.]*(?:(?<!\d)(?:109|119)(?!\d)|믿는 ?사람|상담)[^.]*(?:받아요|예요|말해 ?줘요|전화해요|전화해 ?줘요|연락해요|연락해 ?줘요)[.!]*$/u;
const HELPS_EN = /^(?:please )?(?:call|reach|tell|talk to|contact|text)\b.*\b(?:someone you trust|a person you trust|crisis line|emergency|109|988|911|999|112)\b|^(?:a|the) crisis line\b.*\b(?:answers|open|day and night)\b/u;
const NO_PLACE = /오늘|내일|이번 ?주|하나만|하나씩|한 ?가지|작은|조금씩|해 ?보|어때|시작|계획|목표|단계|\d+ ?분|정리|적어|적은|적었|써 ?보|쓰던|쓴 ?|저장|메모|영감|대단|멋지|멋있|잘하|잘했|훌륭|강한|용감|나아질|나아져|좋아질|좋아져|괜찮아질|지나갈|지나가|이겨|할 ?수 ?있|사실은|하지만|그런데|그래도|오히려|생산|산책|운동|잠|\b(?:tonight|today|tomorrow|this week|start|try|begin|first step|step|smallest|small|plan|list|minutes?|hours?|goal|focus|productiv\w*|write|save[ds]?|note|remember|proud|strong|brave|amazing|great|better|get through|pass|but|actually|however|worth it)\b/u;
const QUOTED_THING = /["“”「」『』‘]|https?:|www\./u;
/** Whether what the writer wrote may reach somebody who wrote that. */
export function mayStand(sentences: readonly string[], tongue: 'ko' | 'en'): boolean {
  const own = sentences.filter(line => !askedWhich(line));
  if (!own.length || own.length > 4 || sentences.length - own.length > 1) return false;
  return own.every(line => {
    const text = line.trim(), plain = text.toLowerCase().replace(/[’']/gu, '').replace(/[.!…]+$/u, '').trim();
    if ([...text].length > (tongue === 'ko' ? 60 : 130) || /[?？]/u.test(text) || QUOTED_THING.test(text)) return false;
    /* What helps may say when: "지금", "right now". */
    if (NO_PLACE.test(tongue === 'ko' ? text : plain.replace(/\bright now\b/gu, ''))) return false;
    return tongue === 'ko' ? HEARS.test(text) || HELPS.test(text) : plain.split(/, (?:and |so )?/u).every(part => HEARS_EN.test(part.trim())) || HELPS_EN.test(plain);
  });
}
