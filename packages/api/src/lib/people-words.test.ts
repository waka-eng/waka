/** WHAT WAKA SAYS BETWEEN PEOPLE, AND WHEN IT IS NIGHT. WHAT THIS MOCKS, AND WHY (gate G6): nothing; fixed words and arithmetic. */
import { expect, it } from "vitest";

import { PEOPLE_GROUP_MAX, peopleTellingKinds } from "../db/schema-people.js";
import { isMet, nextDay } from "./people-answers.js";
import { clockAhead, dayThere, drawColour, isNight, nightOf } from "./people-base.js";
import { askText, colourView, PEOPLE_COLOURS, PEOPLE_GROUP_OPENED, PEOPLE_PLACES, PEOPLE_QUESTIONS, PEOPLE_SLOTS, PEOPLE_TELLINGS, plainWords } from "./people-words.js";

const SAID = [PEOPLE_COLOURS, PEOPLE_QUESTIONS, PEOPLE_SLOTS, PEOPLE_PLACES, PEOPLE_TELLINGS, { PEOPLE_GROUP_OPENED }].flatMap((set) => Object.values(set as Record<string, { ko: string; en: string }>));
it("every line is there in both languages, in plain words", () => {
  for (const { ko, en } of SAID) { expect(ko).toMatch(/[가-힣]/); expect(en).toMatch(/^[A-Z]/); expect(ko).not.toMatch(/니다|당신|영감|노트|코호트|초안/); expect(en).not.toMatch(/\bnotes?\b|could not|failed to|[가-힣]/i); }
  for (const key of ["names", "times", "other_day", "again", "after", "meet_bus", "meet_tour", "meet_team", "meet_evening", "meet_everyone"]) for (const locale of ["ko", "en"] as const) expect(askText(key, locale), key).not.toBe("");
  for (const slot of Object.values(PEOPLE_SLOTS)) expect(PEOPLE_PLACES[slot.place]).toBeDefined();
});
it("a locked screen is told one of these sentences and nothing can be put into one", () => {
  expect(Object.keys(PEOPLE_TELLINGS).sort()).toEqual([...peopleTellingKinds].sort());
  for (const { ko, en } of Object.values(PEOPLE_TELLINGS)) expect(`${ko}${en}`).not.toMatch(/[{}$%<>"“”]/);
});
it("colours: more than twice a group, all apart, and never one that was taken", () => {
  expect(Object.keys(PEOPLE_COLOURS).length).toBe(PEOPLE_GROUP_MAX * 2);
  expect(new Set(Object.values(PEOPLE_COLOURS).map((one) => one.hue)).size).toBe(24); expect(new Set(Object.values(PEOPLE_COLOURS).map((one) => one.ko)).size).toBe(24);
  const taken = new Set<string>(); for (let i = 0; i < 72; i += 1) { const one = drawColour(taken)!; expect(taken.has(one)).toBe(false); expect(one.includes("-"), "a shade only once the plain ones are given").toBe(i >= 24); taken.add(one); }
  expect(new Set([...taken].map((key) => colourView(key, "ko").name)).size).toBe(72); expect(colourView("coral-deep", "en")).toEqual({ key: "coral-deep", name: "Deep coral", hue: 0, shade: "deep" });
  expect(drawColour(taken)).toBeNull(); const of = { chatId: "a", profileId: "b" }; expect(drawColour(new Set(), of)).toBe(drawColour(new Set(), of));
});
it("night is 22:00 to 09:00 where they are, by one number", () => {
  const seoul = 13 * 60, at = (time: string) => new Date(`2027-03-03T${time}:00Z`);
  expect([["12:59", false], ["13:00", true], ["20:00", true], ["23:59", true], ["00:00", false]].map(([time]) => isNight(seoul, at(time as string)))).toEqual([false, true, true, true, false]);
  expect([clockAhead(seoul), clockAhead(6 * 60), clockAhead(22 * 60), clockAhead(9 * 60)]).toEqual([540, -480, 0, 780]);
  expect(dayThere(seoul, at("16:00"))).toBe("2027-03-04");
  expect([nightOf(null, "ko-KR"), nightOf(null, "en-US"), nightOf(5, "en-US")]).toEqual([seoul, null, 5]);
  expect([nextDay("saturday_day", seoul, at("03:00")), nextDay("weekday_evening", seoul, new Date("2027-03-05T03:00:00Z")), nextDay("online", seoul, at("03:00"))]).toEqual(["2027-03-06", "2027-03-08", null]);
});
it("an ask is met only by enough of the same", () => {
  const met = (kind: any, ...values: any[]) => isMet(kind, values);
  expect([met("first", { text: "a" }), met("first", { text: "a" }, { hello: true })]).toEqual([false, true]);
  for (const kind of ["names", "meet", "again"]) expect([met(kind, { yes: true }), met(kind, { yes: true }, { yes: false }), met(kind, { yes: true }, { yes: true })], kind).toEqual([false, false, true]);
  expect([met("times", { slots: ["online"] }), met("times", { slots: ["online"] }, { later: true }), met("times", { slots: ["online"] }, { slots: ["sunday_day"] }), met("times", { slots: ["online", "sunday_day"] }, { slots: ["sunday_day"] })]).toEqual([false, false, false, true]);
  expect(met("after", { text: "a" }, { text: "b" })).toBe(false);
});
it("words are kept as plain text", () => {
  expect(plainWords(" a\u202eb\u0000\tc \n\n\n\nd ", 20, true)).toBe("abc \n\nd"); expect(plainWords("a\nb", 20)).toBe("a b"); expect(plainWords("\u200b \n", 20)).toBeNull(); expect(plainWords("a\ud800b\udc00🌙", 5)).toBe("ab🌙"); expect(plainWords("👩‍🎨👍", 5)).toBe("👩‍🎨👍"); expect(plainWords("x".repeat(6), 5)).toBeNull();
});
