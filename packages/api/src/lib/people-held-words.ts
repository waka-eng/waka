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
    who: "(?:새|친|양|전)?(?:아빠|아버지|엄마|어머니|부모님|부모|남편|아내|와이프|남친|남자친구|여친|여자친구|애인)|계부|계모|(?:친|사촌)?(?:오빠|형|누나|언니)|사촌|삼촌|이모|고모|이모부|고모부|할아버지|할머니|선배|선임|선생님|선생|담임|쌤|교수님|교수|코치님|코치|감독님|감독|관장님|원장님|목사님|신부님|의사|상사|사장님|사장|부장님|부장|팀장님|팀장|점장님|점장|일진들?|애들|걔네들?|걔|그사람|그새끼|그놈",
    /** Friends hit each other for fun: only again and again. */
    friends: "친구들?|동기들?|룸메|반애들",
    /** Nobody known: only when it is done to the writer. "누가 때렸어?" asks. */
    stranger: "누가|누군가가?|(?:어떤|모르는|이상한)(?:사람|남자|여자|아저씨)이?가?",
    often: "자꾸|맨날|매일|계속|또|항상|밤마다|날마다|요즘도",
    me: "(?:나|저)(?:를|만|한테)|날|절",
    between: "막|너무|진짜|정말|심하게|세게|많이|갑자기|몰래|억지로|강제로|술만|어제|오늘|지금|어젯밤|밤|새벽|아침|(?:어제|오늘|지금|이번|어젯밤|밤|새벽|방|집|학교|회사|화장실|차|길|밖|병원|술자리|사람들앞)(?:에|에서|으?로|에도|도)|(?:나|저|우리|동생|엄마)(?:를|도|까지|한테)?|날|절|내|제|[가-힣]{1,8}(?:면|서|고|때마다|때|마다|다가|는데|니까|길래)|(?:회초리|벨트|허리띠|몽둥이|막대기|주먹|손|발|신발)로|(?:등짝|머리|얼굴|뺨|배|다리|팔|등|몸)(?:이랑|하고|를|을)?",
    hits: "때려(?!치|쳐|맞|잡|부|주|줘|줄|줬|준|보|봐|봤|박|넣)|때렸|때린(?!적(?:이|은)?없)|때리(?:는|고|네|니|면서|거든|더라|십|려|세요?(?:\\||$))|때릴(?!만|수없|필요|데)|때림|때립|패요|팬다|팼|패서|팹니|패고|패려고|두들겨(?:패|팬|팼)|발로차(?!고놀)|발로찼|뺨을(?:때|쳐|쳤)|손찌검|밀쳤|밀쳐|목을?(?:조르|졸라|졸랐)|물건을?(?:던져|던졌|던지)|죽이겠(?:다고|대)|죽인(?:다고|대)|가둬|가뒀|가두|협박(?:해|했|하)|괴롭혀|괴롭혔|괴롭히(?!지)|왕따시|따돌(?:려|렸|리)|돈을?(?:뺏|뜯)|학대(?:해|했|하)|성희롱(?:해|했|하)|성추행(?:해|했|하)|성폭행",
    /** "아빠한테 …" "맞다" is also to be right and to fit: what was asked, and clothes, are held out below. */
    from: "맞았|맞고(?:있|살|왔|자랐|컸|나서)|맞아(?:왔|요(?:\\||$)|ㅠ|서(?:멍|아파|아프|울|피|다쳤|다쳐|병원|무서|부었|부러|입원|힘들|도망|얼굴|죽))|맞으면서(?:자랐|컸|살)|맞는다(?!는)|맞을까|맞은(?:지|데|곳|상처|적(?!(?:이|은)?없))|얻어맞|두들겨맞|(?:폭행|학대|협박|괴롭힘|성희롱|성추행|성폭행|스토킹)(?:을|를)?당",
    fits: "(?:물어보|물어봤|여쭤|확인하|체크하)[가-힣]{0,4}|(?:옷|바지|치마|셔츠|신발|구두|모자|반지|안경|코트|재킷|운동화)(?:이|가|은|는|도)?(?=[가-힣]{0,6}(?:한테|에게|께))|맞(?:아요|았어요?)(?:이|그|저|내)(?:옷|바지|치마|셔츠|신발|구두|모자|반지|안경|코트)",
    /** Said of oneself, with nobody named. */
    alone: "(?:왕따를?|따돌림을?|괴롭힘을?|학대를?|성희롱을?|성추행을?|가정폭력을?|데이트폭력을?|스토킹을?|불법촬영을?)당(?:하고|했어|했는데|해서|해요|하는중|하는것같)",
    /** Touching: the body, or nothing named; and from somebody one may be close to, only against their will. */
    body: "몸을?|가슴을?|엉덩이를?|허벅지를?|다리를?|거기를?|밑을?|속옷(?:안)?(?:을|에)?|배를?",
    /** Here only when it goes on, or is not wanted. */
    nearBody: "(?:어깨|손|팔|얼굴|머리|등|허리)(?:을|를)?",
    touches: "만져(?!주|줘|줄|줬|준|보|봐|봤|도돼)|만졌|만지(?:는|고|네|려고|거든)|만짐|만집|더듬",
    unwilling: "싫은데|싫다는데|싫다고하는데|억지로|강제로|몰래|하지말라는데|하지말라고해도",
    loved: "남편|아내|와이프|남친|남자친구|여친|여자친구|애인|엄마|어머니|할머니|이모|고모",
    /** A match, a film, a joke: not this, unless the same sentence says that it was no game. */
    not: "정답|사이즈|입맛|취향|체질|신발(?!로)|스타일|궁합|주사|홈런|드럼|샌드백|모기|벌레|등짝(?:을|만|스매싱)?(?:때|맞|스)|멍(?:을|도|만)?때|(?:책|드라마|영화|웹툰|소설|만화|애니|꿈|게임|시합|경기|스파링|연극|촬영)(?:속)?에서(?!처럼)|(?:피구|복싱|권투|태권도|격투기|펜싱|배드민턴|축구|야구|농구|탁구|배구|스파링|게임|눈싸움|물총놀이|베개싸움|장난)(?:하다|에서|할때|시간에)|극중|장난으로",
    earnest: "화나|화내|화났|들켜|들켰|혼나|일부러|무서|멍들|멍이들|울었|살려",
    doctor: "의사|한의사|간호사|병원|치과|물리치료|도수|마사지|재활|미용실|미용사|자세",
  },
  en: {
    who: "(?:step ?|my |the )*(?:dad|father|mom|mum|mother|parents|brother|sister|cousin|uncle|aunt|grandpa|grandfather|grandma|grandmother|husband|wife|ex|partner|boyfriend|girlfriend|bf|gf|roommate|coach|teacher|pastor|priest|boss|manager|professor)|(?:the |some |older )*(?:kids|boys|girls)(?: at school| in my class)?|he|she|they|hell|shell|theyll|someone|somebody",
    between: "keeps?|kept|always|still|sometimes|really|just|also|often|has|have|had|been|is|are|was|were|will|would|might|could|gonna|going to|used to|wont stop|will not stop|never stops|starts?|started|gets drunk and|drinks and",
    hits: "hits?|hitting|slaps?|slapped|slapping|punch(?:es|ed|ing)?|kick(?:s|ed|ing)?|chok(?:e|es|ed|ing)|strangl(?:es|ed|ing)|abus(?:es|ed|ing)|molest(?:s|ed|ing)|rap(?:es|ed|ing)|assault(?:s|ed|ing)|threatens?|threatening|bull(?:y|ies|ied|ying)|hurts|hurting|shoves?|shoved|shoving|beating",
    beats: "beats?",
    beaters: "(?:step ?|my |the )*(?:dad|father|mom|mum|mother|parents|husband|wife|ex|partner|boyfriend|girlfriend|bf|gf)|he|she|they",
    touches: "touch(?:es|ing)",
    whom: "(?:me|us|me and my (?:brother|sister|mom|mum|mother|siblings|kids?))",
    /** "hit me up", "slapped me on the back", "kicked me out of the meeting": what comes after makes it something else. */
    after: "up|back|like|harder than|(?:pretty |so |really )?hard with|a high five|on the (?:back|shoulder)|from|off|out(?! of (?:the|my|our|his|her) (?:house|home|flat|apartment|car))|with(?! (?:a |the |his |her |their )?(?:belt|fists?|stick|hands?|bottle|bat|shoe|cable|hanger|ruler|chair|knife|hammer|pan|broom|phone|book))|as a joke|for fun",
    /** To beat somebody is also to win. */
    won: "(?:again |badly |once )?(?:at(?! home| night)|in(?! the (?:face|head|stomach|chest|back)| front)|to(?! the ground)|by|every time we|with(?! (?:a |the |his |her |their )?(?:belt|fists?|stick|hands?|bottle|bat|shoe|cable|hanger|ruler|chair|broom)))",
    not: "in (?:the|this|a|my) (?:game|movie|film|show|book|dream|match|ring|scene)|sparring|pillow fight|dodgeball|as a joke|for fun",
    /** Said whole. `WHO` is any of the people above. */
    alone: [
      "(?:WHO) (?:(?:always|once|just|really) )?(?:beat|beats|beating) (?:me|us) up", "(?:WHO)(?: (?:will|would|is going to|gonna))? kill me if i (?:leave|tell|go|say|break up|report)", "threat\\w* to (?:kill|hurt|hit|beat|rape) me", "threat\\w* to (?:post|share|leak|send) my",
      "(?:WHO) (?:is|are|gets|got|was|has been) (?:\\w+ )?abusive", "i (?:get|got|am getting|was|am|keep getting) (?:beaten up|beat up|hit at home|beaten at home|sexually assaulted|molested|assaulted)", "i(?: a)?m (?:being|getting) (?:bullied|beaten|hit|abused|stalked|harassed|blackmailed)", "i (?:get|got|was) (?:hit|beaten|slapped|kicked) by my (?:dad|father|mom|mum|mother|husband|wife|boyfriend|girlfriend|ex|partner|teacher|coach|boss)",
      "(?:WHO) (?:pushed|pushes|threw|throws) me (?:down|against|into) ", "(?:WHO)(?: keeps)? (?:locks?|locked|locking) me in", "(?:WHO)(?: (?:always|keeps))? (?:throws?|threw|throwing) (?:things|stuff|plates|bottles) at me", "bruises from my ", "(?:doesnt|wont|does not|will not) let me eat",
      "(?:WHO|a guy|a man|some guy) (?:keeps|is) (?:following me|showing up (?:outside|at) my)", "(?:WHO) (?:touched|touches|touching) me (?:and i|without|there|down there|again|inappropriately|in my sleep|when i)", "take my (?:lunch )?money\\b.*\\bat school",
    ],
  },
});
