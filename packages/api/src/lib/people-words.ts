/**
 * EVERY WORD WAKA SAYS BETWEEN PEOPLE, IN BOTH LANGUAGES, WRITTEN HERE
 * (docs/goals/people-you-share-it-with.md). Fixed and read by a person before
 * anybody sees them; nothing here is made from what anyone saved or said.
 *
 * Rows hold KEYS (`colour`, `question`, `slot`, `place`), so two people in one
 * talk each read it in their own language.
 */
import type { PeopleTellingKind } from "../db/schema-people.js";
import { introductionTheme } from "./introduction-themes.js";
import { HURT_HELP } from "./hurt-help.js";
import { weary } from "./weary-words.js";

export type PeopleLocale = "en" | "ko";
export const peopleLocale = (preferred: string | null | undefined): PeopleLocale => (preferred?.toLowerCase().startsWith("ko") ? "ko" : "en");
type Said = Readonly<Record<PeopleLocale, string>>;
const say = (words: Said | undefined, locale: PeopleLocale) => words?.[locale] ?? null;

/** Twenty four, fifteen degrees apart: twice as many as fit in a group, so a colour is not handed on when somebody leaves. */
export const PEOPLE_COLOURS: Readonly<Record<string, Said & { hue: number }>> = Object.freeze({
  coral: { ko: "산호빛", en: "Coral", hue: 0 }, brick: { ko: "벽돌빛", en: "Brick", hue: 15 }, apricot: { ko: "살구빛", en: "Apricot", hue: 30 }, honey: { ko: "꿀빛", en: "Honey", hue: 45 },
  lemon: { ko: "레몬빛", en: "Lemon", hue: 60 }, lime: { ko: "라임빛", en: "Lime", hue: 75 }, sprout: { ko: "새싹빛", en: "Sprout", hue: 90 }, grass: { ko: "풀빛", en: "Grass", hue: 105 },
  leaf: { ko: "나뭇잎빛", en: "Leaf", hue: 120 }, clover: { ko: "클로버빛", en: "Clover", hue: 135 }, mint: { ko: "민트빛", en: "Mint", hue: 150 }, jade: { ko: "옥빛", en: "Jade", hue: 165 },
  lagoon: { ko: "물빛", en: "Lagoon", hue: 180 }, sea: { ko: "바다빛", en: "Sea", hue: 195 }, sky: { ko: "하늘빛", en: "Sky", hue: 210 }, cornflower: { ko: "수레국화빛", en: "Cornflower", hue: 225 },
  night: { ko: "밤하늘빛", en: "Night", hue: 240 }, iris: { ko: "붓꽃빛", en: "Iris", hue: 255 }, lilac: { ko: "라일락빛", en: "Lilac", hue: 270 }, grape: { ko: "포도빛", en: "Grape", hue: 285 },
  orchid: { ko: "난초빛", en: "Orchid", hue: 300 }, rose: { ko: "장미빛", en: "Rose", hue: 315 }, peach: { ko: "복숭아빛", en: "Peach", hue: 330 }, berry: { ko: "산딸기빛", en: "Berry", hue: 345 },
});
/** The same colours again, when a group has given all of them. */
export const PEOPLE_SHADES = ["", "-pale", "-deep"] as const;
export interface ColourView { key: string; name: string; hue: number; shade: "pale" | "deep" | null }
export function colourView(key: string, locale: PeopleLocale): ColourView {
  const [base, shade] = key.split("-") as [string, "pale" | "deep" | undefined], colour = PEOPLE_COLOURS[base], name = colour?.[locale] ?? "";
  const said = !shade ? name : locale === "ko" ? `${shade === "pale" ? "옅은" : "짙은"} ${name}` : `${shade === "pale" ? "Pale" : "Deep"} ${name.toLowerCase()}`;
  return { key, name: said, hue: colour?.hue ?? 0, shade: shade ?? null };
}

