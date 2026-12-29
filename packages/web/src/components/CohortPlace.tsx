/**
 * ═══ THE COHORT (goal `the-week-comes-home`, task E4) ═════════════════════
 *
 * The week's talks, and under the one opened, the saves classmates put in
 * the cohort for it; once it has ended, what I marked in it, each with who
 * else kept the same, and what classmates kept that I did not. Then the
 * people, by name and hue, never counted. My own saves here can be taken
 * out in one press; they stay mine. Leaving takes two presses and takes the
 * seat, the consent and every save I put in; the organizer does not leave.
 *
 * A pod (task F4, ruling 2) is asked for, never given: one press says yes
 * (with a city, if they like), one press takes it back. Until the organizer
 * approves a pod nothing changes but a quiet line; then the pod's line and
 * its members by name, nobody's words.
 *
 * ONE TALK IS THE PAGE (2026-12-28). The talk on now, or the last one with
 * something in it, stands open with its title, its note and what was put in
 * it; every other talk is one row, its title over its day and time, in one
 * list under it. A press on a row puts that talk in the open place. It was
 * one long list by day in which the talk on now stood under every talk
 * before it. Three structures were drawn in the app (docs/six-laws.md).
 *
 * WHAT IS FIRST: during a talk, that talk: its time, its title and the
 * field to write in, then WAKA with what it has to say (`said`). With none on
 * there is nothing to write in, so WAKA is first, then someone to meet, the
 * latest talk, the pod and everyone. (Founder, 2026-12-28, of WAKA and three
 * cards standing over the talk: "뭔지 모르겠는데 좀 이상함".)
 *
 * WHAT IS SAID ONCE: a save of mine is one card, with what the speaker was
 * saying, who else saved it and whether it is public (`PublicChoice`); a line
 * already lit in the note above, with nothing to add to it, is not repeated.
 *
 * WHAT WAITS (2026-12-25, "too messy"): the people, the pod's city field and
 * all but the first few of the classmates' saves wait behind a press.
 * Leaving is never folded: the notice promises it any time.
 *
 * Meetings (Phase 9): WAKA names a classmate to meet in person, someone who
 * kept the same rare things. After meeting, one press: keep talking, or not
 * now. Only I see my press; the other person sees nothing of it unless BOTH
 * said keep talking, and then both see that, and only that.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";

import {
  answerPodStep, leaveCohort, listCohortPeople, listCohortSaves, readCohortAfter, readMyMeetings, readPodStanding, setPodMet,
  type ApiCohortAfter, type ApiCohortMoment, type ApiCohortPerson, type ApiCohortSave, type ApiMeeting, type ApiMeetingAnswer, type ApiPodStanding, type ApiWhoElsePerson,
} from "../lib/api/cohorts";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { keepPress, keyOf, pressKept, useKeptPresses, useSendsKeptPresses, type KeptPress } from "../lib/cohort-placement";
import { t, type SupportedLocale } from "../lib/i18n";
import { linkWords } from "../lib/link-words";
import { textLang } from "../lib/text-lang";
import { useAgainByItself, usePressesGo } from "../lib/again-by-itself";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { momentAt, talksBegun } from "../lib/week-moment";
import { dayIn, timeIn } from "../lib/words";
import { MomentNote } from "./MomentNote";
import { PublicChoice } from "./PublicChoice";
import { WhoElse } from "./WhoElse";
import { WorkingLights } from "./WorkingLights";

/** A save with no words of its own says what it is. */
const KINDS = { image: "cohortPhoto", link: "cohortLink", audio: "cohortVoice" } as const;

/** A cohort save's words. One that is only an address says where it goes
    (the site, then the page, quiet), as a link does everywhere else (audit
    COH-02, 2026-12-27: a link was its raw address). Nothing is fetched and
    nothing is made up: these are the address's own parts. */
