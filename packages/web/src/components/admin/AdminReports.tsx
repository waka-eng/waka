/**
 * `/admin/reports`: what people reported, for the two who read it
 * (docs/goals/people-you-share-it-with.md, rule 4).
 *
 * One list, the oldest first. Each says why it was reported, what the two of them
 * said, and offers three acts. An act cannot be taken back and takes the words with
 * it, so each asks once more, in words that say what it will do. A talk that ended
 * already, or a person who is gone, is said in a line in the act's place.
 *
 * Nobody is named: a reader decides on what was said. To anybody who may not read
 * these the server says there is no such page, and so does this.
 */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { ApiError } from "../../lib/api/http";
import { dealWithPeopleReport, fetchPeopleReports, type ApiPeopleReport, type PeopleReportAct } from "../../lib/api/people-reports";
import { t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { useDelayedPending } from "../../lib/use-delayed-pending";
import { noteStamp } from "../../lib/words";
import { Door } from "../Door";
import { SurfaceHeader } from "../SurfaceHeader";

type Key = Parameters<typeof t>[1];
const REASON: Record<ApiPeopleReport["reason"], Key> = { unkind: "reportsReasonUnkind", pushing: "reportsReasonPushing", minor: "reportsReasonMinor", scam: "reportsReasonScam", other: "reportsReasonOther" };
const ACTS: Record<PeopleReportAct, { press: Key; sure: Key }> = {
  nothing: { press: "reportsNothing", sure: "reportsNothingSure" },
  ended: { press: "reportsEnd", sure: "reportsEndSure" },
  stopped: { press: "reportsStop", sure: "reportsStopSure" },
};

function Report({ report, locale, onDealt, onGone }: { report: ApiPeopleReport; locale: SupportedLocale; onDealt: () => void; onGone: () => void }): JSX.Element {
  const say = (key: Key) => t(locale, key), who = (by: "reported" | "reporter") => say(by === "reported" ? "reportsReported" : "reportsReporter");
  const [asked, setAsked] = useState<PeopleReportAct | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failed, setFailed] = useState(false);
  const { copy } = report;
  const deal = async (act: PeopleReportAct) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await dealWithPeopleReport(report.id, act);
      onDealt();
    } catch (error) {
      /* Dealt with by the other reader, or not as it was when this was read: the list says how it is now. */
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) onGone();
      else setFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return (
    <li className="waka-console-pod" data-report={report.id}>
      <p className="waka-console-pod-names" data-report-reason>{say(REASON[report.reason])}</p>
      <p className={report.late ? "waka-bc-error" : "waka-cohort-saver"} data-report-late={report.late}>
        {noteStamp(Date.parse(report.at), Date.now(), locale)}{report.late ? ` · ${say("reportsLate")}` : ""}
      </p>
      <dl className="waka-report-words">
        {report.words ? <><dt>{say("reportsWhy")}</dt><dd lang={textLang(report.words)}>{report.words}</dd></> : null}
        {copy.line ? <><dt>{say("reportsLine")}</dt><dd lang={textLang(copy.line)}>{copy.line}</dd></> : null}
        {copy.topic ? <><dt>{say("reportsTopic")}</dt><dd lang={textLang(copy.topic)}>{copy.topic}</dd></> : null}
        {[...(copy.answers ?? []), ...(copy.said ?? [])].map((one, at) => (
          <div key={at} data-by={one.by}><dt>{who(one.by)}</dt><dd lang={textLang(one.body)}>{one.body}</dd></div>
        ))}
      </dl>
      {report.empty ? <p className="waka-cohort-saver" data-report-empty>{say("reportsEmpty")}</p> : asked ? (
        <div className="waka-bc-confirm" role="status" data-report-sure={asked}>
          <p className="waka-bc-error">{say(ACTS[asked].sure)}</p>
          <div className="waka-console-row">
            <button type="button" className="waka-console-button" data-act="report-sure" aria-busy={busy || undefined} disabled={busy} onClick={() => void deal(asked)}>{say(ACTS[asked].press)}</button>
            <button type="button" className="waka-console-button" disabled={busy} onClick={() => { setAsked(null); setFailed(false); }}>{say("broadcastCancelEdit")}</button>
          </div>
          {failed ? <p className="waka-bc-error" role="alert">{say("worldPressAgain")}</p> : null}
        </div>
      ) : (
        <>
          {report.talk === "over" ? <p className="waka-cohort-saver" data-report-talk="over">{say("reportsTalkOver")}</p> : null}
          {report.person !== "can" ? <p className="waka-cohort-saver" data-report-person={report.person}>{say(report.person === "gone" ? "reportsPersonGone" : "reportsPersonAlready")}</p> : null}
          <div className="waka-console-row">
            {(["nothing", ...(report.talk === "open" ? ["ended"] : []), ...(report.person === "can" ? ["stopped"] : [])] as PeopleReportAct[]).map((act) => (
              <button key={act} type="button" className="waka-console-button" data-act={`report-${act}`} onClick={() => setAsked(act)}>{say(ACTS[act].press)}</button>
            ))}
          </div>
        </>
      )}
    </li>
  );
}

