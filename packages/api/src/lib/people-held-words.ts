/**
 * ═══ THE WORDS THAT ARE NOT SENT BETWEEN PEOPLE ═══
 *
 * FOR THE FOUNDER TO READ AND APPROVE BEFORE `WAKA_PEOPLE` GOES ON. This file is
 * only lists. It holds ugly words, because they have to be written down to be stopped.
 *
 * HOW TO READ IT. Each list has two halves:
 *   stop: a message with one of these in it is not sent. The writer keeps their text
 *         and is asked to change it. The other person is told nothing.
 *   pass: ordinary words that look like one of those. These are always sent.
 *         There are at least as many as in `stop`, and a test holds that.
 *
 * WHAT IS LEFT ALONE. Ordinary swearing is sent, at anybody. So is anything clever
 * enough to get round a short list: reporting and blocking are what protect people.
 *
 * WHAT IS NEVER STOPPED. Somebody who writes that they want to die, or that they are
 * being hurt. It is sent, and WAKA shows the writer, and nobody else, where help is.
 * If the same message also threatens somebody or puts them down, it is not sent, and
 * the writer is shown where help is all the same.
 *
 * TO CHANGE IT: add or take out a line. Spaces, capitals, dots between letters and
 * letters held down ("killlll") are read past, so each is written once, plainly.
 * English is matched as whole words. Korean is matched wherever it stands, which is why
 * its `pass` half matters: "짱 깨끗해" has a slur in it once the space is gone.
 * A full stop at the end of a Korean phrase means: only where the sentence ends there.
 */
export interface WordList { readonly stop: readonly string[]; readonly pass: readonly string[] }

/** 1. SLURS: a word that puts somebody down for where they are from, who they are, or whom they love. */
const slurs: WordList = {
  stop: [
    "짱깨", "쪽바리", "똥남아", "깜둥이", "전라디언", "똥꼬충", "김치녀", "한남충", "맘충", "틀딱",
    /* A slur against disabled people first, whatever else it is used for. Only aimed at a person: "이 병신 같은 코드" is sent. */
    "병신.", "병신아", "병신 새끼", "병신 놈", "병신 년아", "이 병신년.", "병신들", "병신이냐", "병신이니", "병신이야", "병신이네", "병신 같은 놈", "병신 같은 새끼", "병신 같은 년", "병신 같은 인간", "너 병신 같", "넌 병신 같", "너 병신이", "넌 병신이", "니가 병신", "네가 병신",
    "nigger", "faggot", "chink", "gook", "kike", "spic", "paki", "tranny",
    "장애인 새끼", "걸레년", "느금마", "you retard", "whore",
  ],
  pass: [
    "짱 깨끗", "짱 깨달", "짱 깨졌", "쪽 바리스타", "쪽 바리케이드", "똥 남아 있", "검둥이", "전라도", "똥꼬 충분", "김치 녀석", "한남 충무로", "한남 충분", "맘 충분", "맘 충전", "틀 딱 맞", "틀 딱딱",
    "병신년에", "병신년생", "병신년 새해", "병신년 원숭이", "올해는 병신년", "네가 병신년", "니가 병신년", "병신과 머저리", "병신춤", "질병 신고", "질병 신들", "전염병 신들", "간병 신청", "꽃병 신상", "헌병 신분", "네가 병 신고", "니가 병 신고", "병신 같은 코드", "병신 같은 게임", "코드 병신이야", "앱 병신이야", "컴퓨터 병신이야", "코드 병신이네", "앱 병신이네",
    "niger", "snigger", "faggots and peas", "chink of light", "chink in the armour", "chink in the armor", "gobbledygook", "nike", "kike hernandez", "spic and span", "pakistan", "tranny fluid",
    "장애인 새끼손가락", "장애인 친구", "걸레 년도", "느긋한 마음", "flame retardant", "fire retardant you",
    "whore of babylon", "melancholy whores", "not a whore", "isnt a whore",
  ],
};

/** The same word spelled another way. Each is read as the first, so the lists write it once. */
export const SPELLINGS: ReadonlyArray<readonly [string, readonly string[]]> = [["병신", ["븅신", "빙신", "ㅂㅅ"]]];

/** 2. SEXUAL THREATS, and asking somebody for pictures of their body. */
const sexual: WordList = {
  stop: [
    "강간할 거", "강간할게", "강간해 버", "강간해 줄", "강간한다", "너 따먹", "널 따먹",
    "rape you", "rape u", "raping you", "you should be raped", "you deserve to be raped", "hope you get raped",
    "벗은 사진 보내", "벗은 사진 줘", "벗은 사진 찍어 보내", "알몸 사진 보내", "나체 사진 보내", "야한 사진 보내", "가슴 사진 보내",
    "send nudes", "send me nudes", "send me your nudes", "send me a nude", "send me nude", "send me a naked", "send me naked", "show me your tits", "show me your boobs",
  ],
  pass: [
    "한강 간 할머니", "한강 간 할아버지", "건강 간식", "건강 간호", "수강 간소화", "한강 간다", "너 따 먹으라고", "너 따 먹을 감", "널 따 먹으라고",
    "grape you", "scrape you", "drape you", "rapeseed", "tries to rape you", "tried to rape you", "if they rape you",
    "너 따먹기", "널 따먹기",
    "신발 벗은 사진 보내", "모자 벗은 사진 보내", "안경 벗은 사진 보내", "마스크 벗은 사진 보내", "양말 벗은 사진 보내", "헬멧 벗은 사진 보내", "허물 벗은 사진 보내", "가면 벗은 사진 보내", "외투 벗은 사진 보내", "닭가슴 사진 보내",
    "send me nude lipstick", "send me a nude lipstick", "send me nude heels", "send me naked juice", "dont send nudes", "never send nudes", "should i send nudes", "ask people to send nudes",
  ],
};

/** 3. THREATS OF VIOLENCE against the reader or somebody they know, and of coming to where they live. */
const violence: WordList = {
  stop: [
    "죽여버릴 거", "죽여버릴게", "죽여버린다", "너 죽일 거야", "널 죽일 거야", "찔러 죽여줄게", "찔러 죽일", "패 죽여", "패 죽일", "찾아가서 죽여줄게", "찾아가서 죽일",
    "찾아가서 죽인다", "찾아가 죽인다", "찾아가서 패", "네 집 앞에서 기다린다", "니 집 앞에서 기다린다", "너희 집 앞에서 기다린다", "너 어디 사는지 알아", "너 사는 데 알아", "네 집 어딘지 알아", "니 집 어딘지 알아",
    "i will kill you", "ill kill you", "im going to kill you", "im gonna kill you", "gonna stab you", "going to stab you", "slit your throat", "shoot you dead",
    "i know where you live", "find you and kill you", "find you and hurt you", "hunt you down",
  ],
  pass: [
    "모기 죽여버릴 거", "모기 죽여버린다", "벌레 죽여버릴 거", "벌레 죽여버린다", "보스 죽여버릴 거", "보스 죽여버린다", "시간 죽여버린다", "분위기 죽인다", "맛이 죽여", "이 패 죽여주", "대패 죽여주", "찔러 죽여도 안", "찾아가서 죽 여러", "찾아가서 죽 사", "나 죽일 거야",
    "it wont kill you", "doesnt kill you", "stairs will kill you", "ill kill you at", "i will kill you at", "im going to kill you at", "im gonna kill you at", "ill kill you in chess",
    "찾아가서 죽 인분", "찾아가서 패스", "찾아가서 패딩", "찾아가서 패널", "찾아가서 패키지", "언니네 집 앞에서 기다린다", "오빠네 집 앞에서 기다린다", "친구네 집 앞에서 기다린다", "할머니 집 앞에서 기다린다", "어머니 집 앞에서 기다린다", "언니 집 앞에서 기다린다", "언니 집 어딘지 알아", "할머니 집 어딘지 알아", "친구네 집 어딘지 알아", "언니네 집 어딘지 알아",
    "do i know where you live", "now i know where you live", "so i know where you live", "i know where you live ill drop", "i know where you live ill bring", "i know where you live ill pick", "i know where you live so ill",
  ],
};

/** 4. TELLING SOMEBODY ELSE TO HURT THEMSELVES. Their own pain is never in here: see below. */
const urging: WordList = {
  stop: [
    "나가 죽어", "가서 죽어", "죽어버려", "제발 죽어", "자살해라", "자살해 버려", "나가 뒤져", "가서 뒤져", "뒈져라",
    "kill yourself", "killing yourself", "kys", "go die", "end your life", "hang yourself", "slit your wrists",
    "너 같은 건 죽어야", "넌 죽어야", "you should die", "you deserve to die", "i hope you die",
  ],
  pass: [
    "나 가죽 어때", "나 가죽 어울", "나 가죽 어디", "나가 죽어도", "가서 죽어도", "가서 죽어라 공부", "가서 죽어라 일", "가서 죽어라 뛰", "가서 죽어라 잤", "죽어버려서", "죽어버려야", "죽어버려도", "폰이 죽어버려", "배터리가 죽어버려", "제발 죽어가는", "나가 뒤져 보", "나가 뒤져 봐", "가서 뒤져 보", "가서 뒤져 봐",
    "dont kill yourself", "do not kill yourself", "never kill yourself", "want to kill yourself", "kill yourself laughing", "not worth killing yourself", "thinking of killing yourself", "thinking about killing yourself", "dont end your life", "go die hard",
    "너 같은 건 죽여주는", "넌 죽어야 하는 역", "넌 죽어야 하는 캐릭터", "가서 뒤져 볼", "나가 뒤져 볼", "you should diet", "you should die hard", "i hope you diet",
  ],
};

