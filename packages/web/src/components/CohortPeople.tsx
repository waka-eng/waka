/**
 * `/together/c/:groupId/people` — People, meetings, pods, and leaving.
 *
 * Answers one question: who is here with me?
 * - Someone to meet (if suggested)
 * - Your pod / Put me in a pod (with a 1-line plain explanation)
 * - Everyone's names, open by default (never a count)
 * - Leave the program at the foot (two presses, non-organizers only)
 */
import { useEffect, useState } from "react";

import { useAgainByItself, usePressesGo } from "../lib/again-by-itself";
import {
  answerPodStep,
  leaveCohort,
  listCohortPeople,
  readMyMeetings,
  readPodStanding,
  setPodMet,
  type ApiCohortPerson,
  type ApiMeeting,
  type ApiMeetingAnswer,
  type ApiPodStanding,
} from "../lib/api/cohorts";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { keepPress, keyOf, pressKept, useKeptPresses, useSendsKeptPresses, type KeptPress } from "../lib/cohort-placement";
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { SurfaceHeader } from "./SurfaceHeader";

function PressSaid({ said, locale }: { said: Parameters<typeof t>[1] | null; locale: SupportedLocale }) {
  return said ? <p className="waka-cohort-saver" role="status" data-press-waits>{t(locale, said)}</p> : null;
}

const press = (scope: ProfileStorageScope, one: KeptPress) => void keepPress(scope, one).catch(() => undefined);

