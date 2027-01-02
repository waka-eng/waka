/**
 * ═══ SPEAKING INTO THE NOTE ═════════════════════════════════════════════
 *
 * Founder, looking at a recording sitting in a note as a `.webm` file:
 * "is it not possible to do speech to text easily, or is audio the only
 * easy way to record?"
 *
 * It is possible and it is easy, and it is also the BETTER default for this
 * product rather than a convenience on top of recording:
 *
 *   TEXT IS WHAT THE MACHINE READS. Signals are derived from the words of
 *   an inspiration. An audio blob is opaque to every layer above storage —
 *   it cannot be searched, it cannot be previewed as a lead line in the
 *   archive, and it contributes nothing to a top of mind. A spoken thought
 *   that arrives as text is a full citizen; the same thought as a file is a
 *   thing you have to go and listen to.
 *
 *   IT IS ALSO WHAT THE PERSON READS. The archive's rows are first lines.
 *   A recording's row says "Recording.webm".
 *
 * ── WHY GEMINI 3.5 TRANSCRIBE IS NOW THE PRIMARY ENGINE (2026-12-31) ──────
 *
 * Browser `SpeechRecognition` locks strictly to one language (`live.lang =
 * locale`). Anyone using WAKA in English (`en-US`, the default) who spoke
 * Korean or mixed Korean/English into the microphone received garbled English.
 * Worse, iOS WebKit refuses `webkitSpeechRecognition` whenever Siri & Dictation
 * is off, and Firefox has no `SpeechRecognition` at all.
 *
 * Where `MediaRecorder` and `getUserMedia` exist (Chrome, Safari, iOS, Android,
 * Firefox), the microphone now records compact audio (64 kbps) and sends it to
 * `/api/audio/transcribe` (pinned Google AI Studio `google/gemini-3.5-transcribe`)
 * on Pause, Done, or Save. Korean, English, and mixed Korean/English are heard
 * automatically with no language switch, and words arrive in ~1s.
 *
 * Browser `SpeechRecognition` stays only as a fallback when `MediaRecorder` or
 * `getUserMedia` is absent from the runtime.
 *
 * ── EVERY EVENT STILL BELONGS TO THE SESSION THAT PRODUCED IT ──────────────
 *
 * `run` is a monotonic counter bumped on every `start()`, `abort()`, and
 * `discard()`. Any late `getUserMedia` resolution, late `MediaRecorder` stop,
 * late HTTP transcription response, or late `SpeechRecognition` final checks
 * `run.current === mine` and drops itself if a newer session or cancellation
 * superseded it.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, transcribeSpokenAudio } from "./api";
import { dictationClipStillOwned, loadDictationClips, loadNotepadDictationClips, notepadClipDraftId, putDictationClip, removeDictationClip } from "./dictation-clip-store";
import type { MessageKey } from "./i18n";
import { isMobileBuild } from "./platform";
import type { ProfileStorageScope } from "./profile-storage";
import { MAX_RECORDING_SECONDS, supportedRecordingType } from "./use-audio-recording";

/* The two spellings. Safari has only the prefixed one; the unprefixed name
   is the standard and is what Chrome ships. */
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionLikeEvent) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};
interface SpeechRecognitionLikeEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
type RecognitionClass = new () => Recognition;

function engine(): RecognitionClass | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionClass;
    webkitSpeechRecognition?: RecognitionClass;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/* ON (2027-01-02): every captured audio clip is persisted to IndexedDB
   (`waka-dictation-clips`) before calling `/api/audio/transcribe`, and deleted
   only on confirmed transcription, confirmed handoff onto the note (`onKeepAudio`),
   or explicit Discard. Failed, refused, escaped, and reloaded recordings all
   stay recoverable so what a person said is never lost. */
export const liveRoad = { on: true };

/** Whether what is said can be written out by the server. Recording itself
    works offline too: audio is saved to IndexedDB before any network request,
    so offline dictation keeps the clip for retry or attaching to the note. */
function canRecordSpeech(): boolean {
  if (!liveRoad.on) return false;
  if (serverUnavailable) return false;
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    supportedRecordingType() !== null
  );
}

/** Wrap a recorded audio Blob as a named audio File matching `useAudioRecording`. */
function audioFileFromBlob(blob: Blob, mimeType: string): File {
  const raw = (blob.type || mimeType || "audio/webm").trim();
  const type = raw.startsWith("audio/") ? raw : "audio/webm";
  const ext = type.includes("mp4") || type.includes("m4a") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
  return new File([blob], `Recording.${ext}`, { type });
}

/* A REFUSED SPEECH ENGINE IS NOT AN ENGINE (founder, 2026-12-18, on an iPhone:
   "마이크 안 눌림"). Applies only to the legacy SpeechRecognition fallback when
   MediaRecorder is absent. */
let refused = false;
/** Set for the page's life if /api/audio/transcribe answers 503 unconfigured. */
let serverUnavailable = false;

/** How long a legacy SpeechRecognition save waits for its last final result. */
const LAST_WORDS_MS = 1200;

/** Leave a small margin below the server's 4 MiB live-transcription cap. */
const MAX_LIVE_AUDIO_BYTES = 4 * 1024 * 1024 - 128 * 1024;

/** Whether this browser can turn speech into text at all. */
export function dictationAvailable(): boolean {
  if (canRecordSpeech()) return true;
  return !refused && typeof window !== "undefined" && engine() !== null;
}

export type DictationErrorCode =
  | ""
  | "dictation-denied"
  | "dictation-failed"
  | "dictation-limit"
  | "dictation-empty";

/** Map a dictation error code to its localized message key (empty when none). */
export function dictationErrorKey(
  error: string,
  options: { engineRefused?: boolean } = {},
): MessageKey | null {
  if (!error) return null;
  if (error === "dictation-limit") return "worldComposerDictateLimit";
  if (error === "dictation-empty") return "worldComposerDictateNoSpeech";
  if (error === "dictation-denied") {
    if (options.engineRefused) return "worldComposerDictateDenied";
    return isMobileBuild ? "worldRecordingDeniedNative" : "worldRecordingDenied";
  }
  return "worldComposerDictateFailed";
}

export interface DictationMeter {
  seconds: number | null;
  activity: number;
}

export interface DictationOptions {
  /** Profile scope for durable IndexedDB clip persistence (`waka-dictation-clips`). */
  scope?: ProfileStorageScope | null;
  /** Surface identifier within the profile (e.g., `'notepad'`, `'note:<id>'`, `'chat:<id>'`). */
  surface?: string;
  /** The notepad can change drafts in the same gesture that starts the mic.
      Read its synchronous identity, not the id captured by a prior render. */
  notepadDraft?: { id: string; currentId: () => string };
  /** Hand off the raw audio File to the current note when transcription is
      refused or when the user chooses "Keep recording". Return `false` if the
      surface could not accept it so the clip remains in durable storage. */
  onKeepAudio?: (file: File, clipId: string, draftId: string | null) => Promise<boolean | void> | boolean | void;
}