export function AdminReports({ locale, onBack }: { locale: SupportedLocale; onBack: () => void }): JSX.Element {
  const say = (key: Key) => t(locale, key);
  const [phase, setPhase] = useState<"loading" | "ready" | "closed" | "unread">("loading");
  const [reports, setReports] = useState<ApiPeopleReport[]>([]);
  const [more, setMore] = useState(false);
  const [unreadable, setUnreadable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const showLoading = useDelayedPending(phase === "loading", 200);
  useEffect(() => {
    const controller = new AbortController();
    void fetchPeopleReports(controller.signal)
      .then((found) => {
        if (controller.signal.aborted) return;
        setReports(found.reports);
        setMore(found.more);
        setUnreadable(found.unreadable);
        setPhase("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setPhase(error instanceof ApiError && (error.status === 404 || error.status === 403) ? "closed" : "unread");
      });
    return () => controller.abort();
  }, [attempt]);
  const readAgain = () => setAttempt((n) => n + 1);

  if (phase === "closed") {
    return <Door lang={locale === "ko-KR" ? "ko" : "en"} say={{ key: "reports-closed", line: say("reportsClosed") }}
      act={<Link to="/" className="onb-peb onb-peb--lit" data-act="go-home">{say("cohortJoinContinue")}</Link>} />;
  }
  return (
    <main className="waka-page waka-console" data-admin-reports data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture="/admin/reports" />
      <h1 className="waka-console-title">{say("reportsTitle")}</h1>
      {phase === "loading" ? (
        <p className={showLoading ? "waka-cohort-saver" : "sr-only"} role="status" data-admin-reports-loading>
          {say("worldStillTrying")}
        </p>
      ) : null}
      {phase === "unread" ? (
        <>
          <p className="waka-cohort-saver" role="status">{say("notReached")}</p>
          <button type="button" className="waka-console-button" onClick={readAgain}>{say("worldRetry")}</button>
        </>
      ) : null}
      {phase === "ready" ? (
        <>
          {unreadable ? <p className="waka-bc-error" data-reports-unreadable>{say("reportsUnreadable")} {say("reportsUnreadableNext")}</p> : null}
          {reports.length || !unreadable ? <p className="waka-cohort-saver" data-reports-explain>{say(reports.length ? "reportsExplain" : "reportsNone")}</p> : null}
          <ul className="waka-report-list">
            {reports.map((report) => (
              <Report key={report.id} report={report} locale={locale} onGone={readAgain}
                onDealt={() => { setReports((all) => all.filter((one) => one.id !== report.id)); if (more) readAgain(); }} />
            ))}
          </ul>
        </>
      ) : null}
    </main>
  );
}
