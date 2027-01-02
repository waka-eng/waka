/**
 * TELLING SOMEBODY OUTSIDE THE APP (the founder, 2026-12-29: "앱으로 만들거라
 * push notification 가능!"; docs/goals/people-you-share-it-with.md).
 *
 * WRITTEN WITH WHAT IT TELLS OF. `tell` runs inside the transaction that made the
 * thing true, so a notice is never about something that did not happen, and one
 * is never forgotten. Only what the reader could already see is told: a yes, an
 * answer or a name given by one side alone writes nothing, so neither that a
 * notice came nor when it came says anything about it.
 *
 * ONE A TALK. Ten messages are one waiting row. A sent one stays, quiet, until
 * the talk is read or some hours pass. Reading takes it away.
 *
 * LOOKED AT AGAIN WHEN SENT (`sendTellings`): still in the talk, not muted, still
 * something unread they may see, not night. Somebody blocked or gone by then is
 * told nothing.
 *
 * NO PROVIDER YET. A sender is an interface; nothing in the app calls it. The only
 * one that exists is the tests' own.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { peopleDevices, peopleTellings, profiles, type PeopleTellingKind } from "../db/index.js";
import { all, dayThere, isNight, nightOf, type Db, type Reader, type Tx } from "./people-base.js";
import { PEOPLE_GROUP_OPENED, PEOPLE_TELLINGS, peopleLocale } from "./people-words.js";
import { DAY_STANDS } from "./people-week.js";

/** After a notice was sent and not read, the next message is quiet for this long. */
export const QUIET_AFTER_SENT_HOURS = 6;
/** Somebody who wrote in the talk this lately is awake: their message comes at night too. */
const AWAKE_MINUTES = 60;

export async function tell(tx: Tx, chatId: string, profileIds: readonly string[], kind: Exclude<PeopleTellingKind, "today">): Promise<void> {
  if (!profileIds.length) return;
  /* 'both' is the news of the talk itself; a message after it does not take its place. */
  await tx.insert(peopleTellings).values([...profileIds].sort().map((profileId) => ({ profileId, chatId, lane: "now" as const, kind })))
    .onConflictDoUpdate({
      target: [peopleTellings.profileId, peopleTellings.chatId, peopleTellings.lane],
      set: { kind: sql`excluded.kind`, createdAt: sql`now()`, takenAt: null, sentAt: null },
      setWhere: kind === "message" ? sql`${peopleTellings.sentAt} < now() - ${sql.raw(`interval '${QUIET_AFTER_SENT_HOURS} hours'`)}`
        : sql`${peopleTellings.sentAt} IS NOT NULL OR ${peopleTellings.kind} = 'message'`,
    });
}
/** The morning of a day they agreed on. */
export async function tellOnTheDay(tx: Tx, chatId: string, profileIds: readonly string[], day: string): Promise<void> {
  await tx.insert(peopleTellings).values(profileIds.map((profileId) => ({ profileId, chatId, lane: "day" as const, kind: "today" as const, day })))
    .onConflictDoUpdate({ target: [peopleTellings.profileId, peopleTellings.chatId, peopleTellings.lane], set: { day, takenAt: null, sentAt: null, createdAt: sql`now()` } });
}
export const untellDay = (tx: Tx, chatId: string) => tx.delete(peopleTellings).where(and(eq(peopleTellings.chatId, chatId), eq(peopleTellings.lane, "day")));
/** They read it: nothing about it is left to tell. */
export const wasRead = (tx: Tx, chatId: string, profileId: string) =>
  tx.delete(peopleTellings).where(and(eq(peopleTellings.chatId, chatId), eq(peopleTellings.profileId, profileId), eq(peopleTellings.lane, "now")));

export interface TellingToSend { platform: "ios" | "android"; token: string; text: string; /** Which talk to open. An id the reader already holds, never a person's. */ chatId: string }
/** Whatever carries a notice to a phone. `dead`: the provider says the token is no longer anybody's. */
export interface TellingSender { send(telling: TellingToSend): Promise<"sent" | "dead" | "failed"> }