export function SaveWords({ text, empty }: { text: string; empty: string }): JSX.Element {
  const address = /^https?:\/\/\S+$/i.test(text.trim()) ? linkWords({ original: text.trim(), fallback: text.trim() }) : null;
  if (!address) return <p className="waka-cohort-save-words" lang={textLang(text)}>{text || empty}</p>;
  return <p className="waka-cohort-save-words" data-address={text.trim()}>{address.title}{address.where ? <span className="waka-cohort-save-where"> {address.where}</span> : null}</p>;
}

interface Opened { momentId: string; saves: ApiCohortSave[]; after: ApiCohortAfter | null; /** still being asked for */ waiting?: boolean; /** what is in it could not be read */ unread?: boolean }
const holds = ({ saves, after }: Opened) => Boolean(saves.length || after?.mine.length || after?.others.length);

/** What became of a press that did not go through. */
function PressSaid({ said, locale }: { said: Parameters<typeof t>[1] | null; locale: SupportedLocale }) {
  return said ? <p className="waka-cohort-saver" role="status" data-press-waits>{t(locale, said)}</p> : null;
}

/** Pressed here: kept on the device, then sent. What became of it comes back by `useKeptPresses`. */
const press = (scope: ProfileStorageScope, one: KeptPress) => void keepPress(scope, one).catch(() => undefined);

