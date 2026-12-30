/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The film's words, its line breaks
 * and its mp4 are plain functions. The people are invented.
 */
import { describe, expect, it } from "vitest";

import { broken } from "../src/film/draw";
import { writeMp4 } from "../src/film/mp4";
import { filmScript, GO_BY_MOST, naming, NOTHING_PICKED, photosOf, pressed, standing, without, type FilmPicks } from "../src/film/pick";
import { filmInWords } from "../src/film/script";
import { justEnded } from "../src/lib/season-film";
import type { FilmLine } from "../src/lib/report-parts";

const line = (from: string, words: string, kind: FilmLine["kind"] = null, photo: string | null = null): FilmLine => ({ from, words, kind, photo, ask: null, want: false });
const lines = [line("e", "사람 막 나간 데가 좋다", "said"), line("a", "폐장 후"), line("c", "마감 십 분 전 수영장", "place", "pool"), line("b", "빈 강의실", "place"), line("d", "엄마가 전화를 안 받는다", "said"), line("f", "밤 열한 시에 여는 꽃집")];
const found = { season: "winter" as const, lines }, lineOf = (from: string) => lines.find(one => one.from === from)!;
const picked = (goBy: string, last: string | null = "f"): FilmPicks => ({ goBy: [...goBy].map(lineOf), last: last ? lineOf(last) : null });
const words = (picks: FilmPicks) => filmInWords(filmScript(found, picks, "서이", "ko-KR")!);

describe("what is in the film", () => {
  it("is what they pressed and nothing else: a heading where the kind changes, short to long, the last scene at the end", () => {
    expect(words(picked("ecba"))).toEqual(["서이의 겨울", "폐장 후", "나온 곳", "빈 강의실", "마감 십 분 전 수영장", "나온 말", "사람 막 나간 데가 좋다", "서이의 겨울, 끝나고 나오는 장면", "밤 열한 시에 여는 꽃집"]);
  });
  it("is nothing while no last scene was picked, and the last shot alone where nothing goes by", () => {
    expect(filmScript(found, NOTHING_PICKED, "서이", "ko-KR")).toBeNull();
    expect(filmScript(found, picked("ab", null), "서이", "ko-KR")).toBeNull();
    expect(words(picked(""))).toEqual(["서이의 겨울", "밤 열한 시에 여는 꽃집"]);
    expect(filmScript({ season: "lately", lines: [] }, { goBy: [], last: { from: null, words: "a small kitchen" } }, " ", "en-US")!.opens).toBe("Lately");
  });
  it("does not let the last scene go by first, and shows a photo only behind a line that goes by", () => {
    expect(words(picked("bf"))).toEqual(["서이의 겨울", "나온 곳", "빈 강의실", "서이의 겨울, 끝나고 나오는 장면", "밤 열한 시에 여는 꽃집"]);
    expect([photosOf(picked("bc"), lines), photosOf(picked("b", "c"), lines)]).toEqual([["pool"], []]);
  });
  it("takes a line out when it is pressed again, and no more than can be read", () => {
    const one = pressed(NOTHING_PICKED, lineOf("a"));
    expect(one.goBy).toEqual([{ from: "a", words: "폐장 후" }]);
    expect(pressed(one, lineOf("a")).goBy).toEqual([]);
    const full: FilmPicks = { goBy: Array.from({ length: GO_BY_MOST }, (_, i) => ({ from: `${i}`, words: "줄" })), last: null };
    expect(pressed(full, lineOf("a"))).toBe(full);
  });
  it("drops what was picked when its inspiration is gone or says something else, the last scene too; what they wrote stays", () => {
    const left = lines.filter(one => !["a", "f"].includes(one.from)).map(one => one.from === "b" ? { ...one, words: "빈 강의실 냄새" } : one);
    expect(standing(picked("abc"), left)).toEqual({ goBy: [lineOf("c")], last: null });
    expect(standing({ goBy: [], last: { from: null, words: "작은 부엌" } }, []).last).toEqual({ from: null, words: "작은 부엌" });
  });
  it("finds who is named in the words themselves, picked or written", () => {
    const picks: FilmPicks = { goBy: [{ from: "x", words: "지우 언니가 준 귤" }, lineOf("b")], last: { from: null, words: "민수씨랑 여행" } };
    expect(naming(picks)).toEqual(["지우 언니가 준 귤", "민수씨랑 여행"]);
    expect(without(picks, naming(picks))).toEqual({ goBy: [lineOf("b")], last: null });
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
