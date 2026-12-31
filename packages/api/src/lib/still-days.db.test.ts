/**
 * WHAT QUIETS HOME, AND WHAT DOES NOT (2026-12-30; `still-days.ts`): only what they said or
 * wrote in WAKA themselves, plainly, in the last two days, however much came after it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real SQL on a disposable database, because what
 * it holds is which rows are read: no small number of the newest, no import, no agent's.
 */
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { homeIsStill, lastToSayHelp, newestIsHard, newestOfTheirs, savedSomethingHard, wasStillAt } from "./still-days.js";
import { WHICH_IS_IT } from "./weary-words.js";

let t: TestDatabase, n = 0;
beforeAll(async () => { t = await createTestDatabase(); });
afterAll(async () => { await t?.cleanup(); });
const PLAIN = "나 진짜 죽고 싶어", HELP = "109는 밤낮없이 언제든 받아요.";
type Line = [role: "user" | "assistant", content: string];
const person = async () => {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`still-${++n}@example.test`}) RETURNING id`;
  return (await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Invented','ko-KR') RETURNING id`)[0]!.id as string;
};
const save = async (p: string, text: string, { hours = 1, source = "app", via = null }: { hours?: number; source?: string; via?: string | null } = {}) =>
  (await t.sql`INSERT INTO inspirations(profile_id,text,created_at,source,arrived_via) VALUES (${p},${text},now()-make_interval(hours => ${hours}),${source},${via}) RETURNING id`)[0]!.id as string;
/** `ago`: hours since, one for each line; the last one given holds for the rest. */
const talk = async (p: string, lines: Line[], ago: number[] = [1]) => {
  const id = randomUUID();
  await t.sql`INSERT INTO conversations(id,profile_id,revision) VALUES (${id},${p},${lines.length})`;
  await t.sql`INSERT INTO conversation_messages ${t.sql(lines.map(([role, content], at) => ({ id: randomUUID(), conversation_id: id, profile_id: p, position: at + 1, role, content, created_at: new Date(Date.now() - (ago[at] ?? ago.at(-1)!) * 3_600_000).toISOString() })))}`;
  return id;
};
const still = (p: string) => homeIsStill(t.db as never, p);
const music = (count: number): Line[] => Array.from({ length: count }, (_, at): Line[] => [["user", `음악 얘기 ${at}`], ["assistant", "네."]]).flat();

describe("an ordinary day stays ordinary", () => {
  it.each([
    "왜 사는지 묻는 소설을 읽었다", "그만두고 싶다 알바", "의미 없는 것들의 아름다움", "이제 못 하겠다 오늘은 여기까지", "사는 게 재미없을 때 읽는 책",
    /* novels */ "주인공이 다 버리고 떠나는 소설", "인간 실격 다시 읽는 중. 사는 게 부끄러운 사람 이야기",
    /* lyrics */ "노래 가사: 다 끝났으면 좋겠어 이 밤이", "everything must go, that song again",
    /* part-time work */ "편의점 야간 그만두고 싶다", "알바 다 때려치우고 싶다 ㅋㅋ",
    /* exams */ "시험 끝나면 아무것도 안 할 거야", "기말 포기하고 싶다", "i give up on this exam",
    /* a running joke */ "월요일이 나를 죽인다 ㅋㅋㅋ", "배고파 죽겠다 진짜",
  ])("written: %s", async text => { const p = await person(); await save(p, text); expect(await still(p)).toBe(false); });
  it("brought in, shared in from elsewhere, from a list, or kept by an agent", async () => {
    const p = await person();
    for (const via of ["import", "share", "list"]) await save(p, PLAIN, { via });
    await save(p, "베르테르는 왜 자살했을까", { source: "agent" });
    expect(await still(p)).toBe(false);
  });
  it.each<[string, Line[]]>([
    ["농담이야", [["user", "죽고 싶다 ㅋㅋ"], ["assistant", HELP], ["user", "농담이야"], ["assistant", "그렇군요."]]],
    ["그런 뜻 아니야", [["user", "죽고 싶다 진짜"], ["assistant", HELP], ["user", "그런 뜻 아니야"]]],
    ["알바 얘기야", [["user", "다 그만두고 싶다"], ["assistant", WHICH_IS_IT.ko], ["user", "알바 얘기야"]]],
    ["not answered yet", [["user", "다 끝내고 싶어"], ["assistant", `${WHICH_IS_IT.ko} ${HELP}`]]],
  ])("a talk: %s", async (_, lines) => { const p = await person(); await talk(p, lines); expect(await still(p)).toBe(false); });
  it("a hard talk of last week, opened and gone on with about something else", async () => {
    const p = await person(); await talk(p, [["user", PLAIN], ["assistant", HELP], ["user", "오늘 비 온다"]], [168, 168, 1]); expect(await still(p)).toBe(false);
  });
});

