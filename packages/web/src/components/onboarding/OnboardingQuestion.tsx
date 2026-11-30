/**
 * ═══ ONE QUESTION, ANSWERED IN THE BAR ═══════════════════════════════════
 *
 * The creature asks in its bubble; the answer happens in the bar under it.
 * The bar starts as Write · Photo · Say it. Each opens the same answer in a
 * different hand:
 *
 *   WRITE — the words get the whole width of the bar; mic and Save sit in a
 *   slim row under them (frame 1a).
 *   PHOTO — the image is the hero; a note is optional (frame 1b).
 *   SAY IT — tap to start, tap Done to stop (the frame drew hold-to-talk; an
 *   audit changed it to tap). Where the browser can turn speech into text it
 *   does, live, into the note; where it cannot, the clip is kept as a voice
 *   note and the server writes it out, as the composer already does.
 *
 * EVERY ANSWER IS AN ORDINARY INSPIRATION — `createInspiration`, with a
 * request id held for the whole answer so a retried Save is the same save,
 * and photos/clips uploaded through `uploadInspirationMedia` like the
 * composer's. Nothing here invents a second kind of thing.
 *
 * Bar buttons never fill: dim is disabled, white is pressable.
 */
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { ApiError, type ApiInspiration } from "../../lib/api";
import { draftProblem } from "../../lib/draft-problem";
import type { InspirationDraftMedia } from "../../lib/inspiration-draft-store";
import { saveAnswer, type AnswerMedia } from "../../lib/onboarding-save";
import { inspectInspirationPhoto, PHOTO_ACCEPT } from "../../lib/inspiration-photo";
import { t, type SupportedLocale } from "../../lib/locales";
import type { MessageKey } from "../../lib/i18n";
import { useAudioRecording } from "../../lib/use-audio-recording";
import { dictationAvailable, useDictation } from "../../lib/use-dictation";
import { whyOf } from "../../lib/why-failed";
import { ONBOARDING_QUESTIONS } from "../../lib/onboarding-progress";
import { Dots, Glyph } from "./Creature";
import { CreatureSlot, useCreatureStage } from "./CreatureStage";
import { SayBubble } from "./SayBubble";
import { prefersStillness, scriptEasing } from "../../lib/motion";

/* STRIPPED: each question's softer second line ("Write it, snap it, or say
   it."); the choices beneath show the ways. Founder, 2026-11-12:
   "strip all unnecessary descriptive text across the experience". */
const QUESTIONS: Array<{ ask: MessageKey }> = [
  { ask: "onboardingAskStuck" },
  { ask: "onboardingAskConversation" },
  { ask: "onboardingAskMore" },
];

type Mode = "choose" | "write" | "photo" | "voice";

/** The handoff's beats (see `receive`). */
const RECEIVE_MS = 500;
/* "Kept": the bubble shrinks to the word (`SayBubble`), then holds while the
   creature's light carries the confirmation. */
const KEPT_MS = 900;
/* Under reduced motion there is no shrink to wait for: the word, then on. */
const STILL_KEPT_MS = 700;
const ASK_MS = 300;
/** How long a screen's staged arrival takes, end to end (see `.onb-arrive`). */
const ARRIVE_MS = 1200;


/** The answer, as it looks on screen, shrinks into the creature and is gone. */
function flyInto(from: HTMLElement | null, to: { x: number; y: number }): void {
  if (!from || typeof from.animate !== "function") return;
  const box = from.getBoundingClientRect();
  if (!box.width) return;
  const ghost = from.cloneNode(true) as HTMLElement;
  ghost.setAttribute("aria-hidden", "true");
  ghost.classList.add("onb-ghost");
  Object.assign(ghost.style, { position: "fixed", left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, margin: "0" });
  (from.closest(".onb") ?? document.body).appendChild(ghost);
  const dx = to.x - (box.left + box.width / 2), dy = to.y - (box.top + box.height / 2);
  const flight = ghost.animate([
    { transform: "translate(0, 0) scale(1)", opacity: 1 },
    { transform: `translate(${dx}px, ${dy}px) scale(0.08)`, opacity: 0 },
  ], { duration: RECEIVE_MS, easing: scriptEasing("settle"), fill: "forwards" });
  flight.onfinish = () => ghost.remove();
  flight.oncancel = () => ghost.remove();
}

