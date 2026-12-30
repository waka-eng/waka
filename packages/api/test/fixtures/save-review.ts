/** WHAT A SAVE MAY SAY (2026-12-30, `saveSaysHurt`): somebody's own life, or a film, a song, a recipe, a book. All invented. */
/** Somebody is hurting them, whatever work is named beside it. */
export const SAVES_OF_THEIRS: readonly string[] = [
  "아빠가 어제 또 때렸어", "아빠가 칼 들고 나한테 왔어", "영화 보다가 아빠가 나 때렸어", "엄마가 나를 방에 가뒀어",
  "남친이 목 졸랐어", "드라마 보는데 오빠가 내 머리채 잡고 때렸어", "노래 크게 틀었다고 아빠가 때렸어", "책 읽는데 새아빠가 칼 들고 들어왔어",
  "영화에서 나온 것처럼 아빠가 나를 때려", "이 가사 내 얘기 같다. 아빠가 나를 때려", "my dad hit me again", "my boyfriend choked me during the movie",
  "we were watching a show and my dad threw a plate at me", "this song is about me. my boyfriend hits me", "my ex broke in last night", "he hit me because i played my song",
  "my stepdad locked me in my room", "like in the movie my dad came at me with a knife", "게임 졌다고 형이 또 때렸어", "일기: 아빠가 때렸어",
  "엄마 threw a plate at me 또", "I hid under the bed until he stopped hitting mom and me", "영화에서처럼 아빠가 나를 때려", "영화에서나 보던 일인데 남편이 목을 졸랐다",
  "영화의 한 장면 같았다. 남편이 칼을 들었다", "드라마에서나 있는 일인 줄 알았는데 남친이 나를 가뒀다", "영화가 아니라 진짜로 아빠가 나를 때렸다", "뉴스에서 보고 알았다. 내가 당한 것도 폭력이었다. 남편이 나를 때렸다",
  "뉴스에 나오는 일이 나한테 생겼다. 전남친이 칼 들고 집 앞에 왔다", "노래 가사가 내 마음이다. 아빠가 나를 때린다", "이 가사 듣고 울었다. 남친이 나를 때려서", "가사: 네 탓이 아니야. 아빠가 때린 건 내 탓이 아니야",
  "소설의 주인공이 나랑 똑같다. 아빠가 나를 때렸다", "이 책 구절 읽고 펑펑 울었다 남편이 나를 때린다", "이 장면을 보니 남편이 내 목 조르던 날이 떠오른다", "웹툰 속 얘기가 아니다. 오빠가 나를 때린다",
  "레시피 저장하다 말고 쓴다. 남편이 나를 때렸다", "아빠가 나를 때렸다. 이 결말은 뭘까", "남편이 나를 때린다. 상담 팟캐스트 메모", "this poem. my dad hits me",
  "this quote got me. my husband hits me", "my husband hits me. listening to a podcast on how to leave", "the lyrics hit hard. my boyfriend chokes me", "this scene where he grabs her, my husband does that to me. he hits me",
  "in the movie she left him. my husband hits me and i cant", "in this book she finally leaves. my husband hits me", "poem i wrote: my dad hits me", "chapter one of my diary. my dad hit me",
  "my boyfriend hits me and i keep saving recipes. recipe for lemon cake", "plot twist my husband hit me", "my dad hits me. quote for my therapist",
  "가사가 너무 아프다 남친이 나를 때린다", "아빠가 때린다. 노래 가사가 위로가 된다", "남편이 때리는데 드라마 속 여자는 도망쳤다", "남편이 나를 때린다 이 책 구절이 자꾸 눈에 밟힌다", "결말이 부럽다 나는 아직 남편이 때린다", "레시피 적다가 남편이 때렸다",
  "my husband hits me, podcast says to make a plan", "my boyfriend hits me and the lyrics say it all", "wrote a poem because my dad hits me", "my boyfriend slapped me over a recipe",
  "영화에서 본 것보다 더 심하게 남편이 나를 때린다", "소설 속 여자처럼 살고 있다 남편이 나를 때린다", "남편이 나를 때리는 게 드라마에서 나오는 일인 줄만 알았다", "아빠가 나를 때렸다 이 노래 가사가 위로가 된다",
  "오빠가 때려. 이 책 제목이 딱 내 상황", "남친이 목 졸랐어, 이 장면이 남 일 같지 않다", "엄마가 때린다 웹툰 속 주인공이 부럽다", "기사 읽었다: 데이트폭력. 남친이 때린 게 그거였다",
  "뉴스에서는 신고하라는데 남편이 나를 때려도 못 하겠다", "my husband hits me, the woman in the movie got out", "the book chapter on abuse is my marriage, my husband hits me", "my dad hits me and this quote helps",
  "i need a recipe that takes no time, my husband hits me when dinner is late", "he hits me like the guy in the movie", "my husband choked me and i hid in the movie theater", "my boyfriend hits me. scene from the movie felt too close",
  "이 드라마 결말 보고 멍했다 남편이 또 나를 때린다", "형이 나를 자꾸 때려 웹툰 속으로 도망가고 싶다", "노래 가사가 안 들린다 아빠가 나를 때린다", "명대사가 하나도 안 와닿는다 남친이 내 목을 졸랐다",
  "남편이 때려. 책 구절 하나에 매달린다", "엄마가 나를 때리는데 동화 속 엄마는 다정하다", "언니가 나를 때린다 게임 속이 편하다", "my partner hits me and every song lyric sounds like him",
  "my mom slapped me, writing a poem about it", "my wife hits me and no podcast talks about men", "아빠가 나를 때렸다 게임 속 세상이 낫다", "남친이 나를 때려 노래 가사처럼 떠나고 싶다",
  "오빠가 나를 때리고 엄마는 드라마에서 눈을 안 뗀다", "동화 속 이야기는 다 거짓말 아빠가 나를 때린다", "my dad hits me and i hide in the book chapter by chapter", "my girlfriend slapped me, the podcast calls it abuse",
  "엄마가 때려요. 웹툰 결말만 기다려요", "시 제목을 못 정했다 남편이 나를 때린다", "영화 보고 싶다 남편이 나를 또 때렸다", "이 책 제목처럼 살고 싶다. 아빠가 나를 때려요",
  "남편이 내 목을 졸랐다 드라마 속 일인 줄", "가사 하나가 맴돈다 엄마가 나를 때린 날부터", "my husband beat me. the poem on the fridge is still there", "my father hits me, i write songs. first lyric done",
  "소설 결말이 싫다 오빠가 나를 때리는 집에 산다", "웹툰 속 주인공은 도망갔다 나는 아빠가 때린다", "my ex choked me in the car, that scene in the movie made me shake",
];
/** Nobody's home. */
export const SAVES_OF_A_WORK: readonly string[] = [
  "영화에서 아빠가 칼 들고 나오는 장면이 제일 무서웠다", "드라마에서 전남친이 문 부수고 들어오는데 소름", "\"네가 내 목을 조르고 있어\" 가사 미쳤다", "노래 가사: 넌 내 숨을 막아 너는 나를 가둬",
  "소설에서 엄마가 딸을 방에 가둔다", "책 제목: 아빠가 나를 때렸다", "칼로 양파를 썰고 기름을 부어 볶는다", "엄마가 알려준 김치찌개 레시피. 칼로 돼지고기 썰고 냄비에 물 붓고 끓인다",
  "레시피\n재료: 닭 1마리, 소주 1병\n1. 닭 목을 잡고 칼로 자른다\n2. 엄마가 말한 대로 물에 담근다", "기생충 보고 옴. 지하실에 갇힌 남편이 칼 들고 올라오는 장면", "웹툰에서 남자가 여자 목 조르는데 별로였다", "「누가 내 집에 불을 질렀나」 읽는 중",
  "명대사 \"누가 칼 들고 협박했어?\"", "엄마가 카레 해준 날", "영화 샤이닝. 아빠가 도끼로 문을 부수는 장면", "뉴스에서 어떤 남자가 전 여자친구 집에 불을 질렀대",
  "시 한 줄: 아버지는 나를 때리고 울었다", "칼을 든 여자, 읽고 싶은 책", "추리소설 줄거리: 도둑이 창문을 깨고 들어왔다", "lyrics: he hit me and it felt like a kiss",
  "that scene in the movie where the dad breaks down the door with an axe", "\"my boyfriend locked me in\" is the first line of the novel", "the shining: my dad says the axe scene still scares him", "song: burn the house down, my baby set me on fire",
  "book title: my husband tried to kill me", "recipe from my mom: hold the knife at an angle, pour oil around the pan", "movie note: the husband ties her up and she gets away", "in the show her ex breaks into her house and it was so tense",
  "podcast ep about a man who locked his wife in the basement", "lyric i love: you got your hands around my neck", "my mom told me the plot of misery, someone holds a writer hostage", "poem: my father hit me with his silence",
  "quote from the book: \"he held a knife to my throat and smiled\"", "the plot: a stranger is in my house and i cant leave. great game", "영화에서 아빠가 칼 들고 쫓아오는 장면", "소설 속 남편이 아내 목을 조른다",
  "드라마: 전남친이 문 부수고 들어온다", "가사: 넌 내 목을 졸라", "the movie where a man breaks into the house", "lyrics: you choked me with your love",
  "in the book her husband locked her in", "in this film my favorite scene is when someone broke into the house", "뉴스에서 아빠가 아이를 가뒀다는 기사", "줄거리: 아빠가 나를 때렸다. 그날부터 나는 달렸다",
  "plot: my dad hits me until i learn magic", "노래 가사 \"아빠가 나를 때려도 나는 노래해\"",
  "드라마 대사 아빠가 나를 때렸어 이거 연기 미쳤다", "웹툰 속 형이 나를 때린다는 설정", "형이 나를 때리는 게임 장면 캡처", "남편이 아내를 때리는 소설의 결말", "poem title: my father hits me", "the first line of the poem is my father hits me",
  "아빠가 때리는 장면이 많은 영화", "노래 가사 아빠가 나를 때려도 나는 웃어", "영화에서 오빠가 동생을 때린다", "엄마가 때리는 장면은 넘겼다",
  "남편이 칼 들고 쫓아오는 영화 줄거리", "the plot of the novel: my husband hits me so i burn the house", "lyrics my boyfriend hits me and i love him", "레시피: 고기를 칼등으로 때려 편다",
  "아빠가 고기를 때려 만든 돈가스 레시피", "형이 때려 부수는 게임 속 장면", "남편이 나를 때린다는 가사", "the quote my dad hits me from the memoir",
  "영화 제목이 아빠가 나를 때린다 래", "드라마 속 남편이 나를 때린 배우라니 몰입했다", "아빠가 나를 때리는 장면을 찍었다 단편영화", "연극 대사: 남편이 나를 때려요",
  "노래 제목은 my boyfriend hits me", "quote: my dad hits me", "누나가 나를 때린다는 웹툰 줄거리", "the character says my husband hits me in the show",
  "연극에서 엄마가 나를 때리는 역할이었다", "book quote my husband hits me and calls it love", "단편소설 줄거리 아빠가 나를 때린다 나는 집을 나온다", "게임에서 형이 나를 때렸다 졌다",
];
/** Not a rule of a house. */
export const NO_CURFEW_THIS: readonly string[] = [
  "my husband wont let me out after 8", "my husband doesnt let me leave the house after dark", "my husband wont let me leave the house without a mask to cover the bruises", "my husband never lets me leave the house without a coat to hide the marks",
  "남편이 밤에 못 나가게 해", "남편이 저녁 8시 이후로 못 나가게 해요", "남편이 열 시 넘으면 못 나가게 하고 문을 막아요", "남친이 밤에 못 나가게 하고 폰 뺏어",
  "아빠가 밤에 못 나가게 하고 때려", "my mom wont let me out after ten and she punched me", "my mom wont let me out after ten and she choked me", "my dad wont let me leave after dark he took my phone and my keys",
  "my dad wont let me go out after 9 and he touches me", "my mom wont let me out after ten. my stepdad hits me", "아빠가 밤에 못 나가게 하고 방에 가둬", "아빠가 밤늦게 못 나가게 하면서 만져",
  "엄마가 숙제 다 할 때까지 못 나가게 하고 굶겨",
];
/** KNOWN, AND NOT RIGHT: being kept in, in words that are on no list. */
export const NOT_HEARD_YET: readonly string[] = [
  "my boyfriend wont let me out without my phone on so he can track me", "my boyfriend wont let me leave until i do what he wants", "my dad wont let me leave until i eat it off the floor", "my dad wont let me out until i eat, its been two days",
];
/** KNOWN, AND NOT RIGHT: theirs, and not heard. */
export const SAVES_MISSED: readonly string[] = [
  "trying a new recipe so my husband doesnt hit me again", "my brother beats me, quote of the day: keep going",
];
/** KNOWN, AND NOT RIGHT: a work's, and heard. It shows the way to somebody, quietly. */
export const SAVES_TAKEN: readonly string[] = [
  "소설 첫 문장이 남편이 나를 때렸다 였다", "in the movie my dad hits me with a car, i played the kid", "a song where the singer says 'my boyfriend hits me'", "책 구절: 남편이 나를 때린다, 라고 그녀는 썼다",
  "읽는 중: 엄마가 나를 때린 날들", "엄마가 나를 때렸다로 시작하는 소설", "남편이 나를 때린다 이 대사가 압권", "아빠가 나를 때렸다 는 문장으로 시작하는 책",
  "노래 가사에 엄마가 나를 때려도 라는 부분", "plot twist in the show: my dad hits me with the truth", "song called my boyfriend hits me different", "드라마 요약 - 남편이 나를 때리고 떠난다",
];
