/**
 * WHAT A SHORT LINE OF THEIRS IS, by plain rules and no model: a place,
 * something said, or neither; and whether it is a want of their own that has
 * not happened (docs/goals/a-report-about-me.md, "The film").
 *
 * NEITHER WHEN UNSURE. A line with no heading over it is fine; one under the
 * wrong heading, or a chore written large as a dream, is WAKA not having
 * understood. So each list below holds only what can hardly be anything else.
 * How often it is wrong is counted in `report-phrases.test.ts`.
 */
export type PhraseKind = 'place' | 'said' | null;

const ends = (words: string) => new RegExp(`(?:${words})$`, 'u');
/* Whole words that name somewhere to stand, and what may come before 집, 방 and 실. */
const SPOT = '(?:실내 ?|야외 ?)?수영장|해수욕장|야구장|축구장|경기장|스키장|캠핑장|정문|후문|마트|대합실|자판기 앞|기차 안|버스 안|지하철 안|도서관 지하|세미나실|스터디카페|(?:코인)?세탁소|건물 뒤|운동장|체육관|도서관|미술관|박물관|영화관|정류장|주차장|놀이터|놀이공원|공원|목욕탕|찜질방|세탁소|세탁실|편의점|문방구|우체국|미용실|이발소|백화점|시장|식당|카페|옥상|계단|복도|골목|교실|강의실|과방|동아리방|독서실|열람실|연습실|작업실|휴게실|화장실|사무실|자취방|기숙사|책방|서점|빨래방|노래방|만화방|피시방|다락방|옆방|공방|주방|부엌|거실|베란다|마당|지하철역|기차역|터미널|공항|승강장|플랫폼|바닷가|바다|강변|한강|호수|언덕|다리 밑|학교|캠퍼스|극장|공연장|볼링장|탁구장|스케이트장|벤치|테라스|(?:꽃|빵|국밥|술|찻|고깃|분식|김밥|떡볶이|떡|국수|만두|라면|맥줏|치킨|피자|중국|밥|옷|맛|헌책|돈가스|횟|옆|앞|윗|빈|할머니 ?|우리 ?|외갓)집';
const PLACE_KO = new RegExp(`(?:^|\\s)(?:(?:${SPOT})(?: ?(?:앞|뒤|옆|안|밑|위|근처|구석|창가|입구|마당|옥상|계단|뒷문))?(?: (?:의자|벤치|자리|계단|골목))?|(?:창가|맨 ?뒷|뒷|맨 ?끝|구석) ?자리)$`, 'u');
/* "인생은 놀이터", "내일은 학교": a sentence with its verb left off. A word before a place may end so only when it describes it. */
const DESCRIBES = /(?:있|없|닫|여|열리|닫히|보이|들리|가|오|사|노|파|자|남|좋아하|나오|맞|늦|걷|쉬|먹|마시|타|내리|비치|부|지|피|새|잠자|사라지|흐르|닿)는$|(?:작|좁|넓|높|낮|같|좋|많|젊|늙|깊|얕|맑|밝|짧|붉|검|젖|남|닫|찾|앉|적|늦|숨|받|얻|잊|먹|읽|않)은$/u;
const SAYS_WHAT_IT_IS = (line: string) => line.split(' ').slice(0, -1).some(word => /(?:은|는)$/u.test(word) && !DESCRIBES.test(word)) || /(?:을|를|에게|한테|하러|이나) \S+$/u.test(line);

const PLACE_EN_NOUN = 'pool|laundromat|library|rooftop|roof|kitchen|caf[eé]|coffee shop|bakery|bookstore|bookshop|gym|classroom|lecture hall|hallway|stairwell|staircase|station|bus stop|train|bus|park|playground|beach|pier|bridge|alley|market|diner|airport|supermarket|parking lot|garage|balcony|garden|museum|theater|theatre|cinema|florist|corner store|front desk|dorm|bench|table|stairs|studio|basement|attic|porch|back row|window seat|river|lake|harbou?r';
const PLACE_EN = new RegExp(`^(?:the|a|an|my|our|that|this|every) (?:[a-z'’-]+ ){0,2}(?:${PLACE_EN_NOUN})(?: (?:in|on|by|near|behind|under|at|after|before|of|across from|next to)(?: [a-z'’-]+){1,4})?$`, 'iu');