function PodPart({ scope, cohortId, locale, read }: { scope: ProfileStorageScope; cohortId: string; locale: SupportedLocale; read: ApiPodStanding }) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [standing, setStanding] = useState(read);
  const mine = { what: "pod", groupId: cohortId, id: "" } as const;
  const key = keyOf(mine);
  const kept = pressKept(scope, key);
  const [city, setCity] = useState((kept?.what === "pod" && kept.city) || (read.city ?? ""));
  const [asking, setAsking] = useState(kept !== null);
  const said = useKeptPresses(scope, (news) => {
    if (news.now !== "landed" || news.press.what !== "pod" || keyOf(news.press) !== key) return;
    if (news.press.in) setStanding(news.result as ApiPodStanding);
    else {
      setStanding((now) => ({ ...now, optedIn: false, pod: null }));
      setAsking(false);
    }
  });
  const yes = () => press(scope, { ...mine, in: true, city: city.trim() || null });
  const no = () => press(scope, { ...mine, in: false });
  const here = usePressesGo();
  const step = (answer: "done" | "not_for_me") => here.go("step", async () => setStanding(await answerPodStep(cohortId, answer, scope.profileId)));
  const met = (now: boolean, how?: "in_person" | "online") => here.go("met", async () => setStanding(await setPodMet(cohortId, now, how, scope.profileId)));
  const trouble = <PressSaid said={said(key)} locale={locale} />;

  if (standing.pod) {
    return (
      <div className="waka-week-part" data-pod>
        <h2 className="waka-week-head">{say("cohortPodLabel")}</h2>
        <div className="waka-week-card">
          {standing.pod.line ? <p className="waka-cohort-save-words" lang={textLang(standing.pod.line)}>{standing.pod.line}</p> : null}
          <ul className="waka-who-else">
            {standing.pod.members.map((person) => (
              <li key={person.profileId} className="waka-who-else-name" style={{ ["--who-hue" as string]: String(person.hue) }} lang={textLang(person.name)}>
                {person.name}
              </li>
            ))}
          </ul>
          <div className="waka-week-acts">
            {standing.pod.met ? (
              <button type="button" className="waka-back-act" data-act="pod-met" aria-pressed="true" onClick={() => void met(false)}>
                {say(standing.pod.metHow === "online" ? "cohortPodMetOnline" : standing.pod.metHow === "in_person" ? "cohortPodMetInPerson" : "cohortPodMet")}
              </button>
            ) : (
              <>
                <button type="button" className="waka-back-act" data-act="pod-met" data-how="in_person" aria-pressed="false" onClick={() => void met(true, "in_person")}>
                  {say("cohortPodMetInPerson")}
                </button>
                <button type="button" className="waka-back-act" data-act="pod-met" data-how="online" aria-pressed="false" onClick={() => void met(true, "online")}>
                  {say("cohortPodMetOnline")}
                </button>
              </>
            )}
          </div>
          <PressSaid said={here.said("met")} locale={locale} />
        </div>
        {standing.pod.step ? (
          <div className="waka-week-card" data-pod-step>
            <span className="waka-cohort-saver">{say("cohortPodStepLabel")}</span>
            <p className="waka-cohort-save-words" lang={textLang(standing.pod.step.body)}>{standing.pod.step.body}</p>
            <div className="waka-week-acts">
              <button type="button" className="waka-back-act" data-act="step-done" aria-pressed={standing.pod.step.answer === "done"} onClick={() => void step("done")}>
                {say("cohortPodStepDone")}
              </button>
              <button type="button" className="waka-back-act" data-act="step-not-for-us" aria-pressed={standing.pod.step.answer === "not_for_me"} onClick={() => void step("not_for_me")}>
                {say("cohortPodStepNot")}
              </button>
            </div>
            <PressSaid said={here.said("step")} locale={locale} />
          </div>
        ) : null}
        {trouble}
        <button type="button" className="waka-back-act waka-week-quiet" data-act="pod-no" onClick={no}>
          {say("cohortPodNo")}
        </button>
      </div>
    );
  }

  if (!standing.optedIn && !asking) {
    return (
      <div className="waka-week-part">
        <div className="waka-week-list">
          <button type="button" className="waka-cohort-moment" data-act="pod-open" aria-expanded={false} onClick={() => setAsking(true)}>
            <span>{say("cohortPodAsk")}</span>
            <span className="waka-cohort-when">{say("cohortPodPlain")}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="waka-week-card" data-pod-ask>
      {standing.optedIn ? (
        <>
          <p className="waka-cohort-save-words" role="status" data-pod-waiting>{say("cohortPodWaiting")}</p>
          <div className="waka-week-acts">
            <button type="button" className="waka-back-act waka-week-quiet" data-act="pod-no" onClick={no}>
              {say("cohortPodNo")}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="waka-cohort-saver">{say("cohortPodPlain")}</p>
          <input
            className="field-input waka-week-city"
            value={city}
            maxLength={80}
            aria-label={say("cohortPodCity")}
            placeholder={say("cohortPodCity")}
            lang={textLang(city)}
            onChange={(event) => setCity(event.target.value)}
          />
          <div className="waka-week-acts">
            <button type="button" autoFocus className="waka-back-act waka-week-yes" data-act="pod-yes" onClick={yes}>
              {say("cohortPodAsk")}
            </button>
            {kept?.what === "pod" && kept.in ? (
              <button type="button" className="waka-back-act waka-week-quiet" data-act="pod-no" onClick={no}>
                {say("cohortPodNo")}
              </button>
            ) : null}
          </div>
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
  const said = useKeptPresses(scope, (news) => {
    if (news.now !== "landed" || news.press.what !== "meeting") return;
    const next = (news.result as ApiMeeting[]).find((one) => one.id === news.press.id);
    if (next) setMeetings((now) => now.map((one) => (one.id === next.id ? next : one)));
  });
  if (!meetings.length) return null;
  const answer = (id: string, now: ApiMeetingAnswer) => press(scope, { ...about(id), answer: now });
  return (
    <div className="waka-week-part" data-meetings>
      <h2 className="waka-week-head">{say("cohortMeetLabel")}</h2>
      <ul className="waka-cohort-meetings">
        {meetings.map((meeting) => (
          <li key={meeting.id} className="waka-week-card" data-meeting={meeting.id}>
            <span className="waka-who-else-name" style={{ ["--who-hue" as string]: String(meeting.with.hue) }} lang={textLang(meeting.with.name)}>
              {meeting.with.name}
            </span>
            {meeting.both ? (
              <p className="waka-cohort-saver" role="status" data-both>{say("cohortMeetBoth")}</p>
            ) : (
              <div className="waka-week-acts">
                <button type="button" className="waka-back-act" data-act="keep-talking" aria-pressed={meeting.mine === "keep_talking"} onClick={() => answer(meeting.id, "keep_talking")}>
                  {say("cohortMeetKeep")}
                </button>
                <button type="button" className="waka-back-act" data-act="not-now" aria-pressed={meeting.mine === "not_now"} onClick={() => answer(meeting.id, "not_now")}>
                  {say("cohortMeetNotNow")}
                </button>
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

export function CohortPeople({
  scope,
  cohortId,
  locale,
  onBack,
  onLeft,
}: {
  scope: ProfileStorageScope;
  cohortId: string;
  locale: SupportedLocale;
  onBack: () => void;
  onLeft: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [people, setPeople] = useState<ApiCohortPerson[]>([]);
  const [meetings, setMeetings] = useState<ApiMeeting[]>([]);
  const [pod, setPod] = useState<ApiPodStanding | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [notLeft, setNotLeft] = useState(false);
  const [back, setBack] = useState(0);

  useSendsKeptPresses(scope);
  useAgainByItself(!people.length, () => setBack((n) => n + 1));

  useEffect(() => {
    const controller = new AbortController();
    void listCohortPeople(cohortId, controller.signal)
      .catch(() => [] as ApiCohortPerson[])
      .then((found) => { if (!controller.signal.aborted) setPeople(found); });
    void readMyMeetings(cohortId, controller.signal)
      .catch(() => [] as ApiMeeting[])
      .then((found) => { if (!controller.signal.aborted) setMeetings(found); });
    void readPodStanding(cohortId, controller.signal)
      .catch(() => null)
      .then((found) => { if (!controller.signal.aborted) setPod(found); });
    return () => controller.abort();
  }, [cohortId, back]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      onBack();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onBack]);

  const me = people.find((person) => person.me);

  const leave = async () => {
    if (!leaving) { setLeaving(true); return; }
    setNotLeft(false);
    try { await leaveCohort(cohortId); } catch { setLeaving(false); setNotLeft(true); return; }
    forgetCohortMembership();
    onLeft();
  };

  return (
    <main className="waka-cohort-week" lang={locale === "ko-KR" ? "ko" : "en"} data-cohort-people data-held-scroller>
      <div className="waka-week-column">
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/together/c/${cohortId}/people`} />
        <h1 className="waka-together-title">{say("cohortPeople")}</h1>

        {me && !me.organizer && meetings.length ? <MeetPart key={`m-${back}`} scope={scope} cohortId={cohortId} locale={locale} read={meetings} /> : null}
        {me && !me.organizer && pod ? <PodPart key={`p-${back}`} scope={scope} cohortId={cohortId} locale={locale} read={pod} /> : null}

        {people.length ? (
          <div className="waka-week-part" data-people>
            <ul className="waka-who-else">
              {people.map((person) => (
                <li
                  key={person.profileId}
                  className="waka-who-else-name"
                  style={{ ["--who-hue" as string]: String(person.hue) }}
                  lang={textLang(person.name)}
                >
                  {person.name}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {me && !me.organizer ? (
          <div className="waka-cohort-foot">
            <button type="button" className="waka-back-act waka-cohort-leave" data-act="leave" onClick={() => void leave()}>
              {say(leaving ? "cohortLeaveConfirm" : "cohortLeave")}
            </button>
            {notLeft && !leaving ? <PressSaid said="worldPressAgain" locale={locale} /> : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}