export interface Dictation {
  listening: boolean;
  /** Paused by the person: the microphone is off, the listening view stays. */
  held: boolean;
  /** Sending captured speech to Gemini 3.5 Transcribe and waiting for text. */
  transcribing: boolean;
  /** Listening, paused, or transcribing: the listening view is up. */
  active: boolean;
  /** Elapsed seconds of the current audio recording (initial 0), or null in legacy live-engine mode.
      Live ticking updates flow through `subscribeMeter` so parent pages (e.g. Home) do not re-render every second. */
  seconds: number | null;
  /** True once audio recording is underway (or retained for retry), so Save/Done can end & transcribe. */
  hasAudio: boolean;
  /** True when at least one un-transcribed spoken clip is waiting in durable storage for this surface. */
  hasSavedClip: boolean;
  /** Same ownership check at the moment of a press, before React renders. */
  hasSavedClipNow: () => boolean;
  /** Waiting for the owner-scoped recovery lookup before committing a new draft. */
  recoveryReady: boolean;
  recoveryFailed: boolean;
  /** True after a refused transcription automatically attached the raw audio to the note via `onKeepAudio`. */
  keptAsAudio: boolean;
  /** Gently increments as voice activity is detected so WAKA can lean in while listening. */
  activity: number;
  /** Subscribe to live seconds and voice-activity updates without re-rendering the hook's host. */
  subscribeMeter: (listener: () => void) => () => void;
  getMeterSnapshot: () => DictationMeter;
  error: DictationErrorCode;
  /** True when a transient transcription failure retained the recorded audio for 1-tap retry. */
  canRetry: boolean;
  /** Re-submits retained recorded audio after a transient transcription failure. */
  retry: () => void;
  /** Re-submits a saved waiting clip even after ListeningView closed or the page reloaded. */
  retrySavedClip: () => void;
  /** Attaches the retained spoken audio directly to the note (present only when `onKeepAudio` is wired). */
  keepAudio?: () => Promise<boolean>;
  /** Permanently deletes the current saved waiting clip (explicit user Discard). */
  discardSavedClip: () => void;
  /** Whole draft discard, never another draft or another owner. */
  discardDraftClips: () => void;
  /** True only when the legacy browser SpeechRecognition engine refused (e.g. Siri off). */
  engineRefused: boolean;
  start: () => void;
  stop: () => void;
  /** Stops, transcribes any recorded audio (or waits for the last final), writes
      into the note, and resolves to true iff the note ended with words and no error. */
  finish: () => Promise<boolean>;
  /** Ends the active UI/session without deleting persisted audio clips. */
  abort: () => void;
  /** Turns the microphone off, transcribes what was said so far, and keeps the view for `resume`. */
  pause: () => void;
  resume: () => void;
  /** Ends the session, deletes any clip from this session, and puts the note back
      as it was before the microphone opened, through every pause since. */
  discard: () => void;
}

/** Join newly spoken words onto existing text with at most one space, never mid-word. */
function joinSpoken(existing: string, spoken: string): string {
  const clean = spoken.trim();
  if (!clean) return existing;
  const joiner = !existing || /\s$/.test(existing) ? "" : " ";
  return `${existing}${joiner}${clean}`.trimStart();
}

/** Their note `now`, changed since the engine had written `wrote`, with what it
    says in `whole` after that. Its last word may be finished where they left it
    alone; when it heard the sentence again (a capital, a full stop), only the
    words after its last one are added. An emptied note stays empty. */
function withTheRest(now: string, wrote: string, whole: string): string {
  if (!now.trim()) return now;
  let same = 0, left = 0;
  while (same < wrote.length && wrote[same] === whole[same]) same += 1;
  while (left < Math.min(now.length, wrote.length) && now[now.length - 1 - left] === wrote[wrote.length - 1 - left]) left += 1;
  const after = wrote.length - same;
  if (after <= left) return now.slice(0, now.length - after) + whole.slice(same);
  const plain = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const had = wrote.match(/\S+/g) ?? [], has = [...whole.matchAll(/\S+/g)], end = had.length - 1;
  const last = has.map((word, at) => ({ at, word: plain(word[0]) })).filter(row => row.word === plain(had[end] ?? ""))
    .sort((a, b) => Math.abs(a.at - end) - Math.abs(b.at - end))[0]?.at ?? end;
  const rest = has[last + 1] ? whole.slice(has[last + 1]!.index).trimEnd() : "";
  return rest ? `${now}${/\s$/.test(now) ? "" : " "}${rest}` : now;
}

const NON_RETRYABLE_TRANSCRIPTION_CODES = new Set([
  "audio_daily_limit",
  "transcription_unconfigured",
  "transcription_provider_invalid",
  "audio_empty",
  "audio_too_long",
  "audio_too_large_to_transcribe",
  "audio_format_mismatch",
  "audio_unreadable",
  "audio_duration_unknown",
  "transcription_blocked",
]);

function isRetryableTranscriptionFailure(reason: unknown): boolean {
  if (reason instanceof ApiError && reason.code && NON_RETRYABLE_TRANSCRIPTION_CODES.has(reason.code)) {
    return false;
  }
  return true;
}

/** Create and unlock AudioContext inside the tap gesture so iOS WKWebView does
    not leave it permanently suspended when `getUserMedia` resolves asynchronously. */
function createUnlockedAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (typeof AudioCtx !== "function") return null;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  } catch {
    return null;
  }
}

/** Optional lightweight RMS detector so WAKA gently reacts as speech arrives. */
function startVoiceMeter(
  stream: MediaStream,
  existingCtx: AudioContext | null,
  onVoice: () => void,
): (() => void) | null {
  const ctx = existingCtx ?? createUnlockedAudioContext();
  if (!ctx) return null;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const timer = window.setInterval(() => {
      if (ctx.state !== "running") return;
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i += 1) {
        const centered = (samples[i]! - 128) / 128;
        sum += centered * centered;
      }
      const rms = Math.sqrt(sum / samples.length);
      if (rms > 0.025) onVoice();
    }, 350);
    return () => {
      window.clearInterval(timer);
      try { source.disconnect(); } catch { /* ignore */ }
      void ctx.close().catch(() => undefined);
    };
  } catch {
    void ctx.close().catch(() => undefined);
    return null;
  }
}

interface RetainedClip {
  id: string;
  surface: string;
  blob: Blob;
  mimeType: string;
  createdAt: number;
  scope: ProfileStorageScope | null;
}

