// @vitest-environment jsdom
/**
 * ═══ THE LAST SHOT OF THE FILM: READ BY A FRIEND, AND NEVER A FLASH ═══════
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `HTMLCanvasElement.getContext`, by
 * `helpers/canvas-stub`, because this browser has no canvas. On the sheet itself
 * `fillText`, `measureText`, `drawImage`, `save` and `restore` are written down, so
 * the test sees which words were drawn, how bright, where and in what order. It says
 * nothing of pixels: how bright a whole picture is was measured on the finished film
 * in a real browser. The five people and their lines are invented.
 */
import { beforeAll, describe, expect, it } from "vitest";

import { filmOn, STAGE } from "../src/film/draw";
import { AFTER, BEAT, cuesOf, phrasesOf, SAFE, seatOf } from "../src/film/last-shot";
import { SCENE_MAX } from "../src/film/pick";
import { installCanvasStub } from "./helpers/canvas-stub";

const SCENES = ["밤 열한 시에 여는 꽃집", "내일은 진짜 일찍 잔다", "Rent the small hall and play the unfinished one", "아무도 안 듣는 새벽 라디오에 내가 쓴 사연을 보내 보고 그날은 끝까지 안 자고 들어 보기", "제주"];
beforeAll(() => { installCanvasStub(); });

interface Said { text: string; alpha: number; y: number; size: number }
function film(scene: string, rows: string[] = []) {
  const sheet = document.createElement("canvas");
  sheet.width = STAGE.width; sheet.height = Math.round(STAGE.height);
  const pen = sheet.getContext("2d") as unknown as Record<string, unknown> & CanvasRenderingContext2D, kept: number[] = [];
  let said: Said[] = [], order: string[] = [];
  const size = () => Number(/([\d.]+)px/.exec(pen.font)?.[1] ?? 10);
  Object.assign(pen, {
    save: () => { kept.push(pen.globalAlpha); }, restore: () => { pen.globalAlpha = kept.pop() ?? 1; },
    measureText: (text: string) => ({ width: [...text].reduce((sum, one) => sum + (/[가-힣]/u.test(one) ? 0.88 : 0.5), 0) * size() }),
    fillText: (text: string, _x: number, y: number) => { said.push({ text, alpha: pen.globalAlpha, y, size: size() }); order.push("words"); },
    drawImage: () => { order.push("picture"); },
  });
  const made = filmOn(sheet, { opens: "서이의 겨울", label: "서이의 겨울, 끝나고 나오는 장면", rows: rows.map(words => ({ heading: null, words })), scene });
  return { made, at: (ms: number) => { said = []; order = []; made.draw(ms); return { said, order }; } };
}
const ofScene = (scene: string, said: Said[]) => said.filter(({ text }) => scene.includes(text));

describe("a line comes phrase by phrase", () => {
  it("in phrases of one breath, never cut inside one", () => {
    expect(SCENES.map(phrasesOf)).toEqual([
      ["밤 열한 시에", "여는 꽃집"], ["내일은 진짜", "일찍 잔다"], ["Rent the small", "hall and play", "the unfinished one"],
      ["아무도 안 듣는", "새벽 라디오에", "내가 쓴 사연을", "보내 보고 그날은", "끝까지 안 자고", "들어 보기"], ["제주"],
    ]);
    expect(phrasesOf("호수 옆 작은 집에서 살고 싶다")).toEqual(["호수 옆 작은", "집에서 살고 싶다"]);
  });
  it("loses no word, and two changes never start too close, however long the line", () => {
    for (const scene of [...SCENES, "가 ".repeat(SCENE_MAX / 2).trim(), "긴말 ".repeat(SCENE_MAX / 3).trim(), "a very long wish ".repeat(4).slice(0, SCENE_MAX).trim()]) {
      const { phrases, whole, over } = cuesOf(scene), starts = [...phrases.map(({ from }) => from), whole];
      if (phrases.length) expect(phrases.map(({ words }) => words).join(" ")).toBe(scene);
      starts.slice(1).forEach((at, i) => expect(at - starts[i]!).toBeGreaterThanOrEqual(BEAT.least - 0.001));
      expect(over).toBeLessThanOrEqual(BEAT.first + BEAT.all + AFTER.over + 0.001);
    }
    expect(1000 / BEAT.least, "more than three changes in a second").toBeLessThan(3);
  });
  it.each(SCENES)("changes at most three times in any second and is never dark between: %s", scene => {
    const { made, at } = film(scene), before = new Map<string, number>(), changes = new Set<number>();
    let dark = 1, begun = false;
    for (let ms = 0; ms <= made.lastsMs; ms += 1000 / 30) {
      const now = new Map<string, number>();
      ofScene(scene, at(ms).said).forEach(({ text, y, size, alpha }) => now.set(`${text} ${y} ${size}`, Math.max(alpha, now.get(`${text} ${y} ${size}`) ?? 0)));
      for (const [key, alpha] of now) if (alpha > 0.5 && (before.get(key) ?? 0) <= 0.5) changes.add(ms);
      const brightest = Math.max(0, ...now.values());
      if (brightest > 0.9) begun = true;
      if (begun) dark = Math.min(dark, brightest);
      before.clear(); now.forEach((alpha, key) => before.set(key, alpha));
    }
    const all = [...changes];
    all.forEach(from => expect(all.filter(one => one >= from && one < from + 1000).length).toBeLessThanOrEqual(3));
    expect(dark).toBeGreaterThan(0.4);
    if (scene === "제주") expect(all).toHaveLength(1);
  });
});