/** The question a talk opens on: one line each can answer, about nobody in particular. */
export const PEOPLE_QUESTIONS: Readonly<Record<string, Said>> = Object.freeze({
  lately: { ko: "요즘 가장 자주 떠오르는 건 뭐예요?", en: "What has been on your mind the most lately?" },
  this_year: { ko: "올해가 가기 전에 꼭 해 보고 싶은 게 있어요?", en: "What do you want to try before this year is over?" },
  lost_time: { ko: "하다 보면 시간 가는 줄 모르는 일이 뭐예요?", en: "What makes you lose track of time?" },
  changed_mind: { ko: "최근에 생각이 바뀐 일이 있어요?", en: "What have you changed your mind about recently?" },
  tomorrow: { ko: "내일 당장 하나를 시작할 수 있다면 뭘 하고 싶어요?", en: "If you could start one thing tomorrow, what would it be?" },
  learning: { ko: "요즘 배우고 있거나 배우고 싶은 게 있어요?", en: "What are you learning, or wanting to learn?" },
  free_day: { ko: "하루가 통째로 비면 뭐부터 할 거예요?", en: "If a whole day opened up, what would you do first?" },
  put_off: { ko: "하고 싶은데 자꾸 미루게 되는 일이 있어요?", en: "What do you want to do but keep putting off?" },
});
export const questionText = (key: string | undefined, locale: PeopleLocale) => say(PEOPLE_QUESTIONS[key ?? ""], locale);

/** When they could meet. `day`: 0 Sunday … 6 Saturday; a weekday evening is the next one there is. */
export const PEOPLE_SLOTS: Readonly<Record<string, Said & { days: readonly number[]; place: string }>> = Object.freeze({
  weekday_evening: { ko: "평일 저녁", en: "A weekday evening", days: [1, 2, 3, 4, 5], place: "public" },
  saturday_day: { ko: "토요일 낮", en: "Saturday, daytime", days: [6], place: "public" },
  sunday_day: { ko: "일요일 낮", en: "Sunday, daytime", days: [0], place: "public" },
  online: { ko: "온라인으로", en: "Online", days: [], place: "online" },
});
export const slotView = (key: string, locale: PeopleLocale) => ({ key, text: say(PEOPLE_SLOTS[key], locale) ?? "" });

/** Two people who have not met meet where other people are. Shared rides and evenings are where the program is. */
export const PEOPLE_PLACES: Readonly<Record<string, Said>> = Object.freeze({
  public: { ko: "사람들이 오가는 곳에서", en: "Somewhere with people around" },
  online: { ko: "온라인으로", en: "Online" },
  bus: { ko: "버스에서 옆자리에", en: "Next to each other on the bus" },
  tour: { ko: "투어에서", en: "On the tour" },
  team: { ko: "팀 자리에서", en: "With your team" },
  everyone: { ko: "다 같이 모이는 자리에서", en: "When everyone is together" },
});
export const placeView = (key: string, locale: PeopleLocale) => ({ key, text: say(PEOPLE_PLACES[key], locale) ?? "" });

const ASKS: Readonly<Record<string, Said>> = Object.freeze({
  names: { ko: "서로 이름을 알려 줄까요? 둘 다 좋다고 할 때만 보여요.", en: "Share your names? They show only if you both say yes." },
  times: { ko: "만난다면 언제가 좋아요? 둘 다 고른 때만 보여요.", en: "If you met, when would suit you? Only the times you both pick are shown." },
  other_day: { ko: "그날은 어렵대요. 다른 때를 골라 볼까요?", en: "That day does not work after all. Pick another time?" },
  meet_bus: { ko: "둘 다 같은 버스예요. 옆자리에 앉아 볼래요?", en: "You are both on the same bus. Sit next to each other?" },
  meet_tour: { ko: "둘 다 같은 투어예요. 거기서 인사해 볼래요?", en: "You are both on the same tour. Say hello there?" },
  meet_team: { ko: "둘 다 같은 팀이에요. 거기서 인사해 볼래요?", en: "You are both on the same team. Say hello there?" },
  meet_evening: { ko: "저녁 자리에 둘 다 있어요. 거기서 인사해 볼래요?", en: "You will both be at the evening. Say hello there?" },
  meet_everyone: { ko: "곧 다 같이 모여요. 거기서 인사해 볼래요?", en: "Everyone meets soon. Say hello there?" },
  again: { ko: "또 만날래요? 둘 다 좋다고 할 때만 보여요.", en: "Meet again? It shows only if you both say yes." },
  after: { ko: "만나고 나서 남은 것을 한 줄로 적어 둘래요? 나만 봐요.", en: "What stayed with you? One line, only for you." },
});
export const askText = (key: string, locale: PeopleLocale) => say(ASKS[key], locale) ?? "";

