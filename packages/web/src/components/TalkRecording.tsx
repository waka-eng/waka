/**
 * THE PROGRAM'S RECORDING OF ONE TALK, on the talk page (goal
 * `the-week-comes-home`, plan F3, ruling 7). Nothing is sent until the
 * organizer says the speaker agreed. The time the recorder was started is what
 * places each student's mark, so it is asked for; it begins as the talk's own
 * start. Taking it down takes two presses and removes every quote made from it.
 *
 * One file field for either: the sound, or a transcript with times. A
 * transcript is read here as soon as it is chosen, so one with no times is
 * refused before anything is sent, and one that says the clock time of its
 * first words fills the time in. Where it tells people apart, the organizer says
 * which of them is the speaker, and only that goes with the words: a student's
 * question must never be shared as the speaker's.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { sendTalkTranscript, takeDownTalkRecording, uploadTalkRecording } from "../lib/api/cohorts";
import { fetchTalkWords } from "../lib/api/lists";
import { t, type SupportedLocale } from "../lib/i18n";
import { readTalkSound, TALK_ACCEPT } from "../lib/talk-sound";
import { isTranscript, linesToSend, readTalkTranscript, TRANSCRIPT_ACCEPT, TranscriptTimesError, voiceOf, type TalkTranscript } from "../lib/talk-transcript";
import { instantOfWallTime, wallTimeIn } from "../lib/words";

/** A file made at the talk begins near it. One further off was made later, and its clock says nothing. */
const NEAR_MS = 2 * 60 * 60 * 1000;

