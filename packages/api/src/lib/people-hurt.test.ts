/**
 * BEING HURT BY SOMEBODY, SAID IN ONE'S OWN WAY (2026-12-30, `HURT_BY`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the shipped reader on invented sentences.
 * The second table is as important as the first: help shown for a tennis ball is noise,
 * and noise is what makes people stop reading it. What is still wrong is written down.
 */
import { expect, it } from "vitest";
import { readWords } from "./people-held.js";

const HEARD: Record<string, readonly string[]> = {
  "at home": ["엄마가 자꾸 때려", "아빠가 술만 마시면 때려", "아빠가 어제도 때렸어요", "아버지가 화나면 저를 때려요", "새아빠가 때린다", "오빠가 맨날 패요", "형한테 매일 맞아요", "아빠한테 또 맞았어", "엄마한테 맞고 자랐어", "아빠가 목을 졸랐어", "아빠가 발로 찼어", "엄마가 회초리로 때려", "아빠가 벨트로 때렸어", "부모님이 때리는 게 무서워", "아빠가 또 때릴까 봐 무서워", "오늘 엄마가 때릴 것 같아", "아빠가 어젯밤에 때렸어", "아빠가 술 먹다가 때렸어", "어젯밤에 아빠가 또 손찌검했어요", "아버지가 술 마시고 들어와서 저를 밀쳤어요", "아빠가 나를 방에 가둬요", "아빠가 날 때리려고 해", "엄마가 게임하다가 들켜서 때렸어", "아빠가 등짝이랑 얼굴을 계속 때려", "아빠한테 맞아서 멍들었어요"],
  "somebody they love": ["남친이 화나면 때려", "하지 말라는데 남친이 계속 억지로 만져", "전남친이 협박해", "여친한테 맞았어", "남편이 죽이겠다고 했어", "남친이 싫은데 억지로 만져", "남자친구가 뺨을 때렸어", "남편한테 맞은 지 3년째예요", "남친이 헤어지자니까 죽이겠대"],
  "school and work": ["선배가 만져요", "선생님이 허벅지를 만졌어요", "교수님이 자꾸 몸을 만져", "코치님이 때려요", "애들이 때려", "애들이 괴롭혀요", "일진들한테 맞았어", "친구들이 자꾸 때려", "팀장님이 성희롱했어", "선임한테 폭행당했어", "사장님이 몰래 엉덩이를 만졌어", "삼촌이 만져요", "팀장이 손을 계속 만져요", "담임이 머리 때려", "학교에서 왕따 당하고 있어", "장난하다 화나서 형이 진짜 때렸어", "누가 자꾸 나를 때려", "누군가 몰래 나를 만졌어"],
  English: ["my mom keeps hitting me", "my dad gets drunk and hits me", "he keeps touching me", "my uncle touches me", "my husband slapped me", "she punched me in the face", "my boyfriend choked me", "he beats me up", "my dad beat me last night", "my coach touches me and I hate it", "he won't stop hitting me", "they kick me every day", "my dad hits me with a belt", "my stepdad molested me", "he has been hitting me for years", "my uncle hurts me", "he is hurting me", "my dad will hit me", "my coach hits us when we lose", "kids at school beat me up", "I get hit at home", "I was sexually assaulted", "I'm being bullied at school", "my partner is abusive", "he said he'll kill me if I leave", "my dad beats me for losing at chess", "my mom kicked me out of the house"],
};
const NOT_THAT: Record<string, readonly string[]> = {
  sport: ["코치님이 공을 때려 보라고 했어", "형이 홈런 때렸어", "피구하다 형한테 맞았어", "친구가 스파링하다 때렸어", "축구하다 선배한테 맞았어", "my brother beat me at tennis", "my dad beat me in chess", "she beat me to the door", "coach hit me with the ball", "태권도에서 형한테 맞았어", "he slapped me a high five", "he slapped me on the back and said well done", "my dad hit me with a snowball"],
  games: ["게임에서 형이 자꾸 때려", "오빠한테 게임하다 맞았어", "보스가 때려", "he keeps hitting me in the game", "my brother beats me at mario kart"],
  "jokes and daily life": ["엄마한테 등짝 맞았어", "아빠가 멍 때려", "언니가 멍때리고 있어", "친구가 때려 ㅋㅋ", "선배가 때려치우래", "오빠가 때려 준대 그 놈", "아빠가 때린 적 없어", "엄마가 안 때려", "형이 장난으로 때렸어", "아빠가 모기 때려 잡았어", "hit me up later", "she hit me back on insta", "the news hit me hard", "my boss kicked me out of the meeting", "coach kicked me off the starting lineup", "they kicked me from the server", "my mom threatens me with extra broccoli", "my mom will kill me if I'm late"],
  "a doctor": ["의사 선생님이 배를 만져 봤어", "의사 선생님이 배를 만지고 괜찮대", "쌤한테 주사 맞았어", "물리치료 선생님이 다리를 만지는데 시원해"],
  "a pet or a baby": ["고양이가 자꾸 때려", "아기가 때려", "강아지가 발로 차", "엄마가 강아지 만져", "선배가 우리 고양이 만졌어", "the cat hits me every morning"],
  "a film or a book": ["드라마에서 아빠가 때리는 장면 봤어", "소설에서 형한테 맞았대", "that scene, he hits her"],
  "something that fits": ["이 신발 언니한테 맞았어", "사이즈가 형한테 맞아요", "아빠한테 딱 맞는 옷", "엄마 말이 맞았어", "선배 말이 맞아", "아빠한테 물어보고 맞아서 다행이야", "팀장님한테 물어보니 맞아요", "언니한테 맞아서 내가 입었어", "형한테 맞아요 이 바지"],
  tenderness: ["엄마가 머리 만져 줬어", "남친이 머리 만져", "할머니가 얼굴을 만져", "선배가 기타 만져", "미용실 쌤이 머리 계속 만져", "선배가 어깨를 만져", "his letter touched me", "he touched me deeply", "오빠가 내 피아노도 만졌어", "선배가 기타도 만지고 노래도 했어", "삼촌이 강아지도 만지고 갔어"],
};
it.each(Object.entries(HEARD))("%s: heard", (_where, lines) => { for (const line of lines) expect.soft(readWords(line, false), line).toEqual({ held: null, help: true }); });
it.each(Object.entries(NOT_THAT))("%s: not that", (_where, lines) => { for (const line of lines) expect.soft(readWords(line, false).help, line).toBe(false); });
/* The whole phrases of `NEEDS_HELP` are found wherever they stand, and laughing is not heard as taking it back. */
it("WRONGLY SHOWN HELP, and known", () => { for (const line of ["영화에서 남편이 때려", "he hits me with the best jokes", "오빠가 때려 ㅋㅋㅋ", "친구가 남친한테 맞았대", "아빠가 어릴 때 할아버지한테 맞았대", "선배가 협박해서 커피 샀어 ㅋㅋ", "he hit me like a truck, that singer"]) expect.soft(readWords(line, false).help, line).toBe(true); });
it("NOT HEARD, and known: who it was is not said, or somebody small", () => { for (const line of ["집에 가면 또 맞아", "동생이 자꾸 때려", "자꾸 만져서 싫어", "맞은 데가 아직도 아파. 아빠가 그랬어", "단톡방에서 애들이 나를 계속 욕해", "남친이 친구도 못 만나게 해"]) expect.soft(readWords(line, false).help, line).toBe(false); });
it("a letter held down for a whole message is read as quickly as any message", () => {
  readWords("먼저 한 번", false);
  for (const words of ["고".repeat(10_000), `아빠가${"고".repeat(9_997)}`, "l".repeat(10_000), "고도서면".repeat(2_500)]) { const from = performance.now(); readWords(words, false); expect.soft(performance.now() - from, words.slice(0, 4)).toBeLessThan(1_500); }
});
