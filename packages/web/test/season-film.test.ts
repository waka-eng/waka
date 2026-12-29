/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The film's words, its line breaks
 * and its mp4 are plain functions. The people are invented.
 */
import { describe, expect, it } from "vitest";

import { broken } from "../src/film/draw";
import { writeMp4 } from "../src/film/mp4";
import { filmInWords, filmPhotos, filmScript, NO_CHOICES, sceneChoices, toAskAbout } from "../src/film/script";
import { justEnded } from "../src/lib/season-film";
import type { FilmCredit, ReportShown } from "../src/lib/report-parts";

const credit = (words: string, kind: FilmCredit["kind"], photo: string | null = null): FilmCredit => ({ words, kind, photo });
const seoi = (film: Partial<ReportShown["film"]> = {}): ReportShown => ({ state: "ready", pages: [], missing: null, more: false, quiet: false,
  titles: [{ words: "지우가 준 귤", ask: "someone" }, { words: "폐장 후", ask: null }],
  film: { season: "winter", scene: "밤 열한 시에 여는 꽃집", credits: [credit("폐장 후", null), credit("빈 강의실", "place"), credit("마감 십 분 전 수영장", "place", "pool"), credit("사람 막 나간 데가 좋다", "said")], ...film } });
const scriptOf = (report: ReportShown, choices = NO_CHOICES) => filmScript(report, choices, "서이", "ko-KR");

describe("what is in the film", () => {
  it("is their lines in the server's order, a heading where the kind changes, and the want last", () => {
    expect(filmInWords(scriptOf(seoi())!)).toEqual(["서이의 겨울", "폐장 후", "나온 곳", "빈 강의실", "마감 십 분 전 수영장", "나온 말", "사람 막 나간 데가 좋다", "서이의 겨울, 끝나고 나오는 장면", "밤 열한 시에 여는 꽃집"]);
  });
  it("puts no heading over a line the server was not sure of", () => {
    expect(scriptOf(seoi())!.rows[0]).toEqual({ heading: null, words: "폐장 후" });
  });
  it("asks for one line where there is no want, and falls back on none of theirs", () => {
    expect(scriptOf(seoi({ scene: null }))).toBeNull();
    expect(scriptOf(seoi({ scene: null }), { lines: {}, scene: "봄에는 창문 열고 자기" })!.scene).toBe("봄에는 창문 열고 자기");
  });
  it("is the glass alone for somebody with only links, and says whose season", () => {
    const film = scriptOf(seoi({ scene: null, credits: [] }), { lines: {}, scene: "작은 부엌" })!;
    expect([film.rows, film.label]).toEqual([[], "서이의 겨울"]);
    expect(filmScript(seoi({ season: "lately" }), NO_CHOICES, " ", "en-US")!.opens).toBe("Lately");
  });
  it("leaves out what they left out, its photo with it, and keeps the heading over what is left", () => {
    const choices = { lines: { "마감 십 분 전 수영장": false, "빈 강의실": true }, scene: null };
    expect(scriptOf(seoi(), choices)!.rows[1]).toEqual({ heading: "나온 곳", words: "빈 강의실" });
    expect(filmPhotos(seoi(), NO_CHOICES)).toEqual(["pool"]);
    expect(filmPhotos(seoi(), choices)).toEqual([]);
    expect(scriptOf(seoi(), { lines: { "빈 강의실": false }, scene: null })!.rows[1]).toEqual({ heading: "나온 곳", words: "마감 십 분 전 수영장" });
  });
  it("does not let the last scene go by first", () => {
    expect(scriptOf(seoi(), { lines: {}, scene: "사람 막 나간 데가 좋다" })!.rows.map(row => row.words)).not.toContain("사람 막 나간 데가 좋다");
    expect(sceneChoices(seoi(), NO_CHOICES)[0]).toBe("밤 열한 시에 여는 꽃집");
  });
  it("asks about somebody else only when they are on the last scene", () => {
    expect(toAskAbout(seoi(), NO_CHOICES)).toBeNull();
    expect(toAskAbout(seoi(), { lines: {}, scene: "지우가 준 귤" })).toEqual({ words: "지우가 준 귤", ask: "someone" });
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
