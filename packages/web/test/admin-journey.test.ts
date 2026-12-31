/**
 * What the console's overview says, from counts whose answer is known beforehand.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It is all sums, over counts built
 * by `helpers/admin-journey`.
 */
import { describe, expect, it } from "vitest";

import { answersIn, busiestPart, flowOf, goodOf, groupOf, habitsOf, metricAt, share, staysOf, timesOf, waysOf } from "../src/lib/admin-journey";
import { answered, group, journey, stop, week } from "./helpers/admin-journey";

const inProgram = group({
  weeks: { 0: week({ took: 6, quiet: 1, ways: { words: 5, photo: 2 } }), 1: week({ took: 5, ways: { photo: 4 } }) },
  joiners: { 2: { joined: 10, kept: [9, 6], stops: [stop(1, 0), stop(2, 1), stop(3, 1), stop(4, 4)] }, 3: { joined: 4, kept: [4, 2, 1], stops: [stop(), stop(), stop(4, 2), stop()] } },
});
const outside = group({ weeks: { 0: week({ took: 3, quiet: 2, ways: { words: 1 } }) }, joiners: { 2: { joined: 2, kept: [2, 0], stops: [stop(2, 0), stop(), stop(), stop()] } } });
const both = groupOf(journey(inProgram, outside), "all");

describe("two groups that share nobody", () => {
  it("are added place by place, and neither is changed by it", () => {
    expect(both.weeks[0]).toMatchObject({ took: 9, quiet: 3, ways: { words: 6, photo: 2 } });
    expect(both.joiners[2]).toMatchObject({ joined: 12, kept: [11, 6] });
    expect(both.joiners[2]!.stops!.map((one) => one.people)).toEqual([3, 2, 3, 4]);
    expect(both.joiners[0]!.stops).toBeNull();
    expect(inProgram.weeks[0]!.took).toBe(6);
  });
  it("one of them alone is that one", () => {
    expect(groupOf(journey(inProgram, outside), "other")).toBe(outside);
  });
});

describe("the headline numbers", () => {
  it("counts people of one week, and holds each to its own week", () => {
    expect(metricAt(both, "part", 0)).toEqual({ value: 9, part: 9, of: null });
    expect(metricAt(both, "quiet", 0).value).toBe(3);
    expect(metricAt(both, "joined", 2).value).toBe(12);
  });
  it("asks of the second week only people who have had one: joined two to five weeks back", () => {
    expect(metricAt(both, "back", 0)).toEqual({ value: 50, part: 8, of: 16 });
    /* a week earlier it was asked of those who joined three to six weeks back */
    expect(metricAt(both, "back", 1)).toEqual({ value: 50, part: 2, of: 4 });
  });
  it("asks of the first week people who have finished it: joined one to four weeks back", () => {
    expect(metricAt(both, "first", 0)).toEqual({ value: 25, part: 4, of: 16 });
  });
  it("has no share of nobody", () => {
    expect(share(0, 0)).toBeNull();
    expect(metricAt(group(), "back", 0)).toEqual({ value: null, part: 0, of: 0 });
    expect(metricAt(group(), "good", 0).value).toBeNull();
  });
  it("counts a Hmm and a partly as neither good nor a no, and out of all", () => {
    const one = group({ weeks: { 0: week({ answers: answered({ save: { me: 2, moved: 1, think: 3 }, guess: { no: 2 }, home: { try: 1, partly: 1 } }) }) } });
    expect(metricAt(one, "good", 0)).toEqual({ value: 40, part: 4, of: 10 });
    expect(goodOf(answersIn(one, [0], ["save"]))).toBe(3);
    expect(answersIn(one, [0, 1], ["guess"]).no).toBe(2);
  });
});

describe("the way from joining to the second week", () => {
  it("follows everybody once, and every step is the one before less who left there", () => {
    const flow = flowOf(both, 8);
    expect(flow.steps).toEqual([16, 13, 11, 4]);
    expect(flow.stops.map((one) => one.people)).toEqual([3, 2, 7, 4]);
    expect(flow.joined).toBe(16);
    expect(flow.cameBack).toBe(8);
  });
  it("leaves out whoever has not had two whole weeks, and whoever joined before the weeks chosen", () => {
    const one = group({ joiners: { 1: { joined: 5, stops: [stop(5, 0), stop(), stop(), stop()] }, 5: { joined: 1, kept: [1, 1, 0, 0, 0], stops: [stop(), stop(), stop(), stop(1, 1)] }, 6: { joined: 9, stops: [stop(9, 0), stop(), stop(), stop()] } } });
    expect(flowOf(one, 4)).toMatchObject({ joined: 1, cameBack: 1 });
  });
  it("counts a week of somebody's only among people who have finished it", () => {
    const one = group({ joiners: { 1: { joined: 4, kept: [2] }, 2: { joined: 6, kept: [6, 3] } } });
    expect(staysOf(one, 4)).toEqual([{ here: 8, of: 10, share: 80 }, { here: 3, of: 6, share: 50 }]);
    expect(staysOf(group(), 4)).toEqual([]);
  });
});

describe("what people who come back did first", () => {
  const one = group({
    joiners: {
      2: {
        joined: 30,
        stops: [stop(5, 1, { did: { chatted: 5 }, back: { chatted: 1 } }), stop(5, 0), stop(10, 3, { did: { photo: 6, voice: 2 }, back: { photo: 3, voice: 2 } }), stop(10, 9, { did: { answered: 10, photo: 4 }, back: { answered: 9, photo: 3 } })],
      },
    },
  });
  it("compares people who saved: did it against did not", () => {
    const answeredOne = habitsOf(one, 4).find((row) => row.habit === "answered")!;
    expect(answeredOne).toMatchObject({ did: 10, not: 15, didBack: 90, notBack: 20, gap: 70, few: false });
    /* the five who only chatted never saved, so they are on neither side */
    expect(habitsOf(one, 4).find((row) => row.habit === "chatted")).toMatchObject({ did: 0, didBack: null, gap: null, few: true });
  });
  it("puts the widest first, and one with too few people after every other, however wide", () => {
    const order = habitsOf(one, 4).map((row) => row.habit);
    expect(order.slice(0, 2)).toEqual(["answered", "photo"]);
    expect(habitsOf(one, 4).find((row) => row.habit === "voice")).toMatchObject({ didBack: 100, few: true });
    expect(order.indexOf("voice")).toBeGreaterThan(1);
  });
});

it("orders the ways by this week, and finds the busiest three hours over the weeks chosen", () => {
  expect(waysOf(both).slice(0, 2)).toEqual([{ way: "words", now: 6, before: 0 }, { way: "photo", now: 2, before: 4 }]);
  const at = (day: number, part: number, acts: number) => { const times = Array<number>(56).fill(0); times[day * 8 + part] = acts; return week({ times }); };
  const one = group({ weeks: { 0: at(0, 7, 3), 1: at(6, 7, 2), 5: at(2, 1, 9) } });
  expect(busiestPart(timesOf(one, 4))).toBe(7);
  expect(busiestPart(timesOf(one, 8))).toBe(1);
  expect(busiestPart(timesOf(group(), 4))).toBeNull();
});
