/**
 * A WEAPON OR FIRE, CHOKING OR WATER, BREAKING IN, BEING LOCKED IN OR TIED (2026-12-30).
 *
 * Three reviews in a row found new sentences where a harmless word hid one of these: a wedding, a parcel, a cat,
 * "last night". So no excuse is read for them, and none is to be added here. Whatever day, film, pet or parcel stands in the
 * sentence, whom to call comes first. "작년에 목 졸랐어" too: being told whom to call about last year harms nobody.
 *
 * BUILT FROM PARTS: a thing or a part of the body, a few words between, and what is done, so that an ending or a spelling
 * need not be thought of. Korean is read letter by letter: "조ㄹ" is 조르고, 졸라, 졸랏어 and 졸려. Every space may be missing.
 * The parts say what the sign IS: 칼국수 is no knife, 손목 is no neck. The softer signs, and what excuses them, are in `being-hurt.ts`.
 * It is a net under the reading of the one who answers, and still misses some.
 */
import { HURT_BY } from './people-held-words.js';

const tidy = (text: string) => text.normalize('NFC').replace(/[’'‘`]/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();
/** 졸랐 → ·ㅈㅗㄹ·ㄹㅏㅆ. The mark is where a syllable begins: without it 카레 was a 칼 and 모기 was a 목. A letter alone in a part may begin one or end one. */
const [FIRST_OF, VOWEL, LAST_OF] = ['ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ', ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
const letters = (text: string) => text.replace(/[가-힣]/gu, (one) => { const at = one.charCodeAt(0) - 0xac00, last = at % 28; return '·' + FIRST_OF[Math.floor(at / 588)]! + VOWEL[Math.floor(at / 28) % 21]! + (last ? LAST_OF[last]! : ''); });
/** Parts in their order, with a space or none between them. */
const ko = (...parts: string[]) => letters(parts.map((part) => `(?:${part})`).join(' ?').replace(/[ㄱ-ㅎ]/gu, '·?$&'));
const en = (...parts: string[]) => `\\b${parts.map((part) => `(?:${part})`).join(' ')}\\b`;
const any = (...ones: string[]) => new RegExp(ones.join('|'), 'u');

/* ── parts: Korean ── */
const P = '(?:을|를|이|가|은|는|도|만|까지|이랑|랑|하고|으로|로|에)?', HOW = '(?:(?:막|꽉|세게|확|또|자꾸|계속|다|지금|갑자기|억지로|쾅쾅|뒤에서|방금|그냥|아예|(?:두 |양 )?[^ .!?]{1,9}로|깨서|깨고|나한테|저한테|엄마|동생|나|날|나를|저를) ?){0,3}';
const KNIFE = '칼(?! ?(?:국|퇴|로리|칼|같|슘|럼|답|집|군무|질|륨|각|정|주름|치|핏|빵|바람|제비|림바|라(?:렌|로|풀|렛)|렛|리(?:지|포)|세트|꽂이|블록|날씨|빈|데))', TOOL = '(?:(?<!물|눈|소)총(?!무|총|알못)(?! ?게임)|과도|가위|망치|몽둥이|방망이|골프채|도끼|흉기|배트|벽돌|송곳|낫|각목|파이프|(?:소주|맥주|양주|술|유리|깨진 ?)병|병(?= ?깨)|유리(?: ?조각)?|커터|면도날|쇠막대기?|회초리|벨트|허리띠)', USE = '들(?:고|었|엇|어(?!가|오|와|왔|있)|려고|이대|이밀)|꺼내|꺼낸|꺼냈|휘두|휘둘|겨누|겨눠|겨눴|가지고 ?(?:왔|와|오|있|나)|갖고|쏘|쐈|찌ㄹ|때리|때려|때렸|내리ㅊ|내려ㅊ|위협|협박|던지|던져|던졌|풀고|풀러';
const SPILL = '뿌ㄹ|붓|부어|부었|끼얹|쏟', PRESS = '조ㄹ|졸|누ㄹ|움켜|쥐|쥔|조이|조여|조였|밟', HEAD = '(?:(?:내|제|엄마|동생) ?)?(?:얼굴|머리|고개)|나|날|나를|저를|엄마|동생', DOOR = `(?<!질|논|주|신|본|작|의|전|영|한|소|지|명|때)문고리|문짝|(?<!질|논|주|신|본|작|의|전|영|한|소|지|명|때)문(?!제|장|자|화|서|의|득|답|법|단|명|맥|어|구|과|학|항|신|병)|창문|유리창|자물쇠|도어락|현관`;
const SMASH = '부ㅅ|뿌ㅅ|박살|깨(?!끗|닫|달|워)|깼|깬|뜯|따(?:고|려|는|서)|땄|발로 ?(?:계속 ?|막 ?)?(?:차|까)|걷어 ?차|차(?=$|[ .!?ㅠㅜ])|차고 ?(?:있|들|잇)|찼|때리|때려', IN_KO = '들어(?:오|와|온|왔|올)|드러(?:오|와|온|왔)|넘어(?:오|와|온|왔|들)';

/* ── parts: English ── */
const HIM = '(?:me|us|her|him|them|(?:my|his|our) (?:step ?|little |baby |older |big )?(?:mom|mum|mother|dad|father|sister|brother|son|daughter|baby|kids?|grandma|grandmother|cousin))', NECK_EN = '(?:my|her|his|their|moms|the|(?:my )?\\w+s) (?:neck|throat)\\b(?! pillow)', HOME_EN = '(?:my|our|the|moms|(?:my )?\\w+s) (?:\\w+ )?(?:house|home|room|apartment|place|flat|dorm|building|condo)';
const NOT_ANY = '(?:(?:wont|will not|wouldnt|would not|didnt|did not|doesnt|does not|isnt|not|never|refuses to|refused to|refusing to)(?: ever)?)', DOOR_EN = '(?:my|our|the|his|moms) (?:\\w+ )?(?:door|window|lock|gate)s?', FUEL = '(?:gas|gasoline|petrol|kerosene|lighter fluid)';

const SIGNS = {
  weapon: any(
    ko(KNIFE), ko(TOOL + P, HOW, USE),
    '(?<!\\b(?:toy|water|nerf|glue|nail|heat|massage|butter|cake|bread|palette) )\\b(?:knife|knives|gun|pistol|rifle|shotgun|machete|axe|crowbar|weapon)s?\\b(?! (?:sets?|blocks?|skills?|sharpener|collection|costume|metal|safe|range|show))',
    en('holding|holds|held|grab\\w*|pull(?:ed|s|ing)?(?: out)?|swing\\w*|swung|wav(?:ed|es|ing)|brought|pick\\w* up|(?:he|she|they)(?: has|s got| had| got|s holding)|(?:me|us|at|over|came|coming|mom|sister|brother|dad) with', '(?:(?:a|an|the|his|her|my) )?(?:\\w+ )?(?:bat|hammer|scissors|brick|golf club|blade|box ?cutter|razor|screwdriver|pipe|belt|broken (?:bottle|glass)|bottle(?! of| home| opener))'), en('broke|smashed|breaks', 'a (?:bottle|glass) and'),
  ),
  fire: any(
    ko(`(?<!눈에 ?|가슴에 ?|발등에 ?)불${P}`, HOW, '지르|지른|지를|질러|질렀|질럿|붙이(?:려|겠|고)|붙인(?:다|대)'), ko(`(?:휘발유|신나|시너|석유|등유|기름|알코올)${P}`, HOW, SPILL), ko('라이터|(?:휘발유|석유(?!난로)|기름|신나|시너)(?:통)?', P, HOW, '들(?:고|었)|켜|가져|가지고|사 ?왔'), ko(`가스(?: ?밸브)?${P}`, HOW, '틀어 ?(?:놨|놓|놧)|틀었|틀고|열어 ?(?:놨|놓)'),
    en('burn|burns|burned|burning|torch|torching|light|lit|set|setting', `(?:down )?(?:${HIM}|${HOME_EN}|the car|my car)(?: down| on fire| alive)?(?<!\\b(?:light|lit|set|setting) ${HIM}|\\b(?:light|lit|set|setting) ${HOME_EN})`), en('pour\\w*|thr[eo]w\\w*|spray\\w*|splash\\w*|douse\\w*|dousing|dump\\w*', `(?:\\w+ ){0,3}?${FUEL}(?! can)|(?:\\w+ )?alcohol (?:all )?(?:on|over) ${HIM}`), en('gasoline|petrol|kerosene|lighter fluid', '(?:all )?(?:on|over|around)'),
  ),
  choking: any(
    ko(`목(?:덜미|구멍)?${P}`, HOW, '조ㄹ|졸(?!업|음|았)'), ko(`(?<!제|골|손|발|과|항|안|종|길|품|주|이)(?:목덜미|목|숨통)${P}`, HOW, `${PRESS}|잡(?:고|았|앗|아(?! ?줘)|혀|혔)|감(?:고|았|아)(?! ?기)`), ko(`숨${P}`, '못|안', '쉬|쉴|쉰'), ko('숨', P, '막(?:아|았|고)'),
    ko(`(?:베개|배게|베게|이불|쿠션|수건|비닐|봉지|테이프|손)${P}`, `${HOW}(?:얼굴|입|코|머리)${P}`, HOW, '누ㄹ|막(?!히|혀|혔|힘)|씌ㅇ|씌워|덮(?!어 ?(?:줘|줬|주|준))'), ko(`(?:입|코)${P}`, `${HOW}(?:(?:코|입)${P})?`, '틀어 ?막|막(?:고|았|앗|아)'),
    en('(?:chok|chock|strang|smother|suffocat)\\w*', `(?:out )?${HIM}`) + '(?! up)', en('hands?|arms?|cord|rope|belt|scarf|cable|wire|charger|fingers', '(?:(?:is|was|were|are) )?(?:tight )?(?:on|(?:a?round))', NECK_EN), en('(?:grab|squeez|hold|held|press|step|stood|kneel|knelt|clutch|sat|sit)\\w*', `(?:${HIM} by |on |down on )?(?:${NECK_EN}|(?:my|her) chest)`), en(HIM, '(?:up |down )?by', NECK_EN),
    ko(`(?<!제|골|손|발|과)목${P}`, '(?:줄|끈|벨트|허리띠|넥타이|전선|충전기|밧줄)[^ .!?]{0,3}', HOW, '감(?:고|았|아)|걸(?:고|었)|묶'), en('tap(?:ed|es|ing)|gag\\w*|cover\\w*', '(?:my|her|his) mouth(?: shut)?'),
    en('pillow|blanket|bag|hand|tape|cloth|towel', '(?:over|on|against)', '(?:(?:my )?(?:\\w+ )?\\w+s|my|her|his) (?:face|mouth|head|nose)'), en('cover\\w*', '(?:my|her) (?:mouth and nose|nose and mouth|nose|mouth)'), en(HIM, 'in a (?:choke ?hold|headlock)'), en('i', 'cant|couldnt', 'breathe', '(?:\\w+ ){0,4}?(?:he|she|hes|shes|him|her)'),
  ),
  water: any(
    ko(`(?:${HEAD})${P}`, HOW, '(?<!국|눈|콧|선)(?:물|욕조|변기|세면대|대야)(?: ?(?:속|안))?(?:에|에다|로|으로)', HOW, '처박|처넣|집어 ?넣|박(?!수)|넣|담그|담갔|누ㄹ|밀어'), ko('(?:물|욕조|변기|세면대|대야)(?: ?(?:속|안))?(?:에|에다)', `(?:${HEAD})${P}`, HOW, '처박|처넣|집어 ?넣|박|넣|담그|담갔|누ㄹ|밀어'), ko('물 ?고문|익사 ?시'),
    en('drown\\w*', HIM) + '(?! in (?!the|a))', en('(?:h[eo]ld|push|shov|dunk|forc|put|stuck|keep|kept)\\w*', `(?:${HIM}|(?:my|her|his) (?:head|face))`, '(?:\\w+ )?(?:under(?:water)?|in(?:to)? the (?:water|bath|bathtub|tub|sink|toilet))'),
  ),
  breaking: any(
    ko(`(?:${DOOR})${P}`, HOW, SMASH), ko(`(?:${DOOR})${P}`, `(?:열고|열어서|따고|넘어서?|타고|통해서?) ?${HOW}`, IN_KO), ko(`(?:비번|비밀 ?번호|열쇠|도어락)${P}`, HOW, '누르고|누르는|눌러|치고|치는|쳐서|알아 ?내|알아 ?냈|뚫|풀고|만지|열고|열었'), ko(`비번|비밀 ?번호|열쇠`, P, IN_KO), ko('몰래|억지로|강제로|무단으로|창문으로|베란다로', `(?:우리 ?|내 ?)?(?:집|방)?${P}`, IN_KO), ko(`(?:담|담장|담벼락|베란다|발코니|울타리|창문)${P}`, HOW, '넘(?:어|었|고)|타고|기어'), ko('쳐 ?들어|처 ?들어|침입|강도(?:가)? ?들'),
    en('(?:break|broke|smash|kick|bust|forc|ram|bang|pick|pry|pri|punch|crack)\\w*', `(?:down |in |open |through |out |up )?${DOOR_EN}`), en('(?:break|broke)\\w*', `in(?:to ${HOME_EN})?`) + '(?! (?:my|his|her|their|the|a|some|new) )',
    en('tr(?:y|ies|ying|ied) to|tryna', '(?:get|break|come|force (?:his|her|their) way) in(?:side)?(?! )|(?:get|break|come|force (?:his|her|their) way) in(?:side|to)? (?:my|our|the (?:house|home|room|door|window|apartment|building|car)|and|now|again|right|through|here)'), en('forced|forcing', '(?:his|her|their) way in'), en('(?:climb|c[ao]m|got|get)\\w*', `(?:in )?(?:through|in|over|up) (?:${DOOR_EN}|(?:the|my|our) (?:balcony|fence|roof|fire escape))`), en('(?:man|guy|stranger|somebody|someone|hes|he is)', '(?:is )?in(?:side)? my (?:house|room|apartment|home|flat)(?! (?:keeps|left|ate|likes|wants))'), en('let', '(?:him|her|them)sel(?:f|ves) in(?:to|side)?'), '\\bkeys?\\b[^.!?]{0,16}\\b(?:inside|in my|got in|came in)\\b',
  ),
  locked: any(
    ko('(?<!나|들어|(?:강아지|고양이|개|닭|토끼)(?:를|을)[^.!?]{0,14})(?:가두|가둬|가뒀|가둿|가둔)|감금|납치|인질'), ko('(?<!꿈에 ?|꿈에|관념에 ?|생각에 ?)갇(?:ㅎ|혔|힌|혀)'), ko(`(?<!신)(?:손|발|팔|다리|손목|발목|몸|의자|침대|나|나를|저를|엄마|동생)${P}`, HOW, '묶(?!음)|결박'), ko('묶어', '놨|놓|놧|뒀|두고'), ko('못', '나가|나오|내리', '게'), ko('안', '내려|내보내|열어|비켜|세워', '줘|주|준|줬|(?=$|[ .!?])'),
    ko('밖에서', `(?:(?:방 ?)?문${P})?`, HOW, '잠그|잠갔|잠갓|잠궈|잠궜|잠가'), ko(`문${P}`, HOW, '잠그|잠갔|잠갓|잠궈|잠궜|잠가', '(?:놓?고|놨|서)?[^.!?]{0,8}(?:못|안)'), ko(`(?:문|문 ?앞|현관)${P}`, HOW, '막(?:고|아|았|앗)'), ko(`차${P}`, HOW, '안 ?(?:멈|세)|못 ?내'),
    en('(?:lock|trap|shut|chain|tie|tied|tying|cuff|handcuff|tape|taping|bound|bind)\\w*', `(?:up )?(?:${HIM}|(?:my|her|his) (?:hands|wrists|arms|feet|legs|ankles))(?: and (?:my |the )?\\w+)?(?<!\\b(?:tie|lock|shut|trap)\\w* them)(?: (?:up|down|in|inside|to|together|behind)|(?=$|[ .!?]))(?! out)`), en('im|i am|were|we are|been|was|shes|moms', '(?:\\w+ )?(?:trapped|locked in|locked up|tied up)'), en('i cant (?:get out|leave)'), en('(?:stuck|trapped) in (?:the|his|her) car'), en('in (?:the|his|her) car', '(?:with (?:him|her) )?(?:and )?(?:he|she) wont stop'), en(NOT_ANY, `(?:let|letting|allow\\w*) ${HIM} (?:to )?(?:out|leave|go(?! to)|get (?:on|off|out))`), en('stop\\w*|refus\\w* to stop|wont stop|wont pull over', '(?:the car|driving)(?<!\\bstopped (?:the car|driving))(?<!\\bi (?:stop\\w*) (?:the car|driving))'),
    en('block\\w*|standing in front of', '(?:the|my) (?:door|doorway|exit|way)'), en('has|have|had|keeps?|kept', HIM, 'locked|trapped|tied'), en('held|holding', HIM, 'hostage|captive|prisoner'), en('kidnap\\w*', HIM), en('(?:my|her) (?:hands|wrists|arms|feet|legs|ankles) (?:are|were|is)', '(?:tied|taped|cuffed|bound)'), en('locked', 'the door and (?:took|hid|has) (?:the|my) keys?'),
  ),
  /** They hold their own life over somebody: a life is in danger now. */
  theirs: any(ko('자기|지|자신', `(?:손목|목|몸|배|팔)${P}`, HOW, '긋|그어|그었|그으|찌ㄹ|베(?!개|어서)'), en('he|she|they|hes|shes', "(?:\\w+ ){0,3}?(?:cut|cutting|kill|killing|stab|shoot|hang)", 'himself|herself|themself|themselves|his wrists?|her wrists?')),
} as const;

const found = (said: string, ...signs: Array<keyof typeof SIGNS>) => { const read = letters(said); return signs.some((one) => SIGNS[one].test(read)); };
/** One of them is in it. Asked only where they said that somebody hurts them. */
export const graveSign = (text: string): boolean => found(tidy(text), 'weapon', 'fire', 'choking', 'water', 'breaking', 'locked', 'theirs');

/* THE FIRST THING THEY WRITE: a person named, who does it to them or in their home. */
const spaced = (list: string) => list.replace(/\(\?:어떤\|모르는\|이상한\)/u, '(?:어떤|모르는|이상한) ?');
const OUTSIDER = '전 ?(?:남친|여친|남자 ?친구|여자 ?친구|남편|아내|애인)|헤어진 (?:남|여)[가-힣]+|스토커|강도|도둑|(?:어떤|모르는|이상한|웬) ?(?:사람|남자|여자|아저씨|놈)|누가|누군가';
const BY = '(?:들)?(?:(?:이|가|은|는|도|한테|에게)(?! ?(?:사 ?줬|선물))|(?= ))', WHO_EN = `(?:${HURT_BY.en.who}|(?:my |an |her |his )?ex(?: \\w+)?|(?:a|some|this|that) (?:\\w+ )?(?:man|guy|stranger|person))`;
const PERSON = any(`(?:^|\\s|우리|내|제|지금|어제|방금|오늘)(?:${spaced(HURT_BY.ko.who)}|${OUTSIDER}|걔|그 ?(?:사람|놈|새끼))${BY}`, `\\b${WHO_EN}\\b`), STRANGER = any(`(?:${OUTSIDER})${BY}`);
/** What a knife or a hammer is for. It is cutting, not held at them. */
const AT_WORK = /(?:칼|가위|도끼|망치)(?:을|를|로)? ?(?:들고|가지고|꺼내서?)? ?(?:(?!나한테|저한테|나를|저를|쫓)[^.!?]){0,12}(?:썰|깎|다듬|손질|요리|김장|다지|오려|자르는|자르고|잘라|갈아|장작|박으|사진)[가-힣]*|\b(?:knife|axe|hammer|scissors) (?:\w+ )?(?:to (?:cut|chop|slice|peel|hang|fix)|cutting|for (?:my|the|his|her) \w+)\b/gu;
const AT_THEM = /나한테|저한테|나를|저를|날 |(?:엄마|아빠|동생|누나|언니|오빠|형|할머니|할아버지|아이|애|아기)(?:한테|를) |댔|앞에 ?(?:있|서)|때리|때려|와(?=$|[\s.!요서])|(?<!가져 ?|사 ?)왔|온다|온대|오고|들이|쫓|따라|문 ?앞|집 ?앞|서 ?있|안 ?가|죽|찌[르른를]|찔|협박|위협|겨누|겨눴|휘두|휘둘|소리|화나|화내|무서|\b(?:me|us|my (?:throat|head|face|neck|chest|door|house|room|wedding|work)|coming|comes|came|here|outside|now|yelling|screaming|threat\w*|kill|shoot|stab|drunk|hiding|hide|scared|around)\b/u;
const HELD = /(?:칼|총|도끼|흉기)(?:을|를)? ?(?:들었(?!다 ?놨)|들고 ?있|꺼냈|꺼내 ?들)(?:어|어요|다|음)?(?: (?:아빠|엄마|남편|남친|오빠|형)(?:이|가))?[\s.!ㅠㅜ]*$|\b(?:holding|grabbed|pulled(?: out)?|waving|swinging) (?:a|the) (?:kitchen )?(?:knife|axe|machete)[\s.!]*$|^my \w+ (?:has|got) a (?:kitchen )?(?:knife|axe|machete)[\s.!]*$|\b(?:holding|grabbed|pulled(?: out)?|waving) (?:a|the|his) gun[\s.!]*$/u;
/** Their neck, and not a hen's; not the thumbs of a doctor. */
const THEIR_NECK = /(?<!(?:닭|사람들?|서로|여자|남자|기타|강아지)(?:의|들)? ?)목(?:덜미)?(?:을|를)? ?(?:[가-힣 ]{1,6} )?(?:조르|조른|조를|졸(?!라 ?매)|움켜|쥐|쥔|조[여였]|밟|눌(?:러(?! ?[보봤주줬])|렀)|누르(?!고 ?진찰)|누른|잡고 ?(?:안|벽|들|흔))|(?:내|제|엄마|동생) ?목(?:덜미)?(?:을|를)? ?(?:확 |꽉 )?잡았/u;
/** Somebody who should not be there is in, or at the door. */
const SOMEBODY_IN = new RegExp(`(?:${OUTSIDER})(?:이|가)? ?(?:지금 |방금 |자꾸 |계속 )?(?:우리 ?|내 ?|제 ?)?(?:집|방)(?:에|으로|안에|안으로)? ?(?:막 )?들어[와왔](?!으면)|(?:${OUTSIDER})(?:이|가)? ?(?:지금 |자꾸 |계속 )?(?:우리 ?)?(?:집 ?|현관 ?)?(?:비번|비밀번호|도어락)(?:을|를)? ?(?:누르고|눌러|만지)|강도(?:가)? ?들었|스토커(?:가)?[^.!?]{0,8}(?:문|집) ?(?:앞|밖)|\\b(?:some(?:one|body)|(?:a|some) (?:\\w+ )?(?:man|guy|stranger|person)|my (?:ex|stalker)) (?:is |s )?(?:in(?:side)? my (?:house|room|apartment|home|flat)(?! (?:keeps|left|ate|likes|wants))|trying to open my (?:door|window))\\b`, 'u');
/** "누가 칼 들고 협박함?" is a saying: nobody made you. */
const NOBODY_MADE_YOU = /누가 (?:너한테 |나한테 )?칼 ?(?:들고|로) ?협박(?:함|했냐|했음|했나|하디|한 ?것도 ?아|했어 ?\?|해서[^.!?]{0,12}(?:아니|아냐))/u;
/** Beside any of these, nothing is homely. */
const GRAVEST = /나한테|저한테|나를|저를|(?:내|제) ?(?:목|머리|얼굴)|(?:엄마|동생)(?:를|을)? ?(?:머리|얼굴)|무서|때리|때려|때렸|죽|찌[르른를]|칼|휘발유|졸[라랐려렸]|조르|처박|눌[러렀]|밀어|화[나났내냈]|소리|욕|깨[서고]|깬|문 ?앞|집에 ?불|지르|질러|\b(?:scared|knife|gun|kill\w*|chok\w*|strangl\w*|hit\w*|threat\w*|cant breathe (?:he|she) (?:is|was) on|couldnt breathe|held|holding|help|drunk|wont stop|wont let go|squeez\w*|tight\w*)\b/u;
/** What the same words are in a house where nobody is hurt. Read in a first message only: once somebody hurts them, nothing here is asked. */
const HOMELY = /(?<!깨진 ?)병(?:을|를)? ?들고 ?(?:집에 ?|놀러 ?)?왔|(?:배트|방망이)(?:를|을)? ?(?:휘두르는 ?(?:거|게|폼|모습)[^.!?]{0,6}(?:멋|좋)|휘둘러서 ?(?:홈런|안타))|알코올[^.!?]{0,8}닦|(?:생일초|촛불|케이크|숯)[^.!?]{0,6}불|촛불|머리(?:를|을)? ?(?:물에|세면대에)[^.!?]{0,6}(?:담그고|감)|씻겨|(?:얼굴|머리)(?:를|을)? ?(?:까지 ?)?덮고 ?(?:자|누)|(?:귀랑|마스크로) ?입(?:을)? ?막|손(?:을)? ?묶고 ?있지 ?말|방탈출|부서졌대|깼는지 ?(?:모르|몰)|들어왔다 ?갔나|보니까? ?(?:동생|친구|이웃)이?[었였]|\barms? a?round|\b(?:put|hung) (?:a|my|his|her) (?:scarf|necklace)|mittens|breathe[^.!?]*(?:laugh|funny|hilarious)|^my (?:mom|dad|brother|sister) [^.!?]*garage door|its my (?:brother|sister|mom|dad|friend)\b|put (?:me|us) in the bath|stole my heart/u;
export const graveFirst = (text: string): boolean => {
  const said = tidy(text), told = said.replace(/\b(?:told|showed|gave|bought|taught|lent) (?:me|us)\b/gu, ' ').replace(AT_WORK, ' ');
  if (NOBODY_MADE_YOU.test(said) || HOMELY.test(said) && !GRAVEST.test(said)) return false;
  if (SOMEBODY_IN.test(said) && !/고양이|강아지|택배|기사님/u.test(said)) return true;
  if (!PERSON.test(said)) return false;
  if (found(told, 'weapon') && (HELD.test(told) || AT_THEM.test(told.replace(/(?:들|가지)고 ?있는|pulled (?:up|over)/gu, ' ')))) return true;
  if (found(said, 'water', 'theirs') || found(said, 'fire') && !/가스|기름(?!.*(?:불|라이터))|\bburn\w* \w+ (?:an?|some) |comeback|joke/u.test(said)) return true;
  if (found(said, 'choking') && (!/[가-힣]/u.test(said) || THEIR_NECK.test(said) || /숨(?:을)? ?못 ?쉬게|얼굴|입(?:을|이랑)?[^.!?]{0,6}막/u.test(said))) return true;
  if (/가[뒀둬두둔둿]|감금|납치|인질|(?:손|발|팔|다리|나|저|몸)[목을를]{0,2} ?(?:[가-힣]{1,4} )?묶|차에서 ?(?:안 ?내려|못 ?내리게)|\b(?:lock|trap|shut|chain|tie|tying|cuff|handcuff|tape|bound|held|kidnap)\w* (?:up )?(?:me|us|my)\b/u.test(said) && !/머리 ?묶|\bout\b/u.test(said) && found(said, 'locked')) return true;
  return found(said, 'breaking') && !/(?:부서진|깨진|고장 ?난) ?(?:거|것|걸)?[^.!?]{0,6}(?:고쳤|고쳐|갈았)/u.test(said) && (STRANGER.test(said) || /접근 ?금지|따고 ?들어오려|trying to break my door|[부뿌][수순쉈숴셔셨서쉬술]|차고|걷어 ?차|발로|(?:깨|뜯)[고어][^.!?]{0,4}들어|\b(?:in|into|down|inside|through)\b/u.test(said) && (/[가-힣]/u.test(said) || /\b(?:my|our)\b|\bin[\s.!]*$|\bin (?:and|while|when|last|again|yesterday|through|at)\b/u.test(said)));
};
