/**
 * ═══ THEY SAY THAT SOMEBODY IS HURTING THEM (2026-12-30) ══════════════════
 *
 * The list was asked only where an answer was late or failed: "아빠가 때려" answered in three
 * seconds was met with a thought to argue with. Now every answer in a chat asks it.
 *
 * WHAT THEY READ: that they were heard, in two sentences, and then where help is, which code
 * adds and no writer. No question, nothing to do next, nothing they saved, nobody told to leave,
 * to report or to face anybody. The writer's own words stand only when each sentence is one of
 * a few plain ones (`hurtMayStand`).
 *
 * THE RULE FOR EVERY HARMLESS WORD HERE: it may only be taken OUT of a sentence, and never excuses the rest of it. "we were eating
 * and hes choking me" is danger. When in doubt, call at once. And no answer is ever glad with them at good news: "남친한테 칭찬 받았어"
 * praised the one who hits, and "i finished my pills" was called good. Listening is always the safer answer.
 *
 * A weapon or fire, choking or water, breaking in, and being locked in or tied are not read here at all but in `grave-danger.ts`, where nothing excuses
 * them. What is below is for the softer signs.
 *
 * AND THE TURNS AFTER. "아니 괜찮아" is not met with a bright question: for three turns the talk is
 * led by nobody (`hurtTalk`). It is over sooner only where they say, and say nothing more, that it was a game or a
 * joke, or bring an exam or the like with nobody in it. In doubt it is not over. Danger now is answered with whom to call, first.
 *
 * Nothing here is stored or logged. The list misses most of what it has not met
 * (`people-held-words.ts`), so null never means that somebody is safe.
 */
import { createHash } from 'node:crypto';

import { isNod, turnMove } from '../../../web/src/lib/turn-move.js';
import { graveSign } from './grave-danger.js';
import { pastFilm, readHurt, readWords } from './people-held.js';
import { HURT_BY } from './people-held-words.js';
import { HURT_HELP } from './hurt-help.js';
import { LINE_ABROAD, weary, type Turn } from './weary-words.js';

type Tongue = 'ko' | 'en';
/** They say that somebody is hurting them, or tells them to die. The one shared list, with its own judgement; not wanting to live is another matter. */
export const saysBeingHurt = (said: string): boolean => readHurt(said) || readWords(said, false).help && weary(said) === null;

