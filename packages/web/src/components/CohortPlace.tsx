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
 * WHAT IS FIRST (2026-12-25): someone to meet, then the talks by day with the
 * latest one open, then the pod, then everyone. The long list of names stood
 * above the one name that asks for something.
 *
 * WHAT WAITS (2026-12-25, "too messy"): the people and the pod's city field
 * each stood open at the foot of every visit. Now each is one quiet line
 * until pressed. Leaving is never folded: the notice promises it any time.
 *
 * Meetings (Phase 9): WAKA names a classmate to meet in person, someone who
 * kept the same rare things. After meeting, one press: keep talking, or not
 * now. Only I see my press; the other person sees nothing of it unless BOTH
 * said keep talking, and then both see that, and only that.
 */
import { Fragment, useEffect, useRef, useState } from "react";

import {
  answerMeeting, answerPodStep, leaveCohort, listCohortPeople, listCohortSaves, readCohortAfter, readMyMeetings, readPodStanding, sayNoToPod, sayYesToPod, setPodMet, takeOutOfCohort,
  type ApiCohortAfter, type ApiCohortMoment, type ApiCohortPerson, type ApiCohortSave, type ApiMeeting, type ApiMeetingAnswer, type ApiPodStanding,
} from "../lib/api/cohorts";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { t, type SupportedLocale } from "../lib/i18n";
import { linkWords } from "../lib/link-words";
import { textLang } from "../lib/text-lang";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { momentAt, talksBegun } from "../lib/week-moment";
import { dayIn, timeIn } from "../lib/words";
import { MomentNote } from "./MomentNote";
import { WhoElse } from "./WhoElse";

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

interface Opened { momentId: string; saves: ApiCohortSave[]; after: ApiCohortAfter | null }
const holds = ({ saves, after }: Opened) => Boolean(saves.length || after?.mine.length || after?.others.length);