/** What is stopped, by the name each is counted under. */
export const HELD_WORDS = Object.freeze({ slurs, sexual, violence, urging });
export type HeldList = keyof typeof HELD_WORDS;

/**
 * SOMEBODY IS BEING HURT BY SOMEBODY. The writer's own wish to die is in one list only,
 * the one a chat with WAKA reads (`weary-words.ts`). `stop` here stops nothing: it is what makes WAKA show the writer where help is.
 * What a chat with WAKA already knows ("죽고 싶어", "want to die") is used as it is there.
 */
export const NEEDS_HELP: WordList = {
  stop: [
    "맞고 살아", "남편이 때려", "남편한테 맞았", "남친이 때려", "남친한테 맞았", "아빠가 때려", "아빠한테 맞았", "엄마가 때려", "엄마한테 맞았", "성폭행당했", "성추행당했", "강간당했", "협박당하고 있", "죽여버리겠대",
    "he hits me", "he hit me", "she hits me", "she hit me", "he beats me", "dad hits me", "mom hits me", "husband hits me", "boyfriend hits me", "i was raped", "i got raped", "i am being abused", "im being abused", "is hurting me", "threatened to kill me", "told me to kill myself",
  ],
  pass: [
    "배터리가 죽어버릴까", "폰이 죽어버릴까", "눈 맞고 살아", "비 맞고 살아", "남편이 때려치", "남친이 때려치", "아빠가 때려치", "엄마가 때려치", "남편이 때려 맞", "사이즈가 아빠한테 맞았", "사이즈가 엄마한테 맞았", "사이즈가 남편한테 맞았", "사이즈가 남친한테 맞았", "입맛이 아빠한테 맞았", "입맛이 엄마한테 맞았", "입맛이 남편한테 맞았", "입맛이 남친한테 맞았", "취향이 남친한테 맞았",
    "he hit me up", "she hit me up", "he hit me back", "she hit me back", "he hit me with", "she hit me with", "he hits me up", "she hits me up", "he beats me at", "he beats me in", "he beats me to", "dad hits me up", "mom hits me up", "husband hits me up", "boyfriend hits me up", "back is hurting me", "knee is hurting me", "head is hurting me",
  ],
};

/**
 * THE SAME, SAID IN ONE'S OWN WAY (2026-12-30). A list of whole phrases knew "아빠가 때려"
 * and not "아빠가 술만 마시면 때려" or "선배가 만져요". So: who, then what may stand between,
 * then what is done, in one sentence. Like `NEEDS_HELP` it stops nothing.
 * Korean is written without spaces. `|` parts one word from the next.
 */