function PodPart({ scope, cohortId, locale, read }: { scope: ProfileStorageScope; cohortId: string; locale: SupportedLocale; read: ApiPodStanding }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [standing, setStanding] = useState(read);
  const mine = { what: "pod", groupId: cohortId, id: "" } as const, key = keyOf(mine), kept = pressKept(scope, key);
  const [city, setCity] = useState((kept?.what === "pod" && kept.city) || (read.city ?? ""));
  const [asking, setAsking] = useState(kept !== null);
  const said = useKeptPresses(scope, (news) => {
    if (news.now !== "landed" || news.press.what !== "pod" || keyOf(news.press) !== key) return;
    if (news.press.in) setStanding(news.result as ApiPodStanding);
    else { setStanding((now) => ({ ...now, optedIn: false, pod: null })); setAsking(false); }
  });
  const yes = () => press(scope, { ...mine, in: true, city: city.trim() || null });
  /* A no also takes them out of the pod they sit in: the yes was the consent. */
  const no = () => press(scope, { ...mine, in: false });
  /* What the pod did today, and with its step now: sent days later either would
     be said of another day or another step, so these are not kept. */
  const here = usePressesGo();
  const step = (answer: "done" | "not_for_me") => here.go("step", async () => setStanding(await answerPodStep(cohortId, answer, scope.profileId)));
  const met = (now: boolean, how?: "in_person" | "online") => here.go("met", async () => setStanding(await setPodMet(cohortId, now, how, scope.profileId)));
  const trouble = <PressSaid said={said(key)} locale={locale} />;
  if (standing.pod) {
    return (
      <div className="waka-week-part" data-pod>
        <h3 className="waka-week-head">{say("cohortPodLabel")}</h3>
        <div className="waka-week-card">
          {standing.pod.line ? <p className="waka-cohort-save-words" lang={textLang(standing.pod.line)}>{standing.pod.line}</p> : null}
          <ul className="waka-who-else">
            {standing.pod.members.map((person) => (
              <li key={person.profileId} className="waka-who-else-name" style={{ ["--who-hue" as string]: String(person.hue) }} lang={textLang(person.name)}>{person.name}</li>
            ))}
          </ul>
          {/* WE MET TODAY, IN PERSON OR ONLINE: one press either way ("groups
              last without living in the same place" is read from which).
              Pressed, the one that was pressed stands; pressing it takes it back. */}
          <div className="waka-week-acts">
            {standing.pod.met ? (
              <button type="button" className="waka-back-act" data-act="pod-met" aria-pressed="true" onClick={() => void met(false)}>
                {say(standing.pod.metHow === "online" ? "cohortPodMetOnline" : standing.pod.metHow === "in_person" ? "cohortPodMetInPerson" : "cohortPodMet")}</button>
            ) : (<>
              <button type="button" className="waka-back-act" data-act="pod-met" data-how="in_person" aria-pressed="false" onClick={() => void met(true, "in_person")}>{say("cohortPodMetInPerson")}</button>
              <button type="button" className="waka-back-act" data-act="pod-met" data-how="online" aria-pressed="false" onClick={() => void met(true, "online")}>{say("cohortPodMetOnline")}</button>
            </>)}
          </div>
          <PressSaid said={here.said("met")} locale={locale} />
        </div>
        {standing.pod.step ? (
          <div className="waka-week-card" data-pod-step>
            <span className="waka-cohort-saver">{say("cohortPodStepLabel")}</span>
            <p className="waka-cohort-save-words" lang={textLang(standing.pod.step.body)}>{standing.pod.step.body}</p>
            <div className="waka-week-acts">
              <button type="button" className="waka-back-act" data-act="step-done" aria-pressed={standing.pod.step.answer === "done"} onClick={() => void step("done")}>{say("cohortPodStepDone")}</button>
              <button type="button" className="waka-back-act" data-act="step-not-for-us" aria-pressed={standing.pod.step.answer === "not_for_me"} onClick={() => void step("not_for_me")}>{say("cohortPodStepNot")}</button>
            </div>
            <PressSaid said={here.said("step")} locale={locale} />
          </div>
        ) : null}
        {trouble}
        <button type="button" className="waka-back-act waka-week-quiet" data-act="pod-no" onClick={no}>{say("cohortPodNo")}</button>
      </div>
    );
  }
  if (!standing.optedIn && !asking) return (
    <div className="waka-week-list"><button type="button" className="waka-cohort-moment" data-act="pod-open" aria-expanded={false} onClick={() => setAsking(true)}>{say("cohortPodAsk")}</button></div>
  );
  return (
    <div className="waka-week-card" data-pod-ask>
      {standing.optedIn ? (
        <>
          <p className="waka-cohort-save-words" role="status" data-pod-waiting>{say("cohortPodWaiting")}</p>
          <div className="waka-week-acts"><button type="button" className="waka-back-act waka-week-quiet" data-act="pod-no" onClick={no}>{say("cohortPodNo")}</button></div>
        </>
      ) : (
        <>
          <input className="field-input waka-week-city" value={city} maxLength={80} aria-label={say("cohortPodCity")} placeholder={say("cohortPodCity")} lang={textLang(city)}
            onChange={(event) => setCity(event.target.value)} />
          {/* the city is optional, so the keyboard stays down: the yes has the focus */}
          <div className="waka-week-acts"><button type="button" autoFocus className="waka-back-act waka-week-yes" data-act="pod-yes" onClick={yes}>{say("cohortPodAsk")}</button>
            {/* a yes still waiting can be taken back before it goes */}
            {kept?.what === "pod" && kept.in ? <button type="button" className="waka-back-act waka-week-quiet" data-act="pod-no" onClick={no}>{say("cohortPodNo")}</button> : null}</div>
        </>
      )}
      {trouble}
    </div>
  );
}

