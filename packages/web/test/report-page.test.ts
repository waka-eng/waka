/**
 * THE PAGES OF THE REPORT, AS DRAWN.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): jsdom has no canvas, so a context that
 * writes down what it is asked to draw, with letters of a known width; and
 * of `lib/principle-artifact` only `laySignedGrain`, which reads a canvas
 * back pixel by pixel. The rest of that module is the real one. How
 * they look is seen on `test/report-pages/`, in a browser with the real face.
 */
import { describe, expect, it, vi } from "vitest";
import { CLEAR_BOTTOM, CLEAR_TOP, fitWords, PAGE_H, PAGE_W, paintReportPage, REPORT_MARK, wordsOnPage } from "../src/lib/report-page";
import { PAPERS, paperFor } from "../src/lib/report-paper";
import { MAY_BE_POSTED, type ReportPage } from "../src/lib/report-parts";
import settled from "../../api/test/fixtures/report-people.settled.json";

vi.mock("../src/lib/principle-artifact", async original => ({ ...(await original<object>()), laySignedGrain: () => {} }));

const wide = (text: string) => [...text].reduce((sum, letter) => sum + (letter === " " ? 0.27 : /\p{Script=Hangul}/u.test(letter) ? 1 : /[A-Z]/u.test(letter) ? 0.7 : 0.55), 0);
const measure = (text: string, size: number) => wide(text) * size;

interface Drawn { text: string; x: number; y: number; size: number }
function draw(page: ReportPage, locale: "ko-KR" | "en-US" = "ko-KR", photo: { width: number; height: number } | null = null) {
  const drawn: Drawn[] = [], boxes: number[][] = [];
  let size = 0;
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (held, key) => key === "measureText" ? (text: string) => ({ width: measure(text, size) })
      : key === "fillText" ? (text: string, x: number, y: number) => drawn.push({ text, x, y, size })
      : key === "drawImage" ? (_: unknown, ...at: number[]) => boxes.push(at.slice(4))
      : key === "strokeRect" ? (...at: number[]) => boxes.push(at)
      : held[key as string] ?? (() => {}),
    set: (held, key, value) => { held[key as string] = value; if (key === "font") size = Number(/(\d+(?:\.\d+)?)px/u.exec(String(value))![1]); return true; },
  }) as unknown as CanvasRenderingContext2D;
  paintReportPage(ctx, page, { paper: paperFor(null, "x"), locale, photo: photo as never });
  return { drawn, boxes, said: drawn.map(one => one.text).join("") };
}
const poster = (title: string, things: string[] = []): ReportPage => ({ kind: "poster", title, name: "서이", season: "winter", things });
const SHAPES = [null, { width: 1200, height: 1600 }, { width: 1600, height: 900 }, { width: 900, height: 2000 }];

const TITLES = ["밤", "폐장", "문턱에", "폐장 후", "악기 없음", "하차벨 소리", "마감 손님들", "마감 십 분 전 물", "After closing", "Chairs on tables", "Unaccompanied", "Go"];
const LONG = { ko: "할머니 밥솥은 세 번째 김이 제일 길고 그때 부엌 창문이 다 하얘져서 밖이 안 보인다", en: "the best conversations happen while someone is putting the chairs up on tables" };
const PAGES: ReportPage[] = [
  ...TITLES.map(title => poster(title, ["마감 십 분 전 수영장", LONG.ko.slice(0, 22), "안 내린 버스"])),
  { kind: "work", name: "불 하나 켜 둔 빨래방", line: LONG.ko }, { kind: "work", name: LONG.en, line: LONG.en }, { kind: "work", name: "밤" },
  { kind: "turn", then: LONG.ko, now: "막 나간 데가 좋다" }, { kind: "turn", then: "I should talk to people", now: LONG.en },
  { kind: "want", thing: "밤 열한 시에 여는 꽃집" }, { kind: "want", thing: LONG.en },
  { kind: "pair", one: "혼자 있고 싶어서 나왔다", other: "불 켜진 데가 있으면 꼭 들어가 본다" }, { kind: "pair", one: LONG.en, other: "Go" },
];

