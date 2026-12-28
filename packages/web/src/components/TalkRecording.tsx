/**
 * THE PROGRAM'S RECORDING OF ONE TALK, on the organizer's console (goal
 * `the-week-comes-home`, plan F3, ruling 7). Nothing is sent until the
 * organizer says the speaker agreed. The time the recorder was started is what
 * places each student's mark, so it is asked for; it begins as the talk's own
 * start. Taking it down takes every quote made from it.
 *
 * One file field for either: the sound, or a transcript with times. A
 * transcript is read here as soon as it is chosen, so one with no times is
 * refused before anything is sent, and one that says the clock time of its
 * first words fills the time in. A time that is wrong is put right by taking
 * it down and sending it again.
 */
import { useState } from "react";

import { sendTalkTranscript, takeDownTalkRecording, uploadTalkRecording } from "../lib/api/cohorts";
import { t, type SupportedLocale } from "../lib/i18n";
import { readTalkSound, TALK_ACCEPT } from "../lib/talk-sound";
import { isTranscript, readTalkTranscript, TRANSCRIPT_ACCEPT, TranscriptTimesError, type TalkTranscript } from "../lib/talk-transcript";
import { instantOfWallTime, wallTimeIn } from "../lib/words";

/** A file made at the talk begins near it. One further off was made later, and its clock says nothing. */
const NEAR_MS = 2 * 60 * 60 * 1000;

export function TalkRecording({ cohortId, momentId, there, starts, timezone, locale }: {
  cohortId: string; momentId: string; there: boolean; starts: string; timezone: string; locale: SupportedLocale;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [state, setState] = useState<"none" | "working" | "in">(there ? "in" : "none");
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState(starts);
  const [agreed, setAgreed] = useState(false);
  const [transcript, setTranscript] = useState<TalkTranscript | null>(null);
  const [failed, setFailed] = useState<"no" | "sending" | "times">("no");
  const began = instantOfWallTime(from, timezone);

  const choose = async (chosen: File | null) => {
    setFile(null); setTranscript(null); setFailed("no");
    if (!chosen || !isTranscript(chosen)) { setFile(chosen); return; }
    try {
      const read = await readTalkTranscript(chosen), first = read.firstSaidAt;
      if (first !== null && Math.abs(first - instantOfWallTime(starts, timezone)) < NEAR_MS) setFrom(`${wallTimeIn(first, timezone)}:${String(new Date(first).getUTCSeconds()).padStart(2, "0")}`);
      setTranscript(read); setFile(chosen);
    } catch (error) { setFailed(error instanceof TranscriptTimesError ? "times" : "sending"); }
  };
  const send = async () => {
    if (!file || !agreed || !Number.isFinite(began)) return;
    setState("working"); setFailed("no");
    const startedAt = new Date(began).toISOString();
    try {
      if (transcript) await sendTalkTranscript(cohortId, momentId, transcript.lines, startedAt);
      else await uploadTalkRecording(cohortId, momentId, await readTalkSound(file), startedAt);
      setState("in"); setFile(null); setTranscript(null);
    } catch { setState("none"); setFailed("sending"); }
  };
  const down = async () => {
    setFailed("no");
    try { await takeDownTalkRecording(cohortId, momentId); setState("none"); setAgreed(false); } catch { setFailed("sending"); }
  };

  return (
    <details className="waka-console-recording" data-recording={state}>
      <summary className="waka-console-button">{say("consoleRecording")}</summary>
      {state === "in" ? (
        <div className="waka-console-row">
          <span className="waka-cohort-saver" role="status">{say("consoleRecordingIn")}</span>
          <button type="button" className="waka-console-button" data-act="recording-down" onClick={() => void down()}>{say("consoleRecordingDown")}</button>
        </div>
      ) : state === "working" ? <p className="waka-cohort-saver" role="status">{say("consoleRecordingWorking")}</p> : (
        <>
          <label className="waka-console-button">{file ? file.name : say("consoleRecordingFile")}
            <input type="file" hidden accept={`${TALK_ACCEPT},${TRANSCRIPT_ACCEPT}`} onChange={(event) => { const chosen = event.target.files?.[0] ?? null; event.target.value = ""; void choose(chosen); }} />
          </label>
          <label className="waka-cohort-saver">{say(transcript?.firstSaidAt != null ? "consoleRecordingFirst" : "consoleRecordingFrom")}
            <input className="field-input" type="datetime-local" step={1} value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label className="waka-console-yes"><input type="checkbox" data-act="speaker-yes" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} /> {say("consoleRecordingYes")}</label>
          <button type="button" className="waka-console-button" data-act="recording-send" disabled={!file || !agreed || !Number.isFinite(began)} onClick={() => void send()}>{say("consoleRecordingSend")}</button>
        </>
      )}
      {failed !== "no" ? <p className="waka-cohort-saver" role="alert">{say(failed === "times" ? "consoleRecordingNoTimes" : "consoleRecordingFailed")}</p> : null}
    </details>
  );
}