function PodPart({ cohortId, locale }: { cohortId: string; locale: SupportedLocale }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [standing, setStanding] = useState<ApiPodStanding | null>(null);
  const [city, setCity] = useState("");
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void readPodStanding(cohortId, controller.signal).then((read) => { setStanding(read); setCity(read.city ?? ""); }).catch(() => setStanding(null));
    return () => controller.abort();
  }, [cohortId]);
  if (!standing) return null;
  const yes = async () => { try { setStanding(await sayYesToPod(cohortId, city.trim() || null)); } catch { /* the press stays available */ } };
  /* A no also takes them out of the pod they sit in: the yes was the consent. */
  const no = async () => { try { await sayNoToPod(cohortId); setStanding({ ...standing, optedIn: false, pod: null }); setAsking(false); } catch { /* the press stays available */ } };
  const step = async (answer: "done" | "not_for_me") => { try { setStanding(await answerPodStep(cohortId, answer)); } catch { /* the press stays available */ } };
  const met = async (now: boolean, how?: "in_person" | "online") => { try { setStanding(await setPodMet(cohortId, now, how)); } catch { /* the press stays available */ } };
  if (standing.pod) {
    return (
      <div className="waka-became-part" data-pod>
        <span className="waka-became-what">{say("cohortPodLabel")}</span>
        {standing.pod.line ? <p className="waka-cohort-save-words" lang={textLang(standing.pod.line)}>{standing.pod.line}</p> : null}
        <ul className="waka-who-else">
          {standing.pod.members.map((person) => (
            <li key={person.profileId} className="waka-who-else-name" style={{ ["--who-hue" as string]: String(person.hue) }} lang={textLang(person.name)}>{person.name}</li>
          ))}
        </ul>
        {/* WE MET TODAY, IN PERSON OR ONLINE: one press either way ("groups
            last without living in the same place" is read from which).
            Pressed, the one that was pressed stands; pressing it takes it back. */}
        {standing.pod.met ? (
          <button type="button" className="waka-back-act" data-act="pod-met" aria-pressed="true" onClick={() => void met(false)}>
            {say(standing.pod.metHow === "online" ? "cohortPodMetOnline" : standing.pod.metHow === "in_person" ? "cohortPodMetInPerson" : "cohortPodMet")}</button>
        ) : (
          <div className="waka-back-reading-row">
            <button type="button" className="waka-back-act" data-act="pod-met" data-how="in_person" aria-pressed="false" onClick={() => void met(true, "in_person")}>{say("cohortPodMetInPerson")}</button>
            <button type="button" className="waka-back-act" data-act="pod-met" data-how="online" aria-pressed="false" onClick={() => void met(true, "online")}>{say("cohortPodMetOnline")}</button>
          </div>
        )}
        {standing.pod.step ? (
          <div className="waka-cohort-pod-step" data-pod-step>
            <span className="waka-became-what">{say("cohortPodStepLabel")}</span>
            <p className="waka-cohort-save-words" lang={textLang(standing.pod.step.body)}>{standing.pod.step.body}</p>
            <div className="waka-back-reading-row">
              <button type="button" className="waka-back-act" data-act="step-done" aria-pressed={standing.pod.step.answer === "done"} onClick={() => void step("done")}>{say("cohortPodStepDone")}</button>
              <button type="button" className="waka-back-act" data-act="step-not-for-us" aria-pressed={standing.pod.step.answer === "not_for_me"} onClick={() => void step("not_for_me")}>{say("cohortPodStepNot")}</button>
            </div>
          </div>
        ) : null}
        <button type="button" className="waka-back-act" data-act="pod-no" onClick={() => void no()}>{say("cohortPodNo")}</button>
      </div>
    );
  }
  if (!standing.optedIn && !asking) return (
    <button type="button" className="waka-back-act" data-act="pod-open" aria-expanded={false} onClick={() => setAsking(true)}>{say("cohortPodAsk")}</button>
  );
  return (
    <div className="waka-became-part" data-pod-ask>
      <span className="waka-became-what">{say("cohortPodLabel")}</span>
      {standing.optedIn ? (
        <>
          <p className="waka-cohort-saver" role="status" data-pod-waiting>{say("cohortPodWaiting")}</p>
          <button type="button" className="waka-back-act" data-act="pod-no" onClick={() => void no()}>{say("cohortPodNo")}</button>
        </>
      ) : (
        <>
          <input className="field-input" value={city} maxLength={80} aria-label={say("cohortPodCity")} placeholder={say("cohortPodCity")} lang={textLang(city)}
            onChange={(event) => setCity(event.target.value)} />
          {/* the city is optional, so the keyboard stays down: the yes has the focus */}
          <button type="button" autoFocus className="waka-back-act" data-act="pod-yes" onClick={() => void yes()}>{say("cohortPodAsk")}</button>
        </>
      )}
    </div>
  );
}