describe("words on a page", () => {
  it("are as large as the paper lets them be, and break only between words", () => {
    for (const text of [...TITLES, LONG.ko, LONG.en]) {
      const { size, lines } = fitWords(text, { w: 912, h: 700, most: 420, least: 30, lines: 5, leading: 1.02 }, measure);
      expect(lines.join(" "), text).toBe(text);
      for (const line of lines) expect(measure(line, size), line).toBeLessThanOrEqual(912.5);
      expect(lines.length * size * 1.02).toBeLessThanOrEqual(700.5);
    }
    expect(fitWords("악기 없음", { w: 912, h: 700, most: 420, least: 30, lines: 4, leading: 1.02 }, measure).lines).toEqual(["악기", "없음"]);
    expect(fitWords("whatapileofletterswithnospacesatall".repeat(2), { w: 300, h: 900, most: 100, least: 30, lines: 3, leading: 1.2 }, measure).lines.join("")).toBe("whatapileofletterswithnospacesatall".repeat(2));
    expect(() => fitWords(LONG.ko.repeat(9), { w: 300, h: 100, most: 60, least: 30, lines: 3, leading: 1.2 }, measure)).toThrow();
  });

  it("stay clear of what a story covers, and on the paper, for every page and shape of photo", () => {
    for (const page of PAGES) for (const photo of SHAPES) {
      const { drawn, boxes } = draw(page, "ko-KR", photo), about = JSON.stringify(page) + JSON.stringify(photo);
      for (const { text, x, y, size } of drawn) {
        expect(y - size * 0.9, about + text).toBeGreaterThanOrEqual(CLEAR_TOP - 2);
        expect(y + size * 0.14, about + text).toBeLessThanOrEqual(PAGE_H - CLEAR_BOTTOM + 2);
        expect(x, about + text).toBeGreaterThanOrEqual(40);
        expect(x + measure(text, size), about + text).toBeLessThanOrEqual(PAGE_W - 40);
      }
      for (const [x, y, w, h] of boxes) { expect(x! >= 0 && x! + w! <= PAGE_W, about).toBe(true); expect(y! >= CLEAR_TOP && y! + h! <= PAGE_H - CLEAR_BOTTOM, about).toBe(true); expect(h!, about).toBeGreaterThan(380); }
    }
  });

  it("never lie on one another, or on the photo", () => {
    for (const page of PAGES) for (const photo of SHAPES) {
      const { drawn, boxes } = draw(page, "ko-KR", photo);
      const set = drawn.map(({ text, x, y, size }) => ({ text, l: x, r: x + measure(text, size) - 1, t: y - size * 0.8, b: y + size * 0.05, row: y }));
      const all = [...set, ...(page.kind === "want" ? [] : boxes.map(([x, y, w, h]) => ({ text: "photo", l: x!, r: x! + w!, t: y!, b: y! + h!, row: -1 })))];
      for (const one of all) for (const other of all) if (one.row < other.row) {
        expect(one.l < other.r && other.l < one.r && one.t < other.b && other.t < one.b, `${JSON.stringify(page)} ${one.text} / ${other.text}`).toBe(false);
      }
    }
  });

  it("are all there, with the mark, and no numeral WAKA put there", () => {
    const flat = (text: string) => text.replace(/\s/gu, "");
    for (const locale of ["ko-KR", "en-US"] as const) for (const page of PAGES) {
      const { said } = draw(page, locale);
      for (const line of wordsOnPage(page, locale).split("\n")) expect(flat(said)).toContain(flat(line));
      expect(said).not.toMatch(/\p{N}/u);
      expect(said.includes(REPORT_MARK), "a private page carries no mark").toBe(MAY_BE_POSTED[page.kind]);
    }
  });

  it("fit for every ordinary person on the test page", () => {
    for (const person of settled) for (const { page } of person.pages) expect(() => draw(page as ReportPage, person.locale as "ko-KR", SHAPES[1])).not.toThrow();
  });

  it("have a paper to stand on", () => { expect(Object.values(PAPERS).length).toBeGreaterThan(10); });
});
