/**
 * ═══ PEOPLE WHO FIND EACH OTHER, AND WHAT THEY SAY (migration 0154) ═══
 * (docs/goals/people-you-share-it-with.md; the words in it are the law here)
 *
 *   people_finding        one row a person who was asked: on or off, and the one
 *                         line others may see, exactly as they approved it
 *   people_pairs          two people WAKA already brought up to each other
 *   people_blocks         one person does not want the other, for ever
 *   people_found          WAKA found somebody (two) or several (group)
 *   people_found_sides    each one's own side of that: their answer, their colour
 *   people_chats          a talk between people: two, or a group
 *   people_chat_members   who is in it, under which colour, since when
 *   people_messages       what people said. WAKA never has a row here
 *   people_asks           everything WAKA says in a talk, each a thing to answer
 *   people_answers        what each gave; shown by one rule (`lib/people-answers.ts`)
 *   people_own_lines      what a meeting left with somebody: theirs alone, for good
 *   people_links          a group's link, as a hash. A talk of two cannot have one
 *   people_link_tries     how often a source tried links, by the hour
 *   people_reports        what was reported, and a copy until it is dealt with
 *   people_report_reads   who read which of those, and when
 *   people_devices        where a person may be told something
 *   people_tellings       what waits to be told
 *
 * A PERSON IS NEVER NAMED TO ANOTHER BY A PROFILE ID. What leaves the server is
 * `people_found_sides.id` and `people_chat_members.id`, drawn anew each time, so
 * nobody can be recognised from one talk to another.
 *
 * NOTHING HERE POINTS AT `conversations`, AN INSPIRATION, A SIGNAL OR A PRINCIPLE,
 * and nothing there points here. A talk alone with WAKA has no members and cannot
 * be given one. `lib/people-isolation.test.ts` fails if that changes.
 *
 * THE DATABASE HOLDS (triggers at the end of the migration): two is two, a group
 * is at most twelve, only somebody who is in it now writes or answers, WAKA never
 * speaks twice in a row, an ended talk takes no more words and never begins again,
 * and erasing an account ends its talks the way leaving does. The words of a talk
 * that ended are held a week (`HELD_DAYS`) for a report to copy, and shown to nobody.
 */