function MeetPart({ scope, cohortId, locale, read }: { scope: ProfileStorageScope; cohortId: string; locale: SupportedLocale; read: ApiMeeting[] }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [meetings, setMeetings] = useState(read);
  const about = (id: string) => ({ what: "meeting", groupId: cohortId, id } as const);
  /* Only the one answered is taken from the answer: two sent together can come back in either order. */
  const said = useKeptPresses(scope, (news) => {
    if (news.now !== "landed" || news.press.what !== "meeting") return;
    const next = (news.result as ApiMeeting[]).find((one) => one.id === news.press.id);
    if (next) setMeetings((now) => now.map((one) => (one.id === next.id ? next : one)));
  });
  if (!meetings.length) return null;
  const answer = (id: string, now: ApiMeetingAnswer) => press(scope, { ...about(id), answer: now });
  return (
    <div className="waka-week-part" data-meetings>
      <h3 className="waka-week-head">{say("cohortMeetLabel")}</h3>
      <ul className="waka-cohort-meetings">
        {meetings.map((meeting) => (
          <li key={meeting.id} className="waka-week-card" data-meeting={meeting.id}>
            <span className="waka-who-else-name" style={{ ["--who-hue" as string]: String(meeting.with.hue) }} lang={textLang(meeting.with.name)}>{meeting.with.name}</span>
            {meeting.both ? (
              <p className="waka-cohort-saver" role="status" data-both>{say("cohortMeetBoth")}</p>
            ) : (
              <div className="waka-week-acts">
                <button type="button" className="waka-back-act" data-act="keep-talking" aria-pressed={meeting.mine === "keep_talking"} onClick={() => answer(meeting.id, "keep_talking")}>{say("cohortMeetKeep")}</button>
                <button type="button" className="waka-back-act" data-act="not-now" aria-pressed={meeting.mine === "not_now"} onClick={() => answer(meeting.id, "not_now")}>{say("cohortMeetNotNow")}</button>
              </div>
            )}
            <PressSaid said={said(keyOf(about(meeting.id)))} locale={locale} />
          </li>
        ))}
      </ul>
      {meetings.some((meeting) => !meeting.both) ? <p className="waka-cohort-saver" data-private>{say("cohortMeetPrivate")}</p> : null}
    </div>
  );
}

/** What of a talk is mine, once each: a save I made in it, what the speaker
    was saying then, who else saved it, and whether it is in the cohort. */
interface MineHere { id: string; text: string; empty: string; quote?: string | null; quoteKo?: string | null; alsoBy: ApiWhoElsePerson[]; inCohort: boolean }
const MORE_AFTER = 3;
/** The page holds its place this long for what stands higher up; a dead hall answers nothing. */
const LAID_BY_MS = 2_000;
/** A caret left in a note is not somebody writing: a phone put away in a talk
    comes back with its caret where it was. This long after the last letter it is. */
const WRITING_MS = 10 * 60_000;

