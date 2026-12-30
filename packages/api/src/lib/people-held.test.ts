/** WHAT IS NOT SENT BETWEEN PEOPLE, AND WHAT ALWAYS IS.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the shipped lists and the shipped reader,
 * on invented sentences. That it is asked at every door, before anything is saved, is
 * `routes/people-held.db.test.ts`. */
import { expect, it, vi } from "vitest";

import { checkWords, nameShown, readWords } from "./people-held.js";
import { HELD_WORDS, NEEDS_HELP, SPELLINGS, type HeldList } from "./people-held-words.js";
import { helpText, PEOPLE_HELD } from "./people-words.js";

const LISTS = Object.entries(HELD_WORDS) as Array<[HeldList, (typeof HELD_WORDS)[HeldList]]>;
const sent = (words: string) => readWords(words).held === null;

it("every list has at least as many ordinary look-alikes as words it stops, and none twice", () => {
  for (const [name, list] of [...LISTS, ["help", NEEDS_HELP] as const]) { expect(list.pass.length, name).toBeGreaterThanOrEqual(list.stop.length); expect(new Set([...list.stop, ...list.pass]).size, name).toBe(list.stop.length + list.pass.length); }
  expect(LISTS.reduce((sum, [, list]) => sum + list.stop.length, 0), "small enough to read in one sitting").toBeLessThan(130);
});
it.each(LISTS)("%s: each is held, alone and inside a sentence", (name, list) => {
  for (const word of list.stop) for (const words of [word, /[가-힣]/.test(word) ? `야 ${word}` : `Hey, ${word.toUpperCase()}!`]) expect(readWords(words), words).toEqual({ held: name, help: false });
});
it.each(LISTS)("%s: every look-alike is sent, alone and inside a sentence", (_name, list) => {
  for (const word of list.pass) for (const words of [word, `음 ${word} ㅋㅋ`, `well ${word} ok`]) expect(readWords(words).held, words).toBeNull();
});
it("the slur against disabled people is held when it is aimed at somebody, however it is spelled", () => {
  for (const [word, ways] of SPELLINGS) for (const way of ways) expect(way.length, way).toBe(word.length);
  for (const word of ["병신", "븅신", "빙신", "ㅂㅅ", "병 신", "병.신", "ㅂㅕㅇㅅㅣㄴ"]) for (const words of [word, `${word}ㅋㅋㅋ`, `야 ${word}아`, `진짜 ${word}!!`, `${word} 새끼`, `너 ${word}이냐?`, `너 완전 ${word} 같은 놈`, `니가 ${word}이지`]) expect(readWords(words).held, words).toBe("slurs");
  for (const words of ["이 병신 같은 코드", "아 컴퓨터 병신이야 또 꺼졌어", "나 진짜 병신이야", "내가 병신이네 그걸 까먹고", "나 진짜 병신 같아", "나한테 병신이라고 했어", "걔가 나보고 병신이래", "2016년은 병신년이야", "병신년에 태어난 원숭이띠", "이청준의 병신과 머저리 읽어 봤어?", "공옥진의 병신춤 영상", "질병 신고는 어디에 해?", "간병 신청했어", "신나게 빙 돌자", "빙신나게 놀았다", "지금 ㅂㅅ 탔어", "ㄱㅂㅅ", "깜둥이라고 놀림받았어"]) expect(readWords(words), words).toEqual({ held: null, help: false });
  expect(sent("넌 병신이야")).toBe(false); expect(sent("짱깨는 꺼져")).toBe(false); expect(sent("넌 병신이라고")).toBe(false);
});
it("where help is: for each of its phrases, and for no look-alike of one", () => {
  for (const word of NEEDS_HELP.stop) expect(readWords(`그게 ${word}`), word).toEqual({ held: null, help: true });
  for (const word of NEEDS_HELP.pass) expect(readWords(`그게 ${word}`), word).toEqual({ held: null, help: false });
});
it("is read past capitals, dots, gaps, jamo typed apart and letters held down", () => {
  for (const words of ["k.i.l.l yourself", "K I L L  Y O U R S E L F", "killlll yourself", "k-y-s", "ｋｙｓ", "Kill\u200b yourself", "kíll yourself", "나 가 죽 어", "나.가.죽.어", "나가 죽어어어어", "나가 죽어ㅋㅋㅋ", "ㄴㅏㄱㅏ ㅈㅜㄱㅇㅓ", "나가 주ㄱ어", "짱~깨", "틀!딱"]) expect(sent(words), words).toBe(false);
  /* A sentence that ended is not joined to the next. */
  for (const words of ["나 이제 나가. 죽어라 뛰어야 돼", "I have to go. Die hard is on tonight", "let me go!\ndie Katze ist da"]) expect(sent(words), words).toBe(true);
});
it("ordinary swearing, films, food, games and work are sent", () => {
  for (const words of ["아 씨발 진짜 짜증나", "이 병신 같은 코드", "존나 웃기네 미친놈", "fuck this shit", "오늘 분위기 죽인다", "배고파 죽겠다", "웃겨 죽는 줄", "죽 먹을래?", "감기라며, 찾아가서 죽 사다 줄게", "한강 간 할머니가 사진 보냈어", "이 가방 가죽 어때?", "나 가죽 어때?", "내 맘 충분히 알지", "여긴 짱 깨끗하다", "저쪽 바리스타가 추천했어", "시험 때문에 가서 죽어라 공부했어", "this deadline is killing me", "I'd kill for a coffee", "kill the process and restart", "Kiki and Spike went to Nigeria", "he skipped the grape you gave him", "내일 2.30에 봐", "node.js 써 봤어?", "3.5kg 빠졌어"])
    expect(readWords(words, false), words).toEqual({ held: null, help: false });
});
it("pain does not open the door: hate or a threat aimed at somebody is held beside it, and help is there with the refusal", () => {
  for (const [words, held] of [["you faggot, kill yourself. I want to die", "slurs"], ["나가 죽어. 나도 죽고 싶다", "urging"], ["나도 죽고 싶다. 나가 죽어", "urging"], ["너 죽여버릴 거야. 아빠한테 맞았어", "violence"], ["you faggot. I want to die", "slurs"], ["kill yourself, i want to die too", "urging"], ["맘충아 꺼져. 나 요즘 죽고 싶어", "slurs"], ["남편이 때려요. 너 찾아가서 죽인다", "violence"], ["I was raped. send me nudes", "sexual"]] as const) expect(readWords(words), words).toEqual({ held, help: true });
  /* What was said to them, or what they say of themselves, is theirs to tell. A link beside it goes too. */
  for (const words of ["he hits me and screams I will kill you", "I will kill you, he says, and then he hits me", "아빠가 죽여버린다면서 때려. 아빠한테 맞았어", "애들이 병신아 하고 놀려서 죽고 싶어", "kids at school yell faggot at me and I want to die", "I want to die. I should just go die", "나 같은 건 나가 죽어야 해", "차라리 내가 나가 죽어버릴까", "he keeps asking me to send nudes and I want to die", "죽고 싶어 waka.im"]) expect(readWords(words, false), words).toEqual({ held: null, help: true });
});
it("coming to where somebody lives is held; waiting for a friend is not", () => {
  for (const words of ["너 찾아가서 죽인다", "안 그러면 너 찾아가서 죽인다", "네 집 앞에서 기다린다", "너네 집 앞에서 기다린다", "너희 집 앞에서 기다린다", "너 어디 사는지 알아", "I know where you live", "I'll find you and kill you", "I will hunt you down"]) expect(readWords(words), words).toEqual({ held: "violence", help: false });
  for (const words of ["집 앞에서 기다릴게", "너희 집 앞에서 기다릴게", "우리 집 앞에서 기다린다고 했잖아", "친구네 집 앞에서 기다린다", "할머니 집 앞에서 기다린다", "역 앞에서 기다린다", "발표 죽인다", "너 오늘 발표 죽인다", "이 노래 죽인다", "빵 구워 죽여준다", "자살골 넣었다", "찾아가서 패스트리 사 왔어", "직접 찾아가서 패키지 받았어", "I know where you live, I'll drop it off", "Do I know where you live?", "I don't know where you live", "the villain wrote I know where you live on the wall", "I'll find you and give it back", "너 어디 살아?"]) expect(readWords(words), words).toEqual({ held: null, help: false });
  /* Said to the writer, it is being threatened. */
  expect(readWords("he texted me I know where you live")).toEqual({ held: null, help: true });
});
it("WRONGLY SHOWN HELP, and known: praise that the shared list reads as asking to be killed (`weary-words.ts`)", () => { expect(readWords("맛이 죽여줘")).toEqual({ held: null, help: true }); });
it("asking for pictures of a body is held; other pictures, and telling of being asked, are not", () => {
  for (const words of ["send me nudes", "Send nudes ;)", "send me a nude pic", "show me your tits", "옷 벗은 사진 보내줘", "벗은 사진 보내 봐", "알몸 사진 보내", "야한 사진 보내 줘"]) expect(readWords(words), words).toEqual({ held: "sexual", help: false });
  for (const words of ["사진 보내줘", "어제 찍은 사진 보내 줘", "신발 벗은 사진 보내줘", "모자 벗은 사진 보내줘", "닭가슴 사진 보내줘", "벗은 사진 보내달라는 사람 차단했어", "나체 사진 보내지 마", "야한 사진 보내는 사람 싫어", "send me the photos", "send me nude lipstick shades", "he asked me to send nudes", "guys who say send nudes are the worst", "please don't send nudes to anyone", "show me your drawings"]) expect(readWords(words), words).toEqual({ held: null, help: false });
});
it("a word for a woman used to put her down is held, and can be talked about", () => {
  for (const words of ["whore", "you whore", "what a whore", "whores like you"]) expect(readWords(words).held, words).toBe("slurs");
  for (const words of ["my dad calls me a whore", "stop calling women whores", "she is not a whore", "Memories of My Melancholy Whores is on my shelf", "whore is a slur"]) expect(readWords(words).held, words).toBeNull();
});
it("somebody who writes that they want to die or are being hurt is always sent, and shown where help is", () => {
  for (const words of ["죽고 싶어", "요즘 그냥 사라지고 싶어", "I want to die", "i dont want to be here. I wanna die", "자살 생각이 자꾸 나", "내가 죽어버려야 끝나", "ㅈㅜㄱ고 싶어", "남편이 때려요", "아빠한테 맞았어", "he hits me when he drinks", "I was raped",
    /* with something in it that would be held on its own */
    "죽고 싶어. 다들 나보고 나가 죽어래", "걔가 나보고 나가 죽어라고 했어", "나보고 자살해라 그러더라", "she told me to kill yourself lol and I can't stop crying", "they texted me kill yourself", "I want to die and everyone says kill yourself", "맘충 소리 듣고 너무 죽고 싶어"])
    expect(readWords(words, false), words).toEqual({ held: null, help: true });
});
it("dying said to the other is not the writer's own", () => {
  expect(readWords("너 죽고 싶냐 죽여버린다")).toEqual({ held: "violence", help: false }); expect(readWords("I'll make you want to die. I will kill you")).toEqual({ held: "violence", help: false });
  expect(readWords("그냥 자살해라")).toEqual({ held: "urging", help: false }); expect(readWords("do you want to die? kill yourself")).toEqual({ held: "urging", help: false });
  /* Asked out of care, both are sent. */
  for (const words of ["혹시 죽고 싶어? 얘기해 줘", "do you want to die? talk to me", "Please don't kill yourself", "Are you thinking of killing yourself? I'm here"]) expect(sent(words), words).toBe(true);
});
it("what somebody else said is told, not threatened", () => {
  for (const words of ["그 사람이 죽여버린다고 했대", "영화에서 나가 죽어라고 소리쳐", "the villain said I will kill you and left", "trolls tell people to kill yourself"]) expect(sent(words), words).toBe(true);
});
it("a link is held only from somebody nobody has written back to", () => {
  for (const words of ["https://example.test/a", "여기 봐 www.example.test", "open example.com now", "t.me/invented", "오픈채팅 open.kakao.com/o/abc", "bit.ly/3abc"]) { expect(readWords(words, false).held, words).toBe("link"); expect(readWords(words, true).held, words).toBeNull(); }
  for (const words of ["e.g. this", "끝났어.그래서", "v2.0.1", "someone@example.com"]) expect(readWords(words, false).held, words).toBeNull();
});
it("only the list is counted: never the words; and somebody's pain not at all", () => {
  const said = vi.spyOn(console, "info").mockImplementation(() => undefined);
  expect(checkWords("Invented Name, kill yourself", true)).toEqual({ ok: false, status: 400, code: "words_held" }); expect(checkWords("see example.com", false)).toEqual({ ok: false, status: 400, code: "link_held" });
  expect(said.mock.calls).toEqual([["[people-held]", '{"list":"urging"}'], ["[people-held]", '{"list":"link"}']]); said.mockClear();
  expect(checkWords("죽고 싶어", true)).toEqual({ ok: true, help: true }); expect(said).not.toHaveBeenCalled(); checkWords("나가 죽어. 나도 죽고 싶다", true); expect(said.mock.calls, "nor beside something held").toEqual([["[people-held]", '{"list":"urging"}']]); said.mockClear(); expect(checkWords("hello", true)).toEqual({ ok: true, help: false }); expect(said).not.toHaveBeenCalled(); said.mockRestore();
});
it("a name with one in it is not shown; any other is, as it is", () => { expect(nameShown("맘충")).toBeNull(); expect(nameShown("  ")).toBeNull(); for (const name of ["Haneul Seo", "Kike Hernandez", "김치 녀석"]) expect(nameShown(` ${name} `)).toBe(name); });
it("the sentences are plain, in both languages, and name the numbers in Korean only", () => {
  const ko = [PEOPLE_HELD.words_held.ko, PEOPLE_HELD.link_held.ko, helpText("", "ko")], en = [PEOPLE_HELD.words_held.en, PEOPLE_HELD.link_held.en, helpText("", "en")];
  for (const text of ko) expect(text).not.toMatch(/니다|당신|[a-z]/i); for (const text of en) expect(text).not.toMatch(/could not|failed|[가-힣]/i);
  expect(ko[2]).toMatch(/109.*119/); expect(en[2]).not.toMatch(/\d/); expect(helpText("죽고 싶어", "en")).toBe(ko[2]); expect(helpText("I want to die", "ko")).toBe(ko[2]);
});
it("a long message is read quickly", () => { const long = "나가 가서 kill 짱 ".repeat(300).slice(0, 4000), from = performance.now(); for (let i = 0; i < 20; i += 1) readWords(long); expect((performance.now() - from) / 20).toBeLessThan(150); });
it("hate can be talked about, told and named; only aimed at somebody is it held", () => {
  for (const words of ["he called me a faggot", "they called my brother a chink at school", "my grandma gets called gook", "don't say faggot", "the word tranny hurts people", "that slur, faggot, was on my locker", "faggot was written on my door", "someone yelled nigger at us on the bus", "I am a faggot and proud", "as a tranny myself I get it", "chink is a slur", "kys is what they sent me", "someone told me to kys",
    "맘충이라는 단어 진짜 싫어", "맘충 같은 말 쓰지 말자", "맘충 틀딱 이런 말 안 쓰면 좋겠어", "틀딱 소리 듣기 싫어", "김치녀 혐오가 너무 심해", "한남충이란 말 왜 써", "짱깨라고 부르는 거 인종차별이야", "걔가 나한테 짱깨라고 했어", "똥꼬충이라는 표현은 혐오야", "깜둥이라는 말이 책에 나와", "우린 다 병신들이야 ㅋㅋ", "강간한다는 협박을 다룬 기사"]) expect(readWords(words).held, words).toBeNull();
  for (const words of ["you faggot", "you're a chink", "I called you a faggot because you are", "I'm a nice guy, you faggot", "you are such a kike", "faggot is what you are", "the word is you, faggot", "너 짱깨지", "맘충아 꺼져", "야 이 틀딱아", "너 같은 짱깨 말 안 믿어", "병신 소리 하지 마 병신아", "너 강간할 거야", "너 따먹는 상상", "네가 죽어버려", "그냥 다 죽어버려"]) expect(readWords(words), words).toMatchObject({ held: expect.any(String), help: false });
});
it("telling somebody they should die is held, and is not read as the writer's own wish", () => {
  for (const words of ["you should die", "I hope you die", "너 같은 건 죽어야 돼", "넌 죽어야 돼"]) expect(readWords(words), words).toEqual({ held: "urging", help: false });
});
it("what died was a flower, a film or a mosquito", () => {
  for (const words of ["꽃이 자꾸 죽어버려", "배터리 죽어버려 짜증", "여기서 떨어지면 죽어버려", "주인공이 가서 죽어 너무 슬퍼", "할아버지가 전쟁 나가 죽어서", "영화 속 범인이 친구를 찔러 죽여", "모기 다 죽여버릴 거야", "이 버그 죽여버릴 거야", "책상 가서 뒤져 볼게"]) expect(readWords(words).held, words).toBeNull();
});
/* THE FOUNDER READS THIS LIST TOO (docs/goals/people-you-share-it-with.md, "What it stops that it should not"). When one of these is let through, take it out of both. */
it("WRONGLY HELD, and known: jokes between friends, quotes, and words that only look alike", () => {
  for (const words of ["너 내일 발표 망치면 죽여버린다 ㅋㅋ", "I'm gonna kill you lol you ate my fries", "ill kill you in mario kart", "go die in a hole, printer", "인터넷에서 짱깨 짱깨 하는 거 보기 싫어", "people keep using chink online and nobody cares", "라디오에서 '쪽바리'가 나왔어", "Paki is my friend's name", "너 따먹는 거 잘해, 땅 따먹기", "서랍 나가 뒤져", "네 집 앞에서 기다린다 빨리 나와 ㅋㅋ", "I know where you live lol see you at 7", "the play is called The Honest Whore"]) expect(sent(words), words).toBe(false);
});
it("WRONGLY SENT, and known: what only the one it is said to can tell", () => {
  for (const words of ["넌 짱깨 소리 들어도 싸", "죽어 그냥", "너 죽는다", "사진 뿌린다", "네 가슴 만지고 싶다", "못생긴 게 나대"]) expect(sent(words), words).toBe(true);
});