interface ActiveRecording {
  recorder: MediaRecorder;
  mimeType: string;
  mine: number;
  clipId: string;
  scope: ProfileStorageScope | null;
  surface: string;
  abandoned: boolean;
  discarded: boolean;
  persisted: boolean;
  stopAndRead: () => Promise<Blob | null>;
}

/**
 * @param anchor reads the words in the note NOW, what `onText` was last given included
 * @param onText receives the whole note's new text on every result
 * @param locale BCP-47 locale for fallback SpeechRecognition
 * @param options optional durable IndexedDB persistence scope, surface id, and raw-audio handoff
 */
export function useDictation(
  anchor: () => string,
  onText: (text: string) => void,
  locale: string,
  options?: DictationOptions,
): Dictation {
  const [listening, setListening] = useState(false);
  const [held, setHeld] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [hasAudio, setHasAudio] = useState(false);
  const [canRetry, setCanRetry] = useState(false);
  const [savedClips, setSavedClips] = useState<RetainedClip[]>([]);
  const [keptAsAudio, setKeptAsAudio] = useState(false);
  const [error, setError] = useState<DictationErrorCode>("");
  const [engineRefused, setEngineRefused] = useState(false);

  const [loadedRecoveryKey, setLoadedRecoveryKey] = useState("");
  const [failedRecoveryKey, setFailedRecoveryKey] = useState("");
  const scopeAccountId = options?.scope?.accountId ?? "";
  const scopeProfileId = options?.scope?.profileId ?? "";
  const surfaceName = options?.surface ?? "";
  const recoveryKey = scopeAccountId && scopeProfileId && surfaceName ? JSON.stringify([scopeAccountId, scopeProfileId, surfaceName]) : "";
  const scopeRef = useRef<ProfileStorageScope | null>(
    scopeAccountId && scopeProfileId ? { accountId: scopeAccountId, profileId: scopeProfileId } : null,
  );
  scopeRef.current = scopeAccountId && scopeProfileId ? { accountId: scopeAccountId, profileId: scopeProfileId } : null;
  const surfaceRef = useRef(surfaceName);
  surfaceRef.current = surfaceName;
  const notepadDraft = options?.notepadDraft;
  const notepadRef = useRef(notepadDraft);
  notepadRef.current = notepadDraft;
  const currentSurface = useCallback(() => notepadRef.current ? `notepad:${notepadRef.current.currentId()}` : surfaceRef.current || "default", []);
  const clipSurface = useCallback((clip: RetainedClip) => {
    const id = notepadRef.current ? notepadClipDraftId(clip) : null;
    return id ? `notepad:${id}` : clip.surface;
  }, []);
  const ownsClip = useCallback((clip: RetainedClip) =>
    clipSurface(clip) === currentSurface() &&
    (clip.scope?.accountId ?? "") === (scopeRef.current?.accountId ?? "") &&
    (clip.scope?.profileId ?? "") === (scopeRef.current?.profileId ?? ""), [clipSurface, currentSurface]);
  const hasKeepAudio = Boolean(options?.onKeepAudio);
  const onKeepAudioRef = useRef(options?.onKeepAudio);
  onKeepAudioRef.current = options?.onKeepAudio;

  const meterSnapshotRef = useRef<DictationMeter>({ seconds: null, activity: 0 });
  const meterListenersRef = useRef<Set<() => void>>(new Set());
  const notifyMeter = useCallback((next: DictationMeter) => {
    const prev = meterSnapshotRef.current;
    if (prev.seconds === next.seconds && prev.activity === next.activity) return;
    meterSnapshotRef.current = next;
    meterListenersRef.current.forEach((listener) => listener());
  }, []);
  const subscribeMeter = useCallback((listener: () => void) => {
    meterListenersRef.current.add(listener);
    return () => { meterListenersRef.current.delete(listener); };
  }, []);
  const getMeterSnapshot = useCallback(() => meterSnapshotRef.current, []);

  const heldRef = useRef(false);
  const transcribingRef = useRef(false);
  const startingAudioRef = useRef(false);
  const keepingAudioRef = useRef(false);
  const modeRef = useRef<"none" | "audio" | "speech">("none");
  const runSurfaceRef = useRef<string | null>(null);

  /** The note's words before this listening began, kept through pauses:
      what Discard puts back. */
  const before = useRef("");
  const session = useRef<Recognition | null>(null);
  const recordingRef = useRef<ActiveRecording | null>(null);
  const stoppingRecordingRef = useRef<ActiveRecording | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const clearTrackRef = useRef<(() => void) | null>(null);
  const clockRef = useRef<number>(0);
  const pendingAudioCtxRef = useRef<AudioContext | null>(null);
  const meterStopRef = useRef<(() => void) | null>(null);
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const inFlightSettleRef = useRef<Promise<"ok" | "empty" | "error" | "stale"> | null>(null);
  const promoteToFinishRef = useRef(false);
  const activeRetryClipRef = useRef<RetainedClip | null>(null);
  const savedClipsRef = useRef<RetainedClip[]>([]);
  const checkRetainedOwner = useCallback(async (clip: RetainedClip): Promise<boolean> =>
    !clip.scope || await dictationClipStillOwned(clip.scope, clip.id, clip.surface), []);
  const hasSavedClipNow = useCallback(() => savedClipsRef.current.some(ownsClip), [ownsClip]);

  /** The words that were in the note when the microphone opened (updated after each Pause segment). */
  const base = useRef("");
  /** Everything the legacy engine has marked final this session. */
  const settled = useRef("");
  /** Monotonic session counter. Bumped on start(), abort(), and discard(). */
  const run = useRef(0);
  const write = useRef(onText);
  write.current = onText;
  const read = useRef(anchor);
  read.current = anchor;
  const mounted = useRef(true);

  const syncSavedClips = useCallback((next: RetainedClip[]) => {
    savedClipsRef.current = next;
    if (mounted.current) setSavedClips(next);
  }, []);

  const persistClip = useCallback(
    async (
      blob: Blob,
      mimeType: string,
      clipId: string,
      clipScope: ProfileStorageScope | null,
      clipSurface: string,
    ): Promise<RetainedClip> => {
      const existing = savedClipsRef.current.find(item => item.id === clipId && item.surface === clipSurface && (item.scope?.accountId ?? "") === (clipScope?.accountId ?? "") && (item.scope?.profileId ?? "") === (clipScope?.profileId ?? ""));
      const clip: RetainedClip = existing ?? {
        id: clipId,
        surface: clipSurface || "default",
        blob,
        mimeType: blob.type || mimeType || "audio/webm",
        createdAt: Date.now(),
        scope: clipScope,
      };
      if (
        !existing &&
        mounted.current &&
        (notepadRef.current ? notepadClipDraftId(clip) !== null : clip.surface === (surfaceRef.current || "default")) &&
        (clip.scope?.accountId ?? "") === (scopeRef.current?.accountId ?? "") &&
        (clip.scope?.profileId ?? "") === (scopeRef.current?.profileId ?? "")
      ) {
        syncSavedClips([...savedClipsRef.current, clip]);
      }
      if (clipScope && clipSurface) {
        await putDictationClip(clipScope, {
          id: clip.id,
          surface: clip.surface,
          blob: clip.blob,
          mimeType: clip.mimeType,
          createdAt: clip.createdAt,
        }).catch(() => false);
      }
      return clip;
    },
    [syncSavedClips],
  );

  const forgetRetainedClip = useCallback(
    (clip: RetainedClip | null) => {
      if (!clip) return;
      const matches = (item: RetainedClip | null) => Boolean(item && item.id === clip.id && item.surface === clip.surface && (item.scope?.accountId ?? "") === (clip.scope?.accountId ?? "") && (item.scope?.profileId ?? "") === (clip.scope?.profileId ?? ""));
      if (matches(activeRetryClipRef.current)) activeRetryClipRef.current = null;
      syncSavedClips(savedClipsRef.current.filter(item => !matches(item)));
      if (clip.scope) {
        void removeDictationClip(clip.scope, clip.id, clip.surface).catch(() => undefined);
      }
    },
    [syncSavedClips],
  );

  const releaseAudioHardware = useCallback(() => {
    window.clearInterval(clockRef.current);
    clockRef.current = 0;
    meterStopRef.current?.();
    meterStopRef.current = null;
    if (pendingAudioCtxRef.current) {
      void pendingAudioCtxRef.current.close().catch(() => undefined);
      pendingAudioCtxRef.current = null;
    }
    clearTrackRef.current?.();
    clearTrackRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const resetUi = useCallback(() => {
    notifyMeter({ seconds: null, activity: 0 });
    if (!mounted.current) return;
    setListening(false);
    heldRef.current = false;
    setHeld(false);
    transcribingRef.current = false;
    setTranscribing(false);
    setSeconds(null);
    setHasAudio(false);
    setCanRetry(false);
  }, [notifyMeter]);

  /* Warn before closing the tab while a microphone is live or a transcript is in flight. */
  const busyAudio = listening || transcribing;
  useEffect(() => {
    if (!busyAudio) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busyAudio]);

  const transcribeRecordedClip = useCallback(
    async (
      clip: RetainedClip,
      mine: number,
      shouldStayPaused: () => boolean,
    ): Promise<"ok" | "empty" | "error" | "stale"> => {
      if (run.current !== mine || !ownsClip(clip)) return "stale";
      runSurfaceRef.current = clipSurface(clip);
      transcribingRef.current = true;
      activeRetryClipRef.current = clip;
      if (mounted.current) {
        setTranscribing(true);
        setListening(false);
        setCanRetry(false);
        setKeptAsAudio(false);
        setError("");
      }
      const controller = new AbortController();
      transcribeAbortRef.current = controller;
      try {
        const stillOwned = await checkRetainedOwner(clip);
        if (run.current !== mine || !ownsClip(clip)) return "stale";
        if (!stillOwned) { forgetRetainedClip(clip); resetUi(); modeRef.current = "none"; return "stale"; }
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          throw new ApiError({ status: 0, message: "Offline" });
        }
        const transcript = await transcribeSpokenAudio(
          clip.blob,
          clip.blob.type || clip.mimeType,
          controller.signal,
        );
        if (run.current !== mine || !ownsClip(clip)) return "stale";
        const stillOwnedAtReply = await checkRetainedOwner(clip);
        if (run.current !== mine || !ownsClip(clip)) return "stale";
        if (!stillOwnedAtReply) { forgetRetainedClip(clip); resetUi(); modeRef.current = "none"; return "stale"; }
        forgetRetainedClip(clip);
        const clean = transcript.trim();
        if (clean) {
          const next = joinSpoken(base.current, clean);
          base.current = next;
          write.current(next);
        }
        const stayPaused = shouldStayPaused();
        if (mounted.current) {
          transcribingRef.current = false;
          setTranscribing(false);
          setHasAudio(false);
          setCanRetry(false);
          if (stayPaused) {
            heldRef.current = true;
            setHeld(true);
          } else {
            heldRef.current = false;
            setHeld(false);
            setSeconds(null);
            notifyMeter({ seconds: null, activity: 0 });
            modeRef.current = "none";
          }
        }
        return clean ? "ok" : "empty";
      } catch (reason) {
        if (run.current !== mine || !ownsClip(clip) || (reason instanceof DOMException && reason.name === "AbortError")) {
          return "stale";
        }
        if (reason instanceof ApiError && reason.code === "transcription_unconfigured") {
          serverUnavailable = true;
        }
        const isEmptyAudio = reason instanceof ApiError && reason.code === "audio_empty";
        const isLimit = reason instanceof ApiError && reason.code === "audio_daily_limit";
        const retryable = isRetryableTranscriptionFailure(reason);

        if (isEmptyAudio) {
          forgetRetainedClip(clip);
          if (mounted.current) {
            setError("dictation-empty");
            setEngineRefused(false);
            resetUi();
            modeRef.current = "none";
          }
          return "error";
        }

        if (retryable) {
          // Keep the durable clip and hold ListeningView open so shaky Wi-Fi
          // never destroys a spoken reflection; 1-tap Try again, Keep recording,
          // Escape, or Save all preserve the sound.
          activeRetryClipRef.current = clip;
          if (mounted.current) {
            setError(isLimit ? "dictation-limit" : "dictation-failed");
            setEngineRefused(false);
            transcribingRef.current = false;
            setTranscribing(false);
            setListening(false);
            heldRef.current = true;
            setHeld(true);
            setHasAudio(true);
            setCanRetry(true);
          }
          return "error";
        }

        // Refused by server (daily limit, unconfigured, too long/large, blocked, unreadable):
        // hand the raw audio straight to the note when possible; otherwise keep it
        // in IndexedDB + savedClipsRef so nothing spoken is ever lost.
        let handedOff = false;
        if (onKeepAudioRef.current) {
          try {
            if (await checkRetainedOwner(clip) && run.current === mine && ownsClip(clip)) {
              const kept = await onKeepAudioRef.current(audioFileFromBlob(clip.blob, clip.mimeType), clip.id, notepadClipDraftId(clip));
              handedOff = kept !== false;
            }
          } catch {
            handedOff = false;
          }
        }
        if (handedOff) {
          forgetRetainedClip(clip);
        }
        if (run.current !== mine || !ownsClip(clip)) return "stale";
        if (!handedOff) {
          activeRetryClipRef.current = null;
        }
        if (mounted.current) {
          setKeptAsAudio(handedOff);
          setError(isLimit ? "dictation-limit" : "dictation-failed");
          setEngineRefused(false);
          resetUi();
          modeRef.current = "none";
        }
        return "error";
      } finally {
        if (transcribeAbortRef.current === controller) {
          transcribeAbortRef.current = null;
        }
      }
    },
    [checkRetainedOwner, clipSurface, forgetRetainedClip, notifyMeter, ownsClip, resetUi],
  );

  const settleAudioRecording = useCallback(
    async (stayPaused: boolean, reportEmptyWhenBlank: boolean): Promise<"ok" | "empty" | "error" | "stale"> => {
      // Join an already-running stopAndRead -> transcribe pipeline synchronously
      // so tapping Save/Done while Pause/limit is settling never drops the audio.
      if (inFlightSettleRef.current) {
        if (!stayPaused) promoteToFinishRef.current = true;
        return inFlightSettleRef.current;
      }

      const active = recordingRef.current;
      recordingRef.current = null;
      startingAudioRef.current = false;

      if (!active) {
        const retryable = activeRetryClipRef.current;
        if (retryable) {
          const mine = run.current;
          promoteToFinishRef.current = !stayPaused;
          let settlePromise!: Promise<"ok" | "empty" | "error" | "stale">;
          settlePromise = (async () => {
            try {
              const outcome = await transcribeRecordedClip(
                retryable,
                mine,
                () => stayPaused && !promoteToFinishRef.current,
              );
              const keepPaused = stayPaused && !promoteToFinishRef.current;
              if (
                !keepPaused &&
                outcome === "empty" &&
                reportEmptyWhenBlank &&
                mounted.current &&
                read.current().trim() === before.current.trim()
              ) {
                setError("dictation-empty");
              }
              return outcome;
            } finally {
              if (inFlightSettleRef.current === settlePromise) {
                inFlightSettleRef.current = null;
                promoteToFinishRef.current = false;
              }
            }
          })();
          inFlightSettleRef.current = settlePromise;
          return settlePromise;
        }
        releaseAudioHardware();
        if (!stayPaused) {
          resetUi();
          modeRef.current = "none";
        } else if (mounted.current) {
          setListening(false);
          heldRef.current = true;
          setHeld(true);
        }
        return read.current().trim() ? "ok" : "empty";
      }

      const mine = active.mine;
      stoppingRecordingRef.current = active;
      promoteToFinishRef.current = !stayPaused;
      if (mounted.current) {
        setListening(false);
        if (stayPaused) {
          heldRef.current = true;
          setHeld(true);
        }
      }

      let settlePromise!: Promise<"ok" | "empty" | "error" | "stale">;
      settlePromise = (async (): Promise<"ok" | "empty" | "error" | "stale"> => {
        try {
          const blob = await active.stopAndRead();
          if (stoppingRecordingRef.current === active) {
            stoppingRecordingRef.current = null;
          }
          if (active.discarded) return "stale";

          const keepPaused = () => stayPaused && !promoteToFinishRef.current;
          if (!blob || blob.size === 0) {
            if (run.current !== mine) return "stale";
            if (keepPaused()) {
              if (mounted.current) {
                setHasAudio(false);
                heldRef.current = true;
                setHeld(true);
              }
              return "empty";
            }
            if (mounted.current) {
              if (reportEmptyWhenBlank && !read.current().trim()) {
                setError("dictation-empty");
              }
              resetUi();
              modeRef.current = "none";
            }
            return "empty";
          }

          // Persist to IndexedDB BEFORE checking `run.current !== mine` or making
          // any HTTP request, so even a race with unmount/surface-switch keeps the clip.
          let clip: RetainedClip;
          if (!active.persisted) {
            active.persisted = true;
            clip = await persistClip(blob, active.mimeType, active.clipId, active.scope, active.surface);
          } else {
            clip = savedClipsRef.current.find(item => item.id === active.clipId && item.surface === active.surface && (item.scope?.accountId ?? "") === (active.scope?.accountId ?? "") && (item.scope?.profileId ?? "") === (active.scope?.profileId ?? "")) ?? {
              id: active.clipId,
              surface: active.surface || "default",
              blob,
              mimeType: blob.type || active.mimeType || "audio/webm",
              createdAt: Date.now(),
              scope: active.scope,
            };
          }
          if (active.discarded) {
            forgetRetainedClip(clip);
            return "stale";
          }
          if (run.current !== mine) return "stale";

          const outcome = await transcribeRecordedClip(clip, mine, keepPaused);
          if (
            !keepPaused() &&
            outcome === "empty" &&
            reportEmptyWhenBlank &&
            mounted.current &&
            read.current().trim() === before.current.trim()
          ) {
            setError("dictation-empty");
          }
          return outcome;
        } finally {
          if (stoppingRecordingRef.current === active) {
            stoppingRecordingRef.current = null;
          }
          if (inFlightSettleRef.current === settlePromise) {
            inFlightSettleRef.current = null;
            promoteToFinishRef.current = false;
          }
        }
      })();
      inFlightSettleRef.current = settlePromise;
      return settlePromise;
    },
    [forgetRetainedClip, persistClip, releaseAudioHardware, resetUi, transcribeRecordedClip],
  );

  const teardown = useCallback(
    (opts: { persistActiveRecording: boolean; clearPersistedClip: boolean }) => {
      run.current += 1;
      runSurfaceRef.current = null;
      startingAudioRef.current = false;
      promoteToFinishRef.current = false;
      const retryClip = activeRetryClipRef.current;
      activeRetryClipRef.current = null;
      if (opts.clearPersistedClip && retryClip) {
        forgetRetainedClip(retryClip);
      }
      transcribeAbortRef.current?.abort();
      transcribeAbortRef.current = null;
      inFlightSettleRef.current = null;

      const stopping = stoppingRecordingRef.current;
      if (stopping) {
        if (opts.clearPersistedClip) stopping.discarded = true;
        else if (opts.persistActiveRecording) stopping.abandoned = true;
      }

      const active = recordingRef.current;
      recordingRef.current = null;
      if (active) {
        if (opts.clearPersistedClip) active.discarded = true;
        else if (opts.persistActiveRecording) active.abandoned = true;
        if (active.recorder.state !== "inactive") {
          try { active.recorder.stop(); } catch { /* ignore */ }
        }
      }
      releaseAudioHardware();
      session.current?.abort();
      session.current = null;
      modeRef.current = "none";
      resetUi();
    },
    [forgetRetainedClip, releaseAudioHardware, resetUi],
  );

  /* THE MICROPHONE AND ANY IN-FLIGHT REQUEST ARE ALWAYS RELEASED ON UNMOUNT,
     while any captured audio stays durably persisted in `waka-dictation-clips`. */
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      teardown({ persistActiveRecording: true, clearPersistedClip: false });
    };
  }, [teardown]);

  /* Load any un-transcribed clips waiting in IndexedDB for this (profile, surface).
     Switching surfaces preserves any in-flight recording under the previous surface. */
  useEffect(() => {
    savedClipsRef.current = [];
    setSavedClips([]);
    setLoadedRecoveryKey("");
    setFailedRecoveryKey("");
    setKeptAsAudio(false);
    if (!scopeAccountId || !scopeProfileId || !surfaceName) return;
    let live = true;
    const scope: ProfileStorageScope = { accountId: scopeAccountId, profileId: scopeProfileId };
    const read = () => notepadRef.current ? loadNotepadDictationClips(scope) : loadDictationClips(scope, surfaceName);
    // A blocked IDB transaction can be brief. Retry once, but distinguish a
    // failed lookup from a verified empty clip list.
    void read().catch(async reason => {
      if (!live || !notepadRef.current) throw reason;
      await new Promise(resolve => setTimeout(resolve, 250));
      if (!live) throw reason;
      return read();
    }).then((loaded) => {
        if (!live || !mounted.current) return;
        const existingIds = new Set(savedClipsRef.current.map((item) => item.id));
        const merged = [
          ...loaded
            .filter((item) => !existingIds.has(item.id))
            .map((item) => ({ ...item, scope })),
          ...savedClipsRef.current,
        ];
        syncSavedClips(merged);
        setLoadedRecoveryKey(recoveryKey);
      })
      .catch(() => { if (live && mounted.current) setFailedRecoveryKey(recoveryKey); });
    return () => {
      live = false;
      teardown({ persistActiveRecording: true, clearPersistedClip: false });
    };
  }, [scopeAccountId, scopeProfileId, surfaceName, recoveryKey, syncSavedClips, teardown]);

  /* Do not cancel a mic started for the new draft inside the same tap.
     A recording still owned by the old draft is stopped and retained. */
  useEffect(() => {
    if (!notepadDraft || !runSurfaceRef.current || runSurfaceRef.current === currentSurface()) return;
    teardown({ persistActiveRecording: true, clearPersistedClip: false });
    setError("");
  }, [notepadDraft?.id, currentSurface, teardown]);

  const abort = useCallback(() => {
    teardown({ persistActiveRecording: true, clearPersistedClip: false });
  }, [teardown]);

  const stop = useCallback(() => {
    if (
      modeRef.current === "audio" ||
      recordingRef.current ||
      startingAudioRef.current ||
      transcribingRef.current ||
      inFlightSettleRef.current ||
      activeRetryClipRef.current
    ) {
      /* Pressing Escape or Done while transcribing is in flight, or while a
         retryable error is up, closes ListeningView cleanly WITHOUT deleting
         the clip — it stays right on the surface for Try again or Keep recording. */
      if ((transcribingRef.current || activeRetryClipRef.current) && !recordingRef.current) {
        teardown({ persistActiveRecording: true, clearPersistedClip: false });
        return;
      }
      if (startingAudioRef.current && !recordingRef.current) {
        teardown({ persistActiveRecording: false, clearPersistedClip: false });
        return;
      }
      void settleAudioRecording(false, true);
      return;
    }
    session.current?.stop();
    session.current = null;
    setListening(false);
    heldRef.current = false;
    setHeld(false);
    modeRef.current = "none";
  }, [settleAudioRecording, teardown]);

  /* SAVED AS IT IS SAID (2026-12-30): the note is saved by the press that ends
     the listening. In Gemini mode, awaits stopping the recorder and receiving
     the transcript so the words are in the note before saving. */
  const finish = useCallback(async (): Promise<boolean> => {
    const mine = run.current, surface = currentSurface();
    if (
      modeRef.current === "audio" ||
      recordingRef.current ||
      startingAudioRef.current ||
      transcribingRef.current ||
      inFlightSettleRef.current ||
      activeRetryClipRef.current
    ) {
      if (startingAudioRef.current && !recordingRef.current) {
        teardown({ persistActiveRecording: false, clearPersistedClip: false });
        return false;
      }
      const outcome = await settleAudioRecording(false, true);
      if (outcome === "error" || outcome === "stale" || run.current !== mine || currentSurface() !== surface) return false;
      run.current += 1;
      return read.current().trim().length > 0;
    }
    const live = session.current;
    if (live) {
      const ended = new Promise<void>((done) => { live.onend = () => done(); });
      stop();
      await Promise.race([ended, new Promise<void>((done) => setTimeout(done, LAST_WORDS_MS))]);
    } else {
      stop();
    }
    if (run.current !== mine || currentSurface() !== surface) return false;
    run.current += 1;
    return read.current().trim().length > 0;
  }, [currentSurface, settleAudioRecording, stop, teardown]);

  const startAudioRecording = useCallback(() => {
    const mimeType = supportedRecordingType();
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) return;
    if (recordingRef.current || startingAudioRef.current || transcribingRef.current || inFlightSettleRef.current) return;

    const mine = ++run.current;
    const capturedScope = scopeRef.current;
    const capturedSurface = currentSurface();
    runSurfaceRef.current = capturedSurface;
    const current = () => run.current === mine && mounted.current && currentSurface() === capturedSurface;
    activeRetryClipRef.current = null;
    base.current = read.current();
    if (!heldRef.current) before.current = base.current;
    modeRef.current = "audio";
    startingAudioRef.current = true;
    setError("");
    setKeptAsAudio(false);
    setCanRetry(false);
    setEngineRefused(false);
    heldRef.current = false;
    setHeld(false);
    setTranscribing(false);
    transcribingRef.current = false;
    setSeconds(0);
    setHasAudio(false);
    notifyMeter({ seconds: 0, activity: 0 });
    setListening(true);

    // Unlock AudioContext synchronously inside the tap gesture for iOS WKWebView.
    if (pendingAudioCtxRef.current) {
      void pendingAudioCtxRef.current.close().catch(() => undefined);
    }
    const unlockedCtx = createUnlockedAudioContext();
    pendingAudioCtxRef.current = unlockedCtx;

    void navigator.mediaDevices.getUserMedia({ audio: true }).then(
      (stream) => {
        if (!current()) {
          stream.getTracks().forEach((track) => track.stop());
          if (pendingAudioCtxRef.current === unlockedCtx) {
            void unlockedCtx?.close().catch(() => undefined);
            pendingAudioCtxRef.current = null;
          }
          return;
        }
        startingAudioRef.current = false;
        try {
          streamRef.current = stream;
          const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 64000 });
          const chunks: Blob[] = [];
          let bytes = 0;
          let failed = false;
          let limitHit = false;
          let resolveStop!: (blob: Blob | null) => void;
          const stopped = new Promise<Blob | null>((resolve) => {
            resolveStop = resolve;
          });

          const onTrackEnded = () => {
            if (recordingRef.current?.recorder === recorder) {
              void settleAudioRecording(false, true);
            }
          };
          stream.getTracks().forEach((track) => track.addEventListener?.("ended", onTrackEnded));
          clearTrackRef.current = () =>
            stream.getTracks().forEach((track) => track.removeEventListener?.("ended", onTrackEnded));

          const activeRecording: ActiveRecording = {
            recorder,
            mimeType,
            mine,
            clipId: crypto.randomUUID(),
            scope: capturedScope,
            surface: capturedSurface,
            abandoned: false,
            discarded: false,
            persisted: false,
            stopAndRead: () => {
              if (recorder.state === "recording") {
                try { recorder.stop(); } catch { resolveStop(null); }
              } else {
                if (run.current === mine) releaseAudioHardware();
                if (recorder.state === "inactive") {
                  resolveStop(
                    !failed && chunks.length
                      ? new Blob(chunks, { type: recorder.mimeType || mimeType })
                      : null,
                  );
                }
              }
              return stopped;
            },
          };

          recorder.ondataavailable = (event) => {
            if (!event.data.size || failed) return;
            if (bytes + event.data.size > MAX_LIVE_AUDIO_BYTES) {
              if (!limitHit) {
                limitHit = true;
                if (recordingRef.current?.recorder === recorder) {
                  void settleAudioRecording(true, false);
                }
              }
              return;
            }
            bytes += event.data.size;
            chunks.push(event.data);
          };

          recorder.onerror = () => {
            failed = true;
            if (run.current === mine) releaseAudioHardware();
            if (recorder.state !== "inactive") {
              try { recorder.stop(); } catch { /* ignore */ }
            }
            if (current()) {
              recordingRef.current = null;
              setError("dictation-failed");
              resetUi();
              modeRef.current = "none";
            }
            resolveStop(null);
          };

          recorder.onstop = () => {
            if (run.current === mine) releaseAudioHardware();
            if (failed || !chunks.length) {
              resolveStop(null);
              return;
            }
            const blob = new Blob(chunks, { type: recorder.mimeType || mimeType });
            const usable = blob.size > 0 ? blob : null;
            if (usable && activeRecording.abandoned && !activeRecording.discarded && !activeRecording.persisted) {
              activeRecording.persisted = true;
              void persistClip(
                usable,
                activeRecording.mimeType,
                activeRecording.clipId,
                activeRecording.scope,
                activeRecording.surface,
              ).catch(() => undefined);
            }
            resolveStop(usable);
          };

          recordingRef.current = activeRecording;
          // iOS Safari/WKWebView produces cleaner non-fragmented MP4 containers
          // when `recorder.start()` is called without a timeslice.
          if (mimeType.includes("mp4")) {
            recorder.start();
          } else {
            recorder.start(1000);
          }
          setHasAudio(true);

          if (pendingAudioCtxRef.current === unlockedCtx) {
            pendingAudioCtxRef.current = null;
          }
          meterStopRef.current = startVoiceMeter(stream, unlockedCtx, () => {
            if (current()) {
              const prev = meterSnapshotRef.current;
              notifyMeter({ seconds: prev.seconds, activity: prev.activity + 1 });
            }
          });

          const startedAt = performance.now();
          clockRef.current = window.setInterval(() => {
            if (!current()) {
              window.clearInterval(clockRef.current);
              return;
            }
            const elapsed = Math.floor((performance.now() - startedAt) / 1000);
            const clamped = Math.min(elapsed, MAX_RECORDING_SECONDS);
            const prev = meterSnapshotRef.current;
            if (prev.seconds !== clamped) {
              notifyMeter({ seconds: clamped, activity: prev.activity });
            }
            if (elapsed >= MAX_RECORDING_SECONDS && recordingRef.current?.recorder === recorder) {
              void settleAudioRecording(true, false);
            }
          }, 250);
        } catch {
          releaseAudioHardware();
          recordingRef.current = null;
          if (current()) {
            setError("dictation-failed");
            resetUi();
            modeRef.current = "none";
          }
        }
      },
      (reason: unknown) => {
        if (!current()) return;
        startingAudioRef.current = false;
        releaseAudioHardware();
        const denied =
          reason instanceof DOMException &&
          (reason.name === "NotAllowedError" || reason.name === "PermissionDeniedError");
        setError(denied ? "dictation-denied" : "dictation-failed");
        setEngineRefused(false);
        resetUi();
        modeRef.current = "none";
      },
    );
  }, [currentSurface, notifyMeter, persistClip, releaseAudioHardware, resetUi, settleAudioRecording]);

  const startSpeechFallback = useCallback(() => {
    const Engine = engine();
    if (!Engine || session.current) return;
    const live = new Engine();
    const mine = ++run.current;
    const capturedSurface = currentSurface();
    runSurfaceRef.current = capturedSurface;
    const current = () => run.current === mine && currentSurface() === capturedSurface;
    modeRef.current = "speech";
    live.lang = locale;
    live.continuous = true;
    live.interimResults = true;
    base.current = read.current();
    if (!heldRef.current) before.current = base.current;
    settled.current = "";
    setError("");
    setEngineRefused(false);
    setSeconds(null);
    setHasAudio(false);

    let wrote = base.current;
    live.onresult = (event) => {
      if (!current()) return;
      let interim = "";
      for (let at = event.resultIndex; at < event.results.length; at += 1) {
        const result = event.results[at]!;
        const said = result[0]?.transcript ?? "";
        if (result.isFinal) settled.current += said;
        else interim += said;
      }
      const existing = base.current;
      const joiner = !existing || /\s$/.test(existing) ? "" : " ";
      const whole = `${existing}${joiner}${settled.current}${interim}`.trimStart();
      if (session.current !== live) {
        const now = read.current();
        if (now !== wrote) {
          const next = withTheRest(now, wrote, whole);
          wrote = whole;
          if (next !== now) write.current(next);
          return;
        }
      }
      wrote = whole;
      write.current(whole);
    };

    live.onerror = (event) => {
      if (!current()) return;
      const kind = event.error ?? "";
      if (kind === "no-speech" || kind === "aborted") return;
      const denied = kind === "not-allowed" || kind === "service-not-allowed";
      if (denied) refused = true;
      setError(denied ? "dictation-denied" : "dictation-failed");
      setEngineRefused(denied);
      setListening(false);
      session.current = null;
      modeRef.current = "none";
    };

    live.onend = () => {
      if (session.current === live) {
        session.current = null;
        setListening(false);
      }
    };

    try {
      live.start();
      session.current = live;
      setListening(true);
    } catch {
      setError("dictation-failed");
      modeRef.current = "none";
    }
  }, [currentSurface, locale]);

  const start = useCallback(() => {
    if (notepadRef.current && runSurfaceRef.current && runSurfaceRef.current !== currentSurface()) {
      teardown({ persistActiveRecording: true, clearPersistedClip: false });
    }
    if (canRecordSpeech()) {
      startAudioRecording();
    } else {
      startSpeechFallback();
    }
  }, [currentSurface, startAudioRecording, startSpeechFallback, teardown]);

  /* PAUSE, RESUME, RETRY AND DISCARD. In Gemini audio mode, Pause stops the mic
     and transcribes what was said so far into the view so the user can read or
     mend it right away, then tap Resume to add more or Save/Done to keep it. */
  const pause = useCallback(() => {
    if (modeRef.current === "audio" || recordingRef.current || startingAudioRef.current) {
      if (startingAudioRef.current && !recordingRef.current) {
        run.current += 1;
        startingAudioRef.current = false;
        releaseAudioHardware();
        setListening(false);
        heldRef.current = true;
        setHeld(true);
        return;
      }
      void settleAudioRecording(true, false);
      return;
    }
    session.current?.stop();
    session.current = null;
    setListening(false);
    heldRef.current = true;
    setHeld(true);
  }, [releaseAudioHardware, settleAudioRecording]);

  /* Screen lock, app switch, or incoming call pauses recording cleanly so the
     microphone is released and spoken audio is preserved instead of wedging. */
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && (recordingRef.current || startingAudioRef.current)) {
        pause();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [pause]);

  const retry = useCallback(() => {
    if (transcribingRef.current || inFlightSettleRef.current || !activeRetryClipRef.current) return;
    void settleAudioRecording(true, false);
  }, [settleAudioRecording]);

  const retrySavedClip = useCallback(() => {
    if (transcribingRef.current || inFlightSettleRef.current || recordingRef.current || startingAudioRef.current) return;
    const clip = (activeRetryClipRef.current && ownsClip(activeRetryClipRef.current) ? activeRetryClipRef.current : savedClipsRef.current.find(ownsClip)) ?? null;
    if (!clip) return;
    const mine = ++run.current;
    base.current = read.current();
    before.current = base.current;
    modeRef.current = "audio";
    activeRetryClipRef.current = clip;
    setHasAudio(true);
    setKeptAsAudio(false);
    setError("");
    let settlePromise!: Promise<"ok" | "empty" | "error" | "stale">;
    settlePromise = (async () => {
      try {
        const outcome = await transcribeRecordedClip(clip, mine, () => false);
        if (outcome === "empty" && mounted.current && read.current().trim() === before.current.trim()) {
          setError("dictation-empty");
        }
        return outcome;
      } finally {
        if (inFlightSettleRef.current === settlePromise) {
          inFlightSettleRef.current = null;
          promoteToFinishRef.current = false;
        }
      }
    })();
    inFlightSettleRef.current = settlePromise;
  }, [ownsClip, transcribeRecordedClip]);

  const keepAudioAction = useCallback(async (): Promise<boolean> => {
    const handoff = onKeepAudioRef.current;
    if (!handoff || keepingAudioRef.current || transcribingRef.current || inFlightSettleRef.current) return false;
    const clip = (activeRetryClipRef.current && ownsClip(activeRetryClipRef.current) ? activeRetryClipRef.current : savedClipsRef.current.find(ownsClip)) ?? null;
    if (!clip) return false;
    keepingAudioRef.current = true;
    try {
      const stillOwned = await checkRetainedOwner(clip);
      if (!ownsClip(clip)) return false;
      if (!stillOwned) { forgetRetainedClip(clip); return false; }
      const result = await handoff(audioFileFromBlob(clip.blob, clip.mimeType), clip.id, notepadClipDraftId(clip));
      if (result === false) return false;
    } catch {
      return false;
    } finally {
      keepingAudioRef.current = false;
    }
    forgetRetainedClip(clip);
    if (mounted.current && ownsClip(clip)) {
      setError("");
      setKeptAsAudio(false);
      resetUi();
      modeRef.current = "none";
    }
    return true;
  }, [checkRetainedOwner, forgetRetainedClip, ownsClip, resetUi]);

  const discardSavedClip = useCallback(() => {
    const clip = (activeRetryClipRef.current && ownsClip(activeRetryClipRef.current) ? activeRetryClipRef.current : savedClipsRef.current.find(ownsClip)) ?? null;
    if (clip) forgetRetainedClip(clip);
    if (mounted.current) {
      setError("");
      setKeptAsAudio(false);
    }
  }, [forgetRetainedClip, ownsClip]);

  const discardDraftClips = useCallback(() => {
    for (const clip of savedClipsRef.current.filter(ownsClip)) forgetRetainedClip(clip);
  }, [forgetRetainedClip, ownsClip]);

  const resume = useCallback(() => {
    if (transcribingRef.current || inFlightSettleRef.current) return;
    if (!canRecordSpeech() && !engine()) {
      // Never silently dismiss ListeningView when resuming without an engine.
      setError("dictation-failed");
      heldRef.current = true;
      setHeld(true);
      return;
    }
    activeRetryClipRef.current = null;
    setCanRetry(false);
    start();
    heldRef.current = false;
    setHeld(false);
  }, [start]);

  const discard = useCallback(() => {
    const was = before.current;
    teardown({ persistActiveRecording: false, clearPersistedClip: true });
    if (mounted.current) {
      setError("");
      setKeptAsAudio(false);
    }
    write.current(was);
  }, [teardown]);

  return {
    listening,
    held,
    transcribing,
    active: listening || held || transcribing,
    seconds,
    hasAudio,
    hasSavedClip: savedClips.some(ownsClip),
    hasSavedClipNow,
    recoveryReady: loadedRecoveryKey === recoveryKey,
    recoveryFailed: Boolean(recoveryKey && failedRecoveryKey === recoveryKey),
    keptAsAudio,
    activity: meterSnapshotRef.current.activity,
    subscribeMeter,
    getMeterSnapshot,
    error,
    canRetry,
    retry,
    retrySavedClip,
    ...(hasKeepAudio ? { keepAudio: keepAudioAction } : {}),
    discardSavedClip,
    discardDraftClips,
    engineRefused,
    start,
    stop,
    finish,
    abort,
    pause,
    resume,
    discard,
  };
}