interface Due { profileId: string; chatId: string; lane: "now" | "day"; kind: PeopleTellingKind; day: string | null; chatKind: "two" | "group"; locale: string | null;
  memberNight: number | null; deviceNight: number | null; here: boolean; stands: boolean; awake: boolean; unread: boolean }

/** What is waiting, with what decides whether it is still so. */
const readWaiting = (db: Reader, now: Date) => db.execute(sql`
  SELECT w.profile_id AS "profileId", w.chat_id AS "chatId", w.lane, w.kind, w.day::text AS day, c.kind AS "chatKind", p.preferred_locale AS locale,
    m.night_from AS "memberNight", (SELECT d.night_from FROM people_devices d WHERE d.profile_id = w.profile_id AND d.night_from IS NOT NULL ORDER BY d.last_seen_at DESC LIMIT 1) AS "deviceNight",
    (m.id IS NOT NULL AND m.left_at IS NULL AND NOT m.muted AND c.ended_at IS NULL) AS here, (w.lane = 'now' OR ${DAY_STANDS}) AS stands,
    EXISTS (SELECT 1 FROM people_messages mine WHERE mine.chat_id = c.id AND mine.member_id = m.id AND mine.created_at > ${now.toISOString()}::timestamptz - ${sql.raw(`interval '${AWAKE_MINUTES} minutes'`)}) AS awake,
    EXISTS (SELECT 1 FROM people_messages said JOIN people_chat_members by ON by.id = said.member_id WHERE said.chat_id = c.id AND said.taken_back_at IS NULL AND by.id <> m.id
      AND said.place > greatest(m.read_to, m.joined_after) AND NOT people_apart(by.profile_id, w.profile_id)) AS unread
  FROM people_tellings w JOIN people_chats c ON c.id = w.chat_id JOIN profiles p ON p.id = w.profile_id
    LEFT JOIN people_chat_members m ON m.chat_id = w.chat_id AND m.profile_id = w.profile_id
  WHERE w.sent_at IS NULL AND (w.taken_at IS NULL OR w.taken_at < ${now.toISOString()}::timestamptz - interval '10 minutes')
  ORDER BY w.created_at, w.profile_id, w.chat_id LIMIT 500`);

/**
 * One pass over what waits. Each row is taken before anything is sent, so two
 * passes at once do not both send it; one that failed is tried again later.
 */
export async function sendTellings(db: Db, sender: TellingSender, now = new Date()): Promise<{ sent: number; held: number; dropped: number }> {
  const result = { sent: 0, held: 0, dropped: 0 };
  for (const due of all<Due>(await readWaiting(db, now))) {
    const mine = and(eq(peopleTellings.profileId, due.profileId), eq(peopleTellings.chatId, due.chatId), eq(peopleTellings.lane, due.lane));
    const night = nightOf(due.deviceNight ?? due.memberNight, due.locale);
    if (!due.here || !due.stands || (due.kind === "message" && !due.unread) || (due.day !== null && night !== null && dayThere(night, now) > due.day)) {
      await db.delete(peopleTellings).where(mine); result.dropped += 1; continue;
    }
    /* Where it is is not known: nobody is woken on a guess, except while they are in the talk. */
    const asleep = night === null || isNight(night, now);
    if ((asleep && !(due.kind === "message" && due.awake)) || (due.day !== null && (night === null || dayThere(night, now) < due.day))) { result.held += 1; continue; }
    const devices = await db.select({ token: peopleDevices.token, platform: peopleDevices.platform, installationId: peopleDevices.installationId }).from(peopleDevices)
      .where(and(eq(peopleDevices.profileId, due.profileId), sql`EXISTS (SELECT 1 FROM sessions s WHERE s.id = ${peopleDevices.sessionId} AND s.expires_at > now())`));
    if (!devices.length) { result.held += 1; continue; }
    const taken = await db.update(peopleTellings).set({ takenAt: now }).where(and(mine, sql`${peopleTellings.sentAt} IS NULL AND (${peopleTellings.takenAt} IS NULL OR ${peopleTellings.takenAt} < ${now.toISOString()}::timestamptz - interval '10 minutes')`))
      .returning({ createdAt: peopleTellings.createdAt });
    if (!taken.length) continue;
    const locale = peopleLocale(due.locale), text = (due.kind === "both" && due.chatKind === "group" ? PEOPLE_GROUP_OPENED : PEOPLE_TELLINGS[due.kind])[locale];
    const outcomes = await Promise.all(devices.map(async (device) => ({ device, outcome: await sender.send({ platform: device.platform, token: device.token, text, chatId: due.chatId }).catch(() => "failed" as const) })));
    const dead = outcomes.filter((one) => one.outcome === "dead").map((one) => one.device.installationId);
    if (dead.length) await db.delete(peopleDevices).where(inArray(peopleDevices.installationId, dead));
    if (outcomes.some((one) => one.outcome === "sent")) {
      await db.update(peopleTellings).set({ sentAt: now }).where(and(mine, eq(peopleTellings.takenAt, now)));
      result.sent += 1;
    } else result.held += 1;
  }
  return result;
}