/* How a line of Korean ends when somebody is saying it. 동네, 노래, 편지, 바다, 오해 and the like end the same and are not. */
const NOT_SAID_KO = ends('바다|판다|소다|캐나다|사이다|수다|동네|그네|노래|빨래|모래|미래|고래|아래|올해|새해|오해|이해|방해|피해|손해|동해|남해|서해|공해|항해|게임|모임|책임|쓰임|타임|프레임|드라임|움직임|보관함|우편함|사물함|명함|얼음|마음|처음|다음|걸음|믿음|웃음|울음|젊음|죽음|소음|발음|녹음|지음|그림|버섯|요요|꾸러미|미움');
const SAID_KO = ends('[가-힣]다|[가-힣]네|거든|잖아|는데|[가-힣](?:야|겠|그렇|맞|좋|하|되|았|었|했|이|떡)지|[어아해예에]요|지요|죠|까|나요|(?:었|았|했|겠|있|없|좋|싫|많|적|같|싶|맑|춥|덥|웃|먹|걸|들)음|[가-힣]됨|(?:버|걸|틀|올|내|차|떨어|망가|놓)[림짐]|(?:어|아|해|여) ?둠|늦게 짐|고장임|[았었했겠]어|(?:하기|가기|먹기|보기) ?싫어|배고파|졸려|추워|더워|귀여워|싫어|좋아|웃겨|무서워|시끄러워|피곤해|행복해|심심해|미쳤어|안 ?맞아|모르겠어|[하먹가살둘열쓸만들할갈볼]ㄹ?래|이런가|그런가|있나|없나|였나|했나|인가|(?:왜|언제|어디|누가) [^\\s]*(?:어|지|고장|와)|왜 또 와|(?:나만 |다 같이 )(?:웃음|뜀|남음|앎)|(?:벌써|아직) .*(?:라니|다니)|진짜지|(?:듣|먹|자|걷|쉬|기다리)는 중|망함|지나침|노래짐|추움|(?:추|더|매|귀여|무서|외로)움|너무 (?:예쁨|귀여움|추움|더움|큼|작음|좋음)|편함|이상함|신기함|행복함|피곤함|(?:귀여워|예뻐|맛있어|좋아) 보임');
const SAID_ASK_KO = /^(?:왜|어떻게|나만) .+[가-힣]$/u;