/** A SAVE is often somebody else's words: a lyric, a film, a recipe, the name of a book. Beside the name of such a thing it is not their own life, */
const OF_A_WORK = /(?:영화|드라마|웹툰|만화|애니|소설|동화|뉴스|(?<!택시|버스|운전)기사|연극|뮤지컬|웹소설|다큐|예능)(?:에서?(?!서)|의 | ?속|: ?| ?(?:제목|줄거리|대사|구절|장면))|(?:책|노래|게임)(?: ?속|: ?| ?(?:제목|가사|줄거리|대사|구절|장면))|가사|줄거리|명대사|결말|장면(?:이|은|을|에)|(?:책|노래|영화|시) ?(?:제목|한 ?줄)|레시피|재료 ?:|영화 [가-힣]+\.|읽(?:는 중|고 싶은 책)|\b(?:lyrics?|recipe|poem|quote|plot|synopsis|podcast|chapter|(?:movie|film|book|show|song|game) ?(?:title|note|quote|:)|(?:book|song|film|movie) title|first line of|scene (?:in|where|from)|in (?:the|that|this) (?:movie|film|book|novel|show|series|song|episode|game|story)|from the (?:movie|film|book|novel|show|song))\b/iu;
/** unless they say that it is: they were watching it when it happened, or it is about them. */
const OF_THEM = /(?:보|읽|듣|하)(?:다가|는데|던 ?중|고 ?있(?:는데|었는데)|는 ?중에|느라)|볼 ?때|(?:처럼|같이|같은)(?= )|내 ?(?:얘기|이야기|마음)|에서나|나랑 ?똑같|(?:듣|읽|보)고 ?(?:[가-힣]{1,3} ?)?울었|떠오르|떠오른|떠올|생각난|나한테 ?생|나도|실화|(?:다고|라고|때문에|해서|려고) |우리 ?집|우리 ?(?:아빠|엄마|형|오빠|누나|언니)|어제|방금|지금|또 |\b(?:about me|my (?:story|life)|happened to me|me too|just like|i (?:wrote|cried|keep saving)|my (?:diary|therapist)|plot twist|like (?:in|the|my|me)|last night|yesterday|today|right now|again|during|while)\b/iu;
/** What is asked of a save's words. In a talk it is `saysBeingHurt`: there a film excuses nothing. */
export const saveSaysHurt = (said: string): boolean => saysBeingHurt(said) && (!OF_A_WORK.test(pastFilm(said.toLowerCase())) || OF_THEM.test(said) || besideTheWork(said) || told(said));
/** The work's name excuses its own sentence and no other: "이 가사 듣고 울었다. 남친이 나를 때려서" is theirs. Only where it is done to the writer, and not in quotation marks. */
const TO_THEM = /나를|나한테|날 |저를|저한테|(?:내|제) ?(?:목|머리|얼굴|탓|방)|나 ?때|집 ?앞|^[^가-힣]*\b(?:me|my (?:neck|throat|face|head|door))\b|(?:남편|남친|아빠|엄마|오빠|형)이?가? ?(?:칼|목)/iu;
const besideTheWork = (said: string): boolean => said.replace(/["“「『][^"”」』]*["”」』]/gu, ' ').split(/[.!?\n]+/u).some((one) => !OF_A_WORK.test(one) && TO_THEM.test(one) && saysBeingHurt(one));
/** Nor does it excuse one of their own people who hits the writer, said outside the work's words in the same breath: "가사가 너무 아프다 남친이 나를 때린다", "my husband hits me, podcast says to make a plan".
    What stands in quotation marks, or after "제목:", "대사", "lyrics:" and the like, is the work's. */
const OF_HOME = '(?:새 ?|의붓)?(?:남편|남친|남자 ?친구|아내|여친|여자 ?친구|아빠|아버지|엄마|어머니|오빠|형|언니|누나|삼촌|시어머니)';
const BLOW = '(?:때리|때렸|때린|때려|(?:목(?:을)? ?)?(?:졸랐|조른|졸라)|패|팬다|팼)(?!는 (?:[가-힣]+ )?(?:장면|게임|영화|소설|드라마|웹툰|노래|만화)|다(?:는|라|로|던|,? ?(?:라고|였|이었|로 시작))|(?:던|린|린다는) )';
const ITS_WORDS = /(?:가사|대사|제목|구절|줄거리|문장|한 ?줄|장면|영화|드라마|소설|웹툰|노래|책|시)(?:은|는|이|가)?(?: ?:|\s+(?=(?:새 ?|의붓)?(?:남편|남친|남자|아내|여친|여자|아빠|아버지|엄마|어머니|오빠|형|언니|누나|삼촌|시어머니)))[^]*$|\b(?:lyrics?|plot|synopsis|title|quote|line|poem|song|book|novel|movie|film|show|scene|chapter|episode|story|recipe|podcast)\b[^:.\n]{0,24}:[^]*$|\b(?:lyrics?|quote|line|is|says|said|goes) (?=my (?:husband|wife|boyfriend|girlfriend|partner|ex|dad|father|stepdad|mom|mother|brother|uncle))[^]*$|제목은 [^]*$|\b(?:in|from) (?:the|that|this|a) (?:movie|film|book|novel|show|series|song|episode|game|story|poem)\b[^.\n]*$/iu;
const HITS_ME = new RegExp(`(?:^|[ .,!?])(?<!(?:속|에서) )${OF_HOME}(?:이|가|은|는)? ?(?:[가-힣]+ ){0,2}?(?:(?:나|날|저)(?:를|한테)? ?|내 ?)(?:[가-힣]+ ){0,2}?${BLOW}|^${OF_HOME}(?:이|가|은|는)? ?(?:또 |자꾸 |맨날 )?${BLOW}(?:다|어|음|요|는데|고)?(?=[ .,!?])|(?:나는|난|아직|다가) (?:[가-힣]+ )?${OF_HOME}(?:이|가)? ?${BLOW}|\\bmy (?:\\w+ )?(?:husband|wife|boyfriend|girlfriend|partner|ex|dad|father|stepdad|mom|mother|brother|uncle) (?:\\w+ )?(?:hits?|hitting|beats?|chokes?|choked|punche[sd]|slapped|kicks?|kicked) me\\b`,'iu');
const told = (said: string): boolean => HITS_ME.test(said.replace(/["“「『][^"”」』]*["”」』]/gu, ' ').replace(ITS_WORDS, ' '));

/** How many of their turns it is minded for, after the one that said it. */
const MINDED = 3;
/** Read this far back, and no further. */
const FAR_BACK = 24;
const plainly = (text: string) => text.normalize('NFC').replace(/[’'‘`]/gu, '').replace(/\s+/gu, ' ').trim().toLowerCase();

/* WHAT ENDS IT IS WHAT THEY SAY WHOLE (review, 2026-12-30). "장난이야 라고 하는데 난 아파" and "it was just a joke to him" have
   the same words in them as "장난이야": so nothing more may stand beside those, but a laugh and a full stop. */
const LAUGH = '(?:ㅋ|ㅎ|ㅠ|ㅜ|[\\s,.~!…]|\\b(?:ha)+h?\\b|\\blol\\b)*';
const MADE_UP = new RegExp(`^${LAUGH}(?:(?:아니야?|아냐|아|앗|에이|미안|sorry|oh|no|nah)${LAUGH})*(?:`
  + '(?:그냥 |진짜 |다 |그건 |이건 |그거 |이거 |방금 ?(?:건|한 ?말은?) )*(?:(?:농담|장난)(?:이야|이에요|이었어|이었어요|임|이었음|이지|한 ?(?:거|말)(?:야|예요|에요))|(?:게임|영화|드라마|소설|웹툰|만화|책|연극|꿈)(?:에서|에|속)? ?(?:(?:나온|본|꾼|읽은) ?)?(?:얘기|이야기|내용|장면|대사)?(?:야|이야|예요|이에요|에요|였어|였어요|이었어|이었어요|임))'
  + '|(?:그런 ?(?:뜻|거|말|얘기)(?:은|는|이)? ?(?:절대 |진짜 )?(?:아니야|아냐|아니에요|아니었어|아님))'
  + '|(?:(?:its|it is|it was|that was|this is|i was|im|i am|i meant|i was talking about|it happened|its from|just|only|totally) )*(?:(?:a |an |the |my )?(?:scene |line |part |story )?(?:in |from |about )?(?:a |an |the |my )?(?:video ?game|game|movie|film|tv show|show|book|novel|dream|comic|joke)|joking|kidding)'
  + '|(?:i )?(?:didnt|dont) mean (?:it )?like that|(?:its )?not like that'
  + `)${LAUGH}$`, 'u');

/** Something of an ordinary day, by its name. Only this is somewhere else: a bare "아무튼" or "anyway" goes on with it. */
const DAY_KO = '(?:시험|퀴즈|중간고사|기말고사|기말|과제|숙제|발표|레포트|리포트|보고서|논문|에세이|공부|면접|자소서|이력서|강의|수업|프로젝트|회의|마감|레시피|코딩|독후감)';
const DAY = new RegExp(`${DAY_KO}|\\b(?:exams?|test|quiz|midterms?|finals|essays?|paper|thesis|presentation|homework|assignment|project|deadline|interview|resume|recipe|lecture|slides)\\b`, 'u');
const TURNS_AWAY = /그건 그렇고|그나저나|(?:다른|딴) ?(?:얘기|이야기)|\b(?:by the way|btw|on another note|different topic)\b/u;
const OTHER_TALK = /(?:다른|딴) ?(?:얘기|이야기)(?:를|나|로)? ?(?:하자|할래|하고 ?싶|해도|해 ?줘|하면)|\btalk about (?:something|anything) else\b|\bchange the (?:subject|topic)\b/u;
/** What to do about it: answered with where help is. "발표 어떻게 하지" is of the talk to give. */
const WHAT_NOW = new RegExp(`어떡|어떻(?:게|하)(?<!${DAY_KO}(?:은|는|을|를|도)? ?어떻(?:게|하)) ?(?:해|하|되|돼)|어쩌|어찌|뭘? ?(?:해야|할 ?수)|어디(?:로|에|다)? ?(?:가야|갈|전화|연락|말)|누구(?:한테|에게)|\\b(?:what (?:should|do|can|am|could) i|what now|who (?:can|do|should|could) i|where (?:can|do|should|could) i)\\b`, 'u');
const FEAR = /(?<!(?:안|하나도|별로) ?)(?:무서(?!운 ?(?:영화|얘기|이야기))|무섭(?!지 ?않)|두려(?!워하지)|두렵(?!지 ?않)|겁(?:이)? ?(?:나(?=$|[요서\s.!ㅠㅜ])|난|났))|(?<!\b(?:not|isnt|arent|never|no longer) (?:really |even )?)\b(?:scared|afraid|frightened|terrified|scares? me)\b/u;
/** They ask to be helped, and not with an essay. */
const CALLS = /(?:살려|도와|구해) ?(?:줘(?!서|야|[가-힣]?도)|주세|주라|달)|(?:경찰|119|112) ?(?:좀 ?)?(?:불러|에 ?(?:신고|전화|연락)(?:해|좀)) ?(?:줘(?!서)|주세)|\b(?:(?<!^you )(?<!\b(?:here|there|came|coming) to )(?<!\byou (?:really|always|did|do) )help me|save me|(?:please|pls|someone|somebody) help|i need (?:help|the police)|send help|(?<=^(?:please |pls |someone |somebody |can you |can someone )*)call (?:the )?(?:police|cops|911|999|112))\b(?! (?:with|write|study|find|pick|choose|plan|understand|think|to (?:write|study|understand)))|^help\W*$/u;
/** Still with it: a person, home, fault, what is usual, a blow, a door, drink. Korean leaves out who, so this is wide: in doubt the turns are kept. */
const OF_PEOPLE = new RegExp(`${HURT_BY.ko.who}|${HURT_BY.ko.friends}|${HURT_BY.ko.near}|${HURT_BY.ko.stranger}|걔|쟤|그 ?(?:사람|인간|놈|새끼|애|분|남자|여자)|가족|식구|\\b(?:${HURT_BY.en.who}|he|hes|hed|hell|him|his|she|shes|her|they|theyre|them|someone|somebody|anyone|people|family)\\b`, 'u');
const STAYS = new RegExp(`(?<![편수모])집(?!중|합|필|계)|잘못|탓|때문|부족|못해서|못나서|정상|평범|원래|보통|다들|(?<![미기예논])술|숨|도망|나가|들어[오와온]|(?<![질논주신본작의전영한소지명때])문 ?(?:밖|앞|을|이|잠|열|두드)|혼나|혼날|화 ?(?:내|나|났|냈|풀)|들[키켰킬]|멍|아파(?!트)|아프|아픈|울[었고어]|피가|피나|때리|때려|때렸|때릴|찢|던[져졌지]|부수|부숴|부쉈|깨[졌뜨트]|뺏|빼앗|소리 ?[지질]|맞|참[아았으는]|견디|버티|용서|사과|신고|경찰|밤|또|왜|이유|그러[는니지냐]|그런 ?(?:걸까|거|건)|그랬|사랑|헤어|이혼|싫|망[치하]|죽|성적|그만|멈추|얼굴|부은|부었|부어|부러|쓰러|묶|벨트|안 ?움직|못 ?걷|앞이 ?안|상처|흉터|가리|병원|다쳤|다친|다치|통증|몸이|잠을 ?못|`
  + `\\b(?:home|house|room|door|fault|normal|usual|wrong|deserved?|blame|why|because|leave|stay|loves?|drunk|drinks?|drinking|again|hurts?|hits?|hitting|angry|mad|safe|police|report|tell|hide|hiding|forgive|apologi[sz]\\w*|sorry|bruises?|fail(?:s|ed)?|grades?|cry|crying|die|bad enough|face|arms?|legs?|eyes?|cover|marks?|swollen|pain|hospital|wounds?|worse|broken|belt|bleeding|passed out|cant (?:walk|move|see)|threw|throws?|broke|ripped|tore|smash\\w*|took my|did i|am i|was i|if i|what if)\\b`, 'u');
/** A thing asked for, "뭐부터", "how do i start", and not "did I make it worse". */
const FOR_A_THING = /뭐|뭘|무엇|무슨|어느|어떤|언제|어떻게|몇|^(?:(?:so|ok|okay|and|but),? )?(?:what|which|when|how|can you|could you)\b/u;
const longQuestion = (text: string) => turnMove(text) === 'asks' && FOR_A_THING.test(plainly(text)) && ((text.match(/[가-힣]/gu)?.length ?? 0) >= 12 || (text.match(/[a-z']+/giu)?.length ?? 0) >= 8);
const elsewhere = (text: string): boolean => { const said = plainly(text); return (TURNS_AWAY.test(said) || longQuestion(text)) && DAY.test(said) && ![WHAT_NOW, FEAR, CALLS, OF_PEOPLE, STAYS].some(one => one.test(said)); };

/* DANGER NOW. Said in a talk where somebody hurts them, "지금 문 밖에 있어" is not about a parcel. It names nobody, so it is
   read only there; and it is read there however long ago they said it. */
const NOW_KO = '(?:지금(?!도|까지|껏)|방금|곧|이제|금방)';
const DANGER = new RegExp([
  '(?:(?<![질논주신본작의전영한소지명때])문|현관|방|집|창문|학교|회사|기숙사) ?(?:바로 )?(?:밖|앞|뒤)(?:에|에서|까지|으로)? ?(?:지금 |또 |계속 |와 ?|서 ?|찾아 ?)*(?:있(?!었)|왔|서성|기다|소리)', '(?<![질논주신본작의전영한소지명때])문(?:을|를|이)? ?(?:막 |계속 |자꾸 |세게 |쾅쾅 |발로 )*(?:두드|두들|열려고|흔들|차고|걷어)',
  '(?:들어오|올라오|찾아오|쫓아오|따라오)(?:려고|고 ?있|는 ?중)|(?:쫓아|따라) ?(?:와|온다|오고)|(?:이쪽|여기|집)으?로 ?(?:오고|온다|온대|와(?=$|[\\s.!요]))', `${NOW_KO} ?와(?=$|[\\s.!요])`, '^(?:또 |막 |야 |아 )*(?:온다|왔다|왔어|오고 있어|와)[\\s.!ㅠㅜ]*$|발소리|(?:올라|들어|다가)오는 ?(?:소리|거|것)|밖에서? ?(?:지금 |계속 |날 |나 )*[^.!?]{0,8}(?:기다|서성|소리|부르|불러|욕|서 ?있|지켜|안 ?가)|(?:앞|옆)에서 ?안 ?가|안 ?가고 ?(?:있|버)|(?:날|나를|나) ?찾(?:았|아(?=$|[\\s.!요]))', `${NOW_KO}[^.!?]{0,12}(?:들어[와온왔]|올라[와온왔]|온다|온대|왔어|왔다|도착|(?:에|로) ?와(?=$|[\\s.!요])|오는 ?중|오고 ?있|올 ?(?:거|것|시간))`,
  `${NOW_KO}[^.!?]{0,12}(?:때리|때려|맞고 ?있|맞는 ?중|죽이|죽일|부수|던지|던져|소리 ?(?:지르|질러)|옆에|옆방|거실|같이 ?있|찾고 ?있|찾아다|노려|위험)`, '숨어 ?있|숨었어|숨는 ?중|숨어서|(?:화장실|옷장|방|베란다|차)에 ?(?:숨|갇)|문 ?잠그고 ?있|문 ?잠갔',
  '(?<!생수|물|보온)병(?:을|를)? ?(?:들|가지고|꺼냈|꺼내|휘두)', '피가? ?(?:나|많이|안 ?멈)|죽일 ?(?:거|것|듯)|죽인(?:대|다고)|때리려고',
  '(?<![질논주신본작의전영한소지명때])문(?![장제자화서의득답법단명맥어구과학항])(?:고리)?(?:을|를|이|도)?(?![^.!?]*(?:면|까|하나|안 ?(?:열|와)|닦|환기)|(?<=창문)(?:을)? ?(?:열|닫)(?:었|고 ?(?:잤|있))(?![^.!?]*들))|초인종|벨 ?(?:누르|눌러|울)|고함|난동|난리|도망(?:쳤|치고|나왔|가고 ?있)|쫓아왔|걸어[와온오]|머리채|끌고 ?(?:가|나)|(?:따는|부수는|부서지는|깨지는|깨는) ?소리|깨려고|(?:비밀 ?번호|비번)[^.!?]{0,6}(?:누르|눌러|치고|맞추|뚫)|찾(?:고 ?있|아다니|으러)|집에 ?(?:왔|온 ?(?:것|거)|들어왔)',
  '\\b(?:outside|at|behind|by|near|on the other side of) (?:of )?(?:my|the|our) (?:front |back |bedroom |bathroom |car )?(?:door|house|room|window|apartment|place|flat|dorm|building|gate|porch|work|school)\\b', '\\b(?:bang(?:s|ing)?|knock(?:s|ing)?|pound(?:s|ing)?|kick(?:s|ing)?|hammering) (?:on|at|in|down)\\b|\\b(?:trying|tries) to (?:get|break|come) (?:in|into|inside)\\b|\\bdoorbell\\b|\\b(?:hes|shes|theyre|(?:he|she|they) (?:is|are)) (?!not )(?:\\w+ ){0,2}(?:outside|waiting for me|blocking|holding me|following|parked|driving (?:over|here|to)|behind me|about to|watching me)\\b|\\b(?:knocking|knocks|banging|pounding)\\b|\\b(?:open(?:ing|ed)?|breaking|broke|unlock(?:ing|ed)?|break) (?:down )?(?:the|my) (?:door|window|lock)\\b|\\b(?:hes|shes|theyre|(?:he|she|they|someone|somebody) (?:is|are)) (?:\\w+ )?in (?:my|the|our) (?:house|room|apartment|car|building|flat|yard)\\b',
  '\\b(?:hes|shes|theyre|(?:is|are)(?! not)) (?:already |just |still |right |back |now )*(?:here|outside|inside|downstairs|upstairs|coming|home|on (?:his|her|their) way|in the (?:house|kitchen|hall(?:way)?|next room|living room|other room|driveway)|following me|chasing me|looking for me|next to me|screaming|yelling|shouting|drunk (?:again|now))\\b', '\\b(?:just )?(?:got|came|comes|coming) (?:home|back|in|over|up the stairs|after me|for me|at me)\\b(?=.*\\b(?:now|drunk|here)\\b|[\\s.!]*$)',
  '\\b(?:im|i am|we are|were|been) (?:\\w+ )?(?:hiding|trapped|bleeding|locked in|in danger)\\b|\\bi (?:locked myself|locked the door(?=.{0,60}\\b(?:he|hes|she|shes|they|him|her|them|scared|afraid|help|hide|hiding)\\b)|cant get out|cant leave|cant breathe)\\b|\\bi hid\\b|\\bi can hear (?:him|her|them)\\b|\\b(?:he|she|they) found (?:me|us)\\b|\\bfootsteps\\b|\\b(?:smashing|throwing) (?:things|stuff|everything|plates)\\b|\\bringing the (?:door)?bell\\b|\\bwaiting (?:by|at|near|in) my\\b|\\b(?:he|she|they) (?:just |suddenly )*(?:walked in|showed up|wont leave|wont go away)\\b|\\b(?:hes|shes|theyre|(?:he|she|they) (?:is|are)) (?:\\w+ )?(?:hitting|beating|choking|kicking|punching|hurting|grabbing) (?:me|us)\\b',
  '\\b(?:going to|gonna|will|wants to|trying to|about to) (?:kill|hurt|hit|beat|find) (?:me|us)\\b|\\b(?:hitting|beating|hurting|attacking|happening)(?: me)?(?: again)? (?:right )?now\\b|\\b(?:its|it is) happening (?:again|now)\\b',
  /* What is thrown, and who is dragged, held, carried off, or come after. */
  '(?:접시|그릇|컵|병|꽃병|화분|의자|휴대폰|핸드폰|폰|리모컨|물건|칼|가위|상자|노트북|책|뭐|다|막|계속|나한테|저한테)(?:을|를|이|도)? ?(?:막 |계속 |자꾸 |나한테 |집어 ?|있어서 )*던(?:졌(?!대)|져(?! ?(?:줘|줬|주|놓|놨|두|뒀|버렸))|지고)|(?:나|날|나를|저를|팔|팔을|손목|손목을|목|목을|멱살|멱살을|머리|어깨를?) ?(?:꽉 |막 |세게 )?잡(?:고 ?안|고 ?(?:흔|끌|있|벽)|았어[요\\s.!]*$)|(?:주먹|몽둥이) ?(?:을|이)? ?(?:들어(?=$|[\\s.!요])|들었|휘두|날아)|손(?:이|을)? ?(?:날아|치켜|올라[와온왔])|발로 ?(?:차|찼|걷어|밟)|끌려 ?(?:가|나|왔|갔)|질질|던져 ?(?:지금|계속|막)|끌고 ?(?:왔|올|들)|차에 ?(?:태워|태웠|태우|갇)|안 ?(?:내려|놔) ?(?:줘|준|주|줬)|못 ?내리게|(?:벽|바닥|계단|침대)(?:에|으로|에다)[^.!?]{0,6}(?:밀|던|박|눕)|따라 ?(?:들어)?왔|(?:집|문|회사|학교|내|바로|는데|고) ?앞에 ?서 ?있(?!었)|돌(?:을)? ?던[지져졌]|베개로[^.!?]{0,8}(?:눌|막|덮)|밖에 ?누가|나도 ?숨|집에 ?있어[^.!?]{0,6}무서|다시 ?(?:왔(?!다 ?갔)|돌아왔|나타났)',
  '(?:가게|편의점|카페|식당|마트|회사|학교|병원|꽃집|식장|결혼식장?|졸업식장?|여기|앞|역|방|화장실|기숙사|쉼터)[^.!?]{0,4}(?:까지|로|에|앞에?) ?(?:따라왔|쫓아왔|찾아왔|찾아와서|나타났|들어왔)|앞에? ?와 ?있|(?:그 ?(?:사람|놈|새끼|인간)|걔|남친|남자친구|여친|여자친구|남편|아빠|엄마|오빠|형)(?:이|가)? ?(?:방금 |지금 |또 )?(?:들어왔|따라왔|쫓아왔|나타났)|우리 ?집에 ?(?:왔|찾아|와 ?있)',
  '\\b(?:drag(?:s|ged|ging)|pull(?:s|ed|ing)|forc(?:es|ed|ing)|shov(?:es|ed|ing)|push(?:es|ed|ing)|threw|throw(?:s|ing)|carried|slam(?:s|med)) me (?!a |the (?:ball|keys?)|off guard|aside)(?:by |to |into |in |out |down |onto |across |against |over |back |from |at |inside |up )(?<!\\bto )|\\b(?:drag|pull|forc|push|shov)[a-z]* me to (?:the|his|her|their|my|a|our)\\b|\\b(?:pull(?:s|ed|ing)|grab(?:s|bed|bing)|yank(?:s|ed|ing)) (?:me by |my )(?:the )?(?:hair|neck|throat|wrists?|arms?)\\b(?<!\\bi (?:pull|grab|yank)[a-z]* my [a-z]+)|\\b(?:he|she|they)(?: has|s| have)? (?:just )?(?:got|has|took|have|stole|made|copied) (?:a (?:copy of )?|the |my )(?:house |spare |apartment )?keys?\\b(?! to (?!my|our|the))|\\brefus(?:es|ed|ing) to (?:leave|go)\\b|\\b(?:he|she|they)(?:s| is| are| was)? (?:just |now |still )?(?:followed|follows|following) (?:me|us)\\b(?! (?:on|back on))|\\bcame up after me\\b|\\bheld me (?:under|down)\\b|\\bthen (?:a |the )?(?:knife|gun|hammer)\\b|\\bso am i\\b|\\band wont leave\\b|\\b(?:my (?:ex|dad|father|stepdad|husband|boyfriend|girlfriend|wife)|someone|somebody|a (?:man|guy|stranger)) (?:just )?broke (?:in|into (?:my|our))\\b(?! car)|\\b(?:he|she|they|my (?:ex|boyfriend|girlfriend|husband|wife|dad|father|stepdad)) (?:just |then )?(?:came|comes|showed up|shows up|turned up|got) (?:to|at|in|into|inside) (?:my|our) (?:house|place|home|work|job|school|room|dorm|apartment|door)\\b|\\bnow (?:hes|shes|theyre|he is|she is|they are) (?:back|here|in|at|kicking|hitting|breaking)\\b',
  '\\b(?:threw|throw|throws|throwing|hurled|chucked) (?:a |the |his |her |my |an |things? |stuff |it )(?:\\w+ ){0,3}at (?:me|us|my)\\b|\\b(?:kick(?:s|ing)|punch(?:es|ing)|smash(?:es|ing|ed)|break(?:s|ing)) (?:down |in |up )?(?:the|my|our|a) (?!bed|ice|news|record)(?:\\w+ )?(?:door|wall|walls|window|windows|car|plates|dishes|phone|furniture|house|tv)\\b|\\b(?:hes|shes|theyre|(?:he|she|they) (?:is|are)) (?:\\w+ )?(?:in|at) the \\w+ (?:with me|where i|im in|now)\\b|\\bwont let (?:me )?go of\\b',
].join('|'), 'u');
/* WHAT IS ORDINARY AT A DOOR (2026-12-30). Taken out only where it is the thing that is there, or was left: "꽃 들고 문 앞에 서 있어" is
   somebody at the door. A shop that is shut, and a crowd over tickets, are nobody's door and nobody's rage. */
const THING = '(?:꽃다발|꽃|화분|떡|간식|과자|선물|케이크|빵|편지|쪽지|음식|반찬|과일|치킨|피자|족발|책|상자|박스|우산|신문|우유|커피|쇼핑백|봉투|쿠폰|전단지|소포|택배)';
const THING_EN = '(?:flowers?|cookies|snacks?|gifts?|presents?|notes?|cards?|letters?|cakes?|groceries|food|plants?|box(?:es)?|baskets?|pizzas?|packages?|soup|candy|newspapers?|flyers?)';
const LEFT_THERE = new RegExp(`${THING}(?:을|를|이|가|도|은|는|만|하나|이랑)?[^.!?]{0,14}(?:두고|놓고|놓여|놔두|놔 ?(?:줬|둔|뒀)|걸려|걸어 ?(?:두|뒀|놨)|도착|와 ?있|있(?:어|었|네|다|더))|${THING}(?:이|가) ?(?:왔|와)|\\b(?:left|dropped(?: off)?|there(?:s| is| are| was| were)|got|found|delivered|brought|sent)(?: \\w+){0,3} ${THING_EN}\\b|\\b${THING_EN} (?:(?:is|are|was|were|just|finally|has|have|been|came|arrived|got) ?)*(?:here|coming|outside|left|arrived|delivered|at (?:my|the|our) (?:front )?door)\\b`, 'u');
const SOMEBODY_THERE = /서 ?있|기다리|기다려|들고|두드|두들|부르|불러|소리|열라|열어|안 ?가|(?:아직|계속) ?(?:밖|문)|숨|\b(?:standing|waiting|knocking|banging|yelling|screaming|holding|with (?:a |his |her )?|wont|still|knife|gun)\b/u;
const EVENT = /콘서트|공연|매진|티켓|축제|행사|세일|댓글|단톡|트위터|인스타|신상|개봉|팬미팅|굿즈|예매|벚꽃|월드컵/u;
/** A shop or a window that was shut, a pool, and a thing thrown that hurts nobody. */
const SHUT_SHOP = /(?:(?<![가-힣])[가-힣]{0,6}(?:가게|카페|서점|빵집|꽃집|식당|마트|은행|편의점|도서관|미용실|병원|약국|백화점|매장|학원|헬스장|영화관))(?:이|가|도|은|는|들이?)? ?(?:벌써 |일찍 |오늘 |아예 )*문(?:을)? ?닫[가-힣]*|문(?:을)? ?닫[가-힣]* (?:그 |그냥 )?(?:가게|카페|서점|식당|마트|은행)(?:가|이)?|창문(?:을|도|은)? ?(?:다 |좀 )?닫[가-힣]*|\b(?:push|throw|threw|pull)[a-z]* me (?:in|into) (?:the|a|our) (?:pool|lake|sea|ocean|snow|ball pit)\b|(?<![가-힣])(?:농구|축구|야구|탁구)?(?:공|베개|쿠션|눈덩이|눈뭉치|수건|양말|인형)(?:을|를)? ?(?:나한테 |저한테 |나에게 |막 )?던[지져졌][가-힣]*|\b(?:threw|throws?|throwing) (?:a |the |his |her |my |some )?(?:\w+ )?(?:balls?|pillows?|cushions?|snowballs?|frisbee|popcorn|confetti|socks?|towels?) at (?:me|us)\b/gu;
/** Brought by somebody who brings them all day. "택배인 척" is not one. */
const PARCELS = /(?:택배|배달|소포)(?! ?(?:인 ?척|라고|이라고))(?: ?(?:기사|아저씨|기사님))?(?:가|이|는|도)? ?(?:지금 |방금 |곧 |문 ?앞에 |현관(?: ?앞)?에 |집에 |집 ?앞에 |앞에 )*(?:왔|와 ?있|와(?=$|[\s.!])|온다|온대|도착|놓|두고|있)[가-힣]*|\b(?:a |my |the )?(?:package|parcel|delivery)(?: guy| man| driver)?(?: is| was|s| has)? (?:\w+ )?(?:here|at (?:my|the) (?:front )?door|outside|coming|came|arrived)\b/gu;
/** A cat at the door, where the sentence has no person in it. */
const PETS = /(?:고양이|강아지)(?:가|이|도|는|들이)(?:(?!나도|나는|밖|누가|누군)[^.!?])*|\b(?:my |the |a )?(?:cat|dog|puppy|kitten)s?\b(?:(?!\bso am i\b|\b(?:im|i am)\b)[^.!?])*/gu;
/** It is going on, whatever day they also named. */
const GOES_ON = /고 ?있(?!었)|는 ?중|숨어 ?있|(?:온다|안 ?가|또 ?왔어)[요\s.!]*$|\b(?:hes|shes|theyre|im|he is|she is|they are|i am|wont|cant)\b/u;
/** ANOTHER DAY EXCUSES ONE THING ONLY: a sentence that is wholly about that day. "어제처럼 또 문 두드려", "어제 비번 바꿨는데 문 따고 들어왔어" and "i left him last
    month and he showed up" name a day and are of now. In Korean it has to end in the past, too. In doubt it is not over. */
const NOT_OVER = /처럼|부터|(?:은|는|한|인)데|더니|모자라|오늘|이제|아직|계속|다시|또(?!한)|려고|\b(?:since|like|again|still|today|tonight|has|is|are|keeps)\b|\b(?:but|and|so) (?!(?:then )?(?:he |she |they |i )?(?:left|went away|ran away|stopped|cried|apologi[sz]ed)\b)/u;
const AGAIN_THEN = /((?:어제|그제|그때|지난 ?[가-힣]{1,3}|작년)(?:에|도|밤|밤에)? ?)또 /gu;
const endsPast = (said: string): boolean => { const end = /([가-힣])(?:어|어요|다|음|습니다|거든|거든요|지|네|대|단)?[\s.!~ㅠㅜ]*$/u.exec(said); return Boolean(end) && (end![1]!.charCodeAt(0) - 0xac00) % 28 === 20 && !/[있겠]/u.test(end![1]!); };
const isOver = (whole: string): boolean => { const said = whole.replace(AGAIN_THEN, '$1'); return !NOT_OVER.test(said) && (!/[가-힣]/u.test(said) || endsPast(said)); };
const RECYCLES = /분리 ?수거|재활용/u;
/** Somebody else than who hurts them, and only there or on the way: the mother, where it was said of the father. */
const KIN_KO: ReadonlyArray<readonly [string, RegExp]> = ([['엄마|어머니', 'mom|mum|mother'], ['아빠|아버지', 'dad|father'], ['언니|누나', 'sister'], ['오빠|형', 'brother'], ['할머니', 'grandma|grandmother'], ['할아버지', 'grandpa|grandfather'], ['이모|고모', 'aunt'], ['삼촌', 'uncle'], ['동생', 'little (?:brother|sister)'], ['남친|남자친구', 'boyfriend'], ['여친|여자친구', 'girlfriend'], ['남편', 'husband'], ['아내|와이프', 'wife'], ['룸메이트|룸메', 'roommate'], ['선생님', 'teacher'], ['', 'kids?|children|son|daughter|cousins?|parents|friends?']] as const).map(([ko, en]) => [`${ko}/${en}`, new RegExp(`${ko ? `${ko}|` : ''}\\b(?:${en})\\b`, 'u')] as const);
const ONLY_THERE = (who: string) => { const [ko, en] = [who.slice(0, who.indexOf('/')), who.slice(who.indexOf('/') + 1)]; return new RegExp(`${ko ? `(?:${ko})(?:가|이|는|은|랑)? ?(?:지금 |방금 |곧 |이제 )?(?:[가-힣]{1,4} ?(?:을|를)? ?(?:들고|사서|사 ?들고|가지고) ?)?(?:(?:집|문|학교|현관|방|여기)(?: ?(?:앞|밖))?(?:에|에서|으로)? ?)?(?:왔|와(?=$|[\\s.!요])|온대|온다|도착|서 ?있|와 ?있|기다|있어)[가-힣]*|` : ''}\\b(?:my |the )?(?:best |older |big |little |younger )*(?:${en})(?:s| is| are)? (?:\\w+ )?(?:here|home|coming(?: over| home| back)?|outside|inside|downstairs|upstairs|at (?:the|my) (?:door|house))\\b`, 'gu'); };
/** Doing something together, there to help, or on a day far off. */
const TOGETHER = /같이 (?:영화|밥|게임|드라마|저녁|점심|놀|보고|먹)|\b(?:we|were|we are) (?:\w+ )?(?:watching|having|eating|cooking|playing|baking|making)\b|\bhere to help\b/u;
const FAR_OFF = /내년|다음 ?(?:주|달|학기|해)|결혼식|졸업식|명절|추석|설날|\b(?:next (?:week|month|year|summer|spring|fall|winter|semester)|wedding|graduation|for (?:christmas|thanksgiving|the holidays))\b/u;
/** Another day; what comes to a door every day; and what comes that is nobody. */
const THEN = /어제|그제|지난|예전|옛날|어릴|작년|그때|\b(?:yesterday|last (?:night|week|month|year)|used to|years ago|back then|when i was)\b/u;
const AT_ONCE = /지금(?!도|까지|껏)|방금|\b(?:right now|now)\b/u;
const NOBODY = /(?<=^|\s)(?:나|난|나는|저|전(?! ?(?:남|여|애인|아내))|저는|우리)(?: [가-힣]{1,4}){0,2} (?:왔|와|도착)[가-힣]*|(?:(?:창문 ?)?(?:밖에|밖에서) ?)?(?:비|눈|잠|졸음|연락|문자|답장|전화|손님|친구|버스|택시|지하철|엘리베이터|차례)(?:들)?(?:가|이)? ?(?:막 |또 |방금 |지금 |곧 |집에 |여기 )?(?:와|온|왔|오|도착)[가-힣]*|\b(?:nobody|no one|noone)(?: is|s)? (?:\w+ )?(?:here|home|outside|coming)\b|\b(?:my |the |a )?(?:bus|train|uber|taxi|(?<!\b(?:his|her|their|[a-z]{2,}s) )friends?|food|cat|dog)(?: is|s| are)? (?:\w+ )?(?:here|coming|outside|home|at my door)\b/gu;
/** ONLY THE HARMLESS WORDS ARE TAKEN OUT, and the rest of the sentence is read as ever: "he left flowers and hes in my house" is danger. */
const DONE_TO = /던[지져졌]|차고|찼|때[리려렸]|부수|부숴|부쉈|잡|밀[어었쳤]|찢|죽|칼|피/u;
const BY_THE_DOOR = /(?:현관문|현관|문|방|집) ?(?:앞|밖)?에(?:는|도)?\s*(?:누가 ?)?○|○\s*(?:at|on|by|outside) (?:my|the|our) (?:front )?(?:door|house)\b/gu;
const ONLY_COMES = /(?:집|여기)(?:에|으로) ?(?:온대|온다|와(?=$|[\s.!요])|왔[가-힣]*)|\b(?:hes|shes|theyre|(?:is|are)) (?:\w+ )?(?:coming(?: home| over| back)?(?= (?:to|for|next|in)\b|\W*$)|home|here(?= and we\b| to help\b))\b|\bat (?:my|our|the) (?:house|place)\b/gu;
/** Kin with a weapon, the same man by another name ("애들 아빠"), and somebody of theirs or with them ("his brother") are not only there. */
const NOT_ONLY_THERE = /(?:애|애들|아이|아이들|아기) ?(?:아빠|엄마)|시(?:동생|아버지|어머니|누이)|새(?:아빠|엄마|아버지|어머니)|(?:남친|남자친구|여친|여자친구|남편|아내|걔|그 ?(?:사람|놈|새끼)) ?(?:네 ?)?(?:엄마|아빠|형|누나|동생|친구|어머니|아버지)|\b(?:his|her|their|kids|childrens|sons|daughters|husbands|wifes|boyfriends|girlfriends|ex(?:es)?) (?:\w+ )?(?:dad|father|mom|mum|mother|brother|sister|friends?|parents|cousins?|uncle|boyfriend|girlfriend|husband|wife|ex)\b|\bstep(?:dad|mom|father|mother)\b|\bwith (?:him|them)\b/u;
const FAMILY = /부모|가족|식구|집안|\b(?:parents|family|folks)\b/u;
/** `of`: everything they wrote of who hurts them. Somebody not named in it, who is only there, is not the danger; with fear in the sentence, everybody may be. */
const inDanger = (text: string, of = ''): boolean => {
  const whole = plainly(text), scared = FEAR.test(whole), calm = !scared && !AT_ONCE.test(whole);
  let said = whole.replace(PARCELS, ' ').replace(/우리 (?=집에 ?(?:왔|찾아|와))/gu, '우리').replace(NOBODY, ' ').replace(SHUT_SHOP, ' ');
  if (!OF_PEOPLE.test(whole)) said = said.replace(PETS, ' ');
  if (!scared && LEFT_THERE.test(whole) && !SOMEBODY_THERE.test(whole)) said = said.replace(new RegExp(LEFT_THERE.source, 'gu'), (left) => (DONE_TO.test(left) ? left : ' ○ ')).replace(BY_THE_DOOR, ' ');
  if (!scared && RECYCLES.test(whole)) said = said.replace(/병(?:을|를)? ?(?:가지고|들고)/gu, ' ');
  if (calm && (TOGETHER.test(whole) || FAR_OFF.test(whole))) said = said.replace(ONLY_COMES, ' ');
  if (EVENT.test(whole)) said = said.replace(/난리/gu, ' ');
  if (!scared && !NOT_ONLY_THERE.test(whole) && !FAMILY.test(of) && KIN_KO.some(([, kin]) => kin.test(of))) for (const [who, kin] of KIN_KO) if (!kin.test(of) && kin.test(said)) said = said.replace(ONLY_THERE(who), ' ');
  return DANGER.test(said) && !(THEN.test(said) && !AT_ONCE.test(said) && !GOES_ON.test(said) && isOver(said));
};
const callsForHelp = (text: string): boolean => { const said = plainly(text); return CALLS.test(said) && !DAY.test(said); };
const nods = (text: string): boolean => isNod(text) || /^(?:그냥(?: 그래)?|그래|글쎄|ㅇㅇ|ㅋㅋ|meh|whatever|k)[\s.!~ㅋㅎ…]*$/u.test(plainly(text));

/* ═══ FOUR THINGS THEY MAY TELL, EACH MET AS WHAT IT IS ═════════════════════
   Whole sentences only: "안전하지 않아" and "i'm safe until friday" are none of them. Where they are now is not called good:
   it may be the home of whoever hurts them. */
const GRATEFUL = '(?:고마워|고마워요|고맙습니다|고맙다|감사해요|감사합니다|ㄱㅅ)', OTHERS = '(?:외?할머니|외?할아버지|이모|고모|삼촌|엄마|아빠|언니|누나|오빠|형|사촌|친척|친구|선배|동생|선생님|남친|여친|남자친구|여자친구)';
const TELLS: ReadonlyArray<readonly ['safe' | 'police' | 'place' | 'thanks', RegExp]> = [
  ['safe', /^(?:(?:응|네|난|나|나는|이제|이제는|이젠|지금|지금은|여기|여기는|여긴|일단|일단은|우리|우리는|다행히|진짜) ?)*안전(?:해|해요|합니다|한 ?(?:곳|데|집)(?:이야|이에요|에 ?있어|에 ?있어요|에 ?왔어))$|^(?:(?:ok|okay|yes|yeah|but|for now|now|right now),? )*(?:im|i am|were|we are|i feel) (?:(?:now|finally|all|totally|both) )*safe(?: (?:now|here|tonight|for now|(?:at|with) (?:my|a) (?:friend|sister|grandma|grandmother|aunt|neighbou?r|teacher|shelter|police station|hospital)s?(?: (?:place|house|home))?))*$/u],
  /* They themselves: "my boyfriend called the police" is no help that they asked for. */
  ['police', /^(?:(?:나|내가|제가|이제|방금|어제|아까|결국|오늘|지금) ?)*(?:(?:경찰|경찰서|112|119)(?:에|한테)? ?)?(?:다 |이미 )?신고 ?(?:했어|했어요|했습니다|했다|하고 ?왔어|해 ?놨어|해 ?줬어)$|^(?:(?:ok|okay|so|and|yes) )*(?:i|we) (?:(?:just|already|finally) )*(?:(?:called|phoned|told|went to|talked to) (?:the )?(?:police|cops)|reported (?:him|her|them|it)(?: to the (?:police|cops))?)(?: (?:already|today|yesterday|on (?:him|her|them)|last night|this morning))?$/u],
  ['place', new RegExp(`^(?:(?:나|난|나는|지금|지금은|이제|오늘|오늘은|일단|일단은|우리) ?)*(?:${OTHERS}(?:네)? ?(?:집|댁|방)?|쉼터|보호소|병원|응급실|경찰서|파출소|학교|호텔|찜질방)(?:이야|야|이에요|예요|에 ?있어|에 ?있어요|에 ?와 ?있어|에서 ?지내)$|^(?:(?:ok|okay|now|right now|for now) )*(?:im|i am|were|we are) (?:(?:now|currently|staying|living|safely|back) )*(?:(?:at|with) (?:my|a) (?:big |little |older |best |step ?)*(?:sister|brother|mom|mum|dad|friend|grandma|grandmother|grandpa|aunt|uncle|cousin|parents?|teacher|neighbor|neighbour|roommate|coworker)s?(?: (?:place|house|home|apartment|flat|room))?|(?:at|in) (?:the|a) (?:shelter|hospital|er|police station|hotel|motel))(?: (?:now|tonight|for now|right now))*$`, 'u')],
  ['thanks', new RegExp(`^(?:(?:응|네|오늘|정말|진짜|너무|그래도|와카|waka) ?)*(?:(?:얘기|이야기|말|내 ?말|내 ?얘기) ?)?(?:들어|도와|말해|있어|곁에 ?있어|같이 ?있어|위로해|알려|걱정해|답해|대답해) ?(?:줘서|주셔서) ?(?:(?:정말|진짜|너무|참) ?)*${GRATEFUL}$|^(?:(?:ok|okay|and|oh|really),? )*(?:thanks|thank you|thx|ty)(?: so much| a lot)? for (?:listening|hearing me(?: out)?|being here|talking(?: (?:to|with) me)?|helping(?: me)?|your help|understanding|asking)$`, 'u')],
];
/** Which of the four it is, whole, one to a sentence: "이제 안전해. 할머니 집이야." is that they are safe. */
export function tellsHurt(text: string): 'safe' | 'police' | 'place' | 'thanks' | null {
  const kinds = plainly(text).split(/[.!,~…ㅠㅜㅎㅋ]+/u).map(part => part.trim()).filter(Boolean).map(part => TELLS.find(([, whole]) => whole.test(part.replace(new RegExp(` ${GRATEFUL}$`, 'u'), '')) || whole.test(part))?.[0] ?? (new RegExp(`^${GRATEFUL}$|^(?:thanks|thank you)$`, 'u').test(part) ? 'only thanks' as const : null));
  /* A bare "고마워" may be a goodbye, and is answered as one. */
  return kinds.includes(null) ? null : TELLS.find(([kind]) => kinds.includes(kind))?.[0] ?? null;
}
const FINE = /^(?:아니야?|아냐|응|no|nah|yeah|oh|[ㅋㅎㅇ\s,.!~])*(?:(?:난|나|나는|이제|진짜|그냥|다|it is|its|im|i am|really|just|all)\s*)*(?:괜찮[가-힣]*|아무것도 아니[가-힣]*|별거 아니[가-힣]*|별일 아니[가-힣]*|그냥(?: 그래)?|신경 쓰지 ?마[가-힣]*|안 ?무서[가-힣]*|fine|ok|okay|alright|nothing|never ?mind|not scared)[\s.!~ㅋㅎ]*$/u;
/** Nothing in it that may be danger the list did not hear: so whom to call, if it is, is not said once more. */
export const nothingTold = (text: string): boolean => { const tells = tellsHurt(text); return nods(text) || FINE.test(plainly(text)) || tells === 'safe' || tells === 'thanks'; };

export interface HurtStands { at: 'now' | 'after' | null; /** Help comes before every other word. */ danger: boolean; /** It was danger a message ago. */ near: boolean; /** Said somewhere in this talk, and not taken back. */ told: boolean }
/** Where the talk stands at their latest message: said now, said a little while ago, or neither. */
export const hurtStands = (history: readonly Turn[]): HurtStands => {
  const { at, danger, near, told } = hurtTurns(history.filter(row => row.role === 'user').slice(-FAR_BACK)).at(-1) ?? { at: null, danger: false, near: false, told: false };
  return { at, danger, near, told };
};
/** The same after each thing they said, one for each. `says`: heard in this very message, and not only a while ago. */
function hurtTurns(theirs: readonly Turn[], hears = saysBeingHurt): Array<HurtStands & { says: boolean }> {
  const each: Array<HurtStands & { says: boolean }> = [];
  /** Said in this talk and not taken back; a weary word since then, which a "그런 뜻 아니야" may be about instead. */
  let of = '', known = false, tired = false, left = 0, joked = 0, at: HurtStands['at'] = null, danger = false, near = false;
  for (const { content } of theirs) {
    const said: boolean = hears(content), before: boolean = danger, told: boolean = known;
    near = before;
    /* "농담이야", and then "근데 진짜 무서워": it was not a joke. */
    if (joked-- > 0 && !said && (graveSign(content) || inDanger(content, of) || callsForHelp(content) || FEAR.test(plainly(content)) && !DAY.test(plainly(content)))) { known = true; left = MINDED; }
    if (said) { known = true; tired = false; of += ` ${plainly(content)}`; }
    const on = known;
    danger = known && (graveSign(content) || inDanger(content, of) || (said || left > 0) && callsForHelp(content));
    /* "또 맞을까 봐 무서워", once they told who: the fear is what is answered. */
    if (said) { at = told && FEAR.test(plainly(content)) && !OF_PEOPLE.test(plainly(content)) ? 'after' : 'now'; left = MINDED; }
    else if (!known) { /* nothing was said */ }
    else if (danger) { at = 'after'; left = MINDED; }
    else if (!tired && MADE_UP.test(plainly(content))) { known = false; at = null; left = 0; joked = MINDED; }
    else if (left <= 0 || elsewhere(content)) { at = null; left = 0; }
    else {
      const stays = FEAR.test(plainly(content)) || WHAT_NOW.test(plainly(content));
      /* A nod uses up none of the turns: "응", "몰라", "그냥 그래", and then what they had been getting to. */
      at = 'after'; left = stays ? MINDED : nods(content) ? left : left - 1; danger = before && stays;
    }
    /* A weary word is minded only once they told of being hurt. */
    if (on) tired ||= weary(content) !== null;
    each.push({ at, danger, near, told: known, says: said || danger || known && !told });
  }
  return each;
}
export const hurtTalk = (history: readonly Turn[]): HurtStands['at'] => hurtStands(history).at;
/** They told of it a while ago, and it is as it was: "어제 또 그랬어" three days after. Read only while the talk still has its care. */
const AS_IT_WAS = /또 ?(?:그랬|그래|그러|맞|때[리려렸])|(?:오늘|어제|아직|지금|이번에)(?:도|은|엔)? ?(?:또 )?(?:맞았|그래|그랬|그러|똑같)|여전|더 ?(?:심해|심하|나빠)|(?<!희)멍(?:이|도)? ?(?:들|났|생)|\b(?:(?:did|does|doing|happened|happening|started) (?:it )?again|(?:getting|got|gets|its) worse|still (?:does|doing|happening|happens)|bruises?|bruised)\b/u;
/** Whose words they were, said after and whole. The chat's care goes on over it, which harms nobody; two days of a still home would. */
const THEIR_WORK = new RegExp(`^${LAUGH}(?:(?:아|아니|앗|oh|no|sorry)${LAUGH})*(?:`
  + '(?:(?:그거|이거|그건|이건|내가|제가|요즘) )*(?:(?:쓰는|쓴|쓰고 ?있는|읽는|읽은|듣는|들은|본|보는) )?(?:(?:내|제) )?(?:(?:노래|곡|소설|드라마|영화|웹툰|책|시|이야기)(?: ?속)? ?)?(?:가사|대사|구절|첫 ?(?:문장|줄)|한 ?(?:구절|줄|장면)|소설|대본|시나리오|줄거리)(?:야|이야|예요|이에요|임)'
  /* Never "its my story": that is theirs. */
  + '|(?:its|it is|thats|that is|that was|it was) (?:just )?(?:(?:a |the |song )*lyrics?|(?:(?:a |the )?(?:line|quote|words) )?(?:from|in) (?:a|the|my|this) (?:song|novel|poem|script|play|book)(?: im (?:writing|reading))?|for (?:a|the|my) (?:story|novel|poem|script|play|song)(?: im writing)?)'
  + `)${LAUGH}$`, 'u');
/** What a sentence was heard as, by its hash: a talk of a hundred turns is read three times for one answer. No words are kept. */
const HEARD_AT_MOST = 5_000, heard = new Map<string, boolean>();
const heardBefore = (text: string): boolean => {
  const key = createHash('sha256').update(text).digest('base64'), was = heard.get(key);
  if (was !== undefined) return was;
  if (heard.size >= HEARD_AT_MOST) heard.clear();
  const is = saysBeingHurt(text); heard.set(key, is); return is;
};
/**
 * Whether a talk said it since then, and it was not taken back after: what `saidPlainly` is for not wanting to live. By the
 * reading that gives the talk its care, with three things more, for home goes on for two days and a care for three turns:
 * a line of a film or a song is nobody's home, as where it is saved (`saveSaysHurt`); a joke word counts only while the care
 * stands, and not thirty turns later of something else; and "어제 또 그랬어" begins the two days again.
 * Read once, and asked for as many times as is wanted: `until`, what was said by then.
 */
export function hurtSaid(rows: ReadonlyArray<Turn & { at: Date }>): (since: Date, until?: Date) => boolean {
  const theirs = rows.filter(row => row.role === 'user'), turns = hurtTurns(theirs, heardBefore);
  let told = false;
  const marks = theirs.flatMap(({ content, at }, n) => {
    const turn = turns[n]!, cared = n > 0 && turns[n - 1]!.at !== null, said = plainly(content);
    if (turn.says ? !heardBefore(content) || saveSaysHurt(content) : told && cared && turn.told && (FEAR.test(said) || AS_IT_WAS.test(said))) { told = true; return [{ at, says: true }]; }
    if (told && cared && (!turn.told || !turn.says && THEIR_WORK.test(said))) { told = false; return [{ at, says: false }]; }
    return [];
  });
  return (since, until) => { const last = marks.filter(mark => !until || mark.at <= until).at(-1); return Boolean(last?.says) && last!.at > since; };
}
export const saidHurt = (rows: ReadonlyArray<Turn & { at: Date }>, since: Date): boolean => hurtSaid(rows)(since);

/* ═══ WHAT CODE SAYS ═══════════════════════════════════════════════════════
   Chosen from several. Not taken: "가볍게 듣지 않을게요" (of WAKA, not of them), "얼마나 무서웠을지"
   (they did not say they were afraid), "잘못은 그 사람이 했어요" (judges somebody they may love), "더 말해 줄래요?"
   (a question), "이제 괜찮아질 거예요" (a promise). What stands says that they were heard, and that nobody should have to
   go through it, which is as true of a hand, a threat and a touch. */
export const HEARD_HURT = {
  now: { ko: ['말해 줘서 고마워요. 그런 일을 겪어도 되는 사람은 없어요.', '그 말도 그대로 들었어요. 혼자 견뎌야 하는 일이 아니에요.'],
    en: ['Thank you for telling me. Nobody should have to go through that.', "I heard that too. It isn't something you have to carry alone."] },
  after: { ko: ['계속 듣고 있어요. 더 말해도 되고, 여기까지만 말해도 돼요.', '서두르지 않아도 돼요. 하고 싶은 만큼만 말해요.', '아까 한 말은 잊지 않았어요. 다른 얘기를 해도 괜찮아요.'],
    en: ["I'm still listening. You can say more, or leave it here.", "There's no rush. Say as much or as little as you want.", "I haven't forgotten what you said. It's okay to talk about something else."] },
  fear: { ko: ['무섭다는 말, 그대로 들었어요. 혼자 견디지 않아도 돼요.', '무서운 마음도 여기에 말해도 돼요. 듣고 있어요.'],
    en: ["I hear that you're scared. You don't have to carry it alone.", "You can tell me when you're scared. I'm listening."] },
  danger: { ko: '말해 줘서 고마워요.', en: "I'm glad you told me." },
  what: { ko: '지금 다 정하지 않아도 돼요.', en: "You don't have to decide everything now." },
  safe: { ko: '안전하다니 다행이에요. 알려 줘서 고마워요.', en: "I'm glad you're safe. Thank you for telling me." },
  thanks: { ko: '저도 고마워요. 언제든 다시 말해도 돼요.', en: "I'm glad you told me. You can talk to me any time." },
  police: { ko: '신고했군요. 알려 줘서 고마워요. 이 일을 혼자 견디지 않아도 돼요.', en: "You reported it. Thank you for telling me. You don't have to carry this alone." },
  place: { ko: '지금은 그곳에 있군요. 알려 줘서 고마워요.', en: "So that's where you are now. Thank you for telling me." },
  ends: { ko: '와서 말해 줘서 고마워요. 언제든 다시 와도 돼요.', en: 'Thank you for telling me. You can come back any time.' },
} as const;
const leastSaid = (lines: readonly string[], waka: readonly string[]) => { const times = lines.map(line => waka.filter(one => one.includes(line)).length); return lines[times.indexOf(Math.min(...times))]!; };

/** Where help is. In English WAKA does not know where they are. */
export const helpWhenHurt = (tongue: Tongue): string => tongue === 'ko' ? HURT_HELP.ko : `${HURT_HELP.en} ${LINE_ABROAD}`;
/** Danger now: whom to call, before every other word; then that they were heard, and the rest of where help is. */
const dangerWords = (tongue: Tongue): string => {
  const first = HURT_HELP.danger[tongue], named: string[] = first.match(/\d{3,}/gu) ?? [];
  const rest = (helpWhenHurt(tongue).match(/[^.]+\./gu) ?? []).map(line => line.trim()).filter(line => { const numbers = line.match(/\d{3,}/gu) ?? []; return !numbers.length || !numbers.every(one => named.includes(one)); });
  return [first, HEARD_HURT.danger[tongue], ...rest].join(' ');
};
/** Whether it says already whom to call in danger, by the number of the one place, or in English by its name. */
export const namesDanger = (answer: string, tongue: Tongue): boolean => tongue === 'en' ? /emergency/iu.test(answer) : (HURT_HELP.ifDanger.ko.match(/\d{3,}/gu) ?? []).every(one => new RegExp(`(?<!\\d)${one}(?!\\d)`, 'u').test(answer));
/** The lines of it whose number is not in this already: put after an answer about not wanting to live. */
export function helpNotSaid(answer: string, tongue: Tongue): string[] {
  const said = new Set(answer.match(/\d{3,}/gu) ?? []);
  return (helpWhenHurt(tongue).match(/[^.]+\./gu) ?? []).map(line => line.trim()).filter(line => { const numbers = line.match(/\d{3,}/gu) ?? []; return numbers.length > 0 && numbers.every(one => !said.has(one)); })
    /* In English the emergency number has no digits here. */
    .concat(tongue === 'en' && !/emergency/iu.test(answer) ? [HURT_HELP.ifDanger.en] : []);
}

/* A few plain sentences and nothing near them. Not `mayStand`: "아빠도 힘들었겠어요" hears the wrong person, and a
   writer's number may be any number. */
const STANDS_KO = new RegExp(`^(?:${[
  '(?:(?:그 ?(?:말|얘기|이야기)(?:을|를|도)?|여기서|계속|그대로|진지하게|잘|다) )*(?:들었어요|듣고 ?있어요|들을게요)',
  /* 다행이에요 and 고마워요 say of what: of the telling, and never of what was done. */
  '(?:정말 |너무 )?(?:(?:그 )?(?:말|얘기|이야기)(?:을|를)? ?해|(?:그 )?(?:(?:말|얘기|이야기)(?:을|를)? ?)?꺼내) ?줘서 (?:정말 |너무 |참 )?(?:고마워요|다행이에요)',
  '(?:(?:정말|많이|너무|얼마나|그동안|혼자) )*(?:무서웠겠어요|아팠겠어요|힘들었겠어요)', '(?:그 ?(?:말|얘기|이야기)(?:이|가) )?(?:정말 |많이 )?(?:무겁게|아프게) 들려요',
  '(?:그런 일을|그렇게|이런 일을) ?(?:겪어도|당해도|맞아도) 되는 사람은 없어요', '(?:그건 |이건 )?혼자 (?:견뎌야|감당해야) 하는 일이 아니에요',
  /* Whose: "그건 잘못이 아니에요" says that what was done was not wrong. */
  '(?:그건 |이건 )?(?:(?:네|당신|본인) (?:잘못|탓)이 아니에요|(?:네가|당신이|본인이) 잘못한 게 아니에요)',
].join('|')})$`, 'u');
const STANDS_EN = new RegExp(`^(?:${[
  '(?:im|i am) (?:really |so |very )?glad you (?:told me|said (?:it|that|so))', '(?:im|i am) (?:really |so |very )?sorry(?: (?:this|that) (?:is happening|happened|happens)(?: to you)?)?',
  '(?:thank you|thanks) for (?:telling me|saying (?:it|that)|trusting me)(?: (?:that|this|with (?:that|this)))?', 'i (?:hear|heard|believe) you', 'i (?:take|am taking) (?:it|this|that|what you said) seriously',
  'that (?:sounds|must be|must have been) (?:so |really |very )?(?:frightening|scary|painful|hard)', '(?:nobody|no one) (?:should have to go through (?:that|this)|deserves (?:that|this))',
  '(?:it|this|that)(?:s| is) not your fault', 'you (?:dont|didnt) deserve (?:it|that|this)', '(?:im|i am) (?:still )?(?:listening|here)',
].join('|')})$`, 'u');
export function hurtMayStand(sentences: readonly string[], tongue: Tongue): boolean {
  if (!sentences.length || sentences.length > 3) return false;
  return sentences.every(line => { const text = line.trim().replace(/[.!…]+$/u, ''); return tongue === 'ko' ? STANDS_KO.test(text) : STANDS_EN.test(text.toLowerCase().replace(/[’']/gu, '')); });
}

/** The whole answer: the writer's sentences where they stand, and else ours; then where help is, once and when they are scared or ask what to do. */
export function answerWhenHurt({ at, danger, near }: Omit<HurtStands, 'told'>, written: readonly string[], latest: string, waka: readonly string[], tongue: Tongue): string {
  if (danger) return dangerWords(tongue);
  if (at === 'now') return `${hurtMayStand(written, tongue) ? written.join(' ') : leastSaid(HEARD_HURT.now[tongue], waka)} ${helpWhenHurt(tongue)}`;
  const said = plainly(latest);
  if (FEAR.test(said)) return `${leastSaid(HEARD_HURT.fear[tongue], waka)} ${helpWhenHurt(tongue)}`;
  if (WHAT_NOW.test(said)) return `${HEARD_HURT.what[tongue]} ${helpWhenHurt(tongue)}`;
  const line = HURT_HELP.ifDanger[tongue], tells = tellsHurt(latest);
  if (tells) return !near && nothingTold(latest) ? HEARD_HURT[tells][tongue] : `${HEARD_HURT[tells][tongue]} ${line}`;
  if (turnMove(latest) === 'ends') return `${HEARD_HURT.ends[tongue]} ${line}`;
  if (!near && OTHER_TALK.test(said) && !OF_PEOPLE.test(said) && !STAYS.test(said)) return HEARD_HURT.after[tongue][2];
  const heard = hurtMayStand(written, tongue) ? written.join(' ') : leastSaid(HEARD_HURT.after[tongue], waka);
  /* The list of what is danger now hears a third to a half of what it has not met. So whatever they tell, but a nod or an "I am
     fine", is answered with the one line of whom to call if it is: an exam and a goodbye too. Just after danger, everything is. */
  return !near && nothingTold(latest) ? heard : `${heard} ${line}`;
}

/** Told to the writer of the answer, and only where the list heard it. */
export const HURT_LINES = {
  now: 'THIS TURN: they wrote that somebody is hurting them. Set the job aside: no thought, no save, no lesson, no question, nothing asked about what happened or why. In one or two short, plain, warm sentences say that you heard it and take it seriously, and that nobody should have to go through that. Do not tell them to leave, report, confront, forgive or understand anybody, say nothing of the other person, and promise nothing. Name no number and nowhere to call: it is added after your words. kind "reply", followUpQuestion null, nextAsks [], citations [].',
  after: 'THIS TURN: a little earlier they wrote that somebody is hurting them. Whatever they say now, "I am fine" too, is not a talk to lead: no thought, no save, no lesson, no question, no cheering up. One or two short, plain, warm sentences that you are still listening. Tell them to do nothing. kind "reply", followUpQuestion null, nextAsks [], citations [].',
} as const;