import { sql } from "drizzle-orm";
import { bigint, boolean, check, date, foreignKey, index, integer, jsonb, pgTable, primaryKey, smallint, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { groups } from "./schema-groups";
import { profiles } from "./schema-profiles";
import { sessions } from "./schema-sessions";

const at = (name: string) => timestamp(name, { withTimezone: true });
const created = () => at("created_at").notNull().defaultNow();
/* The minute of the day, in UTC, when it is 22:00 where they are. The time zone
   itself is never stored (founder, 2026-12-06: as `profiles.season_zone`). */
const nightFrom = () => smallint("night_from");

export const PEOPLE_LINE_MAX = 120, PEOPLE_TOPIC_MAX = 60, PEOPLE_MESSAGE_MAX = 500, PEOPLE_ANSWER_MAX = 200, PEOPLE_GROUP_MAX = 12;

export const peopleFinding = pgTable("people_finding", {
  profileId: uuid("profile_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  line: text("line"),
  lineRevision: integer("line_revision").notNull().default(0),
  /** The thought the line came from. No foreign key: a thought that is gone takes the line with it. */
  entryId: uuid("entry_id"),
  /** It went with its thought, and they have not chosen again since. */
  lineFell: boolean("line_fell").notNull().default(false),
  nightFrom: nightFrom(),
  lastPassAt: at("last_pass_at"),
  createdAt: created(),
  updatedAt: at("updated_at").notNull().defaultNow(),
}, (t) => ({
  line: check("people_finding_line_check", sql`${t.line} IS NULL OR char_length(${t.line}) BETWEEN 1 AND 120`),
  night: check("people_finding_night_check", sql`${t.nightFrom} IS NULL OR ${t.nightFrom} BETWEEN 0 AND 1439`),
}));

export const peoplePairs = pgTable("people_pairs", {
  firstId: uuid("first_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  secondId: uuid("second_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  kind: text("kind").$type<PeopleKind>().notNull(),
  /** In a group only: one of them said no to it, or left it. */
  partedAt: at("parted_at"),
  createdAt: created(),
}, (t) => ({
  pk: primaryKey({ name: "people_pairs_pkey", columns: [t.firstId, t.secondId, t.kind] }),
  second: index("people_pairs_second_idx").on(t.secondId),
  shape: check("people_pairs_shape", sql`${t.firstId} < ${t.secondId} AND ${t.kind} IN ('two', 'group'::text)`),
}));

export const peopleBlocks = pgTable("people_blocks", {
  blockerId: uuid("blocker_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  blockedId: uuid("blocked_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => ({
  pk: primaryKey({ name: "people_blocks_pkey", columns: [t.blockerId, t.blockedId] }),
  blocked: index("people_blocks_blocked_idx").on(t.blockedId),
  shape: check("people_blocks_shape", sql`${t.blockerId} <> ${t.blockedId}`),
}));

/** Written `'group'::text` in the checks: an enum elsewhere has a value of that name, and `fresh-migrate` reads for it. */
export type PeopleKind = "two" | "group";

export const peopleChats = pgTable("people_chats", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").$type<PeopleKind>().notNull(),
  /** What a group is about: its maker's own words, or one of WAKA's themes. */
  topic: text("topic"),
  topicKey: text("topic_key"),
  /** The program they share. Only here does WAKA ever suggest meeting. */
  programId: uuid("program_id").references(() => groups.id, { onDelete: "set null" }),
  makerId: uuid("maker_id").references(() => profiles.id, { onDelete: "set null" }),
  /** The last thing people did that everyone in it could see, and WAKA's last turn. */
  lastPersonAt: at("last_person_at"),
  lastWakaAt: at("last_waka_at"),
  endedAt: at("ended_at"),
  createdAt: created(),
}, (t) => ({
  ofKind: unique("people_chats_kind_identity").on(t.id, t.kind),
  shape: check("people_chats_shape", sql`${t.kind} IN ('two', 'group'::text) AND (${t.kind} = 'group'::text OR (${t.topic} IS NULL AND ${t.makerId} IS NULL))`),
  topic: check("people_chats_topic_check", sql`${t.topic} IS NULL OR char_length(${t.topic}) BETWEEN 1 AND 60`),
}));

export const peopleFound = pgTable("people_found", {
  id: uuid("id").primaryKey().defaultRandom(),
  kind: text("kind").$type<PeopleKind>().notNull(),
  topicKey: text("topic_key"),
  programId: uuid("program_id").references(() => groups.id, { onDelete: "set null" }),
  /** How many were asked, the reader included. It never moves, whoever answers what. */
  asked: smallint("asked").notNull(),
  chatId: uuid("chat_id").references(() => peopleChats.id, { onDelete: "set null" }),
  openedAt: at("opened_at"),
  closesAt: at("closes_at").notNull(),
  createdAt: created(),
}, (t) => ({
  shape: check("people_found_shape", sql`(${t.kind} = 'two' AND ${t.asked} = 2) OR (${t.kind} = 'group'::text AND ${t.asked} BETWEEN 3 AND 5)`),
}));

export const peopleFoundSides = pgTable("people_found_sides", {
  id: uuid("id").primaryKey().defaultRandom(),
  foundId: uuid("found_id").notNull().references(() => peopleFound.id, { onDelete: "cascade" }),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  /** The colour the other sees, and the colour this one sees the other in (two only). */
  colour: text("colour").notNull(),
  facing: text("facing"),
  answer: text("answer").$type<"yes" | "no">(),
  answeredAt: at("answered_at"),
  /** They turned away from the other: which writing of their line the other may still see here. Any later one is not for them. */
  lineUntil: integer("line_until"),
  createdAt: created(),
}, (t) => ({
  once: unique("people_found_sides_once").on(t.foundId, t.profileId),
  person: index("people_found_sides_person_idx").on(t.profileId, t.createdAt.desc()),
  answer: check("people_found_sides_answer_check", sql`${t.answer} IS NULL OR ${t.answer} IN ('yes', 'no')`),
}));

export const peopleChatMembers = pgTable("people_chat_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  chatId: uuid("chat_id").notNull().references(() => peopleChats.id, { onDelete: "cascade" }),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  colour: text("colour").notNull(),
  facing: text("facing"),
  showsName: boolean("shows_name").notNull().default(false),
  /** The last place in the talk that was there before they came: they read from after it. */
  joinedAfter: bigint("joined_after", { mode: "bigint" }).notNull().default(sql`0`),
  /** How far they read, and when. Theirs alone: no route serves it to anybody else. */
  readTo: bigint("read_to", { mode: "bigint" }).notNull().default(sql`0`),
  readAt: at("read_at"),
  muted: boolean("muted").notNull().default(false),
  nightFrom: nightFrom(),
  joinedAt: at("joined_at").notNull().defaultNow(),
  leftAt: at("left_at"),
}, (t) => ({
  once: unique("people_chat_members_once").on(t.chatId, t.profileId),
  inChat: unique("people_chat_members_identity").on(t.chatId, t.id),
  /* A colour is never handed to a second person in the same talk, so what one said is never read as another's. */
  colour: unique("people_chat_members_colour").on(t.chatId, t.colour),
  person: index("people_chat_members_person_idx").on(t.profileId),
  night: check("people_chat_members_night_check", sql`${t.nightFrom} IS NULL OR ${t.nightFrom} BETWEEN 0 AND 1439`),
}));

export const peopleMessages = pgTable("people_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  chatId: uuid("chat_id").notNull(),
  memberId: uuid("member_id").notNull(),
  place: bigint("place", { mode: "bigint" }).notNull().generatedAlwaysAsIdentity(),
  /** The press it came from, so one sent twice is there once. */
  requestId: uuid("request_id").notNull(),
  body: text("body").notNull(),
  /** Taken back by whoever wrote it: on nobody's page from then, and held a week for a report alone, as an ended talk's words are. */
  takenBackAt: at("taken_back_at"),
  createdAt: created(),
}, (t) => ({
  writer: foreignKey({ name: "people_messages_writer_fk", columns: [t.chatId, t.memberId], foreignColumns: [peopleChatMembers.chatId, peopleChatMembers.id] }).onDelete("cascade"),
  once: unique("people_messages_once").on(t.memberId, t.requestId),
  order: uniqueIndex("people_messages_order_idx").on(t.chatId, t.place),
  body: check("people_messages_body_check", sql`char_length(${t.body}) BETWEEN 1 AND 500`),
}));

export const peopleAskKinds = ["first", "names", "times", "meet", "again", "after", "small"] as const;
export type PeopleAskKind = (typeof peopleAskKinds)[number];
/** What the ask is about, in keys and dates only. Its words are written in the reader's language. */
export interface PeopleAskAbout { question?: string; /** The question is what the group is about, in its maker's words. */ own?: true; slots?: string[]; because?: "other_day"; chance?: { kind: string; at: string; label?: string; momentId?: string } }
/** What came of it once enough gave the same: a day and a place, by code. */
export interface PeopleAskOutcome { slot?: string; day?: string; at?: string; place: string; label?: string }
export interface PeopleAnswerValue { text?: string; hello?: true; slots?: string[]; later?: true; yes?: boolean }

export const peopleAsks = pgTable("people_asks", {
  id: uuid("id").primaryKey().defaultRandom(),
  chatId: uuid("chat_id").notNull().references(() => peopleChats.id, { onDelete: "cascade" }),
  kind: text("kind").$type<PeopleAskKind>().notNull(),
  about: jsonb("about").$type<PeopleAskAbout>().notNull().default({}),
  /** A turn WAKA took by itself (not what a press opened): never two in a row. */
  byWaka: boolean("by_waka").notNull().default(false),
  /** When it goes if it was never met. Null: it stays (names, and a private line). */
  closesAt: at("closes_at"),
  metAt: at("met_at"),
  outcome: jsonb("outcome").$type<PeopleAskOutcome>(),
  /** What came of the day itself, said by either. */
  done: text("done").$type<"met" | "cannot">(),
  doneAt: at("done_at"),
  /** The clock, not the transaction: two opened together keep their order. */
  createdAt: at("created_at").notNull().default(sql`clock_timestamp()`),
}, (t) => ({
  inChat: unique("people_asks_identity").on(t.chatId, t.id),
  one: uniqueIndex("people_asks_one_idx").on(t.chatId, t.kind).where(sql`${t.kind} IN ('first', 'names')`),
  shape: check("people_asks_shape", sql`${t.kind} IN ('first', 'names', 'times', 'meet', 'again', 'after', 'small') AND (${t.done} IS NULL) = (${t.doneAt} IS NULL) AND (${t.done} IS NULL OR ${t.done} IN ('met', 'cannot')) AND (${t.outcome} IS NULL OR ${t.metAt} IS NOT NULL)`),
}));

export const peopleAnswers = pgTable("people_answers", {
  askId: uuid("ask_id").notNull(),
  chatId: uuid("chat_id").notNull(),
  memberId: uuid("member_id").notNull(),
  value: jsonb("value").$type<PeopleAnswerValue>().notNull(),
  answeredAt: at("answered_at").notNull().defaultNow(),
}, (t) => ({
  pk: primaryKey({ name: "people_answers_pkey", columns: [t.askId, t.memberId] }),
  ask: foreignKey({ name: "people_answers_ask_fk", columns: [t.chatId, t.askId], foreignColumns: [peopleAsks.chatId, peopleAsks.id] }).onDelete("cascade"),
  who: foreignKey({ name: "people_answers_who_fk", columns: [t.chatId, t.memberId], foreignColumns: [peopleChatMembers.chatId, peopleChatMembers.id] }).onDelete("cascade"),
  size: check("people_answers_size", sql`char_length(${t.value}::text) <= 1000`),
}));

export const peopleOwnLines = pgTable("people_own_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  /** The ask it answered. No foreign key: the line outlives the talk. */
  askId: uuid("ask_id").notNull(),
  body: text("body").notNull(),
  createdAt: created(),
}, (t) => ({
  once: unique("people_own_lines_once").on(t.profileId, t.askId),
  body: check("people_own_lines_body_check", sql`char_length(${t.body}) BETWEEN 1 AND 200`),
}));

export const peopleLinks = pgTable("people_links", {
  chatId: uuid("chat_id").primaryKey(),
  /** Always 'group': with the key below, a talk of two cannot have a link. */
  chatKind: text("chat_kind").$type<"group">().notNull().default(sql`'group'::text`),
  tokenHash: text("token_hash").notNull().unique("people_links_token_unique"),
  expiresAt: at("expires_at").notNull(),
  createdAt: created(),
}, (t) => ({
  ofGroup: foreignKey({ name: "people_links_group_fk", columns: [t.chatId, t.chatKind], foreignColumns: [peopleChats.id, peopleChats.kind] }).onDelete("cascade"),
  onlyGroups: check("people_links_only_groups", sql`${t.chatKind} = 'group'::text`),
}));

export const peopleLinkTries = pgTable("people_link_tries", {
  /** Who tried: a profile's own id hashed, or the keyed hash of where it came from. */
  source: text("source").notNull(),
  hour: at("hour").notNull(),
  tries: integer("tries").notNull().default(1),
}, (t) => ({ pk: primaryKey({ name: "people_link_tries_pkey", columns: [t.source, t.hour] }) }));

export const peopleReportReasons = ["unkind", "pushing", "minor", "scam", "other"] as const;
export type PeopleReportReason = (typeof peopleReportReasons)[number];
/** What the reader of a report sees. Colours, never a name. */
export const peopleReportActs = ["nothing", "ended", "stopped"] as const;
/** What a reader did about a report: nothing was wrong, the talk was ended, or that person may not use people and chats any more. */
export type PeopleReportAct = (typeof peopleReportActs)[number];
export interface PeopleReportCopy { line?: string; topic?: string; said?: Array<{ by: "reported" | "reporter"; body: string; at: string }>; answers?: Array<{ by: "reported" | "reporter"; body: string }> }

export const peopleReports = pgTable("people_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  reporterId: uuid("reporter_id").references(() => profiles.id, { onDelete: "set null" }),
  reportedId: uuid("reported_id").references(() => profiles.id, { onDelete: "set null" }),
  reason: text("reason").$type<PeopleReportReason>().notNull(),
  /** The reporter's own words, if they wrote any. */
  words: text("words"),
  /** Held until it is dealt with, then gone. */
  copy: jsonb("copy").$type<PeopleReportCopy>(),
  /** The talk it came from, to end it. Null: a line was reported, or the talk is gone. */
  chatId: uuid("chat_id").references(() => peopleChats.id, { onDelete: "set null" }),
  /** Dealt with: when, how, and by whom. Never a word of why. */
  dealtAt: at("dealt_at"),
  act: text("act").$type<PeopleReportAct>(),
  dealtBy: uuid("dealt_by").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: created(),
}, (t) => ({
  shape: check("people_reports_shape", sql`${t.reason} IN ('unkind', 'pushing', 'minor', 'scam', 'other') AND (${t.words} IS NULL OR char_length(${t.words}) BETWEEN 1 AND 500) AND (${t.dealtAt} IS NULL OR ${t.copy} IS NULL)`),
  acts: check("people_reports_acts", sql`(${t.dealtAt} IS NULL) = (${t.act} IS NULL) AND (${t.act} IS NULL OR ${t.act} IN ('nothing', 'ended', 'stopped')) AND (${t.dealtBy} IS NULL OR ${t.act} IS NOT NULL)`),
  waiting: index("people_reports_waiting_idx").on(t.createdAt).where(sql`${t.dealtAt} IS NULL`),
}));

