/**
 * WHETHER WORDS SAY THAT SOMEBODY IS HURTING THE WRITER, read from the words alone
 * (moved whole out of `being-hurt.ts`, 2026-12-31). Nothing of the server is in it, so a page
 * hears a save by this same reading before the network does (`web/src/lib/help-heard.ts`).
 */
import { pastFilm, readHurt, readWords } from './people-held.js';
import { weary } from './weary-words.js';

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
