/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The film's words and its mp4 are
 * plain functions. The people are invented, and their pages are the ones the
 * server settled for them (`api/test/fixtures/report-people.settled.json`).
 */
import { describe, expect, it } from "vitest";

import people from "../../api/test/fixtures/report-people.settled.json";
import { broken } from "../src/film/draw";
import { writeMp4 } from "../src/film/mp4";
import { filmInWords, filmLines, filmScript, isSaid, NO_CHOICES, sceneChoices, toAskAbout } from "../src/film/script";
import { justEnded } from "../src/lib/season-film";
import type { ReportPage, ReportShown } from "../src/lib/report-parts";

const all = people as unknown as Array<{ key: string; name: string; locale: "ko-KR" | "en-US"; pages: Array<{ page: ReportPage; photo: string | null }> }>;
const reportOf = (key: string): ReportShown => ({ state: "ready", titles: [], missing: null, more: false, quiet: false,
  pages: all.find(one => one.key === key)!.pages.map(({ page, photo }, place) => ({ place, page, photo, asSaved: {}, ask: null, out: false })) });
const scriptOf = (key: string, choices = NO_CHOICES) => { const one = all.find(each => each.key === key)!; return filmScript(reportOf(key), choices, one.name, one.locale); };

describe("what is in the film", () => {
  it("lets their lines go by and ends on the want", () => {
    const film = scriptOf("seoi")!;
    expect(film.opens).toBe("서이의 겨울");
    expect(film.scene).toBe("밤 열한 시에 여는 꽃집");
    expect(film.things).toContain("마감 십 분 전 수영장");
    expect(film.said).toContain("사람 막 나간 데가 좋다");
    expect(filmInWords(film)[0]).toBe("서이의 겨울");
    expect(filmInWords(film).at(-1)).toBe(film.scene);
  });
  it("never lets the two that disagree, or an earlier self, go by", () => {
    for (const { key, pages } of all) for (const { page } of pages) {
      const words = filmLines(reportOf(key)).map(line => line.words);
      if (page.kind === "pair") for (const one of [page.one, page.other]) expect(words).not.toContain(one);
      if (page.kind === "turn") expect(words).not.toContain(page.then);
    }
  });
  it("asks for one line where no want is sure, and guesses none", () => {
    for (const key of ["minjae", "doyun", "jia", "eunsu"]) {
      expect(scriptOf(key), key).toBeNull();
      expect(scriptOf(key, { lines: {}, scene: "봄에는 창문 열고 자기" })!.scene).toBe("봄에는 창문 열고 자기");
    }
    /* only links: no lines, so the film is the glass alone and says whose it is */
    expect(scriptOf("jia", { lines: {}, scene: "작은 부엌" })!.label).toBe("지아의 요즘");
  });
  it("leaves out what they left out, the want too", () => {
    expect(scriptOf("seoi", { lines: { "마감 십 분 전 수영장": false }, scene: null })!.things).not.toContain("마감 십 분 전 수영장");
    expect(scriptOf("seoi", { lines: { "밤 열한 시에 여는 꽃집": false }, scene: null })).toBeNull();
    expect(sceneChoices(reportOf("seoi"), NO_CHOICES)[0]).toBe("밤 열한 시에 여는 꽃집");
  });
  it("asks about somebody else only while they are in it", () => {
    const report = reportOf("seoi");
    report.pages[1]!.ask = "someone";
    const [line] = toAskAbout(report, NO_CHOICES);
    expect(line!.words).toBe("불 하나 켜 둔 빨래방");
    expect(toAskAbout(report, { lines: Object.fromEntries(toAskAbout(report, NO_CHOICES).map(one => [one.words, false])), scene: null })).toEqual([]);
  });
  it("tells a thing from a saying", () => {
    for (const thing of ["마감 십 분 전 수영장", "할머니 밥솥", "전깃줄", "연필 깎는 소리", "의자 두 개", "the florist", "chairs on tables", "벨 눌렀는데 아무도 안 내린 버스"]) expect(isSaid(thing), thing).toBe(false);
    for (const said of ["사람 막 나간 데가 좋다", "국밥은 혼자 먹어야됨", "물이 나만 기다린 것 같다", "ㅋㅋ 배고파ㅋㅋ", "the florist let me stay after closing and sweep", "질문 하나 하고 하루종일 기분 좋았음"]) expect(isSaid(said), said).toBe(true);
  });
  it("breaks lines between words, evenly, and never past the edge", () => {
    expect(broken("밤 열한 시에 여는 꽃집", text => text.length * 10, 90)).toEqual(["밤 열한 시에", "여는 꽃집"]);
    for (const line of broken("가나다라마바사아자차카타파하 끝", text => text.length * 10, 60)) expect(line.length).toBeLessThanOrEqual(6);
  });
});

describe("the evening a program ends", () => {
  const talk = (id: string, ends: string, more = {}) => ({ id, title: id, speaker: null, startsAt: ends, endsAt: ends, ...more }), at = Date.parse;
  const seat = (moments: ReturnType<typeof talk>[]) => [{ id: "c1", name: "", timezone: "Asia/Seoul", moments }];
  const two = [talk("a", "2026-12-20T10:00:00Z"), talk("b", "2026-12-28T12:00:00Z")];
  it("is only that evening", () => {
    expect(justEnded(seat(two), at("2026-12-28T11:00:00Z"))).toBeNull();
    expect(justEnded(seat(two), at("2026-12-28T13:00:00Z"))).toBe("c1");
    expect(justEnded(seat(two), at("2026-12-29T13:00:00Z"))).toBeNull();
    expect(justEnded(seat([two[1]!]), at("2026-12-28T13:00:00Z"))).toBeNull();
    expect(justEnded(seat([]), at("2026-12-28T13:00:00Z"))).toBeNull();
  });
});

describe("the file", () => {
  it("is an mp4 whose table points at the pictures, and holds no date", async () => {
    const setup = new Uint8Array([1, 100, 0, 40, 255, 225]), parts = [0, 1, 2].map(i => ({ bytes: new Uint8Array([9, 9, i]), at: Math.round((i * 1e6) / 30), key: i === 0 }));
    const bytes = new Uint8Array(await writeMp4({ width: 1080, height: 1920, fps: 30, setup, parts }).arrayBuffer()), text = new TextDecoder("latin1").decode(bytes), view = new DataView(bytes.buffer);
    expect(text.slice(4, 8)).toBe("ftyp");
    expect(text.indexOf("moov")).toBeLessThan(text.indexOf("mdat"));
    const first = view.getUint32(text.indexOf("stco") + 12);
    expect([...bytes.slice(first, first + 9)]).toEqual([9, 9, 0, 9, 9, 1, 9, 9, 2]);
    for (const name of ["mvhd", "tkhd", "mdhd"]) expect(view.getBigUint64(text.indexOf(name) + 8)).toBe(0n);
  });
  it("says when each is shown where an encoder made one early", async () => {
    const parts = [0, 2, 1].map((shown, made) => ({ bytes: new Uint8Array([made]), at: Math.round((shown * 1e6) / 30), key: made === 0 }));
    const text = new TextDecoder("latin1").decode(await writeMp4({ width: 1080, height: 1920, fps: 30, setup: new Uint8Array([1]), parts }).arrayBuffer());
    expect(text).toContain("ctts");
    expect(text).toContain("elst");
  });
});