/** Who read which report, and on which day: one line each, and none of its words. Written before the answer leaves. It goes with the report, a year after that was dealt with. */
export const peopleReportReads = pgTable("people_report_reads", {
  id: uuid("id").primaryKey().defaultRandom(),
  reportId: uuid("report_id").notNull().references(() => peopleReports.id, { onDelete: "cascade" }),
  readerId: uuid("reader_id").references(() => profiles.id, { onDelete: "set null" }),
  day: date("day").notNull().default(sql`CURRENT_DATE`),
  /** The first time that day. */
  readAt: at("read_at").notNull().defaultNow(),
}, (t) => ({ once: uniqueIndex("people_report_reads_once_idx").on(t.reportId, t.readerId, t.day) }));

/** Somebody who may not use people and chats any more. The database refuses them a way back in; everything else of WAKA is theirs as before. */
export const peopleStopped = pgTable("people_stopped", {
  profileId: uuid("profile_id").primaryKey().references(() => profiles.id, { onDelete: "cascade" }),
  createdAt: created(),
});

export const peopleDevices = pgTable("people_devices", {
  /** One installation of the app: named by the phone, once. */
  installationId: uuid("installation_id").primaryKey(),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  /** The way in it was registered under: signing out takes the row with it. */
  sessionId: uuid("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  platform: text("platform").$type<"ios" | "android">().notNull(),
  token: text("token").notNull().unique("people_devices_token_unique"),
  nightFrom: nightFrom(),
  lastSeenAt: at("last_seen_at").notNull().defaultNow(),
}, (t) => ({
  person: index("people_devices_person_idx").on(t.profileId),
  shape: check("people_devices_shape", sql`${t.platform} IN ('ios', 'android') AND char_length(${t.token}) BETWEEN 8 AND 4096 AND (${t.nightFrom} IS NULL OR ${t.nightFrom} BETWEEN 0 AND 1439)`),
}));

export const peopleTellingKinds = ["both", "message", "answered", "joined", "today"] as const;
export type PeopleTellingKind = (typeof peopleTellingKinds)[number];

export const peopleTellings = pgTable("people_tellings", {
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  chatId: uuid("chat_id").notNull().references(() => peopleChats.id, { onDelete: "cascade" }),
  /** 'now' holds one at a time; 'day' is the morning of a day they agreed on. */
  lane: text("lane").$type<"now" | "day">().notNull(),
  kind: text("kind").$type<PeopleTellingKind>().notNull(),
  day: date("day"),
  createdAt: created(),
  /** Taken by a sender, and sent. A sent one stays until the talk is read, so the next message is quiet. */
  takenAt: at("taken_at"),
  sentAt: at("sent_at"),
}, (t) => ({
  pk: primaryKey({ name: "people_tellings_pkey", columns: [t.profileId, t.chatId, t.lane] }),
  waiting: index("people_tellings_waiting_idx").on(t.createdAt).where(sql`${t.sentAt} IS NULL`),
  shape: check("people_tellings_shape", sql`${t.kind} IN ('both', 'message', 'answered', 'joined', 'today') AND (${t.lane} = 'day') = (${t.kind} = 'today') AND (${t.lane} = 'day') = (${t.day} IS NOT NULL) AND ${t.lane} IN ('now', 'day')`),
}));