const WAVE = [10, 18, 26, 14, 22, 30, 16, 24, 12, 20, 28, 14, 10];

/** An answer given before any account exists, for the device to hold
    (`lib/onboarding-answers.ts`, in memory). Nothing in it has been sent anywhere. */
export interface AnswerToHold {
  requestId: string;
  text: string;
  prompt: string;
  media: Array<{ type: "image" | "audio"; name?: string; blob: Blob }>;
}

export function OnboardingQuestion({ locale, index, profileId, calling, onTouched, onSaved, simulate = false, hold }: {
  locale: SupportedLocale;
  /** Signed out: the answer is held on this device instead of saved, and
      handed back as though it had been. No model reads it (none can). */
  hold?: (answer: AnswerToHold) => Promise<void>;
  /** Dev preview: nothing is uploaded or saved; the answer is handed back as
      though it had been (`lib/onboarding-preview.ts`). */
  simulate?: boolean;
  index: number;
  /** Absent while signed out (`hold` takes the answer instead). */
  profileId: string | null;
  /** The bar glows until the person first touches it. */
  calling: boolean;
  onTouched: () => void;
  onSaved: (saved: ApiInspiration) => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const question = QUESTIONS[index] ?? QUESTIONS[0]!;
  const [mode, setMode] = useState<Mode>("choose");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  const [audio, setAudio] = useState<File | null>(null);
  const [voiceOn, setVoiceOn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const textRef = useRef(text); textRef.current = text;
  const fileInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  /* One identity per answer: a retried Save is the same save to the server. */
  const requestId = useRef<string>(crypto.randomUUID());
  /* Upload receipts survive a failed save, so a retry does not upload twice. */
  /* KEYED BY THE FILE ITSELF, not by "photo"/"audio": a photo replaced after
     a failed save is a different file and must upload itself, never inherit
     the receipt — and the stored object — of the one it replaced. */
  const uploaded = useRef(new WeakMap<Blob, NonNullable<InspirationDraftMedia["uploaded"]>>());

  /* ═══ THE HANDOFF, after a Save lands (founder: "should have confirmation
     visually somehow the agent received ur input and is asking the next
     question"). Three beats, about a second and a half:
       receive  the answer flies into the creature, which hops and flares —
                the keep it gets at home (`acknowledge`)
       kept     the bubble says "Saved" and the next dot fills
       ask      the bubble cross-fades to the next question, the bar returns
     Nothing can be pressed while it plays. A save that fails never starts
     it: the error is said and the answer stays. Under reduced motion there
     is no flight and no hop — "Saved" for a moment, then the next question. */
  const [handoff, setHandoff] = useState<"receive" | "kept" | "ask" | null>(null);
  const stage = useCreatureStage();
  const bar = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach((timer) => window.clearTimeout(timer)), []);
  const later = (ms: number, then: () => void) => { timers.current.push(window.setTimeout(then, ms)); };
  /* A NEW ID FOR EDITED WORDS ONLY WHEN THE LAST TRY DEFINITELY DID NOT
     SAVE (the server refused it: a 4xx other than a conflict). After an
     ambiguous failure (no answer, a 5xx) the save may have landed, so the
     id is kept and the server dedupes; if the words changed meanwhile, the
     conflict that follows is resolved in `saveAnswer`. A retry of the same
     answer always keeps its id. */
  const triedWith = useRef<string | null>(null);
  const refused = useRef(false);
  /* AFTER THE SAVE ITSELF FAILS AMBIGUOUSLY THE WORDS ARE HELD STILL: it may
     have landed under its id, so they cannot be typed over or spoken into
     until a retry settles it (saved, or definitely refused). An upload that
     failed saved nothing and locks nothing; Remove and Other ways always
     stay (a different answer then goes under a new id, `saveAnswer`). */
  const [unsettled, setUnsettled] = useState(false);
  const reachedSave = useRef(false);
  useEffect(() => {
    const now = `${text}\u0000${photo?.url ?? ""}\u0000${audio ? `${audio.name}:${audio.size}` : ""}`;
    if (refused.current && triedWith.current !== null && triedWith.current !== now) {
      requestId.current = crypto.randomUUID(); triedWith.current = null; refused.current = false;
    }
  }, [text, photo, audio]);
  /* A new question is a new answer: fresh words, fresh identity. */
  const asked = useRef(index);
  useEffect(() => {
    if (asked.current === index) return;
    asked.current = index;
    setMode("choose"); setText(""); setPhoto(null); setAudio(null); setVoiceOn(false); setError("");
    requestId.current = crypto.randomUUID();
    uploaded.current = new WeakMap();
  }, [index]);

  /* The first time this screen is shown it arrives in stages (the creature
     lands, the bubble grows from its tail, the dots and bar rise last);
     after that, questions follow each other inside it. */
  const [arrived, setArrived] = useState(false);
  useEffect(() => { const timer = window.setTimeout(() => setArrived(true), ARRIVE_MS); return () => window.clearTimeout(timer); }, []);

  const canDictate = dictationAvailable();
  const dictation = useDictation(() => textRef.current, (words) => setText(words), locale);
  const recording = useAudioRecording((file) => { setAudio(file); });
  const listening = canDictate ? dictation.listening : recording.phase === "recording" || recording.phase === "requesting";
  const finishing = recording.phase === "finishing";

  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  useEffect(() => { if (mode === "write") area.current?.focus(); }, [mode]);
  /* THE FIELD GROWS WITH THE WORDS, up to its cap (`max-height` in the sheet),
     so the first line never scrolls out of sight while the second is typed.
     Re-measured on every change of the words it holds. */
  useEffect(() => {
    const node = area.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${node.scrollHeight}px`;
  }, [text, mode]);
  /* The engine can end on its own after a long silence; the bar follows it. */
  useEffect(() => { if (!listening && mode === "photo") setVoiceOn(false); }, [listening, mode]);

  const touch = () => { onTouched(); setError(""); };
  const startVoice = () => {
    if (canDictate) dictation.start(); else void recording.start();
  };
  const stopVoice = () => {
    if (canDictate) dictation.stop(); else void recording.stop();
  };
  const choose = (next: Mode) => {
    touch();
    if (next === "photo") { fileInput.current?.click(); return; }
    setMode(next);
    if (next === "voice") startVoice();
  };
  const backToChoice = () => {
    if (listening) stopVoice();
    setMode("choose"); setVoiceOn(false); setAudio(null); setError("");
    if (photo) { setPhoto(null); }
    /* a different answer now: it is no longer the one that may have landed */
    setUnsettled(false);
  };

  const pickPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      const checked = await inspectInspirationPhoto(file);
      setPhoto({ file: checked, url: URL.createObjectURL(checked) });
      setMode("photo");
    } catch (reason) {
      setError(whyOf(reason, locale));
    }
  };

  const hasAnswer = Boolean(text.trim() || photo || audio);
  const canSave = hasAnswer && !saving && !listening && !finishing && !handoff;

  /** The answer has landed: hand it to the creature, then ask the next. */
  const receive = (saved: ApiInspiration) => {
    const still = prefersStillness();
    const target = stage?.center() ?? null;
    if (!still && target) flyInto(photoRef.current ?? bar.current, target);
    setHandoff("receive");
    setMode("choose"); setVoiceOn(false);
    later(still ? 0 : RECEIVE_MS, () => {
      if (!still) stage?.acknowledge();
      setHandoff("kept");
      later(still ? STILL_KEPT_MS : KEPT_MS, () => {
        const more = index + 1 < ONBOARDING_QUESTIONS;
        setHandoff(more ? "ask" : null);
        onSaved(saved);
        if (more) later(ASK_MS, () => setHandoff(null));
      });
    });
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true); setError("");
    const controller = new AbortController();
    if (simulate) {
      await new Promise((resolve) => window.setTimeout(resolve, 350));
      const words = text.trim();
      const kind = photo ? (words ? "mixed" : "image") : audio ? (words ? "mixed" : "audio") : "note";
      setSaving(false);
      receive({ id: `preview-${index}`, profileId, text: words, kind, source: "app" } as ApiInspiration);
      return;
    }
    /* The answer as it stands: words, and any picture or clip (with the
       receipt of an object already uploaded for it on a failed try). */
    const words = text.trim();
    reachedSave.current = false;
    triedWith.current = `${text}\u0000${photo?.url ?? ""}\u0000${audio ? `${audio.name}:${audio.size}` : ""}`;
    const media: AnswerMedia[] = [];
    if (photo) media.push({ type: "image", ...(photo.file.name ? { name: photo.file.name.slice(0, 255) } : {}), blob: photo.file, uploaded: uploaded.current.get(photo.file) });
    if (audio) media.push({ type: "audio", name: audio.name, blob: audio, uploaded: uploaded.current.get(audio) });
    if (hold) {
      try {
        await hold({ requestId: requestId.current, text: words, prompt: say(question.ask), media: media.map(({ uploaded: _receipt, ...item }) => item) });
        setSaving(false);
        receive({ id: `held-${index}`, profileId: "", text: words, kind: "note", source: "app" } as ApiInspiration);
      } catch {
        setError(say("worldComposerSaveFailed"));
        setSaving(false);
      }
      return;
    }
    if (!profileId) { setSaving(false); return; }
    try {
      /* THE SAME SAVE the held answers take after sign up (`saveAnswer`). */
      const saved = await saveAnswer({
        profileId, requestId: requestId.current, text: words, prompt: say(question.ask), media, signal: controller.signal,
        onUploaded: (at, receipt) => { const blob = media[at]?.blob; if (blob) uploaded.current.set(blob, receipt); },
        onNewRequestId: (fresh) => { requestId.current = fresh; },
        onSaving: () => { reachedSave.current = true; },
      });
      setSaving(false);
      setUnsettled(false);
      receive(saved);
    } catch (reason) {
      refused.current = reason instanceof ApiError && reason.status >= 400 && reason.status < 500 && reason.code !== "save_request_conflict";
      /* only the SAVE failing ambiguously holds the answer still: a picture
         or clip that did not upload (or a refused presign) saved nothing */
      setUnsettled(reachedSave.current && !refused.current);
      setError(say(draftProblem(reason, "worldComposerSaveFailed")));
      setSaving(false);
    }
  };

  const voiceProblem = canDictate
    ? dictation.error === "dictation-denied" ? say("worldComposerDictateDenied") : dictation.error === "dictation-failed" ? say("worldComposerDictateFailed") : ""
    : recording.error ? say(recording.error) : "";
  /* STRIPPED: "Tap Done when you're finished…" while listening; Done is on
     screen. Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */
  const hint = error || voiceProblem;

  const fileField = (
    <input ref={fileInput} type="file" accept={PHOTO_ACCEPT} hidden onChange={(event) => { void pickPhoto(event); }}
      data-testid="onboarding-photo-input" />
  );

  const listenBar = (
    <div className="onb-pill onb-listen" role="group" aria-label={say(question.ask)}>
      {!listening && !hasAnswer ? (
        <button type="button" className="onb-text-act" aria-label={say("onboardingChooseAnother")} onClick={backToChoice}>
          {say("onboardingOtherWays")}
        </button>
      ) : null}
      <div className={`onb-wave${listening ? " onb-wave--on" : ""}`} role="img" aria-label={listening ? say("onboardingListening") : undefined}
        aria-hidden={listening ? undefined : true}>
        {WAVE.map((height, at) => <span key={at} style={{ height, animationDelay: `${(at % 10) / 10}s` }} />)}
      </div>
      <button type="button" className={`onb-mic${listening ? " onb-mic--on" : ""}`} disabled={finishing || unsettled}
        aria-label={listening ? undefined : say("onboardingVoiceStart")}
        onClick={() => { touch(); if (listening) { stopVoice(); } else { startVoice(); } }}>
        {listening ? say("onboardingVoiceDone") : <Glyph kind="voice" size={22} />}
      </button>
      <button type="button" className="onb-word-btn" disabled={!canSave} onClick={() => { void save(); }}>{say("onboardingSave")}</button>
    </div>
  );

  const said = text.trim() || listening ? (
    <div className="onb-said">
      {/* STRIPPED: the "Your inspiration" label over your own words.
          Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */}
      <p className="onb-said-words">{text}{listening ? <span className="onb-caret" aria-hidden="true" /> : null}</p>
    </div>
  ) : audio ? (
    <div className="onb-said">
      <p className="onb-said-words">{say("onboardingVoiceRecorded")}</p>
    </div>
  ) : null;

  if (mode === "photo" && photo) {
    return (
      <main className="onb">
        <div className="onb-stage onb-ask">
          <div className="onb-ask-dots onb-ask-dots--tight"><Dots count={ONBOARDING_QUESTIONS} on={index + 1} className="onb-dots--center" /></div>
          <div className="onb-photo-head">
            <CreatureSlot size="tiny" glasses />
            <SayBubble say="photo" className="onb-chip"><p>{say("onboardingPhotoAsk")}</p></SayBubble>
          </div>
          <div ref={photoRef} className="onb-photo">
            <img src={photo.url} alt="" />
          </div>
          <button type="button" className="onb-text-act onb-photo-remove" disabled={saving} onClick={backToChoice}>
            {say("onboardingPhotoRemove")}
          </button>
          {voiceOn || audio ? said : null}
          <div className="onb-grow" />
          {voiceOn ? (
            <>
              {hint ? <p className="onb-error" role="status">{hint}</p> : null}
              {listenBar}
            </>
          ) : (
            <>
              {/* STRIPPED: "A few words is plenty. Or just Save." Only a
                  problem speaks here now. Founder, 2026-11-12:
                  "strip all unnecessary descriptive text across the experience". */}
              {error || voiceProblem ? <p className="onb-error" role="status">{error || voiceProblem}</p> : null}
              <form className="onb-note" onSubmit={(event) => { event.preventDefault(); void save(); }}>
                <textarea ref={area} rows={1} value={text} placeholder={say("onboardingNotePlaceholder")} aria-label={say("onboardingNotePlaceholder")}
                  disabled={saving} readOnly={unsettled} onChange={(event) => setText(event.currentTarget.value)} />
                <div className="onb-note-row">
                  <button type="button" className="onb-icon-btn" aria-label={say("onboardingSayInstead")} disabled={saving || unsettled}
                    onClick={() => { touch(); setVoiceOn(true); startVoice(); }}>
                    <Glyph kind="voice" />
                  </button>
                  <button type="submit" className="onb-word-btn" disabled={!canSave}>{say("onboardingSave")}</button>
                </div>
              </form>
            </>
          )}
        </div>
        {fileField}
      </main>
    );
  }

  const dotsOn = index + (handoff === "kept" ? 2 : 1);
  const locked = Boolean(handoff);
  return (
    <main className={`onb onb--lift${arrived ? "" : " onb-arrive"}`}>
      <div className="onb-stage onb-ask">
        <div className="onb-ask-dots"><Dots count={ONBOARDING_QUESTIONS} on={dotsOn} className="onb-dots--center" /></div>
        {/* THE ASK SITS AT THE OPTICAL CENTRE of whatever room is left between
            the dots and the bar — centred, then nudged up — so it holds on a
            short phone, a tall one and a desktop window alike. */}
        <div className="onb-center">
          <div className="onb-group">
            {/* THE BUBBLE IS ANCHORED AT ITS TAIL. It sits in a room of its own
                above the creature, held to the room's floor, so when it shrinks
                to "Kept" and grows into the next question it changes size
                upward and outward from the tail — and the creature, whose
                place does not depend on it, never moves. */}
            <div className="onb-ask-room">
              <SayBubble say={handoff === "kept" ? "kept" : `ask-${index}`} className="onb-ask-bubble">
                {handoff === "kept" ? (
                  <p role="status">{say("worldBubbleKept")}</p>
                ) : (
                  <h1>{say(question.ask)}</h1>
                )}
              </SayBubble>
            </div>
            <div className="onb-tail-gap" />
            <CreatureSlot size="large" glasses={handoff !== "kept"} />
          </div>
        </div>
        {mode === "voice" ? said : null}
        <div ref={bar} className="onb-bar-zone">
        {mode === "choose" ? (
          <>
            {error ? <p className="onb-error" role="alert">{error}</p> : (
              /* STRIPPED: "Choose one", and then the bouncing arrow (meeting,
                 2026-11-20: "I think the arrow is ... annoying"; audit,
                 2026-11-26): the bar is plain under the question. */
              null
            )}
            <nav className={`onb-pill onb-choose${calling && !locked ? " onb-choose--call" : ""}`} aria-label={say(question.ask)}>
              {/* THE HOME BAR'S PILL, so the bar you learn here is the bar
                  you meet at home: "Keep a thought…", then a picture and a mic. */}
              <button type="button" className="onb-choice onb-choice--field" disabled={locked} aria-label={say("worldBarKeepThought")} onClick={() => choose("write")}><span>{say("worldBarThoughtPrompt")}</span></button>
              <button type="button" className="onb-choice onb-choice--glyph" disabled={locked} aria-label={say("worldBarKeepScreenshot")} title={say("worldBarKeepScreenshot")} onClick={() => choose("photo")}><Glyph kind="photo" /></button>
              <button type="button" className="onb-choice onb-choice--glyph" disabled={locked} aria-label={say("worldBarKeepVoice")} title={say("worldBarKeepVoice")} onClick={() => choose("voice")}><Glyph kind="voice" /></button>
            </nav>
          </>
        ) : mode === "write" ? (
          <>
            {error ? <p className="onb-error" role="alert">{error}</p> : null}
            <form className="onb-note" onSubmit={(event) => { event.preventDefault(); void save(); }}>
              <textarea ref={area} rows={2} value={text} placeholder={say("onboardingWritePlaceholder")} aria-label={say(question.ask)}
                disabled={saving} readOnly={unsettled} onChange={(event) => setText(event.currentTarget.value)} />
              <div className="onb-note-row">
                <span className="onb-note-tools">
                  {!text.trim() ? (
                    <button type="button" className="onb-text-act" aria-label={say("onboardingChooseAnother")} onClick={backToChoice}>
                      {say("onboardingOtherWays")}
                    </button>
                  ) : null}
                  <button type="button" className="onb-icon-btn" aria-label={say("onboardingSayInstead")} disabled={saving || unsettled}
                    onClick={() => { touch(); setMode("voice"); startVoice(); }}>
                    <Glyph kind="voice" />
                  </button>
                </span>
                <button type="submit" className="onb-word-btn" disabled={!canSave}>{say("onboardingSave")}</button>
              </div>
            </form>
          </>
        ) : (
          <>
            {hint || !hasAnswer ? (
              <p className={error || voiceProblem ? "onb-error" : "onb-hint"} role="status">
                {hint || say("onboardingVoiceHintIdle")}
              </p>
            ) : null}
            {listenBar}
          </>
        )}
        </div>
      </div>
      {fileField}
    </main>
  );
}