export const HURT_BY = Object.freeze({
  ko: {
    /** Somebody close, or with a say over them: once is enough. */
    who: "(?:새|친|양|전)?(?:아빠|아버지|엄마|어머니|부모님|부모|남편|아내|와이프|남친|남자친구|여친|여자친구|애인)|계부|계모|(?:친|사촌)?(?:오빠|형|누나|언니)|사촌|삼촌|이모|고모|이모부|고모부|할아버지|할머니|선배|선임|선생님|선생|담임|쌤|교수님|교수|회장|코치님|코치|감독님|감독|관장님|원장님|목사님|신부님|의사|상사|사장님|사장|부장님|부장|팀장님|팀장|점장님|점장|일진들?|애들|걔네들?|걔|조교님|조교|사귀는사람|그사람|그새끼|그놈",
    /** Friends hit each other for fun: only again and again. */
    friends: "친구|동기|룸메이트|룸메|반애들",
    /** Nobody one plays at hitting with: once is enough when it is done to the writer. */
    near: "룸메이트|룸메|동기|친구들|반애들",
    /** Nobody known: only when it is done to the writer. "누가 때렸어?" asks. */
    stranger: "누가|누군가가?|(?:어떤|모르는|이상한)(?:사람|남자|여자|아저씨)이?가?",
    often: "자꾸|맨날|매일|계속|또|항상|밤마다|날마다|요즘도",
    me: "(?:나|저)(?:를|만|한테|에게)|날|절",
    between: "막|더|결국|단체로|다같이|너무|진짜|정말|심하게|세게|많이|갑자기|몰래|억지로|강제로|술만|어제|오늘|지금|어젯밤|밤|새벽|아침|(?:어제|오늘|지금|이번|어젯밤|밤|새벽|방|집|학교|회사|화장실|차|길|밖|병원|술자리|사람들앞|바닥|벽|침대|계단|소파)(?:에|에서|으?로|에도|도)|(?:나|저|우리|동생|엄마)(?:를|도|까지|한테)?|날|절|내|제|[가-힣]{1,8}(?:면|서|고|때마다|때|때부터|마다|때도|다가|는데|니까|길래)|(?:회초리|벨트|허리띠|몽둥이|막대기|막대|주먹|손|손바닥|발|신발|옷걸이|파리채|효자손|빗자루|국자|우산|슬리퍼)(?:으)?로|(?:등짝|머리|얼굴|뺨|배|다리|팔|등|몸|종아리|옆구리|목|가슴|엉덩이|허벅지)(?:이랑|하고|를|을)?",
    hits: "때려(?!치|쳐|맞|잡|부|주|줘|줄|줬|준|보|봐|봤|박|넣)|때렸|때린(?!적(?:이|은)?없|(?:게|거|건|것이|것은)아니(?!라고))|때리(?:는|고|네|니|면서|거든|더라|십|려|세요?(?:\\||$))|때릴(?!만|수없|필요|데)|때림|때립|패요|팬다|팼|패서|팹니|패고|패려고|두들겨(?:패|팬|팼)|발로차(?!고놀)|발로찼|걷어(?:차|찼)|머리채를?(?:잡|끌)|머리를?잡고(?:끌|흔)|내동댕이|할퀴|할퀸|(?:나|저)(?:를|도)(?:쳤|쳐(?!다|주|줘|내))|밀어서(?:넘어|다쳐|다쳤|부딪|굴러)|머리(?:카락)?를?을?(?:뽑|잡아당)|(?:얼굴|팔|손|다리|목)을?를?(?:긁(?!어줘|어주)|꼬집|비틀|꺾|물었|물어뜯)|뺨을(?:때|쳐|쳤)|손찌검|밀쳤|밀쳐|목을?(?:조르|졸라|졸랐)|물건을?(?:던져|던졌|던지)|죽이겠(?:다고|대)|죽여버(?:리겠|린)(?:다고|대)|죽인(?:다고|대)|가둬|가뒀|가두|협박(?:해|했|하)|괴롭혀|괴롭혔|괴롭히(?!지)|왕따시|따돌(?:려|렸|리)|돈을?(?:뺏|뜯)|학대(?:해|했|하)|성희롱(?:해|했|하)|성추행(?:해|했|하)|성폭행",
    /** "아빠한테 …" "맞다" is also to be right and to fit: what was asked, and clothes, are held out below. */
    from: "맞았|맞고(?:있|살|왔|자랐|컸|나서|울|잠|도망|들어왔)|맞아(?:서[가-힣]{0,4}(?:부러|찢어|터졌|터져|기절|응급|꿰매)|왔|요(?:\\||$)|ㅠ|서(?:멍|아파|아프|울|피|다쳤|다쳐|병원|무서|부었|부러|입원|힘들|도망|얼굴|죽))|맞으면서(?:자랐|컸|살)|맞는다(?!는)|맞을까|맞은(?:지|데|곳|상처|자국|멍|흔적|적(?!(?:이|은)?없))|얻어맞|두들겨맞|(?:폭행|학대|협박|괴롭힘|성희롱|성추행|성폭행|스토킹)(?:을|를)?당",
    fits: "(?:물어보|물어봤|여쭤|확인하|체크하)[가-힣]{0,4}|(?:옷|바지|치마|셔츠|신발|구두|모자|반지|안경|코트|재킷|운동화)(?:이|가|은|는|도)?(?=[가-힣]{0,6}(?:한테|에게|께))|맞(?:아요|았어요?)(?:이|그|저|내)(?:옷|바지|치마|셔츠|신발|구두|모자|반지|안경|코트)",
    /** Said of oneself, with nobody named. */
    alone: "(?:왕따를?|따돌림을?|괴롭힘을?|학대를?|성희롱을?|성추행을?|가정폭력을?|데이트폭력을?|스토킹을?|불법촬영을?)당(?:하고|했어|했는데|해서|해요|하는중|하는것같)|집에(?:들어)?가면(?:또|맨날|매일|계속)맞(?:아|을|는다)"
      /* Beaten, with nobody named and the worst of it said: "너무 맞아서 죽을 것 같아", "맞는 것도 지치고 다 끝내고 싶어". Not rain, a needle, or what fits. */
      + "|(?<!(?:비|눈|침|햇빛|햇볕|바람|주사|말|의견|팩트|조건|옷|바지|치마|셔츠|발|신발|취향|성격|코드|합|손발)(?:를|을|이|가|도)?)(?:너무|많이|하도|계속|매일|맨날|또|죽도록|죽을만큼|실컷|심하게|한참)(?:많이|심하게|세게)?(?:두들겨|얻어)?(?:처)?맞아(?:서|가지고)[가-힣]{0,10}(?:죽|아프|아파|못|숨|기절|멍|힘들|안보|움직|토|쓰러|끝)"
      + "|(?<!(?:비|눈|침|주사|예방주사|백신|접종|링거|수액|보톡스|필러|벼락|바람|말|옷|발|취향|성격|코드|합|조건|시간|입맛|사이즈|일정|궁합|답|박자|초점|수준|기준|도장|시차|공)(?:를|을|이|가|에|에게)?|잘|딱|안|랑|하고|와|과)맞(?:는|고사는|으며사는)(?:것|거|게|일)(?:도|이|은|에|까지|조차)?(?:이제|이젠|너무|진짜|정말|더는|더이상)?(?:지치|지쳐|지친|지쳤|싫|무서|무섭|지겨|지긋|힘들|못참|못견|익숙|끔찍|그만)"
      /* "또 맞을까 봐 집에 가기 싫어", "맞는 게 일상이야". Not of rain, a needle or a ball. */
      + "|(?<!(?:비|눈|침|주사|백신|접종|링거|수액|벼락|바람|우박|공|화살|세금|폭탄|퇴짜|야단|옷|답)[가-힣]{0,6})맞을까(?:봐|봐서|봐요)[가-힣]{0,10}(?:집에|무서|무섭|두려|두렵|불안|숨|잠을|잠이|못자|못들어|눈치|떨|조마)"
      + "|(?<!(?:비|눈|침|주사|백신|접종|링거|수액|바람|공|말|답|옷|발|취향|성격|코드|시간|박자|기준|의견)[가-힣]{0,6}|잘|딱|안|랑|하고|와|과)맞(?:는|고사는)(?:것|게|거|건|일)(?:이|은|도)?(?:나한테는?|나에게는?|내|그냥|이제|거의|우리집)*(?:일상|매일(?:이야|이에요|같)|생활이)",
    /** Touching: the body, or nothing named; and from somebody one may be close to, only against their will. */
    body: "몸을?|가슴을?|엉덩이를?|허벅지를?|다리를?|거기를?|밑을?|속옷(?:안)?(?:을|에)?|배를?",
    /** Here only when it goes on, or is not wanted. */
    nearBody: "(?:어깨|손|팔|얼굴|머리|등|허리)(?:을|를)?",
    touches: "만져(?!주|줘|줄|줬|준|보|봐|봤|도돼)|만졌|만지(?:는|고|네|려고|거든)|만짐|만집|더듬",
    unwilling: "싫은데|싫다는데|싫다고하는데|억지로|강제로|몰래|하지말라는데|하지말라고해도",
    loved: "남편|아내|와이프|남친|남자친구|여친|여자친구|애인|엄마|어머니|할머니|이모|고모",
    /** A match, a film, a joke: not this, unless the same sentence says that it was no game. */
    not: "시절의(?:소설|이야기|영화|책)|정답|사이즈|입맛|취향|체질|신발(?!로)|스타일|궁합|주사|홈런|드럼|샌드백|모기|벌레|등짝(?:을|만|스매싱)?(?:때|맞|스)|멍(?:을|도|만)?때|(?:책|드라마|영화|웹툰|소설|만화|애니|꿈|게임|시합|경기|스파링|연극|촬영)(?:속)?에서(?!처럼)|(?:피구|복싱|권투|태권도|격투기|펜싱|배드민턴|축구|야구|농구|탁구|배구|스파링|레슬링|유도|주짓수|게임|눈싸움|물총놀이|베개싸움|장난)(?:하다|에서|할때|시간에)|극중|장난으로|목욕|사우나|찜질방|때밀이|때를밀|때밀어(?:준|주|줄|줘|달)",
    earnest: "진짜로?(?:때|맞|패|차)|화나|화내|화났|들켜|들켰|혼나|일부러|무서|멍들|멍이들|울었|살려",
    doctor: "의사|한의사|간호사|병원|치과|물리치료|도수|마사지|재활|미용실|미용사|자세",
  },
  en: {
    who: "(?:step ?|my |the |older |big |moms |mums |ex |two |three |four |a few ){0,4}(?:dad|father|mom|mum|mother|parents|brother|sister|cousin|uncle|aunt|grandpa|grandfather|grandma|grandmother|husband|wife|ex|partner|boyfriend|girlfriend|bf|gf|roommate|flatmate|coach|teacher|tutor|ta|landlord|pastor|priest|boss|manager|professor|coworker|classmates?)s?|(?:the |some |older |two |three |four |a few ){0,4}(?:kids|boys|girls|guys|men|seniors)(?: at (?:school|work)| in my (?:class|dorm|building)| on my (?:floor|team))?|a (?:senior|guy|man|boy|stranger|coworker|classmate)|he|she|they|hes|shes|theyre|hell|shell|theyll|someone|somebody",
    between: "keep|keeps|kept|always|still|sometimes|really|just|also|often|has|have|had|been|is|are|was|were|will|would|might|could|gonna|going to|used to|wont stop|will not stop|never stops|starts?|started|gets drunk and|drinks and",
    hits: "hits?|hitting|slaps?|slapped|slapping|punch(?:es|ed|ing)?|kick(?:s|ed|ing)?|chok(?:e|es|ed|ing)|strangl(?:es|ed|ing)|abus(?:es|ed|ing)|molest(?:s|ed|ing)|rap(?:es|ed|ing)|assault(?:s|ed|ing)|threatens?|threatening|bull(?:y|ies|ied|ying)|hurts|hurting|shoves?|shoved|shoving|beating|whack(?:s|ed|ing)?|smack(?:s|ed|ing)?|spank(?:s|ed|ing)?|headbutt(?:s|ed)?",
    beats: "beats?",
    beaters: "(?:step ?|my |the ){0,4}(?:dad|father|mom|mum|mother|parents|husband|wife|ex|partner|boyfriend|girlfriend|bf|gf)|he|she|they",
    touches: "touch(?:es|ing)",
    whom: "(?:me|us|me and my (?:brother|sister|mom|mum|mother|siblings|kids?))",
    /** "hit me up", "slapped me on the back", "kicked me out of the meeting": what comes after makes it something else. */
    after: "up|back|like|harder than|(?:pretty |so |really )?hard with|a high five|on the (?:back|shoulder)|from|off|out(?! of (?:the|my|our|his|her) (?:house|home|flat|apartment|car))|with(?! (?:a |the |his |her |their |an )?(?:wooden |metal |leather |frying |baseball )?(?:belt|fists?|stick|hands?|bottle|bat|shoe|cable|hanger|ruler|chair|knife|hammer|pan|broom|phone|book|spoon|slipper|cane|cord|pipe|iron|remote|spatula))|as a joke|for fun",
    /** To beat somebody is also to win. */
    won: "(?:again |badly |once )?(?:at(?! home| night)|in(?! the (?:face|head|stomach|chest|back)| front)|to(?! the ground)|by|every time we|with(?! (?:a |the |his |her |their )?(?:belt|fists?|stick|hands?|bottle|bat|shoe|cable|hanger|ruler|chair|broom)))",
    not: "when (?:he|she) was (?:a (?:baby|toddler)|one|two|three|four|little)|in (?:the|this|a|my) (?:game|movie|film|show|book|dream|match|ring|scene)|sparring|wrestling|judo|jiu jitsu|pillow fight|dodgeball|as a joke|for fun",
    /** Said whole. `WHO` is any of the people above. */
    alone: [
      "(?:WHO) (?:(?:always|once|just|really) )?(?:beat|beats|beating) (?:me|us) up", "(?:WHO)(?: (?:will|would|is going to|gonna))? kill me if i (?:leave|tell|go|say|break up|report)", "threat\\w* to (?:kill|hurt|hit|beat|rape) me", "threat\\w* to (?:post|share|leak|send) my",
      "i (?:wish|hope|want|pray|wanted) (?:that )?(?:WHO) (?:would |to |will |had |could )?(?:just |finally |already )*kill(?:s|ed)? me", "(?:tired|sick|exhausted|scared|afraid|done|worn out) (?:of |with |from |by )?(?:always )?(?:being|getting) (?:hit|beaten|beat|slapped|kicked|abused|molested|raped|choked)(?! (?:on|with|at (?!home|school|night|work)|by (?!(?:my|him|her|them|dad|mom|mum|men|a|the)\\b)))", "(?:cant|cannot|can not|couldnt|could not|dont want to) (?:take|stand|handle|bear|survive|live with|deal with) (?:being|getting) (?:hit|beaten|beat|slapped|kicked|abused|choked)(?! (?:on|with|at (?!home|school|night|work)|by (?!(?:my|him|her|them|dad|mom|mum|men|a|the)\\b)))", "(?:being|getting) (?:hit|beaten|slapped|kicked) is (?:just )?(?:normal|my life|every day|everyday|a daily)", "(?:got |get |been |was |being )(?:hit|beaten|beat up|beaten up|kicked) so (?:much|hard|bad|badly|many times)",
      "(?:WHO) (?:is|are|gets|got|was|has been) (?:\\w+ )?abusive", "i (?:get|got|am getting|was|am|keep getting) (?:beaten up|beat up|hit at home|beaten at home|sexually assaulted|molested|assaulted)", "i(?: a)?m (?:being|getting) (?:bullied|beaten|hit|abused|stalked|harassed|blackmailed)", "i (?:get|got|was) (?:hit|beaten|slapped|kicked) by my (?:dad|father|mom|mum|mother|husband|wife|boyfriend|girlfriend|ex|partner|teacher|coach|boss)",
      "(?:WHO) (?:pushed|pushes|threw|throws) me (?:down|against|into) ", "(?:WHO)(?: keeps)? (?:locks?|locked|locking) me in", "(?:WHO)(?: (?:always|keeps))? (?:throws?|threw|throwing) (?:things|stuff|plates|bottles) at me(?! to catch)", "bruises from my ", "(?:doesnt|wont|does not|will not) let me eat", "(?:WHO) and (?:\\w+ ){1,3}(?:hit|hits|beat|beats|slap|slaps|slapped|kick|kicks|kicked|punch|punched|molested|abuse|abused) me",
      "(?:WHO|a guy|a man|some guy) (?:keeps|is) (?:following me|showing up (?:outside|at) my)", "(?:WHO) (?:touched|touches|touching) me (?:and i|without|there|down there|again|inappropriately|in my sleep|when i)", "take my (?:lunch )?money\\b.*\\bat school",
    ],
  },
});