/**
 * WHEN SOMETHING WAS NOT SENT (`people-held.ts`), said to the writer alone. Never which
 * word: that would teach the way round. A link waits for an answer, and says so.
 */
export const PEOPLE_HELD: Readonly<Record<"words_held" | "link_held", Said>> = Object.freeze({
  words_held: { ko: "이 말은 보낼 수 없어요. 바꿔서 다시 보내 주세요.", en: "This can't be sent. Change the words and try again." },
  link_held: { ko: "링크는 답장을 받은 다음부터 보낼 수 있어요.", en: "You can send links once they have written back." },
});
/** They wrote that they want to die or are being hurt. It was sent; this is for them alone, and is what WAKA says in a chat (`conversation-turn.ts`): in Korean 109 and 119, elsewhere no number. */
const PEOPLE_HELP: Said = Object.freeze({
  ko: "말해 줘서 고마워요. 혼자 있지 말고, 믿는 사람이나 109에 지금 연락해요. 밤에도 받아요. 지금 위험하면 119예요. 저는 곁에 있어 줄 수가 없어요.",
  en: "Thank you for saying it. Don't stay alone with this. Reach someone you trust, or a crisis or emergency line where you are, now. I can't be that for you.",
});
export const helpText = (wrote: string, locale: PeopleLocale): string => {
  const tongue = /[가-힣]/.test(wrote) ? "ko" : locale;
  return weary(wrote) ? PEOPLE_HELP[tongue] : `${tongue === "ko" ? "말해 줘서 고마워요." : "Thank you for saying it."} ${HURT_HELP[tongue]}`;
};

export const topicView = (topic: string | null, key: string | null, locale: PeopleLocale): string | null =>
  topic ?? (key ? introductionTheme(key)?.[locale] ?? null : null);

/**
 * WHAT A LOCKED SCREEN SHOWS. One sentence, the same for everybody: never what was
 * said, a name, a colour, a line or a topic. "Both" is said only once both have.
 */
export const PEOPLE_TELLINGS: Readonly<Record<PeopleTellingKind, Said>> = Object.freeze({
  both: { ko: "둘 다 좋대요. 첫 질문이 기다려요.", en: "You both said yes. The first question is waiting." },
  message: { ko: "새 메시지가 왔어요.", en: "You have a new message." },
  answered: { ko: "둘 다 답했어요.", en: "You have both answered." },
  joined: { ko: "만든 대화에 한 명이 들어왔어요.", en: "Someone joined the group you made." },
  today: { ko: "오늘 만나는 날이에요.", en: "Today is the day you meet." },
});
/** A group's own way of saying it opened: three or more said yes, not two. */
export const PEOPLE_GROUP_OPENED: Said = Object.freeze({ ko: "모였어요. 첫 질문이 기다려요.", en: "Your group is here. The first question is waiting." });

/** Words from a person, as plain text: no control or direction characters, no blank runs, inside the length. Null: nothing left, or too long. */
export function plainWords(raw: string, max: number, lines = false): string | null {
  const text = raw.replace(/\p{Cs}/gu, "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, "")
    .replace(/\n/g, lines ? "\n" : " ").replace(/\n{3,}/g, "\n\n").trim();
  return text && [...text].length <= max ? text : null;
}

/** To somebody who was stopped, and nothing else: not why, and not that anybody said anything about them. The address stands beside it. */
export const PEOPLE_STOPPED: Said = Object.freeze({
  ko: "이제 다른 사람을 찾거나 함께 이야기할 수 없어요. 혼자 쓰는 WAKA는 그대로예요. 하고 싶은 말이 있으면 이 주소로 보내 주세요.",
  en: "You can no longer find people or talk with them here. WAKA on your own stays as it is. If you want to say something about this, write to this address.",
});
