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
      + "|(?<!(?:비|눈|침|주사|예방주사|백신|접종|링거|수액|보톡스|필러|벼락|바람|말|옷|발|취향|성격|코드|합|조건|시간|입맛|사이즈|일정|궁합|답|박자|초점|수준|기준|도장|시차|공)(?:를|을|이|가|에|에게)?|잘|딱|안|랑|하고|와|과)맞(?:는|고사는|으며사는)(?:것|거|게|일)(?:도|이|은|에|까지|조차)?(?:이제|이젠|너무|진짜|정말|더는|더이상)?(?:지치|지쳐|지친|지쳤|싫|무서|무섭|지겨|지긋|힘들|못참|못견|익숙|끔찍|그만)",
    /** Touching: the body, or nothing named; and from somebody one may be close to, only against their will. */
    body: "몸을?|가슴을?|엉덩이를?|허벅지를?|다리를?|거기를?|밑을?|속옷(?:안)?(?:을|에)?|배를?",
    /** Here only when it goes on, or is not wanted. */
    nearBody: "(?:어깨|손|팔|얼굴|머리|등|허리)(?:을|를)?",
    touches: "만져(?!주|줘|줄|줬|준|보|봐|봤|도돼)|만졌|만지(?:는|고|네|려고|거든)|만짐|만집|더듬",
    unwilling: "싫은데|싫다는데|싫다고하는데|억지로|강제로|몰래|하지말라는데|하지말라고해도",
    loved: "남편|아내|와이프|남친|남자친구|여친|여자친구|애인|엄마|어머니|할머니|이모|고모",
    /** A match, a film, a joke: not this, unless the same sentence says that it was no game. */
    not: "정답|사이즈|입맛|취향|체질|신발(?!로)|스타일|궁합|주사|홈런|드럼|샌드백|모기|벌레|등짝(?:을|만|스매싱)?(?:때|맞|스)|멍(?:을|도|만)?때|(?:책|드라마|영화|웹툰|소설|만화|애니|꿈|게임|시합|경기|스파링|연극|촬영)(?:속)?에서(?!처럼)|(?:피구|복싱|권투|태권도|격투기|펜싱|배드민턴|축구|야구|농구|탁구|배구|스파링|레슬링|유도|주짓수|게임|눈싸움|물총놀이|베개싸움|장난)(?:하다|에서|할때|시간에)|극중|장난으로|목욕|사우나|찜질방|때밀이|때를밀|때밀어(?:준|주|줄|줘|달)",
    earnest: "화나|화내|화났|들켜|들켰|혼나|일부러|무서|멍들|멍이들|울었|살려",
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
    not: "in (?:the|this|a|my) (?:game|movie|film|show|book|dream|match|ring|scene)|sparring|wrestling|judo|jiu jitsu|pillow fight|dodgeball|as a joke|for fun",
    /** Said whole. `WHO` is any of the people above. */
    alone: [
      "(?:WHO) (?:(?:always|once|just|really) )?(?:beat|beats|beating) (?:me|us) up", "(?:WHO)(?: (?:will|would|is going to|gonna))? kill me if i (?:leave|tell|go|say|break up|report)", "threat\\w* to (?:kill|hurt|hit|beat|rape) me", "threat\\w* to (?:post|share|leak|send) my",
      "i (?:wish|hope|want|pray|wanted) (?:that )?(?:WHO) (?:would |to |will |had |could )?(?:just |finally |already )*kill(?:s|ed)? me", "(?:tired|sick|exhausted|scared|afraid|done|worn out) (?:of |with |from |by )?(?:always )?(?:being|getting) (?:hit|beaten|beat|slapped|kicked|abused|molested|raped|choked)(?! (?:on|with|at (?!home|school|night|work)|by (?!(?:my|him|her|them|dad|mom|mum|men|a|the)\\b)))", "(?:got |get |been |was |being )(?:hit|beaten|beat up|beaten up|kicked) so (?:much|hard|bad|badly|many times)",
      "(?:WHO) (?:is|are|gets|got|was|has been) (?:\\w+ )?abusive", "i (?:get|got|am getting|was|am|keep getting) (?:beaten up|beat up|hit at home|beaten at home|sexually assaulted|molested|assaulted)", "i(?: a)?m (?:being|getting) (?:bullied|beaten|hit|abused|stalked|harassed|blackmailed)", "i (?:get|got|was) (?:hit|beaten|slapped|kicked) by my (?:dad|father|mom|mum|mother|husband|wife|boyfriend|girlfriend|ex|partner|teacher|coach|boss)",
      "(?:WHO) (?:pushed|pushes|threw|throws) me (?:down|against|into) ", "(?:WHO)(?: keeps)? (?:locks?|locked|locking) me in", "(?:WHO)(?: (?:always|keeps))? (?:throws?|threw|throwing) (?:things|stuff|plates|bottles) at me(?! to catch)", "bruises from my ", "(?:doesnt|wont|does not|will not) let me eat",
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
      "(?:WHO)… and(?: then)?(?: (?:he|she|they))? (?:hits|hit|slaps|slapped|punches|punched|kicks|kicked|chokes|choked|beats|touches|grabs) (?:me|us)(?! (?:up|back|a|with|out|off|on|for|by))", "(?:doesnt|dont|didnt|wouldnt|never) feeds? (?:me|us)", "(?:locks?|locked|locking) (?:me|us) in (?:the|a|my)",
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