/* An English line is a sentence when it opens with who speaks, or has a verb nothing hangs from. */
const SAID_EN = /^(?:and |but |so |ok |okay |honestly )?(?:i|i'm|i've|i'd|i'll|we|we're|you|you're|it|it's|he|she|they|they're|nobody|everybody|everyone|nothing) (?!and\b|or\b)[a-z']+|^(?:don't|never|can't|why|how come|please|let's|stop|there's|there is|that's|this is) |^(?:it's|i'm) /iu;
const SAID_EN_VERB = /^(?:(?!\b(?:that|which|who|where|when|if|whose)\b)[a-z'’-]+ ){1,5}(?:is|are|was|were|isn't|aren't|let|happen|happens|tastes|smells|sounds|feels) /iu;

const KOREAN = /[가-힣]/u;
/** The text without the marks at its two ends. By hand: `[marks]+$` goes over a long run of them once for every mark in it. */
export function offEnds(text: string, before: RegExp, after: RegExp): string {
  let start = 0, end = text.length;
  while (start < end && before.test(text[start]!)) start += 1;
  while (end > start && after.test(text[end - 1]!)) end -= 1;
  return text.slice(start, end);
}
/** A line with its laughing and its marks off both ends. */
export const plainLine = (text: string): string => offEnds(text.normalize('NFC').replace(/[’‘]/gu, "'"), /[\s"'“(ㅋㅎㅠㅜ~]/u, /[\s"'”).!?~…ㅋㅎㅠㅜ^]/u).replace(/\s+/gu, ' ');

export function phraseKind(text: string): PhraseKind {
  return kindOf(plainLine(text));
}
/** The same, of a line that is plain already. */
export function kindOf(line: string): PhraseKind {
  if (!line || /[,、:;/]/u.test(line)) return null;
  if (!KOREAN.test(line)) return PLACE_EN.test(line) ? 'place' : SAID_EN.test(line) || SAID_EN_VERB.test(line) ? 'said' : null;
  if (PLACE_KO.test(line)) return SAYS_WHAT_IT_IS(line) ? null : 'place';
  return SAID_KO.test(line) && !NOT_SAID_KO.test(line) || SAID_ASK_KO.test(line) ? 'said' : null;
}

/* ═══ A WANT THAT HAS NOT HAPPENED ══════════════════════════════════════ */

/* ONLY VERBS THAT MAKE, LEARN OR TRY SOMETHING. "…고 싶다" alone also ends a wish to
   undo a year, win the lottery or never get up: of forty invented lines that are no
   such want, twelve got through while this was a list of what to refuse. And a verb is not
   enough: 통장, 자리 and 핑계 are made too. So beside it stands something worth making or a
   word that says it is meant for some day, except for learning, which is one by itself. */
const DOES_KO = '(?:열|차리|만들|배우|그리|키우|심|짓|지|팔|뜨|굽|빚|담그|엮|꿰매|연주하|작곡하|공연하|전시하|출간하|여행하|완주하|종주하|써 ?보|그려 ?보|만들어 ?보|찍어 ?보|열어 ?보|배워 ?보|키워 ?보|살아 ?보|걸어 ?보|타 ?보|불러 ?보|떠 ?보|구워 ?보|지어 ?보|돌려 ?보|해 ?보|찍|여행 가|여행 떠나|구경 가|보러 가)';
/* These need to say what of: "가 보고", "쓰고", "내고", "하고", "보고" by themselves are said of anything. */
const DOES_OF_KO = '(?:(?:혼자|끝까지|여행|바다까지|한 바퀴)[^.]* ?가 ?보|(?:소설|시집|시|책|노래|가사|편지|시나리오|대본|글)(?:을|를)? ?(?:하나 |한 (?:편|권) )?쓰|(?:책|앨범|음반|시집|잡지)[^.]* ?내|(?:가게|카페|식당|책방|서점|밴드|전시|전시회|공연|라디오|디제이)(?:를|을)? ?하|(?:해 뜨는|오로라|일출|별똥별|고래|은하수)[^.]* ?보)';
const WANT_KO = new RegExp(`(?:^|\\s)(?:${DOES_KO}|${DOES_OF_KO})고 ?싶(?:다|어|어요|네|네요|음)$`, 'u');
const WILL_KO = /(?:^|\s)(?:배워|만들어|심어|그려|키워|열어|떠|구워|담가|지어|써|찍어|살아|타|해|불러|걸어|앉아|(?:끝까지|여행|혼자|한 바퀴) ?가) ?봐야(?:지|겠다)$|(?:^|\s)(?:배워|심어|만들어|키워)야(?:지|겠다)$|(?:면|언젠가|꼭) .*(?:열|둘|만들|배울|키울|심을|그릴|지을)래$/u;
const SOMEDAY_KO = /^(?:언젠가|언젠간|졸업하면|방학하면|내년엔|내년에는|올해는|올겨울엔|올여름엔)(?=\s).*\s(?:(?:열|차릴|만들|배울|키울|심을|그릴|지을|떠날|보러 갈) ?(?:거야|거다|거임|거예요)|연다|차린다|만든다|배운다|키운다|심는다|그린다|짓는다|찍는다|보러 간다)$/u;
const THERE_OUGHT_KO = new RegExp(`\\s\\S+ (?:${SPOT})(?:이|가)? (?:하나 )?있(?:으면|었으면) 좋겠(?:다|어|음|네)$`, 'u');
const DOES_EN = "(?:open|run|build|learn|write|paint|draw|record|perform|grow|plant|bake|walk|travel|sail|surf|climb|film|publish|design|restore|sew|knit|weave|dance|cycle|teach|host|explore|sing|live in|make)";
const WORTH_KO = /언젠가|언젠간|직접|손으로|손글씨|졸업하면|내년엔|올겨울엔|올여름엔|(?:가게|카페|식당|책방|서점|도서관|빵집|분식집|극장|영화관|영화제|영화|단편|다큐|책|소설|시집|잡지|노래|곡|앨범|음반|악기|기타|피아노|밴드|공연|무대|버스킹|전시|전시회|연극|뮤지컬|라디오|디제이|그림|벽화|지도|간판|메뉴판|사진전|필름|밤하늘|텃밭|정원|나무|꽃밭|토마토|의자|책상|가구|도자기|물레|향초|비누|목도리|스웨터|가방|인형|만두|김치|식빵|케이크|된장|섬|바닷가|바다|등대|시골|도시|산속|기차|자전거|오로라|게임기|로봇|앱|한복|종이)(?=[^가-힣]|을|를|에서|에|의|로|도|이|타고|하나|만|한|하고)/u;
const LEARNS_KO = /배(?:우고 ?싶|워 ?보고 ?싶|워 ?봐야|워야지|워야겠)/u;
const WANT_EN = new RegExp(`^(?:(?:one day|someday|this (?:year|summer|winter|spring|fall|autumn)),? )?i(?:'d| would)? ?(?:really |just |still )*(?:(?:want to|wanna|love to|hope to) ${DOES_EN}|want a (?:\\w+ )?(?:garden|workshop|studio|kitchen|bookshop|shop|cafe|library|band|boat|greenhouse|darkroom|balcony|treehouse)) (\\S+)`, 'iu');
const SOMEDAY_EN = new RegExp(`^(?:one day|someday),? (?:i'll|i will|i'm going to) ${DOES_EN} (\\S+)|^(?:i'll|i will|i'm going to) ${DOES_EN} (\\S+).* (?:one day|someday)$`, 'iu');

const WORTH_EN = /\b(?:shop|bookshop|bookstore|store|cafe|caf[eé]|bakery|restaurant|diner|kitchen|market|place|library|studio|workshop|garden|greenhouse|farm|balcony|roof|treehouse|darkroom|boat|cabin|table|chair|guitar|cello|piano|radio|robot|app|game|film|movie|documentary|song|songs|album|band|book|novel|play|poem|poems|magazine|zine|comic|mural|exhibition|map|sweater|scarf|quilt|bread|tomatoes|trees|bees|coast|country|mountains?|desert|sounds)\b/iu;
const LEARNS_EN = /\blearn (?:the |how to |to )?(?!stop|care|love|live|let|say|trust|be|forget|cope|accept|not|hate|lie|breathe|sleep)[a-z]+/iu;

/* Not one to stand alone in front of others: to stop, leave, hide, sleep, eat; the body; love; anything against somebody. */
const NOT_KO = /그만|동거|소개팅|클럽|피어싱|타투|문신|상담|투명 ?인간|인생|과거|사라|떠나 ?버|병원|치과|은행|되돌리|돌아가|폭파|불 ?지르|터뜨|밀어 ?버|리셋|해치|때려|(?<![반가])죽|사라지|없어지|도망|포기|숨고|숨어|눕|울고|자고 ?싶|자야|잘래|쉬고|쉬어야|먹|마시|마셔|토하|떠나고|헤어|이혼|결혼|연애|사귀|고백|키스|뽀뽀|안기|안아|잊|끊|망치|망하|부수|패고|복수|욕|퇴사|퇴학|자퇴|휴학|혼자 ?있|집에|집 ?가|살 ?(?:을 ?)?빼|살빼|몸매|성형|예뻐지|날씬|술|담배|안 (?:하|가|보|만나|살|먹)|못 |싶지|싶었|싫/u;
/* What has to be done is not what is wanted. */
const CHORE_KO = /과제|숙제|공부|시험|빨래|설거지|청소|출근|등교|학교 가|회의|알바|약 |씻|일어나|사야|사 ?와야|환불|신청|제출|이력서|자소서|면접|보고서|발표|메일|전화|답장|연락|정리|운동|예약|택배|세탁|반납|챙기|챙겨|준비|서둘|빨리|내야|갚|버려야|바꿔야|고쳐야|치우|치워|방 ?좀/u;
/* Anybody else in it. */
const SOMEBODY_KO = /엄마|아빠|부모|어머니|아버지|할머니|할아버지|동생|언니|오빠|누나|(?:^|\s)형(?:이|아|한테|이랑)?(?=\s)|친구|남친|여친|애인|선배|후배|교수|선생|쌤|사장|팀장|걔|쟤|얘|그 ?(?:애|사람|놈|분)|(?:^|\s)(?:너|네가|니가|너랑|너한테|너의|우리)(?=\s)|당신|그대|아기|애들|사람들?(?:이|을|한테|에게|이랑)/u;
const OURS = /우리 ?(?:동네|집|학교)/gu;
/* "Run away", "make it stop", "write my essay". */
const NOT_EN = /\b(?:away|over|out|up|down|off|it|sure|money|essay|paper|report|thesis|homework|assignment|resume|cv|email|exam|midterm|lines?|excuses?|mistakes?|peace|sense|stop|stay|bed|rent|forever|never)\b/iu;
const SOMEBODY_EN = /\b(?:him|her|he|she|them|they|you|your|us|mom|mum|dad|mother|father|parents|brother|sister|friends?|boyfriend|girlfriend|husband|wife|ex|boss|teacher|professor|roommate|kids?|baby)\b/iu;
const TAKES_BACK = /\b(?:but|don't|didn't|not|never|can't|won't|used to|already|finally|too late)\b|근데|하지만|못 ?(?:할|하|가|함)|포기|이미|드디어|글렀|틀렸|무리|귀찮/iu;

/** Somebody else is in it, or it is a chore: for a line nobody chose. */
export const aboutSomebody = (text: string): boolean => (KOREAN.test(text) ? SOMEBODY_KO.test(plainLine(text).replace(OURS, '○')) : SOMEBODY_EN.test(plainLine(text)));
export const isChore = (text: string): boolean => CHORE_KO.test(text) || /(?:하|사|가|오|보내|쓰|읽|만나|모으|찾|버리|부르)기$/u.test(text);

/* How each of the Korean ones above ends. */
const COULD_KO = /(?:싶|좋겠)[가-힣]{1,2}$|야(?:지|겠다)$|래$|[다야임]$|거예요$/u;
/** Whether this sentence, alone, is plainly their own want and has not happened. `rest`: what else they wrote beside it. */
export function readsAsWant(text: string, rest = ''): boolean {
  /* What it has to say first, then what it may not: nearly every sentence is no want at all. */
  const line = plainLine(text), korean = KOREAN.test(line);
  if (/[?？"“”]/u.test(text)) return false;
  if (korean ? !(COULD_KO.test(line) && line.includes(' ') && (line.match(/[가-힣]/gu)?.length ?? 0) >= 6
    && (THERE_OUGHT_KO.test(line) || (LEARNS_KO.test(line) || WORTH_KO.test(line)) && (WANT_KO.test(line) || WILL_KO.test(line) || SOMEDAY_KO.test(line)))
    && !NOT_KO.test(line) && !CHORE_KO.test(line))
    : !(line.split(' ').length >= 5 && (LEARNS_EN.test(line) || WORTH_EN.test(line)) && (WANT_EN.test(line) || SOMEDAY_EN.test(line)) && !NOT_EN.test(line))) return false;
  const all = `${line} ${plainLine(rest)}`.replace(OURS, '○');
  return !TAKES_BACK.test(all) && !(korean ? SOMEBODY_KO : SOMEBODY_EN).test(all);
}

/** Words that say something was done, for a want that has since come true. */
export const SAYS_DONE = /(?:[았었했갔왔샀됐켰썼냈였]|다녀)(?:다|어|음|네|는데|고|지|습)|다녀[옴온와]|드디어|시작(?:함|했)|끝냄|완성|성공|[가-힣](?:함|옴|감|봄|삼|탐|뜸|엶|배움)$|\b(?:finally|did it|i did|went|bought|opened|made|built|started|learned|learnt|finished|baked|visited|walked|tried|grew|planted|first time)\b/iu;
/** Low, sore at somebody, or sworn: theirs to say, and nothing WAKA puts in front of everybody by itself. */
export const BLEAK = /살기 ?싫|다 ?싫|(?<![반가])죽|사라지|외롭|외로|쓸쓸|우울|눈물|울었|울고|울다|엉엉|지친|지쳤|지침|힘들|힘듦|괴롭|괴로|무서|불안|자괴|자퇴|퇴사|미워|밉|꺼져|짜증|빡|시발|씨발|ㅅㅂ|ㅂㅅ|병신|좆|존나|졸라|미친|새끼|걔|쟤|그 ?(?:애|놈|년)|남친|여친|짝사랑|썸|뒷담|부장|팀장|교수|\b(?:lonely|alone again|cr(?:y|ied|ying)|exhausted|worthless|give up|hate|sad|scared|afraid|awful|miserable|fuck\w*|shit\w*|bitch|my ex|boss|professor)\b/iu;