export function TalkRecording({ cohortId, momentId, there, starts, speaker = "", timezone, locale }: {
  cohortId: string; momentId: string; there: boolean; starts: string; speaker?: string; timezone: string; locale: SupportedLocale;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [state, setState] = useState<"none" | "working" | "in">(there ? "in" : "none");
  const [file, setFile] = useState<File | null>(null);
  const [from, setFrom] = useState(starts);
  const [agreed, setAgreed] = useState(false);
  const [confirmDown, setConfirmDown] = useState(false);
  const [transcript, setTranscript] = useState<TalkTranscript | null>(null);
  const [voice, setVoice] = useState("");
  const [failed, setFailed] = useState<"no" | "sending" | "times">("no");
  /** Its words can still be read: a transcript, inside its week. */
  const [readable, setReadable] = useState(false);
  useEffect(() => {
    setReadable(false);
    if (state !== "in") return;
    const controller = new AbortController();
    void fetchTalkWords(cohortId, momentId, controller.signal)
      .then((lines) => { if (!controller.signal.aborted) setReadable(lines !== null); }).catch(() => undefined);
    return () => controller.abort();
  }, [state, cohortId, momentId]);
  const began = instantOfWallTime(from, timezone);
  const unnamed = Boolean(transcript?.voices.length && !voice);

  const choose = async (chosen: File | null) => {
    setFile(null); setTranscript(null); setFailed("no");
    if (!chosen || !isTranscript(chosen)) { setFile(chosen); return; }
    try {
      const read = await readTalkTranscript(chosen), first = read.firstSaidAt;
      if (first !== null && Math.abs(first - instantOfWallTime(starts, timezone)) < NEAR_MS) {
        setFrom(`${wallTimeIn(first, timezone)}:${String(new Date(first).getUTCSeconds()).padStart(2, "0")}`);
      }
      setVoice(voiceOf(read.voices, speaker) ?? ""); setTranscript(read); setFile(chosen);
    } catch (error) { setFailed(error instanceof TranscriptTimesError ? "times" : "sending"); }
  };

  const send = async () => {
    if (!file || !agreed || unnamed || !Number.isFinite(began)) return;
    setState("working"); setFailed("no");
    const startedAt = new Date(began).toISOString();
    try {
      if (transcript) await sendTalkTranscript(cohortId, momentId, linesToSend(transcript, voice), startedAt);
      else await uploadTalkRecording(cohortId, momentId, await readTalkSound(file), startedAt);
      setState("in"); setFile(null); setTranscript(null);
    } catch { setState("none"); setFailed("sending"); }
  };

  const down = async () => {
    setFailed("no");
    try {
      await takeDownTalkRecording(cohortId, momentId);
      setState("none"); setAgreed(false); setConfirmDown(false);
    } catch {
      setConfirmDown(false); setFailed("sending");
    }
  };

  return (
    <section className="waka-console-part waka-console-recording" data-recording={state}>
      <h2 className="waka-became-what">{say("consoleRecording")}</h2>
      <p className="waka-cohort-saver">{say("consoleRecordingExplain")}</p>

      {state === "in" ? (
        confirmDown ? (
          <div className="waka-bc-confirm" role="status" data-recording-down-confirm>
            <p className="waka-bc-error">{say("consoleRecordingDownConfirm")}</p>
            <div className="waka-console-row">
              <button type="button" className="waka-console-button" data-act="confirm-recording-down" onClick={() => void down()}>
                {say("consoleRecordingDown")}
              </button>
              <button type="button" className="waka-console-button" onClick={() => setConfirmDown(false)}>
                {say("broadcastCancelEdit")}
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="waka-cohort-saver" role="status">{say("consoleRecordingIn")}</p>
            <div className="waka-console-row">
              {readable ? (
                <Link to={`/cohort-console/c/${cohortId}/lists?talk=${momentId}`} className="waka-bc-link-button" data-act="choose-words">
                  {say("consoleRecordingChoose")}
                </Link>
              ) : null}
              <button type="button" className="waka-console-button" data-act="recording-down" onClick={() => setConfirmDown(true)}>
                {say("consoleRecordingDown")}
              </button>
            </div>
          </>
        )
      ) : state === "working" ? (
        <p className="waka-cohort-saver" role="status">{say("consoleRecordingWorking")}</p>
      ) : (
        <>
          <label className="waka-console-button">
            {file ? file.name : say("consoleRecordingFile")}
            <input
              type="file"
              hidden
              accept={`${TALK_ACCEPT},${TRANSCRIPT_ACCEPT}`}
              onChange={(event) => {
                const chosen = event.target.files?.[0] ?? null;
                event.target.value = "";
                void choose(chosen);
              }}
            />
          </label>
          <label className="waka-console-field">
            <span>{say(transcript?.firstSaidAt != null ? "consoleRecordingFirst" : "consoleRecordingFrom")}</span>
            <input className="field-input" type="datetime-local" step={1} value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          {transcript?.voices.length ? (
            <label className="waka-console-field">
              <span>{say("consoleRecordingWho")}</span>
              <select className="field-input" data-act="speaker-voice" value={voice} onChange={(event) => setVoice(event.target.value)}>
                <option value="">{say("consoleRecordingWhoPick")}</option>
                {transcript.voices.map(({ name, first }) => <option key={name} value={name}>{`${name}: ${[...first].slice(0, 40).join("")}${[...first].length > 40 ? "…" : ""}`}</option>)}
              </select>
            </label>
          ) : transcript ? <p className="waka-cohort-saver">{say("talkWordsUnknown")}</p> : null}
          <label className="waka-console-yes">
            <input type="checkbox" data-act="speaker-yes" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
            <span>{say("consoleRecordingYes")}</span>
          </label>
          <button
            type="button"
            className="waka-console-button"
            data-act="recording-send"
            disabled={!file || !agreed || unnamed || !Number.isFinite(began)}
            onClick={() => void send()}
          >
            {say("consoleRecordingSend")}
          </button>
        </>
      )}

      {failed !== "no" ? (
        <p className="waka-cohort-saver" role="alert">
          {say(failed === "times" ? "consoleRecordingNoTimes" : "consoleRecordingFailed")}
        </p>
      ) : null}
    </section>
  );
}