export function CohortPlace({ scope, said, saidKnown = true, cohortId, moments, timezone, locale, onTurn, onLeft }: {
  /** Whose page: their notes stand inside their talks (2026-12-28), and what they press is kept under it. */
  scope: ProfileStorageScope;
  /** What WAKA says about the week (`WeekSaid`): after the talk on now and its note, else first. */
  said?: ReactNode;
  /** It is known what that is, so it will not grow any more. */
  saidKnown?: boolean;
  cohortId: string; moments: ApiCohortMoment[]; timezone: string; locale: SupportedLocale;
  /** They are opening another talk: whatever waited for the page to move may be laid down now. */
  onTurn?: () => void; onLeft: () => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [people, setPeople] = useState<ApiCohortPerson[]>([]);
  const [meetings, setMeetings] = useState<ApiMeeting[]>([]);
  const [pod, setPod] = useState<ApiPodStanding | null>(null);
  /* THE PAGE IS LAID DOWN ONCE (a slow phone, 2026-12-28). The meeting, the
     talk, the pod and the bubble each arrived when it arrived and pushed what
     was already being read down the page, nearly half a screen in all. What
     stands under something still being asked for waits for it now, a moment
     and no longer, and all of it is asked for together. */
  const [answered, setAnswered] = useState<{ people?: true; meetings?: true; pod?: true; talk?: true; late?: true }>({});
  const [opened, setOpened] = useState<Opened | null>(null);
  const [leaving, setLeaving] = useState(false), [notLeft, setNotLeft] = useState(false);
  const [everyone, setEveryone] = useState(false);
  const [all, setAll] = useState(false);
  /* The saves already lit in the note above: not said a second time. */
  const [lit, setLit] = useState<readonly string[]>([]);
  /* A line saved from a talk's note goes in the cohort only when this is
     pressed, and it is this line's only: every save starts private. */
  const [lineInCohort, setLineInCohort] = useState(false);
  /* Made private from this page: the card stays, so what it is now can be read, and undone. */
  const [out, setOut] = useState<readonly string[]>([]);
  /* And made public from it: the talk's list was read before the press. */
  const [into, setInto] = useState<readonly string[]>([]);
  const onNow = momentAt(moments, Date.now())?.id ?? null;
  /* OPENED WITH NO NETWORK (rehearsal, 2026-12-28): what others made public, the
     people and Leave were not there, and stayed away after the network came
     back, until the page was opened again. Only what never arrived is asked for. */
  const [back, setBack] = useState(0);
  /* a talk that could not be read is not a talk nobody put anything in */
  const missing = !people.length || Boolean(opened?.unread);
  useAgainByItself(missing, () => {
      setBack((n) => n + 1);
      const momentId = shown.current; if (momentId) void look(momentId).then((seen) => setOpened((now) => (now?.momentId === momentId ? seen : now)));
  });
  const shown = useRef<string | null>(null); shown.current = opened?.momentId ?? null;
  /* WHAT SOMEBODY TOOK BACK IS NOT LEFT ON ANOTHER PERSON'S PHONE (2026-12-29).
     The page stays open through a talk, and it was read once: coming back to
     it, what they made private, or left with, was still there. Read again as
     the page is shown again; one that cannot be read changes nothing. */
  useEffect(() => {
    const again = () => {
      if (document.hidden) return;
      pressing.current = false;
      if (standOnNow.current()) return;
      const momentId = shown.current; if (!momentId) return;
      void look(momentId).then((seen) => { if (!seen.unread) setOpened((now) => (now?.momentId === momentId && !now.waiting ? seen : now)); });
    };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [cohortId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const controller = new AbortController();
    const part = <T,>(name: "people" | "meetings" | "pod", asked: Promise<T>, set: (found: T) => void, none: T) =>
      void asked.catch(() => none).then((found) => {
        if (controller.signal.aborted) return;
        set(found); setAnswered((was) => ({ ...was, [name]: true }));
      });
    part("people", listCohortPeople(cohortId, controller.signal), setPeople, []);
    part("meetings", readMyMeetings(cohortId, controller.signal), setMeetings, []);
    part("pod", readPodStanding(cohortId, controller.signal), setPod, null);
    return () => controller.abort();
  }, [cohortId, back]);
  useEffect(() => {
    const late = setTimeout(() => setAnswered((was) => ({ ...was, late: true })), LAID_BY_MS);
    return () => clearTimeout(late);
  }, []);
  const laid = Boolean(answered.late || (saidKnown && answered.people && answered.meetings && answered.talk));
  const footLaid = Boolean(laid && (answered.late || answered.pod));

  const look = async (momentId: string): Promise<Opened> => {
    let unread = false;
    const none = <T,>(nothing: T) => () => { unread = true; return nothing; };
    const [saves, after] = await Promise.all([
      listCohortSaves(cohortId, momentId).catch(none([] as ApiCohortSave[])),
      readCohortAfter(cohortId, momentId).catch(none(null)),
    ]);
    return { momentId, saves, after: after?.ended ? after : null, ...(unread ? { unread } : {}) };
  };
  const pressed = useRef(false);
  /** A talk they opened that was not the one on then: it stands until they open another. */
  const chosen = useRef<string | null>(null);
  const typedAt = useRef(0);
  /** What is laid down by their own press does not turn the page away from what they pressed. */
  const pressing = useRef(false);
  const top = useRef<HTMLElement>(null);
  const open = (momentId: string) => {
    chosen.current = momentId === momentAt(moments, Date.now())?.id ? null : momentId;
    pressing.current = true; onTurn?.();
    return turnTo(momentId);
  };
  /* THE PAGE STANDS ON THE TALK THAT IS ON (2026-12-29). Left open in one talk
     and come back to in the next, it still stood on the first, and what was
     typed went into that one's note. Come back to, it turns to the talk on
     now, unless they are writing or opened another themselves. */
  const standOnNow = useRef<() => boolean>(() => false);
  standOnNow.current = () => {
    const now = momentAt(moments, Date.now())?.id;
    if (!now || now === shown.current || (chosen.current && chosen.current === shown.current)) return false;
    if (Date.now() - typedAt.current < WRITING_MS && top.current?.contains(document.activeElement) && document.activeElement?.matches("textarea")) return false;
    void turnTo(now);
    return true;
  };
  const laidMoments = useRef(moments);
  useEffect(() => {
    if (laidMoments.current === moments) return;
    laidMoments.current = moments;
    if (!pressing.current) standOnNow.current();
    pressing.current = false;
  }, [moments]);
  const turnTo = async (momentId: string) => {
    pressed.current = true; setLineInCohort(false); setAll(false); setLit([]); setOut([]); setInto([]);
    /* The press is answered at once: the talk and its note stand, and what
       was put in it follows. The page goes to its title, because it was the
       person who asked for another talk. */
    setOpened({ momentId, saves: [], after: null, waiting: true });
    requestAnimationFrame(() => { top.current?.scrollIntoView?.({ block: "start" }); top.current?.focus?.({ preventScroll: true }); });
    const seen = await look(momentId);
    setOpened((current) => (current?.momentId === momentId ? seen : current));
  };
  /* What it says is what the server answered: a press that did not go through
     says so under its own card, and goes by itself from any page (kept on the
     device, `cohort-placement`). Going in and not there yet is shown public
     too, so it can be taken back; made private and not gone, it still IS. */
  const about = (id: string) => ({ what: "save", groupId: cohortId, id } as const);
  const placing = useKeptPresses(scope, ({ press: one, now }) => {
    if (now !== "landed" || one.what !== "save" || one.groupId !== cohortId) return;
    setOut((was) => one.in ? was.filter((id) => id !== one.id) : [...was, one.id]);
    setInto((was) => one.in ? [...was, one.id] : was.filter((id) => id !== one.id));
  });
  useSendsKeptPresses(scope);
  const goingIn = (id: string) => { const kept = pressKept(scope, keyOf(about(id))); return kept?.what === "save" && kept.in; };
  const setPublic = (id: string, momentId: string, to: boolean) => press(scope, to ? { ...about(id), in: true, momentId } : { ...about(id), in: false });
  const leave = async () => {
    if (!leaving) { setLeaving(true); return; }
    /* Leaving is never sent again by itself: it is asked for again. */
    setNotLeft(false);
    try { await leaveCohort(cohortId); } catch { setLeaving(false); setNotLeft(true); return; }
    forgetCohortMembership();
    onLeft();
  };
  const me = people.find((person) => person.me);
  const whenOf = (moment: ApiCohortMoment) => `${dayIn(Date.parse(moment.startsAt), timezone, locale)} ${timeIn(Date.parse(moment.startsAt), timezone, locale)}`;
  /* Opened once, on the latest talk anyone kept something from: what
     classmates kept is what the student came for. Three back at most; if none
     has anything, the latest. Before the first, none. A press made meanwhile
     wins. */
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current) return;
    landed.current = true;
    void (async () => {
      let first: Opened | null = null;
      /* DURING A TALK IT IS THAT TALK (2026-12-28): its note is what the
         student opened the page for, whatever classmates have put in. */
      if (onNow) {
        setOpened({ momentId: onNow, saves: [], after: null, waiting: true });
        const seen = await look(onNow); if (!pressed.current) setOpened(seen); return;
      }
      /* All three are looked at together and judged in their order: an empty
         latest talk no longer makes the page wait for one after another. */
      for (const found of talksBegun(moments, Date.now()).slice(0, 3).map((talk) => look(talk.id))) {
        const seen = await found;
        if (pressed.current) return;
        first ??= seen;
        if (holds(seen)) { first = seen; break; }
      }
      if (first) setOpened(first);
    })().finally(() => setAnswered((was) => ({ ...was, talk: true })));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the place opens
  }, []);

  const inside = (moment: ApiCohortMoment, seen: Opened) => {
    const others = seen.after ? seen.after.others : seen.saves.filter((save) => !save.mine);
    const placed = seen.saves.filter((save) => save.mine);
    const wordless = (kind: ApiCohortSave["kind"]) => say(kind ? KINDS[kind] : "cohortOnlyTheTime");
    const mine: MineHere[] = [
      ...(seen.after?.mine ?? []).map((mark): MineHere => ({ id: mark.inspirationId, text: mark.text, empty: wordless(placed.find((save) => save.inspirationId === mark.inspirationId)?.kind ?? null), quote: mark.quote, quoteKo: mark.quoteKo, alsoBy: mark.alsoBy, inCohort: goingIn(mark.inspirationId) || (!out.includes(mark.inspirationId) && (into.includes(mark.inspirationId) || placed.some((save) => save.inspirationId === mark.inspirationId))) })),
      ...placed.filter((save) => !seen.after?.mine.some((mark) => mark.inspirationId === save.inspirationId)).map((save): MineHere => ({ id: save.inspirationId, text: save.text, empty: wordless(save.kind), alsoBy: [], inCohort: goingIn(save.inspirationId) || !out.includes(save.inspirationId) })),
    ].filter((one) => one.inCohort || out.includes(one.id) || one.quote || one.alsoBy.length || !lit.includes(one.id));
    const note = moment.removed || Date.parse(moment.startsAt) <= Date.now() ? (
      <MomentNote key={moment.id} scope={scope} momentId={moment.id} groupId={cohortId} locale={locale} inCohort={lineInCohort} onlyWritten={moment.id !== onNow} onMarked={() => setLineInCohort(false)}
        /* A LINE MADE PUBLIC SAYS SO (rehearsal, 2026-12-28): the choice goes back to Private for the next line,
           and nothing on the page said this one was public until the page was opened again. The talk is looked at
           again, and it stands under the note with its word. */
        onLanded={(inCohort) => { if (inCohort) void look(moment.id).then((seen) => setOpened((now) => (now?.momentId === moment.id ? seen : now))); }} onLit={setLit}
        beside={<PublicChoice on={lineInCohort} onChange={setLineInCohort} scope={scope} locale={locale} />} />
    ) : null;
    return (
      <div className="waka-cohort-opened">
        {note}
        {onNow ? said : null}
        {!laid ? null : <>
        {seen.waiting ? <p className="waka-cohort-saver" role="status" data-talk-waiting><WorkingLights words={say("loading")} /></p> : null}
        {!seen.waiting && !holds(seen) && moment.id !== onNow && !moment.removed ? <p className="waka-cohort-saver" data-talk-empty>{say(seen.unread ? "worldReadsItself" : "cohortTalkEmpty")}</p> : null}
        {mine.length ? (
          <div className="waka-week-part">
          <h3 className="waka-week-head">{say("cohortAfterMine")}</h3>
          <ul className="waka-cohort-saves" data-mine>
            {mine.map((one) => (
              <li key={one.id}>
                <SaveWords text={one.text} empty={one.empty} />
                {one.quote ? (
                  <div className="waka-cohort-quote" data-quote>
                    <span className="waka-cohort-saver">{say("cohortSpeakerSaid")}</span>
                    <p lang={textLang(one.quote)}>{one.quote}</p>
                    {one.quoteKo ? <p lang="ko">{one.quoteKo}</p> : null}
                  </div>
                ) : null}
                <WhoElse people={one.alsoBy} locale={locale} />
                <PublicChoice on={one.inCohort} onChange={(to) => setPublic(one.id, moment.id, to)} scope={scope} locale={locale} />
                <PressSaid said={placing(keyOf(about(one.id)))} locale={locale} />
              </li>
            ))}
          </ul>
          </div>
        ) : null}
        {others.length ? (
          <div className="waka-week-part" data-others>
            <h3 className="waka-week-head">{say("cohortClassmatesKept")}</h3>
            <ul className="waka-cohort-saves">
              {(all ? others : others.slice(0, MORE_AFTER)).map((save) => (
                <li key={save.inspirationId}>
                  <span className="waka-cohort-saver" lang={textLang(save.saver.name)}>{save.saver.name}</span>
                  <SaveWords text={save.text} empty={wordless(save.kind)} />
                </li>
              ))}
            </ul>
            {others.length > MORE_AFTER && !all ? <button type="button" className="waka-back-act" data-act="more" onClick={() => setAll(true)}>{say("worldMoreInspirations")}</button> : null}
          </div>
        ) : null}
        </>}
      </div>
    );
  };
  /* The one they are on stands though it came off the schedule meanwhile: it is
     not taken from under them, and it says so. */
  const last = useRef<ApiCohortMoment | null>(null);
  const found = opened ? moments.find((moment) => moment.id === opened.momentId) ?? null : null;
  if (found) last.current = found;
  const here = found ?? (opened && last.current?.id === opened.momentId ? { ...last.current, removed: true } : null);
  const rest = moments.filter((moment) => moment.id !== here?.id);
  const meet = laid && me && !me.organizer && meetings.length ? <MeetPart key={back} scope={scope} cohortId={cohortId} locale={locale} read={meetings} /> : null;

  return (
    <section className="waka-cohort-place" data-cohort-place>
      {onNow ? null : said}
      {onNow ? null : meet}
      {here && opened && (laid || onNow) ? (
        <article ref={top} tabIndex={-1} className="waka-week-talk" data-moment={here.id} data-opened onInput={() => { typedAt.current = Date.now(); }}>
          {/* The organizer took it off, and what this person wrote in it is still theirs (2026-12-29). */}
          <p className="waka-cohort-when" data-off={here.removed || undefined}>{here.removed ? say("weekTalkOff") : whenOf(here)}</p>
          <h2 className="waka-week-title" lang={textLang(here.title)}>{here.title}</h2>
          {inside(here, opened)}
        </article>
      ) : null}
      {onNow ? meet : null}
      {laid && rest.length ? (
        <div className="waka-week-part" data-talks>
          <h3 className="waka-week-head">{say(here ? "weekOtherTalks" : "weekTalks")}</h3>
          <ul className="waka-week-list">
            {rest.map((moment) => (
              <li key={moment.id} data-moment={moment.id}>
                <button type="button" className="waka-cohort-moment" onClick={() => void open(moment.id)}>
                  <span lang={textLang(moment.title)}>{moment.title}</span>
                  <span className="waka-cohort-when">{moment.removed ? say("weekTalkOff") : whenOf(moment)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {!laid || moments.length ? null : <p className="waka-week-none" data-no-talks>{say("weekNoTalks")}</p>}
      {footLaid ? <div className="waka-cohort-foot">
      {me && !me.organizer && pod ? <PodPart key={back} scope={scope} cohortId={cohortId} locale={locale} read={pod} /> : null}
      {people.length ? (
        <div className="waka-week-list" data-people>
          <button type="button" className="waka-cohort-moment" data-act="people" aria-expanded={everyone} onClick={() => setEveryone(!everyone)}>{say("cohortPeople")}</button>
          <ul className="waka-who-else" hidden={!everyone}>
            {people.map((person) => (
              <li key={person.profileId} className="waka-who-else-name" style={{ ["--who-hue" as string]: String(person.hue) }} lang={textLang(person.name)}>{person.name}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {me && !me.organizer ? (
        <button type="button" className="waka-back-act waka-cohort-leave" data-act="leave" onClick={() => void leave()}>
          {say(leaving ? "cohortLeaveConfirm" : "cohortLeave")}
        </button>
      ) : null}
      {notLeft && !leaving ? <PressSaid said="worldPressAgain" locale={locale} /> : null}
      </div> : null}
    </section>
  );
}