describe("the picture it ends on", () => {
  it.each(SCENES)("holds the whole line, large, and an address that can be read, inside what a story leaves free: %s", scene => {
    const { made, at } = film(scene, ["폐장 후"]), { said, order } = at(made.lastsMs), words = said.filter(({ alpha }) => alpha > 0.85);
    for (const word of scene.split(" ")) expect(words.some(({ text }) => text === word), word).toBe(true);
    const lines = ofScene(scene, words), address = words.find(({ text }) => text === "waka.im")!;
    /* the glass gave the longest of these 27 */
    expect(Math.min(...lines.map(({ size }) => size))).toBeGreaterThanOrEqual(32);
    expect(address.size).toBeGreaterThanOrEqual(28);
    for (const { y, size } of said) { expect(y - size / 2).toBeGreaterThan(SAFE.top * STAGE.height); expect(y + size / 2).toBeLessThan(SAFE.bottom * STAGE.height); }
    expect(order.lastIndexOf("picture"), "something is laid over the letters").toBeLessThan(order.indexOf("words"));
  });
  it("is the same picture whoever asks for it: the end, or any moment after it", () => {
    const { made, at } = film(SCENES[0]!), end = at(made.lastsMs).said;
    expect(at(made.lastsMs + 5000).said).toEqual(end);
  });
});

describe("where its hands go", () => {
  /* two letters with an empty place between 60 and 84 */
  const sky = (x: number) => (x >= 10 && x < 60) || (x >= 84 && x < 140) ? 100 : Infinity;
  const touches = ({ x, y }: { x: number; y: number }, r: number) => Array.from({ length: 2 * r + 1 }, (_, i) => i - r).some(dx => y + Math.sqrt(r * r - dx * dx) > sky(Math.round(x + dx)));
  it("is an empty place when one is in reach, low in it, touching no letter", () => {
    const seat = seatOf(sky, { from: 20, to: 130, likes: 100, r: 14 })!;
    expect(seat.x).toBeGreaterThan(64); expect(seat.x).toBeLessThan(80);
    expect(seat.y + 14, "not low in it").toBeGreaterThan(100);
    /* a whole hand deep between two words it was read as one of their letters (2026-12-30) */
    expect(seat.y, "in among the letters").toBeLessThan(100 - 14 / 2);
    expect(touches(seat, 14)).toBe(false);
  });
  it("is the corner past the end of a short line, never above its middle, and nowhere where there is no letter", () => {
    const seat = seatOf(sky, { from: 100, to: 160, likes: 130, r: 14 })!;
    expect(seat.x).toBeGreaterThan(134);
    expect(touches(seat, 14)).toBe(false);
    expect(seatOf(() => Infinity, { from: 0, to: 50, likes: 20, r: 14 })).toBeNull();
  });
});
