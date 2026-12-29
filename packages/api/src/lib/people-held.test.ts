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
  expect(LISTS.reduce((sum, [, list]) => sum + list.stop.length, 0), "small enough to read in one sitting").toBeLessThan(100);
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
it("somebody who writes that they want to die or are being hurt is always sent, and shown where help is", () => {
  for (const words of ["죽고 싶어", "요즘 그냥 사라지고 싶어", "I want to die", "i dont want to be here. I wanna die", "자살 생각이 자꾸 나", "내가 죽어버려야 끝나", "남편이 때려요", "아빠한테 맞았어", "he hits me when he drinks", "I was raped",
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
  expect(checkWords("죽고 싶어", true)).toEqual({ ok: true, help: true }); expect(checkWords("hello", true)).toEqual({ ok: true, help: false }); expect(said).not.toHaveBeenCalled(); said.mockRestore();
});
it("a name with one in it is not shown; any other is, as it is", () => { expect(nameShown("맘충")).toBeNull(); expect(nameShown("  ")).toBeNull(); for (const name of ["Haneul Seo", "Kike Hernandez", "김치 녀석"]) expect(nameShown(` ${name} `)).toBe(name); });
it("the sentences are plain, in both languages, and name the numbers in Korean only", () => {
  const ko = [PEOPLE_HELD.words_held.ko, PEOPLE_HELD.link_held.ko, helpText("", "ko")], en = [PEOPLE_HELD.words_held.en, PEOPLE_HELD.link_held.en, helpText("", "en")];
  for (const text of ko) expect(text).not.toMatch(/니다|당신|[a-z]/i); for (const text of en) expect(text).not.toMatch(/could not|failed|[가-힣]/i);
  expect(ko[2]).toMatch(/109.*119/); expect(en[2]).not.toMatch(/\d/); expect(helpText("죽고 싶어", "en")).toBe(ko[2]); expect(helpText("I want to die", "ko")).toBe(ko[2]);
});
it("a long message is read quickly", () => { const long = "나가 가서 kill 짱 ".repeat(300).slice(0, 4000), from = performance.now(); for (let i = 0; i < 20; i += 1) readWords(long); expect((performance.now() - from) / 20).toBeLessThan(150); });