export const MAX_PEOPLE_DEVICES_PER_PROFILE = 5;

class PeopleInstallationConflictError extends Error {}

/** This installation, for whoever is signed in on it now. Returns false if
 * another active session holds this installation id with a different token
 * (security review, 2027-01-02, M4). */
export async function registerDevice(db: Db, input: { profileId: string; sessionId: string; installationId: string; platform: "ios" | "android"; token: string; nightFrom: number | null }): Promise<boolean> {
  const { profileId, sessionId, platform, token, nightFrom } = input;
  try {
    return await db.transaction(async (tx) => {
      await tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, profileId)).for("update");
      /* The provider gives a token to one installation; an old row holding it is of an app that was removed. */
      await tx.delete(peopleDevices).where(and(eq(peopleDevices.token, token), sql`${peopleDevices.installationId} <> ${input.installationId}::uuid`));
      const upserted = await tx.insert(peopleDevices).values({ installationId: input.installationId, profileId, sessionId, platform, token, nightFrom })
        .onConflictDoUpdate({
          target: peopleDevices.installationId,
          set: { profileId, sessionId, platform, token, nightFrom, lastSeenAt: sql`now()` },
          setWhere: sql`${peopleDevices.profileId} = ${profileId}::uuid OR ${peopleDevices.token} = ${token} OR NOT EXISTS (SELECT 1 FROM sessions s WHERE s.id = ${peopleDevices.sessionId} AND s.expires_at > now())`,
        })
        .returning({ installationId: peopleDevices.installationId });
      if (!upserted.length) throw new PeopleInstallationConflictError();
      const existing = await tx
        .select({ installationId: peopleDevices.installationId })
        .from(peopleDevices)
        .where(eq(peopleDevices.profileId, profileId))
        .orderBy(desc(peopleDevices.lastSeenAt), desc(peopleDevices.installationId));
      if (existing.length > MAX_PEOPLE_DEVICES_PER_PROFILE) {
        const staleIds = existing.slice(MAX_PEOPLE_DEVICES_PER_PROFILE).map((row) => row.installationId);
        await tx.delete(peopleDevices).where(inArray(peopleDevices.installationId, staleIds));
      }
      return true;
    });
  } catch (error) {
    if (error instanceof PeopleInstallationConflictError) return false;
    throw error;
  }
}
export const forgetDevice = (db: Db, profileId: string, installationId: string) =>
  db.delete(peopleDevices).where(and(eq(peopleDevices.installationId, installationId), eq(peopleDevices.profileId, profileId)));
