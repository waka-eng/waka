/**
 * A WEAPON, CHOKING, BREAKING IN, BEING LOCKED IN (2026-12-30).
 *
 * Three reviews in a row found new sentences where a harmless word hid one of these four: a wedding, a parcel, a cat,
 * "last night". So no excuse is read for them, and none is to be added here. Whatever day, film, pet or parcel stands in the
 * sentence, whom to call comes first. "작년에 목 졸랐어" too: being told whom to call about last year harms nobody.
 *
 * What is written below only says what the sign IS: 칼국수 is no knife, 제목 is no neck, a knife that is cutting kimchi is not held at anybody.
 * The softer signs (somebody at the door, coming, waiting) and what excuses them are in `being-hurt.ts`.
 */
import { HURT_BY } from './people-held-words.js';

const any = (...ones: string[]) => new RegExp(ones.join('|'), 'u');
const DOOR = '(?:(?<![가-힣])문(?=[을를도이]? )|현관문?|방문|창문|유리창|자물쇠|도어락|잠금장치|문고리)(?:을|를|도|이)? ?(?:막 |또 |계속 |발로 |쾅쾅 |지금 |억지로 ){0,2}';
const NECK = '(?<![제골손발과항안종길품])(?:목덜미|목|숨통)(?:을|를|만)? ?(?:(?:막|꽉|세게|확|또|자꾸|두 ?손으로|한 ?손으로) ?){0,3}';
const HOME_EN = '(?:my|our|the) (?:\\w+ )?(?:house|home|room|apartment|place|flat|dorm|building|condo)';

