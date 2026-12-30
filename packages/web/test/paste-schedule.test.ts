/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. `readSchedule` is a pure function of the pasted words, a clock and the time. */
import { describe, expect, it } from "vitest";

import { readSchedule } from "../src/lib/paste-schedule";
import { wallTimeIn } from "../src/lib/words";

const ZONE = "Asia/Seoul", NOW = Date.parse("2026-12-30T03:00:00Z");
/** `day from-to title/speaker!marks`, on the program's clock. */
const read = (text: string, now = NOW) => {
  const { talks, unread } = readSchedule(text, ZONE, now);
  return { unread, talks: talks.map((one) => `${wallTimeIn(Date.parse(one.startsAt), ZONE).replace("T", " ")}-${wallTimeIn(Date.parse(one.endsAt), ZONE).slice(11)} ${one.title}/${one.speaker ?? ""}${one.look.map((mark) => `!${mark}`).join("")}`) };
};

describe("readSchedule", () => {
  it("reads rows of a sheet, and steps over the heading row", () => {
    expect(read("날짜\t시작\t종료\t제목\t연사\n2027-01-24\t10:00\t11:00\t작은 팀이 이기는 법\t김민수\n2027-01-24\t14:00\t15:30\t첫 고객 열 명\t이서연")).toEqual({
      unread: [], talks: ["2027-01-24 10:00-11:00 작은 팀이 이기는 법/김민수", "2027-01-24 14:00-15:30 첫 고객 열 명/이서연"],
    });
  });

  it("goes by the heading row for who is who, and leaves the room out", () => {
    expect(read("Date\tTime\tRoom\tSpeaker\tTitle\n1/24\t2:00 PM - 3:00 PM\tHall B\tJane Kim\tSmall teams").talks).toEqual(["2027-01-24 14:00-15:00 Small teams/Jane Kim"]);
  });

  it("reads a message: a day over its talks, written by hand", () => {
    expect(read("1월 24일 (일) 첫째 날\n10:00-11:00 작은 팀이 이기는 법 / 김민수\n오후 2시~3시 반 첫 고객 열 명 - 이서연\n\n1월 25일 월요일\n- 9시 30분 ~ 10시 30분: 거절을 견디는 법 (박지훈)")).toEqual({
      unread: [], talks: ["2027-01-24 10:00-11:00 작은 팀이 이기는 법/김민수", "2027-01-24 14:00-15:30 첫 고객 열 명/이서연", "2027-01-25 09:30-10:30 거절을 견디는 법/박지훈"],
    });
  });

  it("reads English days and times", () => {
    expect(read("Sunday, January 24\n10am - 11am Opening keynote — Alex Park\n2-3pm Fireside\n11-1pm Lunch talk\nJan 25, 2027\n9:30 Breakfast").talks).toEqual([
      "2027-01-24 10:00-11:00 Opening keynote/Alex Park", "2027-01-24 11:00-13:00 Lunch talk/", "2027-01-24 14:00-15:00 Fireside/", "2027-01-25 09:30-10:30 Breakfast/!end",
    ]);
  });

  it("supposes an end nobody wrote, and says so: the next talk, or an hour", () => {
    expect(read("1월 24일\n10:00 하나\n10:40 둘\n17:00 셋").talks).toEqual(["2027-01-24 10:00-10:40 하나/!end", "2027-01-24 10:40-11:40 둘/!end", "2027-01-24 17:00-18:00 셋/!end"]);
  });

  it("reads a bare 4:00 as the afternoon and says so, and leaves a written small hour as it is, marked", () => {
    expect(read("1/24 4:00-5:00 하나\n2:30 둘\n11:00-1:00 셋").talks).toEqual(["2027-01-24 11:00-13:00 셋/", "2027-01-24 14:30-16:00 둘/!end!afternoon", "2027-01-24 16:00-17:00 하나/!afternoon"]);
    expect(read("1/24 02:00-03:00 하나\n오전 3시~4시 둘\n12:30-1:30 셋").talks).toEqual(["2027-01-24 02:00-03:00 하나/!early", "2027-01-24 03:00-04:00 둘/!early", "2027-01-24 12:30-13:30 셋/"]);
    expect(read("1/24\t2:00\t3:00\t하나").talks).toEqual(["2027-01-24 14:00-15:00 하나/!afternoon"]);
  });

  it("takes the year that puts the day nearest, and goes past midnight", () => {
    expect(read("12월 28일 23:00-00:30 밤 산책").talks).toEqual(["2026-12-28 23:00-00:30 밤 산책/"]);
    expect(read("1월 3일 10:00-11:00 하나", Date.parse("2027-01-02T00:00:00Z")).talks).toEqual(["2027-01-03 10:00-11:00 하나/"]);
  });

  it("gives back every line it could not read", () => {
    expect(read("10:00-11:00 날이 없는 강연\n1월 24일\n점심은 알아서\n12:00-13:00\n15:00-14:00 거꾸로\n2월 30일 10:00-11:00 없는 날\n10:00-11:00 하나")).toEqual({
      unread: ["10:00-11:00 날이 없는 강연", "점심은 알아서", "12:00-13:00", "2월 30일 10:00-11:00 없는 날", "15:00-14:00 거꾸로"],
      talks: ["2027-01-24 10:00-11:00 하나/"],
    });
  });

  it("does not take a number in a title for a time", () => {
    expect(read("1월 24일\n10:00-11:00 3가지 질문\n11:00-12:00 2027년의 일").talks).toEqual(["2027-01-24 10:00-11:00 3가지 질문/", "2027-01-24 11:00-12:00 2027년의 일/"]);
    expect(read("1월 24일\n10 customers first").unread).toEqual(["10 customers first"]);
  });
});
