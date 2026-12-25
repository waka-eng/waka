/**
 * THE PROGRAM'S RECORDING OF ONE TALK, on the organizer's console (goal
 * `the-week-comes-home`, plan F3, ruling 7). Nothing is sent until the
 * organizer says the speaker agreed. The time the recorder was started is what
 * places each student's mark, so it is asked for; it begins as the talk's own
 * start. Taking it down takes every quote made from it.
 */
import { useState } from "react";

import { takeDownTalkRecording, uploadTalkRecording } from "../lib/api/cohorts";
import { t, type SupportedLocale } from "../lib/i18n";
import { readTalkSound, TALK_ACCEPT } from "../lib/talk-sound";
import { instantOfWallTime } from "../lib/words";

export function TalkRecording({ cohortId, momentId, there, starts, timezone, locale }: {
  cohortId: string; momentId: string; there: boolean; starts: string; timezone: string; locale: SupportedLocale;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [state, setState] = useState<"none" | "working" | "in">(there ? "in" : "none");
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState(starts);
  const [agreed, setAgreed] = useState(false);
  const [failed, setFailed] = useState(false);
  const began = instantOfWallTime(from, timezone);

  const send = async () => {
    if (!file || !agreed || !Number.isFinite(began)) return;
    setState("working"); setFailed(false);
    try { await uploadTalkRecording(cohortId, momentId, await readTalkSound(file), new Date(began).toISOString()); setState("in"); setFile(null); }
    catch { setState("none"); setFailed(true); }
  };
  const down = async () => {
    setFailed(false);
    try { await takeDownTalkRecording(cohortId, momentId); setState("none"); setAgreed(false); } catch { setFailed(true); }
  };

  return (
    <details className="waka-console-recording" data-recording={state}>
      <summary className="waka-became-what">{say("consoleRecording")}</summary>
      {state === "in" ? (
        <div className="waka-console-row">
          <span className="waka-cohort-saver" role="status">{say("consoleRecordingIn")}</span>
          <button type="button" className="waka-back-act" data-act="recording-down" onClick={() => void down()}>{say("consoleRecordingDown")}</button>
        </div>
      ) : state === "working" ? <p className="waka-cohort-saver" role="status">{say("consoleRecordingWorking")}</p> : (
        <>
          <label className="waka-back-act">{file ? file.name : say("consoleRecordingFile")}
            <input type="file" hidden accept={TALK_ACCEPT} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <label className="waka-cohort-saver">{say("consoleRecordingFrom")}
            <input className="field-input" type="datetime-local" step={1} value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="waka-console-yes"><input type="checkbox" data-act="speaker-yes" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} /> {say("consoleRecordingYes")}</label>
          <button type="button" className="waka-back-act" data-act="recording-send" disabled={!file || !agreed || !Number.isFinite(began)} onClick={() => void send()}>{say("consoleRecordingSend")}</button>
        </>
      )}
      {failed ? <p className="waka-cohort-saver" role="alert">{say("consoleRecordingFailed")}</p> : null}
    </details>
  );
}
