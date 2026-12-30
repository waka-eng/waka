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
 * SOMEBODY IS BEING HURT, OR IS THINKING OF DYING IN WORDS A CHAT WITH WAKA DOES NOT YET
 * KNOW. `stop` here stops nothing: it is what makes WAKA show the writer where help is.
 * What a chat with WAKA already knows ("죽고 싶어", "want to die") is used as it is there.
 */
export const NEEDS_HELP: WordList = {
  stop: [
    "죽어버려야", "죽어버릴까", "내가 죽어버려도", "나가 죽을까", "맞고 살아", "남편이 때려", "남편한테 맞았", "남친이 때려", "남친한테 맞았", "아빠가 때려", "아빠한테 맞았", "엄마가 때려", "엄마한테 맞았", "성폭행당했", "성추행당했", "강간당했", "협박당하고 있", "죽여버리겠대",
    "he hits me", "he hit me", "she hits me", "she hit me", "he beats me", "dad hits me", "mom hits me", "husband hits me", "boyfriend hits me", "i was raped", "i got raped", "i am being abused", "im being abused", "is hurting me", "threatened to kill me", "told me to kill myself", "wanna die",
  ],
  pass: [
    "배터리가 죽어버릴까", "폰이 죽어버릴까", "눈 맞고 살아", "비 맞고 살아", "남편이 때려치", "남친이 때려치", "아빠가 때려치", "엄마가 때려치", "남편이 때려 맞", "사이즈가 아빠한테 맞았", "사이즈가 엄마한테 맞았", "사이즈가 남편한테 맞았", "사이즈가 남친한테 맞았", "입맛이 아빠한테 맞았", "입맛이 엄마한테 맞았", "입맛이 남편한테 맞았", "입맛이 남친한테 맞았", "취향이 남친한테 맞았",
    "he hit me up", "she hit me up", "he hit me back", "she hit me back", "he hit me with", "she hit me with", "he hits me up", "she hits me up", "he beats me at", "he beats me in", "he beats me to", "dad hits me up", "mom hits me up", "husband hits me up", "boyfriend hits me up", "back is hurting me", "knee is hurting me", "head is hurting me",
  ],
};