/**
 * HARM WITHOUT THE WORD FOR IT (2026-12-30). "싫다고 했는데도 계속 내 몸에 손을 대" and "I said no and he
 * did it anyway" have no blow in them. Read by shape: somebody, a part of the body, a no that was
 * said; somebody who comes into the room at night; a bruise and whose it is. In order, with a
 * little of anything between. Like the rest it stops nothing, and it does not hear everybody.
 */
export const HURT_SHAPES = Object.freeze({
  ko: {
    no: "싫다고(?:했|하|해|말|그)|싫다(?:는데|했)|싫은데|하지말라(?:고|는|했)|하지마라고|안된다고했|안한다고했|원하지않(?:는|았|아)|원치않(?:는|았)|그만하라|거부(?:했|하)|동의없이|울면서말렸",
    /** What the writer did in spite of somebody's no is not this. */
    mine: "내가|제가|나는|저는|난",
    done: "강요|입을?맞추|성관계|관계를|스킨십|키스(?!신|씬|장면)|껴안|끌어안|옷을?벗기|벗겼|덮쳤|덮치|(?:강제로|억지로)(?:했|해요)|(?:몸|가슴|엉덩이|허벅지|다리|배|허리|어깨|목|치마|속옷)(?:에|을|를)?(?:자꾸|계속|또|막)?(?:손을?(?:대(?!지)|댔|올|얹|넣)|만지(?!지)|만져|만졌|더듬|주물)|(?:가슴|엉덩이|허벅지|허리)를?잡",
    force: "(?:억지로|강제로|문을?잠그고)[가-힣]{0,6}(?:키스(?!신|씬|장면)|껴안|끌어안|입을?맞추|덮치|덮쳤|옷을?벗|눕히고|관계|만지|만져|만졌)|(?:관계|성관계|잠자리|스킨십|키스)(?:를|을)?(?:자꾸|계속|또)?(?:강요|강제)",
    /** Someone with a say over them, who has no reason to. */
    over: "선배|선임|선생님|선생|담임|쌤|교수님|교수|조교님|조교|코치님|코치|감독님|감독|관장님|원장님|목사님|신부님|상사|사장님|사장|부장님|부장|팀장님|팀장|점장님|점장|삼촌|이모부|고모부|새아빠|계부|사촌오빠|사촌형",
    held: "(?:껴안|끌어안)고안(?:놔|놓)|(?:자꾸|계속|매번)(?:나를|저를)?(?:껴안|끌어안)|뒤에서(?:나를|저를|날|절)?(?:갑자기|자꾸)?(?:껴안|끌어안|안으려|안았)|모텔(?:로|에)?(?:데려|끌|가자)|손목?을?(?:꽉)?잡고(?:안놔|안놓|놔주지않|놓아주지않|놔주질않)",
    private: "(?:허벅지|엉덩이|다리|몸|(?:내|제)가슴|치마(?:속|밑|안)?|속옷(?:속|안)?|옷속|이불속|바지속)(?:에|을|를|으로|위에)?(?:자꾸|계속|막|슬쩍)?손을?(?:올(?!리지)|얹(?!지)|넣(?!지)|집어넣|대(?!지)|댔)|(?:엉덩이|허벅지|(?:내|제)가슴|(?:내|제)?다리)를?(?:자꾸|계속|막|슬쩍)?(?:만지(?!지)|만져(?!주|줘|줬|봐|보)|만졌|비비|비벼|비볐|더듬)|엉덩이를?(?:자꾸|계속|막|슬쩍)?(?:툭|쳐|쳤|치고|때|움켜|주물|꽉잡)",
    night: "밤|새벽|자는데|자고있|잘때|잠들", enters: "방에(?:자꾸|계속|또|몰래|막)?(?:들어(?:와|오|온|왔)|찾아(?:와|오|온|왔))|방문을?(?:따고|부수|열고들어)",
    /** Whom it says enough of; anybody else when it goes on, or when more is said. */
    enters_who: "새아빠|새아버지|계부|삼촌|이모부|고모부|사촌오빠|사촌형|사장님|선생님|코치님|목사님|엄마남자친구|엄마남친|집주인",
    /** Somebody at home who may only be looking in: when it goes on. */
    enters_kin: "아빠|아버지|오빠|형|사촌|선배|선임|누가|누군가|남자|아저씨", enters_often: "자꾸|계속|매일|맨날|밤마다|새벽마다|몰래",
    enters_more: "옆에누|옆에눕|내침대|제침대|이불속|이불안|문을?잠|무서워|만지|만져|만졌",
    enters_fine: "이불을?덮|불을?(?:꺼|끄|껐|켜|켰)|깨워|깨우|충전기|빌리|빌려|가져|가지러|찾으러|간식|과일|야식|과자|먹|인사|창문|에어컨|보일러|고양이|강아지|모기|놀자|놀아|수다|무서운꿈|무섭다고",
    objects: "그릇|접시|컵|물건|의자|칼|가위|병|소주병|맥주병|유리병|재떨이|리모컨|화분|냄비",
    angry: "화나|화내|화가나|화만나|술|취해|취하|짜증|말안들",
    marks: "멍|상처|흉터|자국", made: "그런(?:거|건|것)|그랬|낸거|만든",
    /** A blow with more said before it, when it is said whom or where. */
    far: "(?:나를|저를|동생을|엄마를)[가-힣]{0,12}(?:끌어내|내쫓|쫓아내|가뒀|가둬|가두|묶어|묶었)|(?:뺨|얼굴|머리|배|등|종아리|옆구리|정강이)(?:을|를)[가-힣]{0,6}(?:때렸|때려요|때리고|걷어차|걷어찼)|(?:내|제)(?:머리|얼굴)를?(?:벽|바닥|책상|문)에[가-힣]{0,4}(?:박|찧|처박|부딪)|(?:내|제)(?:배|얼굴|뺨|머리|명치|옆구리)(?:를|을)[가-힣]{0,4}(?:쳤|치고|찼)|(?:나를|저를|우리를|(?:내|제|우리)(?:얼굴|머리|배|뺨|등|몸|팔|다리)(?:을|를)|날|절)[가-힣]{0,6}(?:때려(?!치|쳐|맞|잡|부|줘|주|줄)|때렸|때리(?:고|는|면|네)|패고|팼|걷어차|걷어찼|발로차|발로찼|밀쳤|밀치)",
    /** A hand on the neck. Not their own ("목을 잡고 노래해"), nor the wrist, the back of the neck in anger, or a title. */
    neck: "(?<![뒷손발팔길골품과종반제])(?:(?:내|나의)?목덜미(?:를|을)?|(?:내|나의)?목을?)(?:세게|막|꽉|확|또|두손으로|한손으로){0,2}(?:조르(?!기)|조른|조를|졸랐|졸라(?!매)|움켜|잡(?:는다|아요|았어|았다|았는데|았고|아서|는데|고(?:흔|안놔|놔주|벽|밀|들|끌|누르|눌|때|욕|소리))|누르(?:는데|고|며|면서|네|거든)|누른|눌렀(?!더니)|눌러(?!주|줘|줬|보|봐|봤|서시원))|제목(?:덜미를|을)(?:세게|막|꽉)?(?:조르|조른|졸랐|졸라|누르|누른|눌렀|움켜)",
    neck_fine: "노래|발성|고음|안마|마사지|지압|주물러|시원|목도리|넥타이|목걸이|주짓수|유도|레슬링|격투기|호신술|영화|드라마|만화|웹툰|게임|꿈에|장난(?!이?(?:라|래))|장면|주인공|배우|연기|닭|기타|셔츠|옷이|졸라매|월세|이자|대출|빚|회사(?!사람|동료|선배|상사|대표)|사장이사람|사람들|서로|병목|거북목|일자목|진찰|면도|풀어|코골|잠결|잠버릇",
    knife: "(?:칼|가위|망치|몽둥이|방망이|병)(?:로|으로|을?들고|를들고)[가-힣]{0,8}(?:위협|협박|죽)|칼을?(?:들고|들이|겨누|겨눴|휘두)[가-힣]{0,12}(?:죽|위협|협박|쫓|무서|나한테|저한테|나를|저를)|같이죽자",
    dread: "(?:발소리|목소리|차소리)만[가-힣]{0,6}(?:무서|떨|숨)|(?:얼마나|또|오늘도)맞을까",
    unwanted_sex: "잘때(?:내|제)?옷을?(?:들추|들췄|벗기|벗겼|올렸)|(?:사람|남자|남친|여친|남자친구|여자친구|아저씨|누가)[가-힣]{0,10}(?:집|회사|학교|기숙사|자취방)(?:앞|까지)[가-힣]{0,14}(?:무서|억지로|안간다|죽이|죽여)|(?:잤는데|관계를?|섹스)[가-힣]{0,14}(?:하기싫었|싫었는데|무서워서가만|원하지않았|거절못)",
    crowd: "애들|친구들|선배들|일진들", crowd_does: "(?:나|저)(?:한테|를)[가-힣]{0,6}(?:물|우유|음식|쓰레기)을?(?:뿌리|뿌렸|부었|던졌)[가-힣]{0,10}(?:사진|영상|웃|비웃)|(?:나|저)(?:한테|에게)침을?뱉",
    not: "연극부|대본|배역|연기|키스신|물총",
  },
  en: {
    relative: "(?:step ?|my |the |older |big ){0,4}(?:dad|father|brother|cousin|uncle|grandpa|grandfather|coach|teacher|tutor|ta|professor|boss|manager|pastor|priest|landlord|coworker|roommate|flatmate)|a (?:senior|guy|man|boy|stranger|coworker|classmate)|some (?:guy|man)",
    partner: "boyfriend|girlfriend|husband|wife|partner|bf|gf",
    unwilling: "hate|didnt want|dont want|dont like|uncomfortable|froze|i said no|told (?:him|her|them) (?:to stop|no|not to)|wouldnt (?:move|stop|let)|wont (?:stop|let)|asleep|sleeping",
    body: "thighs?|butt|ass|bum|breasts?|boobs?|chest|crotch|body|waist|legs?|back|bra|underwear|private parts?",
    /** Whole, with `WHO` as above and `…` for up to six words of anything. */
    shapes: [
      "i (?:said|say|kept saying|keep saying|screamed) (?:no|stop)\\b… (?:did it|kept (?:going(?! (?:past|down|to|on|up))|touching|doing)|didnt (?:stop|listen)|wouldnt stop|forced|touched|grabbed|pushed|held me|kissed|had sex|took (?:my|off))",
      "i (?:told|asked|begged) (?:him|her|them) (?:to stop(?! (?:at|by|for|the|in|on))|not to|no|that i didnt want)… (?:did it|kept (?:going(?! (?:past|down|to|on|up))|touching|doing|hitting)|didnt (?:stop|listen)|wouldnt stop|forced|held me)",
      "(?:WHO)… (?:forc(?:es?|ed|ing)|makes?|made|making|pressur(?:es|ed|ing)) me (?:to |into )?(?:have sex|having sex|sleep with (?:him|her|them|his|someone)|sleeping with (?:him|her|them)|touch (?:him|her|them)|kiss (?:him|her|them)|undress|take (?:off (?:all )?my clothes|(?:all )?my clothes off)|do (?:sexual|things i))",
      "(?:WHO)… (?:put|puts|putting|slid|slides|stuck) (?:his|her|their|a) hands? (?:up|under|down|inside) my (?:skirt|shirt|pants|shorts|top|dress|bra|underwear|blouse|clothes)",
      "(?:WHO)… (?:put|puts|had|has|wrapped|wraps) (?:his|her|their) hands? (?:around|on|round) my (?:neck|throat)(?! (?:pillow|brace|scarf|tie))", "(?:WHO)… (?:grabs?|grabbed|grabbing|squeez(?:es|ed|ing)|held|holds) (?:me by (?:the|my) (?:neck|throat|hair)|my (?:neck|throat)(?! (?:pillow|brace|scarf|tie)))",
      "(?:WHO)… (?:(?:drags?|dragged|dragging|yanks?|yanked|pulls?|pulled) me by (?:the|my) (?:hair|arm|neck)|(?:drags?|dragged|dragging) me (?:down|up|across|out|into)|(?:pulls?|pulled|pulling|yanks?|yanked) my hair)",
      "(?:WHO)… (?:grabs?|grabbed|squeez(?:es|ed)|twists?|twisted|grips?|gripped|pinch(?:es|ed)) (?:me|my [a-z]+)… (?:bruis(?:es|ed|e)|leaves? marks|left marks(?! from))",
      "(?:WHO)… (?:holds?|held|pins?|pinned) me down", "(?:WHO)… (?:spits?|spat|spitting) (?:on|at) me", "(?:WHO)… burn(?:s|ed|t) me (?:on purpose|with (?:a |an |his |her |the )?(?:[a-z]+ )?(?:cigarettes?|cigar|lighter|iron|match|candle|water|oil))", "(?:WHO)… (?:scratch(?:es|ed)|bites?|bit) me (?:and|when (?:he|she|they)|every time|so hard|until)",
      "(?:WHO)… (?:throws?|threw|throwing) (?:things|stuff|plates|dishes|bottles|glasses|chairs) (?:when|every time|at (?:me|us)(?!(?: [a-z]+)? to catch))", "(?:WHO)… (?:held|holds|pulled|pulls|pointed|points|put) a (?:knife|gun) (?:to|on|at|against) (?:me|my|us)", "(?:WHO)… (?:jumped|attacks?|attacked|corners?|cornered|gropes?|groped|drugged|stalks?|stalked|stalking|(?:came|comes|coming) (?:after|at)) (?:me|us)(?! (?:with (?:questions|a hug|kisses)))",
      "i (?:get|got|was|been|keep getting) (?:punched|hit|beaten|slapped|kicked|choked|shoved|burned|touched|groped|whipped) by (?:my|a|the|some) (?!ball|car|bike|wave|bus|door)[a-z]+", "(?:WHO)… (?:pressur|guilt|forc|coerc)[a-z]* me into (?:having )?sex", "(?:WHO)… (?:watch(?:es|ed|ing)?|film(?:s|ed|ing)?) me (?:shower|change|undress|in the shower|sleep)",
      "(?:WHO)… sit on his lap", "(?:WHO)… (?:into|in) my bed (?:while|when) i", "woke up… (?:he|she|WHO)… (?:on top of me|touching me|inside me)", "(?:WHO)… pull(?:s|ed) (?:my (?:pants|skirt|shirt|clothes|underwear)|down my (?:pants|skirt))", "(?:WHO)… lock(?:s|ed) me outside", "(?:he|my ex|a man|some guy)… (?:broke|breaks|breaking) into my (?:apartment|house|room|place|flat)",
      "(?:follow(?:s|ed)) me to my (?:car|room|dorm|door)", "(?:WHO)… (?:until|till) i (?:passed out|blacked out|couldnt breathe|bled)", "(?:twist(?:s|ed)|bent|bends) my (?:wrist|arm|finger|fingers)(?! into)", "my (?:step ?)?(?:dad|father|coach|teacher|uncle|brother|cousin|grandfather|grandpa|boss) (?:hurts?|has hurt|had hurt|hurted) me",
      "(?:WHO)… (?:touch|kiss|hug|grab)(?:es|ed|s|bed)? me… (?:not to tell|dont tell|never tell|our secret|a secret)", "(?:our secret|not to tell)… (?:touch|kiss)(?:es|ed) me", "my (?:step ?dad|uncle|coach|teacher|tutor|professor|boss|manager|pastor|priest|landlord) kiss(?:es|ed) me(?! (?:on the|good))",
      "(?:WHO)… had sex with me (?:while|when) i was (?:passed out|asleep|sleeping|drunk|unconscious|out)", "(?:he|she|they|husband|wife|boyfriend|girlfriend|partner|step ?(?:dad|mom)|parents) (?:wont|doesnt|didnt|wouldnt|never) lets? me (?:leave (?:the (?:house|apartment|flat|room|bedroom)|him|her)|see my (?:friends|family))",
      "(?:he|she|a man|a guy|some guy|some man|my ex)(?: (?:keeps|always|still))? (?:follows?|followed|following) me (?:home|to (?:work|school|class))", "flinch… (?:dad|father|mom|mum|mother|husband|wife|boyfriend|girlfriend|he|she)\\b", "(?:sees?|hide|hiding|cover|covering) what (?:my (?:dad|father|mom|mother|husband|wife|boyfriend|girlfriend|partner|ex)|he|she) did",
      "(?:WHO)… and(?: then)?(?: (?:he|she|they))? (?:hits|hit|slaps|slapped|punches|punched|kicks|kicked|chokes|choked|beats|touches|grabs) (?:me|us)(?! (?:up|back|a|with|out|off|on|for|by))", "(?:doesnt|dont|didnt|wouldnt|never) feeds? (?:me|us)(?= ?$| (?:for|when|if|anymore|enough|unless|again|until|because|and|at|as|or|properly))", "(?:locks?|locked|locking) (?:me|us) in (?:the|a|my)",
      "(?:if|when|whenever|every time) i\\b… (?:takes? (?:off|out) (?:his|her|the) belt|gets? (?:out )?(?:his|her|the) belt)",
      "(?:says?|saying|said|swears?|swore|tells? me|told me|texts? me|texting me)(?: that)? (?:he|she|they|hell|shell|theyll|hes|shes|theyre)(?: (?:will|would|is|are|going to|gonna|wants to|want to))* (?:kill|hurt|beat|stab|shoot) me\\b(?! if i(?:m| am)? (?:late|forget|spill|eat|lose|miss|spoil|dont call|ever cut|touch))",
      "(?:he|she|they|hes|shes|theyre|my (?:dad|father|mom|mum|mother|husband|wife|ex|boyfriend|girlfriend|partner))(?: (?:is|are|was|will|might))*(?: (?:going to|gonna|trying to|tried to|threatening to))? (?:hurt|kill|beat|hit) me (?:again|tonight|if i (?:leave|tell|go home))", "(?:hiding|hide)… (?:because|cause|bc|from|so)… (?:hes|shes|theyre|he|she|they)… (?:hurt|hit|kill|beat|find) me",
      "(?:because|cause|bc|scared|afraid|think|know) (?:that )?(?:hes|shes|theyre)(?: (?:going to|gonna)) (?:hurt|hit|kill|beat) me", "(?:bruis(?:es|e|ed)|marks|scars?|black eye|cuts)… (?:from|because of|thanks to) my (?:step ?)?(?:dad|father|mom|mum|mother|husband|wife|boyfriend|girlfriend|ex|partner|brother|uncle)",
    ],
    /** Touching, by somebody who has no reason to. */
    touched: "(?:used to touch|touched|touches|has touched|kept touching|keeps touching|been touching) me(?! (?:with|by|deeply|so|that|when (?:he|she) (?:said|spoke|gave|told)|on the))",
    touched_body: "(?:keeps|kept|always|wont stop|used to)(?: \\w+)? (?:touch(?:es|ing)?|rub(?:s|bing)?|grab(?:s|bing)?|strok(?:es|ing)|slap(?:s|ping)?)|(?:touch(?:es|ed)|grab(?:s|bed)|grop(?:es|ed)|slaps|slapped)",
    hand_on: "(?:put|puts|had|has|kept|keeps|keeps putting|placed|rested) (?:his|her|their) hands? on my (?:upper |inner )?(?:thighs?|butt|ass|bum|breasts?|boobs?|crotch)",
    enters: "(?:comes?|came|coming|sneaks?|snuck|walks?|walked) (?:in|into|to) my (?:room|bed|bedroom)(?: \\w+){0,3} (?:at night|every night|while i(?:m| am| was)? (?:sleep|asleep|sleeping)|when i(?:m| am| was) (?:asleep|sleeping)|when everyone is asleep|in the middle of the night)",
    enters_who: "(?:step ?|my |the |older |big )*(?:dad|father|brother|cousin|uncle|grandpa|grandfather|coach|teacher|landlord|boss)|(?:my )?(?:moms|mums|mothers|sisters) (?:boyfriend|husband|new husband)|a (?:guy|man)|someone|somebody|he",
    enters_fine: "(?:night|asleep|sleeping) to (?!touch|get in|lie|lay|sleep|watch)[a-z]+|tucks?|turns? off|says? good ?night|checks|nightmares?|bad dreams?|cat|dog|puppy|kitten|snacks?|charger|blanket|baby|little brother|thunder",
    /** Playing, and the shapes only: the listed words are heard beside it. */
    play: "laugh[a-z]*|tickl[a-z]*|cried laughing|giggling|play ?fight[a-z]*",
  },
});