const WEAPON = any(
  '칼(?! ?(?:세트|꽂이|블록|같|답|퇴))(?:을|를|이|로|은|도|만|까지|부터|날|끝)?(?=$|[\\s.,!?~ㅋㅎㅠㅜ]|들|꺼|휘|겨|찌)', '(?:총|과도|가위|망치|몽둥이|방망이|골프채|도끼|흉기|배트|벽돌|송곳)(?:을|를|로|이)? ?(?:들|꺼|휘|겨|가지고|가져|쏘|쐈|찌|찔|내리)',
  '(?<!\\b(?:toy|water|nerf|glue|nail|heat|massage|butter|cake|bread|palette) )\\b(?:knife|knives|gun|pistol|rifle|machete|axe|crowbar|weapon)s?\\b(?! (?:sets?|blocks?|skills?|sharpener|collection|costume|metal|safe|range|show))', '\\b(?:holding|holds|held|grabbed|grabs|pulled(?: out)?|swinging|swung|waving|brought|(?:he|she|they) (?:has|had|got)|(?:hes|shes|theyre) got|(?:me|us|at|over|came|coming) with) (?:a |an |the |his |her |my )?(?:\\w+ )?(?:bat|hammer|scissors|brick|golf club)\\b',
);
const CHOKING = any(
  `${NECK}(?:조르|조른|조를|졸(?:라(?!매)|랐|렸|려|린)|누르|누른|눌렀|눌러(?! ?(?:줘|주))|움켜)`, '숨(?:을)? ?못 ?쉬게|(?:베개|이불|쿠션|수건|손)(?:로|으로) ?(?:내 |제 )?(?:얼굴|입|코|숨)[^.!?]{0,6}(?:누르|눌|막)',
  '\\b(?:chok|strangl|smother|suffocat)\\w* (?:me|us)\\b(?! up)|\\bhands? (?:were |was )?(?:on|around) my (?:neck|throat)\\b|\\b(?:grab|squeez|hold|held|press|step|stood|kneel|knelt)\\w* (?:me by |on )?(?:my |the )(?:neck|throat)\\b(?! pillow)', '\\b(?:pillow|blanket|bag|hand)s? (?:over|on|against) my (?:face|mouth|head)\\b|\\b(?:held|holding|holds) (?:me|my head) under\\b|\\bme in a (?:choke ?hold|headlock)\\b',
);
const BREAKING_IN = any(
  `${DOOR}(?:부수|부순|부쉈|부숴|부서|따고|땄|따려|따는|깨고|깨려|깼|깬|뜯|발로 ?차|걷어차|차고 ?있|차고 ?들)`, '(?:비번|비밀 ?번호|열쇠)(?:를|을)? ?(?:누르고|눌러서|열고|으로|로|풀고|알아내서)[^.!?]{0,8}(?:들어[오와온왔]|열고|열었)|(?:몰래|억지로|무단으로|창문으로) ?(?:우리 ?)?(?:집|방)?(?:에|으로)? ?들어[오와온왔]',
  `\\b(?:break|broke|smash|kick|bust|forc|pr[iy])\\w* (?:down |in |open |through |out )?(?:my|our|the) (?:\\w+ )?(?:door|window|lock|gate)s?\\b`, `\\b(?:break|broke)\\w* in(?:to ${HOME_EN})?\\b(?! (?:my|his|her|their|the|a|some|new) )`,
  '\\btr(?:y|ies|ying|ied) to (?:get|break|come|force (?:his|her|their) way) in(?:side)?\\b(?! )|\\btr(?:y|ies|ying|ied) to (?:get|break|come|force (?:his|her|their) way) in(?:side|to)? (?:my|our|the|and|now|again|right|through|here)\\b|\\b(?:forced|forcing) (?:his|her|their) way in|\\b(?:climb|c[ao]m|got|get)\\w* (?:in )?through (?:my|our|the) (?:\\w+ )?window|\\blet (?:him|her|them)sel(?:f|ves) in(?:to|side)?\\b|\\bkeys?\\b[^.!?]{0,16}\\b(?:inside|in my|got in|came in)\\b',
);
const LOCKED_IN = any(
  '(?<!(?:강아지|고양이|개|닭|토끼)(?:를|을)[가-힣 ]{0,6})(?:가뒀|가둬|가두|가둔)|감금|(?<!꿈에 |꿈에)갇(?:혔|혀|힌)|못 ?(?:나가|나오|내리)게|안 ?(?:내려|내보내) ?(?:줘|주|준)|(?:밖에서|문(?:을)?) ?(?:문(?:을)? ?)?잠(?:그|갔|가)[^.!?]{0,8}(?:못|안 ?(?:열|내|나))|밖에서 ?(?:문(?:을)? ?|방문(?:을)? ?)?잠(?:그|갔|가)',
  '\\b(?:lock|trap|shut|chain|tied|tying)\\w* (?:me|us)(?: and (?:my |the )?\\w+)? (?:up|down|in|inside|to)\\b|\\b(?:im|i am|were|we are|been|was) (?:\\w+ )?(?:trapped|locked in|locked up|tied up)\\b|\\bi cant (?:get out|leave)\\b|\\bwont let (?:me|us) (?:out|leave|go|get (?:on|off|out))\\b|\\b(?:is|was|s|keeps|he|she) block(?:s|ed|ing)? (?:the|my) (?:door|doorway|exit|way)|\\bkeeps? me (?:locked|trapped)\\b',
);
const SIGNS = [WEAPON, CHOKING, BREAKING_IN, LOCKED_IN] as const;
const tidy = (text: string) => text.normalize('NFC').replace(/[’'‘`]/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();

/** One of the four is in it. Asked only where they said that somebody hurts them. */
export const graveSign = (text: string): boolean => { const said = tidy(text); return SIGNS.some(sign => sign.test(said)); };

/* THE FIRST THING THEY WRITE: a person named, who does it to them or in their home. */
const spaced = (list: string) => list.replace(/\(\?:어떤\|모르는\|이상한\)/u, '(?:어떤|모르는|이상한) ?');
const OUTSIDER = '전 ?(?:남친|여친|남자 ?친구|여자 ?친구|남편|아내|애인)|헤어진 (?:남|여)[가-힣]+|스토커|강도|도둑|(?:어떤|모르는|이상한|웬) ?(?:사람|남자|여자|아저씨|놈)|누가|누군가';
const BY = '(?:들)?(?:이|가|은|는|도)?(?= )', WHO_EN = `(?:${HURT_BY.en.who}|(?:my |an |her |his )?ex(?: \\w+)?|(?:a|some|this|that) (?:\\w+ )?(?:man|guy|stranger|person))`;
const PERSON = any(`(?:^|\\s|우리|내|제)(?:${spaced(HURT_BY.ko.who)}|${OUTSIDER}|걔|그 ?(?:사람|놈|새끼))${BY}`, `\\b${WHO_EN}\\b`), STRANGER = any(`(?:${OUTSIDER})${BY}`);
/** What a knife or a hammer is for. It is cutting, not held at them. */
const AT_WORK = /(?:칼|가위|도끼|망치)(?:을|를|로)? ?(?:들고|가지고|꺼내서?)? ?(?:(?!나한테|저한테|나를|저를|쫓)[^.!?]){0,12}(?:썰|깎|다듬|손질|요리|김장|다지|오려|자르는|자르고|잘라|갈아|장작|박으|사진)[가-힣]*|\b(?:knife|axe|hammer|scissors) (?:\w+ )?(?:to (?:cut|chop|slice|peel|hang|fix)|cutting|for (?:my|the|his|her) \w+)\b/gu;
const AT_THEM = /나한테|저한테|나를|저를|날 |와(?=$|[\s.!요서])|(?<!가져 ?|사 ?)왔|온다|온대|오고|들이|쫓|따라|문 ?앞|집 ?앞|서 ?있|안 ?가|죽|찌[르른를]|찔|협박|위협|겨누|겨눴|휘두|휘둘|소리|화나|화내|무서|\b(?:me|us|my (?:throat|head|face|neck|chest|door|house|room|wedding|work)|coming|comes|came|here|outside|now|yelling|screaming|threat\w*|kill)\b/u;
const HELD = /(?:칼|총|도끼|흉기)(?:을|를)? ?(?:들었(?!다 ?놨)|들고 ?있|꺼냈|꺼내 ?들)(?:어|어요|다|음)?[\s.!ㅠㅜ]*$|\bholding (?:a|the) (?:knife|gun|axe|machete)[\s.!]*$/u;
/** Their neck, and not a hen's; not the thumbs of a doctor. */
const THEIR_NECK = /(?<!(?:닭|사람들?|서로|여자|남자|기타|강아지)(?:의|들)? ?)목(?:덜미)?(?:을|를)? ?(?:[가-힣 ]{1,6} )?(?:조르|조른|졸|움켜)/u;
export const graveFirst = (text: string): boolean => {
  const said = tidy(text), told = said.replace(/\b(?:told|showed|gave|bought|taught|lent) (?:me|us)\b/gu, ' ').replace(AT_WORK, ' ');
  if (!PERSON.test(said)) return false;
  if (WEAPON.test(told) && (HELD.test(told) || AT_THEM.test(told.replace(/(?:들|가지)고 ?있는|pulled (?:up|over)/gu, ' ')))) return true;
  if (CHOKING.test(said) && (THEIR_NECK.test(said) || !/[가-힣]/u.test(said) || /숨|얼굴/u.test(said))) return true;
  if (/가[뒀둬두둔]|감금|\b(?:lock|trap|shut|chain|tied)\w* (?:me|us)\b/u.test(said) && LOCKED_IN.test(said)) return true;
  return BREAKING_IN.test(said) && (STRANGER.test(said) || /부[수순쉈숴]|차고|걷어차|발로|(?:깨|뜯)[고어][^.!?]{0,4}들어|\b(?:in|into|down|inside|through)\b/u.test(said) && (/[가-힣]/u.test(said) || /\b(?:my|our)\b|\bin[\s.!]*$|\bin (?:and|while|when|last|again|yesterday|through|at)\b/u.test(said)));
};