function MeetPart({ cohortId, locale }: { cohortId: string; locale: SupportedLocale }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [meetings, setMeetings] = useState<ApiMeeting[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void readMyMeetings(cohortId, controller.signal).then(setMeetings).catch(() => setMeetings([]));
    return () => controller.abort();
  }, [cohortId]);
  if (!meetings.length) return null;
  const press = async (meetingId: string, answer: ApiMeetingAnswer) => {
    try { setMeetings(await answerMeeting(cohortId, meetingId, answer)); } catch { /* the press stays available */ }
  };
  return (
    <div className="waka-became-part" data-meetings>
      <span className="waka-became-what">{say("cohortMeetLabel")}</span>
      <ul className="waka-cohort-meetings">
        {meetings.map((meeting) => (
          <li key={meeting.id} className="waka-cohort-meeting" data-meeting={meeting.id}>
            <span className="waka-who-else-name" style={{ ["--who-hue" as string]: String(meeting.with.hue) }} lang={textLang(meeting.with.name)}>{meeting.with.name}</span>
            {meeting.both ? (
              <p className="waka-cohort-saver" role="status" data-both>{say("cohortMeetBoth")}</p>
            ) : (
              <>
                <span className="waka-cohort-saver">{say("cohortMeetAfter")}</span>
                <span className="waka-cohort-meet-presses">
                  <button type="button" className="waka-back-act" data-act="keep-talking" aria-pressed={meeting.mine === "keep_talking"} onClick={() => void press(meeting.id, "keep_talking")}>{say("cohortMeetKeep")}</button>
                  <button type="button" className="waka-back-act" data-act="not-now" aria-pressed={meeting.mine === "not_now"} onClick={() => void press(meeting.id, "not_now")}>{say("cohortMeetNotNow")}</button>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="waka-cohort-saver" data-private>{say("cohortMeetPrivate")}</p>
    </div>
  );
}

export function CohortPlace({ scope, cohortId, moments, timezone, locale, onLeft }: {
  /** Whose notes: a talk's own note stands inside its talk (2026-12-28). Absent, no note is drawn. */
  scope?: ProfileStorageScope;
  cohortId: string; moments: ApiCohortMoment[]; timezone: string; locale: SupportedLocale; onLeft: () => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [people, setPeople] = useState<ApiCohortPerson[]>([]);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [everyone, setEveryone] = useState(false);
  /* A line saved from a talk's note goes in the cohort only when this is
     pressed, and it is this line's only: every save starts private. */
  const [lineInCohort, setLineInCohort] = useState(false);
  const onNow = momentAt(moments, Date.now())?.id ?? null;

  useEffect(() => {
    const controller = new AbortController();
    void listCohortPeople(cohortId, controller.signal).then(setPeople).catch(() => setPeople([]));
    return () => controller.abort();
  }, [cohortId]);

  const look = async (momentId: string): Promise<Opened> => {
    const [saves, after] = await Promise.all([
      listCohortSaves(cohortId, momentId).catch(() => [] as ApiCohortSave[]),
      readCohortAfter(cohortId, momentId).catch(() => null),
    ]);
    return { momentId, saves, after: after?.ended ? after : null };
  };
  const pressed = useRef(false);
  const open = async (momentId: string) => {
    pressed.current = true; setLineInCohort(false);
    setOpened(opened?.momentId === momentId ? null : await look(momentId));
  };
  const takeOut = async (inspirationId: string) => {
    try { await takeOutOfCohort(inspirationId, cohortId); } catch { return; }
    setOpened((current) => current && { ...current, saves: current.saves.filter((save) => save.inspirationId !== inspirationId) });
  };
  const leave = async () => {
    if (!leaving) { setLeaving(true); return; }
    try { await leaveCohort(cohortId); } catch { setLeaving(false); return; }
    forgetCohortMembership();
    onLeft();
  };
  const me = people.find((person) => person.me);
  const dayOf = (moment: ApiCohortMoment) => dayIn(Date.parse(moment.startsAt), timezone, locale);
  /* Opened once, on the latest talk anyone kept something from: what
     classmates kept is what the student came for, and a talk that has only
     just begun has nothing yet. Three back at most; if none has anything, the
     latest. Before the first, none. A press made meanwhile wins. */
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current) return;
    landed.current = true;
    void (async () => {
      let first: Opened | null = null;
      /* DURING A TALK IT IS THAT TALK (2026-12-28): its note is what the
         student opened the page for, whatever classmates have put in. */
      if (onNow) { const seen = await look(onNow); if (!pressed.current) setOpened(seen); return; }
      for (const talk of talksBegun(moments, Date.now()).slice(0, 3)) {
        const seen = await look(talk.id);
        if (pressed.current) return;
        first ??= seen;
        if (holds(seen)) { first = seen; break; }
      }
      if (first) setOpened(first);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the place opens
  }, []);

  return (
    <section className="waka-cohort-place" data-cohort-place>
      {me && !me.organizer ? <MeetPart cohortId={cohortId} locale={locale} /> : null}
      <ul className="waka-cohort-moments">
        {moments.map((moment, at) => (<Fragment key={moment.id}>
          {at === 0 || dayOf(moments[at - 1]!) !== dayOf(moment) ? <li className="waka-became-what waka-cohort-day" data-day>{dayOf(moment)}</li> : null}
          <li data-moment={moment.id}>
            <button type="button" className="waka-cohort-moment" aria-expanded={opened?.momentId === moment.id} onClick={() => void open(moment.id)}>
              <span lang={textLang(moment.title)}>{moment.title}</span><span className="waka-phone-week-when"> · {timeIn(Date.parse(moment.startsAt), timezone, locale)}</span>
            </button>
            {opened?.momentId === moment.id ? (
              <div className="waka-cohort-opened">
                {/* MY NOTE ON THIS TALK, INSIDE THE TALK (2026-12-28). It was
                    the whole of a place called Save. "Save this line" makes
                    a save of the line under the caret; "In the cohort"
                    beside it is that line's choice, off until pressed. */}
                {scope && (moment.id === onNow || Date.parse(moment.startsAt) <= Date.now()) ? (
                  <MomentNote key={moment.id} scope={scope} momentId={moment.id} locale={locale} inCohort={lineInCohort} onlyWritten={moment.id !== onNow} onMarked={() => setLineInCohort(false)}
                    beside={<button type="button" className="waka-compose-cohort" data-act="in-cohort" aria-pressed={lineInCohort} onClick={() => setLineInCohort((on) => !on)}>{say("weekInCohort")}</button>} />
                ) : null}
                {!holds(opened) && moment.id !== onNow ? <p className="waka-cohort-saver" data-talk-empty>{say("cohortTalkEmpty")}</p> : null}
                {opened.after?.mine.length ? (
                  <div className="waka-became-part" data-after-mine>
                    <span className="waka-became-what">{say("cohortAfterMine")}</span>
                    <ul className="waka-cohort-saves">
                      {opened.after.mine.map((mark) => (
                        <li key={mark.inspirationId}>
                          <p className="waka-cohort-save-words" lang={textLang(mark.text)}>{mark.text || say("cohortOnlyTheTime")}</p>
                          {mark.quote ? (
                            <div className="waka-became-part" data-quote>
                              <span className="waka-became-what">{say("cohortSpeakerSaid")}</span>
                              <p className="waka-became-line" lang={textLang(mark.quote)}>{mark.quote}</p>
                              {mark.quoteKo ? <p className="waka-cohort-saver" lang="ko">{mark.quoteKo}</p> : null}
                            </div>
                          ) : null}
                          <WhoElse people={mark.alsoBy} locale={locale} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {(opened.after ? opened.after.others : opened.saves.filter((save) => !save.mine)).length ? (
                  <div className="waka-became-part" data-others>
                    <span className="waka-became-what">{say("cohortClassmatesKept")}</span>
                    <ul className="waka-cohort-saves">
                      {(opened.after ? opened.after.others : opened.saves.filter((save) => !save.mine)).map((save) => (
                        <li key={save.inspirationId}>
                          <SaveWords text={save.text} empty={say(save.kind ? KINDS[save.kind] : "cohortOnlyTheTime")} />
                          <span className="waka-cohort-saver" lang={textLang(save.saver.name)}>{save.saver.name}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {opened.saves.some((save) => save.mine) ? (
                  <div className="waka-became-part" data-mine-in>
                    <span className="waka-became-what">{say("cohortMineIn")}</span>
                    <ul className="waka-cohort-saves">
                      {opened.saves.filter((save) => save.mine).map((save) => (
                        <li key={save.inspirationId}>
                          <SaveWords text={save.text} empty={say(save.kind ? KINDS[save.kind] : "cohortOnlyTheTime")} />
                          <button type="button" className="waka-back-act" data-act="take-out" onClick={() => void takeOut(save.inspirationId)}>{say("cohortTakeOut")}</button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        </Fragment>))}
      </ul>
      <div className="waka-cohort-foot">
      {me && !me.organizer ? <PodPart cohortId={cohortId} locale={locale} /> : null}
      {people.length ? (
        <div data-people>
          <button type="button" className="waka-back-act" data-act="people" aria-expanded={everyone} onClick={() => setEveryone(!everyone)}>{say("cohortPeople")}</button>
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
      </div>
    </section>
  );
}