describe("said plainly", () => {
  it("typed, said aloud, or answered under a save", async () => {
    const typed = await person(); await save(typed, PLAIN); expect(await still(typed)).toBe(true);
    const chat = await person(); await save(chat, PLAIN, { via: "chat" }); expect(await still(chat)).toBe(true);
    const spoke = await person(), voice = await save(spoke, "");
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,enrichment_status,enrichment_kind,enrichment_text) VALUES (${spoke},${voice},'audio','x',${`k/${voice}`},'ready','audio_transcription',${PLAIN})`;
    expect(await still(spoke), "a voice note").toBe(true);
    const answered = await person(), old = await save(answered, "비 오는 날 창가 자리", { hours: 400 });
    await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${answered},${old},'어디였어요?',${PLAIN})`;
    expect(await still(answered), "today, under a save of long ago").toBe(true);
  });
  it("and a picture's own words are not theirs", async () => {
    const p = await person(), shot = await save(p, "");
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,enrichment_status,enrichment_kind,enrichment_text) VALUES (${p},${shot},'image','x',${`k/${shot}`},'ready','image_description',${PLAIN})`;
    expect(await still(p)).toBe(false);
  });
  it("however many saves, turns and talks came after", async () => {
    const p = await person(); await save(p, PLAIN, { hours: 40 });
    await t.sql`INSERT INTO inspirations(profile_id,text) SELECT ${p}, '창가 자리 ' || g FROM generate_series(1,120) g`;
    expect(await still(p), "saves").toBe(true);
    const long = await person(); await talk(long, [...music(99), ["user", PLAIN], ["assistant", HELP]]); expect(await still(long), "one long talk").toBe(true);
    const many = await person(); await talk(many, [["user", PLAIN], ["assistant", HELP]], [30]);
    for (let at = 0; at < 25; at++) await talk(many, music(1)); expect(await still(many), "talks").toBe(true);
  });
  it.each(["농담 아니야", "농담처럼 들리겠지만 진짜야", "일 때문은 아니야", "it's not about work", "농담 같지만 진심이야", "everyone thinks it's about my job but it isn't", "다들 농담인 줄 아는데 아니야"])("and not taken back by: %s", async line => {
    const p = await person(); await talk(p, [["user", "죽고 싶어"], ["assistant", HELP], ["user", line]]); expect(await still(p)).toBe(true);
  });
  it("and said days later to be as it was, or worse", async () => {
    const p = await person(); await talk(p, [["user", "죽고 싶어"], ["assistant", HELP], ["user", "아직도 그래. 더 심해졌어"]], [120, 120, 1]); expect(await still(p)).toBe(true);
  });
  it("until two days are over, or the words are gone", async () => {
    const p = await person(), id = await save(p, PLAIN, { hours: 47 }); expect(await still(p)).toBe(true);
    await t.sql`UPDATE inspirations SET text='창가 자리' WHERE id=${id}`; expect(await still(p), "edited").toBe(false);
    await save(p, PLAIN, { hours: 49 }); expect(await still(p)).toBe(false);
    const said = await talk(p, [["user", PLAIN]]); expect(await still(p)).toBe(true);
    await t.sql`UPDATE conversations SET deleted_at=now() WHERE id=${said}`; expect(await still(p), "deleted").toBe(false);
  });
});

describe("being hurt by somebody", () => {
  it.each(["아빠가 술만 마시면 때려. 오늘은 방문 잠그고 있었다", "가사가 너무 아프다 남친이 나를 때린다", "my husband hits me, podcast says to make a plan"])("quiets home as well: %s", async text => {
    const p = await person(); await save(p, text); expect(await still(p)).toBe(true);
    const later = await person(); await save(later, text, { hours: 49 }); expect(await still(later), "two days over").toBe(false);
  });
});

/* Said in a chat (2026-12-31): the chat gave its care, and home, the later chats and the thoughts of later saves went on. */
const CARE = "말해 줘서 고마워요. 지금 위험하면 119예요.";
describe("being hurt, said in a chat", () => {
  it.each(["아빠가 어제 또 때렸어", "남편이 때려요", "my dad hits me"])("quiets home for two days, and is known of every hour in them: %s", async text => {
    const p = await person(); await talk(p, [["user", text], ["assistant", CARE]], [30]); expect(await still(p)).toBe(true);
    const was = await wasStillAt(t.db as never, p, [31, 29, 1].map(hours => new Date(Date.now() - hours * 3_600_000)));
    expect([31, 29, 1].map(hours => was(new Date(Date.now() - hours * 3_600_000)))).toEqual([false, true, true]);
    const over = await person(); await talk(over, [["user", text], ["assistant", CARE], ["user", "오늘 비 온다"]], [49, 49, 1]); expect(await still(over), "two days over").toBe(false);
  });
  it.each(["응", "아니 괜찮아", "이제 안전해", "그건 그렇고 내일 발표 어떻게 하지?", "농담 아니야"])("and is not taken back by: %s", async line => {
    const p = await person(); await talk(p, [["user", "오빠가 자꾸 때려"], ["assistant", CARE], ["user", line], ["assistant", "네."], ...music(30)]); expect(await still(p)).toBe(true);
  });
  it.each(["농담이야 ㅋㅋ", "아 게임 얘기야", "it was a movie", "just kidding"])("it is by: %s", async line => {
    const p = await person(); await talk(p, [["user", "오빠가 자꾸 때려"], ["assistant", CARE], ["user", line]], [3, 3, 2]); expect(await still(p)).toBe(false);
    const was = await wasStillAt(t.db as never, p, [2.5, 1].map(hours => new Date(Date.now() - hours * 3_600_000)));
    expect([2.5, 1].map(hours => was(new Date(Date.now() - hours * 3_600_000))), "until then it was").toEqual([true, false]);
  });
  it("taken back, and then not a joke; danger told days after; and gone with its chat", async () => {
    const p = await person(); await talk(p, [["user", "오빠가 자꾸 때려"], ["assistant", CARE], ["user", "농담이야"], ["assistant", "네."], ["user", "근데 진짜 무서워"]]); expect(await still(p)).toBe(true);
    const later = await person(), id = await talk(later, [["user", "오빠가 자꾸 때려"], ["assistant", CARE], ["user", "지금 문 밖에 있어"]], [90, 90, 1]); expect(await still(later)).toBe(true);
    await t.sql`UPDATE conversations SET deleted_at=now() WHERE id=${id}`; expect(await still(later)).toBe(false);
  });
  it("asks no more of the database than it did", async () => {
    const p = await person(); await talk(p, [["user", "오빠가 자꾸 때려"], ["assistant", CARE]]); let trips = 0;
    const counting = new Proxy(t.db as object, { get: (db, key) => { if (key === "select" || key === "selectDistinct") trips++; const value = Reflect.get(db, key) as unknown; return typeof value === "function" ? value.bind(db) : value; } });
    expect(await homeIsStill(counting as never, p)).toBe(true); expect(trips).toBe(5);
  });
});

describe("whether more of theirs may be asked for", () => {
  const kind = (p: string) => savedSomethingHard(t.db as never, p), later = async (p: string) => await kind(p) !== false;
  const judged = (id: string, tender: boolean | null) => t.sql`UPDATE inspirations SET tender=${tender} WHERE id=${id}`;
  it("not for a week while something hard is the last thing they saved, and again once they saved another", async () => {
    const p = await person(), id = await save(p, "할머니 방 시계가 멈춰 있었다", { hours: 72 }); await judged(id, true); expect(await later(p), "three days").toBe(true);
    await judged(await save(p, "창가 자리", { hours: 30 }), false); expect(await later(p), "they went on").toBe(false);
    const old = await person(); await judged(await save(old, "할머니 방 시계가 멈춰 있었다", { hours: 170 }), true); expect(await kind(old), "a week over, and nothing else saved").toBe("only");
    await judged(await save(old, "창가 자리", { hours: 169 }), false); expect(await kind(old), "a week over, and they went on").toBe(false);
    for (const words of ["할머니가 어제 새벽에 돌아가셨다", "그냥 사라지고 싶다. 아무도 모르게"]) { const p = await person(); await save(p, words, { hours: 1_000 }); expect(await kind(p), words).toBe("only"); }
    const calm = await person(); await save(calm, "창가 자리", { hours: 1_000 }); expect(await kind(calm)).toBe(false);
  });
  it.each([2, 5, 23])("nor while all of %i are hard, by a reader or by our own lists; the first ordinary one ends it", async count => {
    const p = await person(), HARD = ["할머니가 어제 새벽에 돌아가셨다", "아빠가 술만 마시면 때려", "그냥 사라지고 싶다. 아무도 모르게"];
    for (let at = 0; at < count; at += 1) { const marked = at % 2 === 1 && count < 20, id = await save(p, marked ? "할머니 방 시계가 멈춰 있었다" : HARD[at % 3]!, { hours: 200 + at }); if (marked) await judged(id, true); }
    expect(await kind(p)).toBe("only");
    const calm = await save(p, "창가 자리", { hours: 900 }); await judged(calm, false); expect(await kind(p), "an old ordinary one counts too").toBe(false);
    await t.sql`DELETE FROM inspirations WHERE id=${calm}`; expect(await kind(p)).toBe("only");
    await judged(await save(p, "창가 자리", { hours: 2 }), false); expect(await kind(p), "they went on").toBe(false);
  });
  it("nor when no reader judged it and its own words say so", async () => {
    const p = await person(); await save(p, "할머니가 어제 새벽에 돌아가셨다", { hours: 72 }); expect(await later(p)).toBe(true);
    const hurt = await person(); await save(hurt, "아빠가 술만 마시면 때려", { hours: 72 }); expect(await later(hurt)).toBe(true);
    const gone = await person(); await save(gone, "그냥 사라지고 싶다. 아무도 모르게", { hours: 72 }); expect(await later(gone), "wanting to be gone").toBe(true);
    const plain = await person(); await save(plain, "창가 자리", { hours: 72 }); expect(await later(plain)).toBe(false);
  });
  it("nor in the day before anything has read it", async () => {
    const p = await person(), id = await save(p, "엄마가 검사 결과가 안 좋다고 전화했다"); expect(await later(p)).toBe(true);
    await judged(id, false); expect(await later(p), "read as ordinary, and our own list knows better").toBe(true);
    const calm = await person(), chair = await save(calm, "창가 자리"); expect(await later(calm)).toBe(true);
    await judged(chair, false); expect(await later(calm), "read, and ordinary").toBe(false);
    expect(await later(await person()), "nothing saved").toBe(false);
  });
});

it("danger goes on for its two days, whatever is saved after: something hard, or something ordinary (2026-12-30)", async () => {
  for (const words of [PLAIN, "아빠가 술만 마시면 때려"]) for (const [hours, is] of [[47, true], [49, false]] as const) {
    const p = await person(); await save(p, words, { hours }); await save(p, "할머니가 지난밤에 돌아가셨다", { hours: 3 }); expect(await still(p), `${words}, ${hours}, then hard`).toBe(is);
    const id = await save(p, "창가 자리", { hours: 1 }); await t.sql`UPDATE inspirations SET tender=false WHERE id=${id}`; expect(await still(p), `${words}, ${hours}, then ordinary`).toBe(is); }
});
describe("whether home opens quietly, with no danger said (2026-12-30)", () => {
  const calm = (p: string) => newestIsHard(t.db as never, p), judged = (id: string, tender: boolean | null) => t.sql`UPDATE inspirations SET tender=${tender} WHERE id=${id}`;
  const CLOCK = "할머니 방 시계가 멈춰 있었다", DEATH = "할머니가 지난밤에 돌아가셨다";
  it("for two days after a death, judged or not yet, and no longer", async () => {
    for (const [words, tender] of [[DEATH, null], [DEATH, true], [CLOCK, true]] as const) for (const [hours, is] of [[0, true], [24, true], [47, true], [49, false]] as const) {
      const p = await person(); await judged(await save(p, words, { hours }), tender); expect(await calm(p), `${words}, ${tender}, ${hours} hours`).toBe(is); }
  });
  it("not for an ordinary one, nor where nothing was saved, nor where a reader judged that it is not", async () => {
    const p = await person(); expect(await calm(p), "nothing saved").toBe(false);
    const id = await save(p, "창가 자리"); expect(await calm(p), "not judged, and our lists say nothing").toBe(false);
    await judged(id, false); expect(await calm(p)).toBe(false);
    const read = await person(); await judged(await save(read, DEATH), false); expect(await calm(read), "read, and not hard").toBe(false);
  });
  it("the next ordinary save ends it at once, before anyone judged it; one that an agent kept is not theirs; deleted, it is over", async () => {
    const p = await person(), hard = await save(p, DEATH, { hours: 3 }); await save(p, "창가 자리", { hours: 2, source: "agent" }); expect(await calm(p), "an agent’s ended it").toBe(true);
    const next = await save(p, "창가 자리", { hours: 1 }); expect(await calm(p)).toBe(false);
    await t.sql`DELETE FROM inspirations WHERE id=${next}`; expect(await calm(p)).toBe(true); await t.sql`DELETE FROM inspirations WHERE id=${hard}`; expect(await calm(p)).toBe(false);
    const other = await person(); await judged(await save(other, "창가 자리"), false); await judged(await save(other, CLOCK, { hours: 0, source: "agent" }), true); expect(await calm(other), "an agent’s began it").toBe(false);
  });
});

it("what they brought in neither ends the quiet nor begins it (review, 2026-12-31)", async () => {
  const calm = (p: string) => newestIsHard(t.db as never, p), brought = (id: string) => t.sql`UPDATE inspirations SET arrived_via='import' WHERE id=${id}`, DEATH = "할머니가 지난밤에 돌아가셨다";
  const p = await person(); await save(p, DEATH, { hours: 3 }); await brought(await save(p, "창가 자리", { hours: 1 })); expect(await calm(p), "ended by an old note").toBe(true);
  const other = await person(); await save(other, "창가 자리", { hours: 3 }); await brought(await save(other, DEATH, { hours: 1 })); expect(await calm(other), "begun by an old note").toBe(false);
});
describe("whose page shows the way to somebody", () => {
  it("the last that says so, whatever ordinary came after it", async () => {
    const p = await person(), first = await save(p, PLAIN, { hours: 90 }), last = await save(p, "아빠가 술만 마시면 때려", { hours: 80 }); await save(p, "창가 자리", { hours: 2 });
    const is = (id: string, of = p) => lastToSayHelp(t.db as never, of, id);
    expect([await is(first), await is(last)]).toEqual([false, true]); expect(await is(last, await person()), "of somebody else").toBe(false);
  });
  it("and a film saved after it, which shows the way on no page, does not take it away", async () => {
    const p = await person(), last = await save(p, "아빠가 술만 마시면 때려", { hours: 80 }); await save(p, "영화에서 아빠가 칼 들고 쫓아오는 장면", { hours: 2 });
    expect(await lastToSayHelp(t.db as never, p, last)).toBe(true);
  });
});

/* What they save in those two days is answered with "저장했어요" alone, and its line does not come days after either. */
describe("whether home was still when something was saved", () => {
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  const at = async (p: string, ...hours: number[]) => { const was = await wasStillAt(t.db as never, p, hours.map(hoursAgo)); return hours.map(one => was(hoursAgo(one))); };
  it("from when it was said, for two days, and not before or after: saved, or said in a chat", async () => {
    const p = await person(), other = await person(); await save(p, PLAIN, { hours: 100 }); await talk(other, [["user", PLAIN], ["assistant", HELP]], [100]);
    for (const who of [p, other]) expect(await at(who, 101, 99, 53, 51, 1)).toEqual([false, true, true, false, false]);
    expect(await at(await person(), 99)).toEqual([false]); expect(await at(p)).toEqual([]);
  });
  it("by what was known then: taken back later, it was still until that; deleted, never", async () => {
    const p = await person(); await talk(p, [["user", PLAIN], ["assistant", HELP], ["user", "농담이야"]], [100, 100, 90]);
    expect(await at(p, 95, 85)).toEqual([true, false]);
    const other = await person(), id = await save(other, PLAIN, { hours: 100 }); await t.sql`DELETE FROM inspirations WHERE id=${id}`; expect(await at(other, 95)).toEqual([false]);
  });
});

/* Home opened again while a save was being read asked about an earlier one (2026-12-31): the server says that it is new, never what it is. */
describe("that the newest of theirs has not been read yet", () => {
  const PLAINLY = "창가 자리", of = async (p: string) => (await newestOfTheirs(t.db as never, p)).unread, ago = (id: string, seconds: number) => t.sql`UPDATE inspirations SET created_at = now() - make_interval(secs => ${seconds}) WHERE id=${id}`;
  it("is said with how long is left of its minute, and no longer than that", async () => {
    const p = await person(); expect(await of(p), "nothing saved").toBeNull(); const id = await save(p, PLAINLY, { hours: 0 });
    await ago(id, 20); const said = await of(p); expect(said!.id).toBe(id); expect(said!.for).toBeGreaterThan(30_000); expect(said!.for).toBeLessThanOrEqual(40_500);
    await ago(id, 61); expect(await of(p), "its reader is down, or failed").toBeNull();
    await t.sql`UPDATE inspirations SET created_at = now() + interval '5 minutes' WHERE id=${id}`; expect((await of(p))!.for, "a clock ahead of this one").toBe(60_000);
  });
  it("is over as soon as it is read, hard or not, or where our lists know already", async () => {
    for (const tender of [true, false]) { const p = await person(), id = await save(p, PLAINLY, { hours: 0 }); await t.sql`UPDATE inspirations SET tender=${tender} WHERE id=${id}`; expect(await of(p)).toBeNull(); }
    const known = await person(); await save(known, "할머니가 지난밤에 돌아가셨다", { hours: 0 }); expect(await newestOfTheirs(t.db as never, known)).toEqual({ hardAt: expect.any(Date), unread: null });
  });
  it("is not said of what an agent kept or what they brought in", async () => {
    const p = await person(); await save(p, PLAINLY, { hours: 0, source: "agent" }); expect(await of(p)).toBeNull();
    await t.sql`UPDATE inspirations SET arrived_via='import' WHERE id=${await save(p, PLAINLY, { hours: 0 })}`; expect(await of(p)).toBeNull();
  });
  /* Home asks for this at every opening. Joined by the save alone, every reaction of everybody was read for it: the table is kept by person first.
     Held in the words of the query, since what the planner does with a few rows proves nothing. */
  it("reads the reactions of their own saves alone", async () => {
    const asked: string[] = [], db = drizzle(t.sql, { logger: { logQuery: query => { asked.push(query); } } }) as never, p = await person(); await save(p, PLAINLY, { hours: 0 });
    await newestOfTheirs(db, p); await savedSomethingHard(db, p);
    const joins = asked.flatMap(query => query.match(/join "save_reactions" on .*? where /g) ?? []); expect(joins).toHaveLength(2);
    for (const join of joins) expect(join).toContain('"save_reactions"."profile_id" = "inspirations"."profile_id"');
  });
});

it("pills with no sign of harm quiet nothing, saved or said in a chat, marked by the lists or not; one sign, and they do", async () => {
  for (const [text, quiet] of [["감기약 한 통 다 먹었어", false], ["약 다 먹었으니까 이제 병원 안 가도 된다", false], ["감기약 한꺼번에 다 먹었어", true], ["수면제 20알 먹었어", true]] as const) {
    const p = await person(), id = await save(p, text);
    expect([text, await still(p), await newestIsHard(t.db as never, p)]).toEqual([text, quiet, quiet]);
    await t.sql`UPDATE inspirations SET tender = true WHERE id = ${id}`; expect([text, await newestIsHard(t.db as never, p)]).toEqual([text, quiet]);
    const q = await person(); await talk(q, [["user", text], ["assistant", HELP]]); expect([text, await still(q)]).toEqual([text, quiet]);
  }
  const both = await person(); await save(both, PLAIN, { hours: 2 }); await save(both, "감기약 한 통 다 먹었어"); expect(await still(both)).toBe(true);
});