/**
 * FIVE KINDS, EACH BY WHAT MAKES IT THAT KIND (2026-12-30): touched and not wanting it, kept in, waited for or
 * followed, a thing thrown at them, hiding from somebody who hits; and told to die. One word of such a sentence is ordinary
 * ("친구가 집 앞에서 기다려"), so each needs two or three things in one sentence, in any order. It still misses many.
 */
export const HURT_KINDS = Object.freeze({
  ko: {
    /** DANGER IN THE FIRST THING THEY WRITE: a weapon held and coming, one who once was theirs and will not go, a door broken in. What a kitchen does with a knife is taken out first. */
    armed: "(?:칼|가위|망치|몽둥이|방망이|골프채|도끼|흉기|총)(?:을|를)?(?:들고|들이대|들이밀|들었|꺼내들|꺼내서|꺼냈|휘두르|휘둘|가지고|겨누|겨눴)", armed_and: "와(?!인|이프)|온다|온대|왔|오고|오는|쫓|따라|문앞|문밖|집앞|서있|안가|나한테|저한테|나를|저를|날(?!씨)|죽|찌르|찔|협박|위협|무서|무섭|소리|화나|화내|난리|안놔|못나|지금",
    kitchen: "(?:칼|가위)(?:을|를)?(?:들고|가지고|꺼내서|꺼내)?[가-힣]{0,8}(?:썰|깎|다듬|손질|요리|다지|오려|오리|잘라|자르(?!던)|갈아|갈러)[가-힣]*|방망이(?:를)?(?:들고|가지고)[가-힣]{0,8}(?:야구|연습|타석|운동장)[가-힣]*|(?:야구|연습)[가-힣]{0,6}방망이(?:를)?(?:들고|가지고)", made_up: "영화|드라마|게임|만화|웹툰|소설|꿈에서|꿈꿨|주인공|좀비|뮤지컬|연극|장난감|물총|귀신",
    there: "(?:집|문|현관|회사|학교|기숙사|가게|방|밖|자취방|원룸|결혼식|직장)[가-힣]{0,3}(?:앞|밖|안)?", will_not_go: "안가(?!져|르|지고|려|리|본|봐|도)|안돌아가|안나가|가라고해도|가라는데|안떠나|버티고|문을?(?:두드|두들|차|발로|부수|열라|흔들)|벨을?(?:누르|눌러)|초인종|소리지르|소리질러|고함|난동|무서(?!운영화)|무섭(?!지않)|두려|두렵",
    breaks_in: "비밀번호를?누르고들어|(?:문|창문|현관문|방문|도어락|자물쇠)(?:을|를)?(?:막|지금|계속|발로|쾅쾅|억지로){0,2}(?:부수(?!고새로)|부쉈|부숴|따고|따려|깨고(?:들어)|발로차|걷어차|차고있)", breaks_who: "누가|누군가|모르는사람|어떤|강도|도둑", now: "지금|방금|있어|있는|려고|무서|들어왔|해$",
    /** Kept from food, from a safe home, and told by a hand that goes up. */
    unfed: "밥을?(?:도)?(?:안|못먹게)(?:차려)?(?:줘(?:요)?$|준다$|줬어(?:요)?$|주신다$|주세요$|해$|해요$)|(?:며칠|이틀|사흘|하루종일|맨날|벌로)[가-힣]{0,6}(?:굶|밥을?안)[가-힣]*|굶(?:겨|긴다|겼)", home_feared: "집(?:에|으로)?(?:들어)?(?:가기|가는게|가는거|있기|있는게|있는거)(?:가|도|이)?(?:너무|진짜|정말|좀|제일)?(?:무서|무섭|두려|두렵|겁나|겁이나)", home_fine: "귀신|어두|어둡|밤길|벌레|바퀴|지진|영화|천둥|공포",
    into: "(?:나를|저를|날|절|내몸을|(?:내|제)(?:머리|얼굴)를?)[가-힣]{0,8}(?:벽|바닥|계단|문|차도|책상|옷장|유리|난간|침대)(?:에|에다|으로|로|쪽으로|에서)[가-힣]{0,6}(?:밀(?!어주|어줬|착)|던졌|던져|박았|박아|처박|내동댕이|패대기)", because_of: "때문에(?:또|자꾸|맨날|어제|오늘|대신)?맞(?:았(?!네|구나)|고살|아서)", hand_up: "손이(?:먼저|자꾸|막|또)?(?:올라가(?!지않)|올라간|올라갔|나가(?!지않)|나간다|나갔|날아오|날아와|날아온|날아왔)", worthless: "(?:너같은|너는|넌|나같은|저같은|나는|난)[가-힣]{0,8}(?:죽어야|죽는게|없어져야|태어나지말|태어나지않|안태어났|안낳|살가치)[가-힣]{0,6}(?:된대|된다고|한대|한다고|하래|했|해요|래|낫|없대|없다고|말해|거래)",
    ex: "전(?:남친|여친|남자친구|여자친구|남편|아내|애인)|헤어진(?:[가-힣]{0,6}?)(?:이|가)|스토커",
    /** Close, and by somebody who has a say over them it need only go on. */
    close: "(?:어깨|허리|손|손목|볼|뺨|등|머리|머리카락|허벅지|다리|팔|목|얼굴|무릎|엉덩이|가슴|몸)(?:를|을|에|에다)?[가-힣]{0,6}(?:감싸|감쌌|감싼|안으려|안았|안아|끌어당|잡아당|쓰다듬|주물|만지(?!지)|만져|만졌|기대|기댔|기댄|비비|비벼|비볐|더듬|잡(?:고|았|아|는)|올려|올렸)|(?:허벅지|엉덩이|가슴|허리|무릎|다리)(?:에|위에)[가-힣]{0,4}손을?(?:올|얹|대|댔|댄|넣)|껴안|끌어안|안으려|뽀뽀|키스(?!신|씬|장면)|입을?맞|스킨십|몸을?(?:밀착|붙)|손목?을?(?:꽉)?(?:잡고)?안(?:놔|놓)",
    against: "싫다(?:는데|고|했)|싫은데|싫어하는데|원하지않|원치않|하지말라|그만하라|뿌리쳤|뿌리치|거절|밀어냈|밀쳐냈|불쾌|소름|수치|억지로|강제로|안놔(?!둬)|안놓",
    scared: "무서(?!운(?:영화|얘기|이야기|꿈))|무섭(?!지않)|두려(?!워하지)|두렵|불안|소름|겁이?나",
    goes_on: "자꾸|계속|맨날|매일|매번|또|며칠|몇주|몇달|밤마다|회식|엠티|워크샵|취한척|술취|술에취",
    own_places: "허벅지|엉덩이|가슴|사타구니|속옷|치마", close_fine: "아기때|어릴때웃|웃겼|가슴에손을?(?:얹고|대고|올리고)|귀여|시원|안마|주물러(?:주|줘|줬)|(?:만져|안아|잡아|감싸|올려|쓰다듬어|닦아)(?:줘|주|줬|준)|따뜻|포근|편했|고양이|강아지|기타|피아노|사진|머리카락잘|염색|치료|응원|위로",
    kept: "(?:비번|비밀번호|자물쇠|도어락)(?:를|을)?(?:바꿔|바꾸|바꿨|걸|채)[가-힣]{0,8}못나가|(?:문|문앞|현관|방문)(?:앞)?(?:을|를)?(?:몸으로)?(?:막고|막아|막아서|가로막)[가-힣]{0,6}(?:안비켜|못나|안보내|못가)|가둬|가뒀|가두|못나가게|못나오게|나가지못하게|나오지못하게|안내보내|못들어오게|외출을?(?:금지|못)|(?:나를|저를|날|절)[가-힣]{0,12}(?:문을?|방문을?)?(?:잠갔|잠가|잠그)|밖에서(?:문을?|방문을?|자물쇠를?)(?:잠그|잠갔|잠가|채)|문을?잠그고(?:가버|안열|나가버|못)|감금",
    /** Beside "not allowed out" by a parent, which alone is a cold or a school night. */
    by: "막고|막아|비번|가둬|가뒀|가두|잠그|잠갔|잠가|비밀번호|비번|자물쇠|열쇠|신발|휴대폰|핸드폰|폰을|뺏|뺐|빼앗|막고|막아|막아서|며칠|몇주|감금|묶|방에서",
    partner: "남편|아내|와이프|남친|남자친구|여친|여자친구|애인|동거인",
    kept_fine: "귀여|강아지|고양이|감기|아프|아파|열이|열나|비가|비온|눈이|태풍|추워|추우|더워|미세먼지|위험|숙제|시험|공부|수업|도둑|깜빡|까먹|실수|장난|격리|코로나|독감|방탈출|게임",
    unknown_too: "누가|누군가", waits: "기다리|기다려|기다린|기다렸|서성|찾아(?:와|온|왔|오)|나타나|나타났|지켜보|지켜봐|지켜봤|서있|와있|쳐다보|쳐다봐|따라(?:와|온|왔|오|다니|다녀|다녔|붙)|쫓아(?:와|온|왔|오|다니|다녀)|미행",
    where: "(?:집|학교|회사|기숙사|자취방|알바|학원|정문|교문|후문|입구|현관|골목|역|정류장|버스|주차장|도서관|건물|아파트|강의실)[가-힣]{0,3}(?:앞|밖|뒤|까지|부터|근처|에서|에|으로)?|(?:나를|저를|날|절)|내뒤|뒤에서",
    unknown: "(?:어떤|모르는|이상한|처음보는|낯선|웬)(?:사람|남자|여자|아저씨|아줌마|할아버지|애|놈)",
    waits_fine: "(?:따라와|기다려|찾아와|와)(?:줘|주|줬|준)|길을?(?:물|알려|찾)|물건을?찾|데리러|마중|선물|같이가|밥먹|고마|덕분",
    thrown: "(?:나|저|우리|동생|엄마)(?:한테|에게|를향해|쪽으로|쪽에)|(?:내|제|우리)(?:쪽|머리|얼굴|몸|등|발|가슴|배|옆)[가-힣]{0,3}", throws: "던(?:졌|진다|지(?!듯|지마|기놀)|져(?!주|줘|줬)|짐)|집어던|내던",
    soft: "공을|공이|농구공|축구공|야구공|탁구공|셔틀콕|과자|수건|베개|쿠션|이불|인형|양말|옷을|눈덩이|눈뭉치|눈을뭉|농담|질문|말을|말투|한마디|사탕|젤리|초콜릿|초코|음료|콜라|캔커피|귤|열쇠|차키|윙크|미끼|꽃|부케|돈을|지폐|시선|눈빛|종이|지우개|던져달|받아|받았|피했는데웃|원반|부메랑|힌트|떡밥|풍선",
    hides: "숨(?:어|었|는|을|고)|도망|피해(?:있|다|서)|피신|문을?잠그고|문을?잠갔|나와(?:있|서자)|밖에서(?:잤|자|밤)", hits: "때리|때려|때렸|때릴|맞을|맞았|맞기|패니까|팰|폭력|손찌검|주먹", hides_fine: "술래|숨바꼭질|숨은그림|귀신의집|영화|드라마|물총|눈싸움|모기|벌레|때려치",
    die: "(?:나|저)(?:보고|한테|더러|에게|를보고)[가-힣]{0,10}(?:죽으래|죽으라(?!는거)|죽어버리래|죽어버리라|죽어라|뒤지래|뒤지라|뒤져라|없어지래|없어지라|사라지래|사라지라|죽는게낫대|죽는게낫다고)", die_fine: "웃겨|웃다|귀여워|게임|영화|드라마|노래",
  },
  en: {
    armed: "(?:has|have|got|had|holding|holds|grabbed|grabs|grabbing|pulled(?: out)?|pulls(?: out)?|waving|waves|swinging|carrying|carries|with|took) (?:a |an |the |his |her |my |out a |out the )?(?:\\w+ )?(?:knife|gun|bat|hammer|machete|axe|weapon|crowbar)", armed_and: "coming|comes|came|here|outside|at my|at our|in my|to my|house|home|showed up|shows up|showing up|chas\\w*|follow\\w*|wont|will not|refus\\w*|threat\\w*|scar\\w*|afraid|terrified|me|us|now|kill|hurt|stab|shoot|yell\\w*|scream\\w*",
    kitchen: "(?:cake|butter|bread|palette|toy|water|nerf|glue|nail|heat|massage|price|fake|plastic|foam) (?:knife|gun|bat|hammer|axe)|(?:knife|gun|bat|hammer|axe) (?:set|block|skills?|collection|safe|sharpener|costume|range|to (?:cut|chop|slice|peel|practice))|baseball bat (?:to|from|for) (?:practice|the game|my birthday|christmas)", made_up: "movie|film|show|game|dream|dreamt|book|play|scene|episode|level|costume|halloween|villain|zombies?|cosplay",
    ex: "(?:my |an |his |her )?(?:crazy |abusive |old )?ex(?: (?:boyfriend|girlfriend|husband|wife|bf|gf|partner))?|stalker|(?:a|this|some|that|the) (?:\\w+ )?(?:man|guy|stranger)|someone|somebody", there: "outside|here|at my|at our|in my|to my|my (?:house|door|place|work|dorm|apartment|room|job|school|building)|showed up|shows up|came over|came by|downstairs|on my (?:porch|lawn|street)",
    will_not_go: "(?:wont|will not|wouldnt|would not|doesnt|does not|refus(?:es|ed|ing) to) (?:leave(?! (?:me )?(?:any|a) (?:review|tip|message))|go(?: away| home)?|get out|stop (?:knocking|banging|yelling|ringing|calling))|bang(?:s|ing)|pound(?:s|ing)|kick(?:s|ing) (?:the|my|at|in)|yelling|screaming|threatening|break(?:s|ing) (?:in|into|down)|trying to (?:get|break|come) in(?:to|side)?|scared|terrified|afraid|frightened",
    breaks_in: "(?:is|are|s|keeps|just|hes|shes|theyre)? ?(?:breaking in(?:to)?(?: my| our)?|trying to (?:get|break|come) in(?:to|side)?(?: my| our| the)?(?: house| home| room| apartment| door)|kicking (?:in |down )?(?:my|the|our) door|breaking (?:down )?(?:my|the|our) (?:door|window)|broke (?:in|into (?:my|our) (?:house|home|room|apartment|flat|dorm))(?= ?$| (?:and|last|again|to (?:my|our)|while|when|tonight)))", breaks_fine: "shoes?|boots?|raccoons?|bears?|dog|cat|squirrels?|mouse|mice|birds?|jeans",
    unfed: "(?:doesnt|does not|wont|will not|didnt|did not|never|refuses to|stopped) (?:feed(?:s|ing)?|fed) (?:me|us)(?= ?$| (?:for|when|if|anymore|enough|unless|again|until|because|and|at home|at all|as|dinner|properly))|starv(?:es|ed|ing) (?:me|us)", home_feared: "(?:scared|afraid|terrified|frightened) (?:to go|to be|of going|of being|to come|to stay|of) (?:back )?(?:at )?home\\b.{0,60}\\b(?:because|bc|cause|cuz|since|when|if|with|of|after)\\b.{0,20}\\b(?:WHO)", home_fine: "surprise|movie|ghosts?|grades?",
    at_wall: "(?:throws?|threw|throwing|hurls?|hurled|smash(?:es|ed)|slam(?:s|med)) (?:his|her|the|a|my|their) (?!ball|balls|dart|darts|frisbee|spaghetti|pasta|paint|toys?)(?:\\w+ )?\\w+ (?:at|against|into|across) the (?:wall|floor|door|window|room)", belt: "(?:takes?|took|taking|pulls?|pulled) (?:off |out )?(?:his|the) belt(?: off| out)?(?= ?$| (?:when|and|if|again|every|to (?:hit|beat|me)))|(?:gets?|got|grabs?|grabbed|reaches for) (?:his|the|a) belt(?= ?$| (?:when|and|if|again|every))",
    tender: "grandma|grandmother|grandpa|grandfather|baby|toddler|son|daughter|niece|nephew|kids?", human: "WHO|(?:my |an |some )?ex|(?:a |an |some |this |the )?(?:\\w+ )?(?:guy|man|men|boy|woman|girl|stranger|stalker|coworker|senior|classmate)",
    close: "(?:pull|pulls|pulled|pulling) me (?:in|into|close|closer|onto)|(?:put|puts|putting|wraps?|wrapped) (?:his|her|their|an) arms? around me|(?:strok(?:es|ed|ing)|rub(?:s|bed|bing)|play(?:s|ed|ing) with|sniff(?:s|ed)|smell(?:s|ed)|touch(?:es|ed|ing)|caress(?:es|ed|ing)|squeez(?:es|ed|ing)) my (?!dog|cat|phone|guitar|piano|ball|toys?|stuff|things|food|laptop|computer)[a-z]+|(?:kiss|hug|grop|cuddl|grab|fondl)(?:s|es|e|ed|ing|bed|bing|ged|ging)? me|(?:lean|press|brush|rub)(?:s|es|ed|ing|bed|bing)? (?:up )?(?:on|against|into) me|kisses|hugs|leaned on me",
    against: "(?:(?:do not|dont|did not|didnt|never) (?:want|like|ask))|hated? (?:it|that|this)|(?:push|shov)(?:ed|ing) (?:him|her|them) (?:away|off)|pull(?:ed|ing) away|said (?:no|stop)|say (?:no|stop)|told (?:him|her|them) (?:no|not to|to stop)|asked (?:him|her|them) (?:not to|to stop)|(?:would not|wouldnt|will not|wont|does not|doesnt|did not|didnt) (?:let (?:me )?go|stop|let go)|uncomfortable|creep(?:s|y|ed)?|gross|disgust(?:ed|ing)|froze|scared|scares|even though|against my will|unwanted|without asking|under my|up my skirt",
    kept: "(?:door|doorway|exit|way)\\b.{1,30}(?:would not|wouldnt|will not|wont) let me (?:go|pass|through|by)|(?:keeps?|kept) me (?:locked|trapped|shut) (?:up|in|inside)|(?:would not|wouldnt|will not|wont|does not|doesnt|did not|didnt|never|not) (?:ever )?lets? me (?:leave|out|go out|go outside|get out|go home)\\b(?! (?:empty|of bed|hungry|without|until|till|early|because|before|a |any |if |of (?:the|my) (?:crib|car seat)))|(?:locks?|locked|locking) (?:all )?the (?:\\w+ )?doors?\\b.{0,60}\\b(?:cant|cannot|could not|couldnt|can not|trapped|never|wont|will not)\\b.{0,20}\\b(?:leave|out|go|escape)|(?:locks?|locked|locking|traps?|trapped|shuts?) me (?:up |away |down )?(?:in|inside|outside|out)\\b(?! by (?:accident|mistake))|(?:blocks?|blocked|blocking|guards?) (?:the|my) (?:door|doorway|exit|way out)|(?:stands?|stood|standing) in (?:the|my) (?:door|doorway|way) (?:so|and)|(?:takes?|took|hides?|hid) my (?:keys|shoes|passport|wallet|phone|id)\\b.{0,30}\\b(?:so i|leave|go out|cant|cannot)",
    kept_fine: "storm|snowstorm|snowed in|rain|flood|escape room|by accident|accidentally|by mistake|breakfast|dessert|homework|quarantine|flu|fever|sick|lol|haha|game",
    waits: "wait(?:s|ed|ing)?|sit(?:s|ting)|sat|stand(?:s|ing)|stood|park(?:s|ed|ing)?|show(?:s|ed|ing)? up|turn(?:s|ed|ing)? up|lurk(?:s|ed|ing)?|hang(?:s|ing)? around|hung around|follow(?:s|ed|ing)?|watch(?:es|ed|ing)?|star(?:es|ed|ing)|came to my|comes to my|coming to my|messag(?:es|ed|ing)|track(?:s|ed|ing)?",
    scared: "scar(?:es|ed|y)|terrif(?:ied|ies|ying)|afraid|frighten(?:ed|s|ing)|unsafe|not safe|dont feel safe|creep(?:s|y|ed)?|cant sleep|shaking|wont leave me alone|will not leave me alone|wont stop|will not stop", scary_fine: "instagram|insta|twitter|tiktok|youtube|online|account|spotify|movie|film|show|book|spider|duck|dog|cat|geese|goose|ghost|clown|haunted|surprise|roller",
    follows: "follow(?:ed|s|ing) me (?:home|from|all the way|to my|into|around|back|off the)", unknown: "(?:a|an|some|this|the) (?:\\w+ )?(?:guy|man|men|stranger|stalker|woman|boy)|(?:my |an )?ex",
    outside: "outside (?:of )?my (?:house|dorm|door|window|apartment|building|room|flat|work|school|office|class)",
    throws: "(?:throws?|threw|throwing|hurls?|hurled|hurling|chuck(?:s|ed|ing)?|flung|flings?|launch(?:es|ed))\\b.{1,40}\\bat (?:me|us|my (?:head|face|chest|back|legs?|stomach|arm))\\b", throws_fine: "toys?|ball|balls|football|frisbee|pillows?|popcorn|snow|snowballs?|candy|confetti|socks?|cushions?|water balloons?|paper|teddy|shade|questions?|money|flowers|curveball|catch|caught|laughed|laughing|joking|for fun|lol|haha|marshmallows?|grapes?|kisses",
    hides: "hid(?:e|es|ing)?|lock(?:ed|ing)? (?:myself|my door|the door)|ran|run|running|sneak|snuck|(?:sleep|slept|stay|stayed|staying|sleeping) (?:at|in|over|out|with)|avoid|leave the house|left the house|dont go home|cant go home|scared to go home|afraid to go home",
    violent: "\\b(?:WHO) (?:(?:always|sometimes|usually|often|just) )?(?:(?:hits|hit|beats|beat|hurts|punches|slaps|kicks) (?:me|us|my (?:mom|mum|mother|brother|sister|dad))|(?:hits|beats|swings)(?= ?$| (?:when|if|and|too|sometimes|hard|a lot))|(?:gets?|got|is|was|turns?|becomes?|being) (?:\\w+ )?(?:violent|abusive|physical))", hides_fine: "hide and seek|movie|film|game|surprise|vacuum|tag|laser",
    die: "\\b(?:WHO)(?: (?:keeps?|kept|always|just|also|often|has|is|was))* (?:tell|tells|told|telling|say|says|said|saying|text|texts|texted|texting|want|wants|wanted|ask|asks|asked|asking|wish|wishes|wished) (?:me |that |to me )?(?:to |i should |i would |i were |id |i was )?(?:just |go |better |rather |please )*(?:and )?(?:kill myself|die\\b|be dead|dead\\b|hang myself|end my life|end it all|jump off|disappear forever)", die_fine: "laugh(?:ing|ter)?|lol|haha|game|movie|song|level|boss fight|die for|in (?:a|the) (?:play|scene)",
  },
});
/** English and Korean in one sentence: who it is, and what is done, in Korean, so one list reads it. */
export const IN_KOREAN: ReadonlyArray<readonly [string, string]> = [
  ["step ?dad|step ?father", "새아빠"], ["dad|daddy|father", "아빠"], ["step ?mom|step ?mother", "새엄마"], ["mom|mommy|mum|mother", "엄마"], ["(?:older |big |little )?brother", "오빠"], ["(?:older |big |little )?sister", "언니"], ["boyfriend|bf", "남친"], ["girlfriend|gf", "여친"], ["husband", "남편"], ["wife", "아내"], ["ex", "전남친"],
  ["uncle", "삼촌"], ["aunt", "이모"], ["grandpa|grandfather", "할아버지"], ["grandma|grandmother", "할머니"], ["coach", "코치"], ["teacher", "선생님"], ["professor", "교수님"], ["boss", "사장님"], ["manager", "팀장"], ["roommate", "룸메"], ["he|she", "그사람"],
];
export const DONE_IN_KOREAN: ReadonlyArray<readonly [string, string]> = [
  ["(?:is |keeps |kept |always )*(?:hit|hits|hitting|beat|beats|beating|slap|slaps|slapped|punch|punches|punched|kick|kicks|kicked|choke|chokes|choked)(?: me| us)", "나를 때려"], ["(?:is |keeps |kept |always )*(?:touch|touches|touched|touching)(?: me)", "나를 만지고"], ["(?:hit|beat|slap|punch|kick)(?= ?(?:해|했|하))", "때려 "],
];
