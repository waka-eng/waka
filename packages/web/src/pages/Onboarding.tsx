/**
 * /onboarding — the one thing WAKA needs before it can address you.
 *
 * WHAT A CRAFT PASS FOUND HERE, because this page had never had one.
 *
 * NO WAY OUT (Law 2, `docs/six-laws.md`). This route sits behind `RequireAuth`
 * and behind NOTHING ELSE — there is no check anywhere that the person has not
 * already finished onboarding. So a signed-in person who types `/onboarding`,
 * or follows an old link, lands on a form with one field, one submit, and no
 * control of any kind that leaves. Founder: "after I click on it, I feel like
 * I'm lost how to go back to the previous screen." This is that, in its purest
 * form, on the one surface where it is reached by accident rather than on
 * purpose.
 *
 * ═══ AND SINCE 2026-11 IT IS THE FIRST OF FIVE STEPS ════════════════════
 *
 * The name and language, then four intro frames, then home. It asks no
 * questions (founder, 2026-12-15: "we should just not ask for the things and
 * then start with this screen"): home's creature asks for the first save,
 * glasses on. Resumable (`lib/onboarding-progress.ts`), and stamped complete
 * as it leaves for home. The flow lives in `components/onboarding/`.
 *
 * The exit says two different true things depending on who is standing here,
 * and that is the whole reason it is not one button:
 *
 *   ALREADY SET UP — `account.onboardingCompletedAt` is written. Nothing is
 *   being asked of this person; they are here by address. The way out is the
 *   world, which is where they were.
 *
 *   NOT SET UP YET — there is no world to go back to, because they have not
 *   finished arriving. The only honest exit is to leave the account, and
 *   saying so beats a control that pretends there is somewhere else to be.
 *   Law 1: a control names exactly what it does.
 *
 * THE LANGUAGE FIELD IS BACK, and its absence was Law 3 rather than a choice.
 * The comment that stood here cited the founder's 2026-08-22 ruling that the
 * product speaks English only — which was REVERSED on 2026-08-31, and the
 * reversal landed on `Login`'s signup form with its own note: "the choice
 * drives what language the memory itself is written in — signals, the top of
 * mind, principles — so it belongs at the door, before the first keep."
 *
 * It landed on ONE door. This is the other one, and it is the only door a
 * person who signs in with Google ever passes through — they never see the
 * signup form, so until now they could not choose the language their memory
 * is written in at all, and the first thing WAKA wrote for them was written in
 * a guess. The plumbing was already here: `preferredLocale` was held in state
 * and sent to `updateProfile` with nothing on screen able to change it. The
 * page's own subtitle has been promising this field the whole time — "Choose
 * the name and language WAKA should use with you."
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { fetchInspirationSnapshot } from "../lib/api";
import { CreatureSlot, CreatureStage } from "../components/onboarding/CreatureStage";
import { Fine, QuietLine, Said } from "../components/onboarding/Skeleton";
import { renewShares, sharesAtTheDoor } from "../lib/shares-waiting";
import { OnboardingIntro } from "../components/onboarding/OnboardingIntro";
import { useAuth } from "../lib/auth-context";
import { caretAtADesk } from "../lib/desk-focus";
import {
  normalizeSupportedLocale,
  readStoredLocale,
  supportedLocales,
  t,
  writeStoredLocale,
} from "../lib/locales";
import type { SupportedLocale } from "../lib/locales";
import {
  clearOnboardingMarker,
  clearOnboardingExit,
  leaveOnboardingFor,
  introSeenBeforeAccount,
  onboardingStep,
  readOnboardingMarker,
  writeOnboardingMarker,
  type OnboardingStep,
} from "../lib/onboarding-progress";
import { onboardingPreviewRequested } from "../lib/onboarding-preview";
import { safeInAppPath } from '../lib/sign-in-destination';
import { currentKeep, discardHeldAnswers, endKeep, heldCount, uploadKeptAnswers, useHeldAnswersVersion } from "../lib/onboarding-answers";
import "../styles/onboarding.css";

function safeRedirect(from: unknown): string {
  return safeInAppPath(from) ?? '/';
}

/** How long keeping the held answers runs before its choices show. */
const KEEP_PATIENCE_MS = 20_000;
/** The fade from the last onboarding screen into home. */
const LEAVE_FADE_MS = 250;

type Phase =
  | { kind: "loading" }
  | { kind: "unreachable" }
  /* the answers held on this device going up as the first three saves */
  | { kind: "keeping" }
  | { kind: "keepFailed" }
  | OnboardingStep;

/* The browser's marker, with the intro passed before the account existed
   (`markIntroSeenBeforeAccount`) counted as seen, so it is not shown twice. */
function markerNow(accountId: string | null): ReturnType<typeof readOnboardingMarker> {
  return { ...readOnboardingMarker(accountId), ...(introSeenBeforeAccount() ? { introSeen: true } : {}) };
}

export default function OnboardingPage(): JSX.Element {
  const { account, profile, updateProfile, logout, signOutFailed } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { from?: unknown } | null;
  const locale = normalizeSupportedLocale(profile?.preferredLocale ?? readStoredLocale());
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const accountId = account?.id ?? null;
  /** How many saves the server holds, so naming resumes where they were. */
  const savedCount = useRef(0);
  const profileId = profile?.id ?? null;
  /* DEV ONLY: `?preview=1` walks the flow without saving or stamping anything. */
  const preview = onboardingPreviewRequested(location.search);

  /* WHERE THIS PERSON IS — the server's count of their saves, and the two
     marks this browser keeps. See `lib/onboarding-progress.ts`. */
  /* ONBOARDING'S ANSWERS GO UP FIRST (`lib/onboarding-answers.ts`): from
     this page's memory, and ONLY to the account the remember beat's own
     action returned (`keepFor`). A keep still pending waits here for that
     action's answer; a session whose profile is not the returned one is
     told so, with the choices, and receives nothing. Idempotent per answer;
     an account that already existed (met from "remember") then goes home:
     it is not onboarded twice. */
  const [kept, setKept] = useState(false);
  /* An account that already existed, met from remember, goes home after. */
  const leaveHome = () => { leaveOnboardingFor("/"); navigate("/", { replace: true }); };
  /* Keeping that takes long shows the choices, while it carries on. */
  const [keepSlow, setKeepSlow] = useState(false);
  useEffect(() => {
    if (phase.kind !== "keeping") { setKeepSlow(false); return undefined; }
    const timer = window.setTimeout(() => setKeepSlow(true), KEEP_PATIENCE_MS);
    return () => window.clearTimeout(timer);
  }, [phase.kind]);
  /* "Start without these": the held answers are let go and onboarding goes on */
  const skipHeld = useRef(false);
  /* the upload in flight, so letting the answers go can stop it first */
  const uploadAbort = useRef<AbortController | null>(null);
  /* The keep and the answers change as the remember beat's action answers. */
  const heldVersion = useHeldAnswersVersion();
  const keepNow = currentKeep();
  const keepKey = keepNow ? (keepNow.state === "for" ? `for:${keepNow.profileId}` : keepNow.state) : "none";
  /* Signing out or leaving this page stops an upload in flight. */
  useEffect(() => () => { uploadAbort.current?.abort(); }, []);
  useEffect(() => {
    if (!profileId || !accountId) return;
    if (preview) { setPhase({ kind: "intro" }); return; }
    const controller = new AbortController();
    setPhase({ kind: "loading" });
    void (async () => {
      const keep = skipHeld.current ? null : currentKeep();
      if (keep && !heldCount()) {
        endKeep();
        /* An account that already existed, met from the account screen
           (Sign in instead, Google that already had a WAKA): home. */
        if (account?.onboardingCompletedAt) { leaveHome(); return; }
      }
      else if (keep) {
        /* the action has not answered yet: its answer re-runs this */
        /* the app's own Google sheet answers by a deep link; MobileShell binds
           the account it returned (`keepFor`), which re-runs this */
        if (keep.state === "pending" || keep.state === "native") { setPhase({ kind: "keeping" }); return; }
        if (keep.profileId !== profileId) { setPhase({ kind: "keepFailed" }); return; }
        setPhase({ kind: "keeping" });
        /* a Retry while it still runs joins it (single flight), keeping its stop */
        const live = uploadAbort.current && !uploadAbort.current.signal.aborted ? uploadAbort.current : null;
        const stop = live ?? (uploadAbort.current = new AbortController());
        try { await uploadKeptAnswers(profileId, stop.signal); }
        catch { if (!controller.signal.aborted && !stop.signal.aborted) setPhase({ kind: "keepFailed" }); return; }
        setKept(true);
        if (controller.signal.aborted) return;
        if (account?.onboardingCompletedAt) { leaveHome(); return; }
      }
      const snapshot = await fetchInspirationSnapshot(profileId, controller.signal);
      if (controller.signal.aborted) return;
      savedCount.current = snapshot.total;
      setPhase(onboardingStep({ saved: snapshot.total, marker: markerNow(accountId), hasName: Boolean(profile?.name.trim()) }));
    })().catch(() => { if (!controller.signal.aborted) setPhase({ kind: "unreachable" }); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, accountId, attempt, keepKey]);
  void heldVersion;

  /* LEAVING, and the one place onboarding is stamped done. The stamp and the
     move happen together, so the route guard never sees a finished account
     standing on /onboarding. */
  /* INTO HOME, A FADE. Home's creature is drawn by the world at a place this
     page cannot know in advance, so the creature does not try to hop there;
     the whole scene fades and home is simply under it. */
  const [fading, setFading] = useState(false);
  const fadeOut = () => new Promise<void>((resolve) => {
    setFading(true);
    window.setTimeout(resolve, LEAVE_FADE_MS);
  });

  /* A share that arrived on the way in waits through onboarding (see
     `renewShares`): taken up now, put back freshly on the way to home. */
  const share = useRef(sharesAtTheDoor());

  /* Where onboarding was going is forgotten once onboarding is gone. */
  useEffect(() => () => clearOnboardingExit(), []);

  const finish = useCallback(async (destination: string) => {
    if (!profile) return;
    /* A preview stamps nothing: it returns home exactly as it found the account. */
    if (preview) { await fadeOut(); navigate("/", { replace: true }); return; }
    setLeaving(true); setLeaveError("");
    /* The fade comes FIRST: the moment onboarding is stamped, the route guard
       sends a finished account away from /onboarding, so the stamp and the
       move have to land together. A stamp that fails brings the scene back. */
    await fadeOut();
    leaveOnboardingFor(destination);
    try {
      await updateProfile({ name: profile.name, preferredLocale: normalizeSupportedLocale(profile.preferredLocale), completeOnboarding: true });
      clearOnboardingMarker(accountId);
      if (share.current.length) renewShares(share.current);
      navigate(destination, { replace: true });
    } catch {
      clearOnboardingExit();
      setFading(false);
      setLeaveError(say("profileSaveError"));
      setLeaving(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, accountId, navigate, updateProfile, locale, preview]);

  /* A NAME THAT IS THE LAST THING ASKED GOES WITH THE STAMP (2026-12-30): one
     question to the server where there were two in a row, half a second on a
     hall's line. The page stays, saying so, until the server has said yes; then
     the fade, then home. A no leaves the name in its field. */
  const nameIsLast = onboardingStep({ saved: savedCount.current, marker: { ...markerNow(accountId), named: true }, hasName: true }).kind === "done";
  const nameAndLeave = async (said: { name: string; preferredLocale: SupportedLocale }) => {
    const destination = safeRedirect(state?.from);
    leaveOnboardingFor(destination);
    try {
      await updateProfile({ ...said, completeOnboarding: true }, undefined, fadeOut);
    } catch (reason) {
      clearOnboardingExit(); setFading(false);
      throw reason;
    }
    clearOnboardingMarker(accountId);
    if (share.current.length) renewShares(share.current);
    navigate(destination, { replace: true });
  };

  /* DONE IS HOME. Nothing is asked here past the intro: the stamp and the
     move land together, once; a stamp that fails says so, with Retry. */
  const leftOnce = useRef(false);
  useEffect(() => {
    if (phase.kind !== "done" || leftOnce.current) return;
    leftOnce.current = true;
    void finish(safeRedirect(state?.from));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.kind]);

  const marker = preview ? <p className="onb-preview-mark" aria-label={say("onboardingPreviewMarkLabel")}>{say("onboardingPreviewMark")}</p> : null;
  /* ONE CREATURE FOR EVERY STEP (`CreatureStage`): the stage stays mounted
     while the steps under it change, so the creature hops from one to the
     next instead of each step drawing its own. */
  return <CreatureStage fading={fading}>{renderStep()}{marker}</CreatureStage>;

  function renderStep(): JSX.Element {
  if (phase.kind === "name") {
    /* FROM WHAT JUST HAPPENED, NOT FROM STORAGE. The marker is only a hint for
       coming back; a browser that keeps nothing (private mode, blocked site
       data) would read "not named" straight back and ask the name forever —
       and onboarding is mandatory, so that is a person stuck at the door. */
    return <NameStep kept={kept} onLast={nameIsLast ? nameAndLeave : undefined} onNamed={() => setPhase(onboardingStep({ saved: savedCount.current, marker: { ...markerNow(accountId), named: true }, hasName: true }))} />;
  }
  if (phase.kind === "intro") {
    return <OnboardingIntro locale={locale} onDone={() => { if (!preview) writeOnboardingMarker(accountId, { introSeen: true }); setPhase({ kind: "done" }); }} />;
  }
  /* ═══ WAITING AND TROUBLE STAND ON THE ONE SKELETON (2026-12-26) ═════════
     Found on the whole-flow walk, with this beside the name page: a smaller
     creature at another height, a grey line under it, and up to three bare
     words of equal weight. Founder: "Every single text and design component
     must earn its place"; "consistent across entire experience". So the
     creature says it in its bubble where it says everything else, the first
     way out is the one solid act, and the others are the quiet line. While
     it only waits there is nothing to press and nothing to read. */
  const trouble = phase.kind === "done" && leaveError && !leaving ? leaveError
    : phase.kind === "unreachable" ? say("onboardingLoadFailed")
    : phase.kind === "keepFailed" ? say("onboardingKeepFailed")
    : phase.kind === "keeping" && keepSlow ? say("onboardingKeeping") : null;
  const leaveFailed = phase.kind === "done" && Boolean(leaveError) && !leaving;
  return (
    <main className="onb onb--lift onb-entry">
      <div className="onb-stage">
        {trouble
          ? <Said sayKey={`wait-${phase.kind}`} line={trouble} lineRole="alert" titleId="onboarding-title" />
          : <div className="onb-entry-top"><div className="onb-entry-say" />{phase.kind === "keeping" ? <p className="sr-only" role="status">{say("onboardingKeeping")}</p> : null}<div className="onb-tail-gap" /><CreatureSlot size="large" /></div>}
        <div className="onb-ways">
          {!trouble && phase.kind === "keeping" ? <span className="chat-thinking-dots onb-wait-lights" aria-hidden="true"><i /><i /><i /></span> : null}
          {trouble ? (
            <button type="button" className="onb-peb onb-peb--lit" onClick={() => { if (leaveFailed) void finish(safeRedirect(state?.from)); else setAttempt((value) => value + 1); }}>{say("worldRetry")}</button>
          ) : null}
          <QuietLine>
            {/* NEVER STUCK: the answers can be let go (an account that already
                existed then goes home; a new one carries on with onboarding),
                or the person can leave. */}
            {trouble && !leaveFailed && phase.kind !== "unreachable" ? (
              <button type="button" className="onb-quiet" onClick={() => {
                /* stop the upload in flight first (every request carries
                   its signal), then let the answers go */
                skipHeld.current = true;
                uploadAbort.current?.abort();
                discardHeldAnswers();
                if (account?.onboardingCompletedAt) leaveHome(); else setAttempt((value) => value + 1);
              }}>{say("onboardingKeepWithout")}</button>
            ) : null}
            {trouble && !leaveFailed && phase.kind !== "unreachable" ? (
              <button type="button" className="onb-quiet" onClick={() => { void logout().catch(() => undefined); }}>{say("signOut")}</button>
            ) : null}
            {signOutFailed ? <span className="onb-quiet" role="alert">{say("profileSignOutError")}</span> : null}
          </QuietLine>
          <Fine />
        </div>
      </div>
    </main>
  );
  }
}

function NameStep({ onNamed, onLast, kept = false }: { onNamed: () => void; /** when nothing is asked after it: saves the name and leaves for home */ onLast?: (said: { name: string; preferredLocale: SupportedLocale }) => Promise<void>; kept?: boolean }): JSX.Element {
  const { account, profile, logout, updateProfile, signOutFailed } = useAuth();
  const [name, setName] = useState(profile?.name ?? "");
  const [preferredLocale, setPreferredLocale] = useState<SupportedLocale>(() =>
    normalizeSupportedLocale(profile?.preferredLocale ?? readStoredLocale()),
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /* The one thing asked here is a name: at a desk the caret is in it. */
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => caretAtADesk(form.current), []);
  const locale = preferredLocale;
  /* Written already, so this person is not being asked anything — see the
     note at the top of the file on which exit they are owed. */
  const alreadySetUp = Boolean(account?.onboardingCompletedAt);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const displayName = name.trim();
    if (!displayName) {
      setError(t(locale, "profileNicknameRequired"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (onLast) { await onLast({ name: displayName, preferredLocale }); return; }
      /* The intro is still to come, and onboarding is stamped only after it. */
      await updateProfile({ name: displayName, preferredLocale });
      writeStoredLocale(preferredLocale);
      writeOnboardingMarker(account?.id, { named: true });
      onNamed();
    } catch {
      setError(t(locale, "profileSaveError"));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    /* IN ONBOARDING'S OWN MATERIAL (founder, 2026-11-30, the onboarding
       first board): the creature asks, in its bubble, right after it said
       it will remember. The same creature that hopped through every step
       stands here (`CreatureSlot`); the field is a soft well, Continue the
       one lit pebble, the language a quiet word at the foot. The name is required:
       finishing onboarding sends it, and the server refuses an empty one. */
    <main className="onb onb--lift onb-entry">
      <div className="onb-stage">
        <Said sayKey={`name-${locale}`} titleId="onboarding-title" noteRole="alert"
          line={t(locale, kept ? "onboardingNameAskKept" : "onboardingNameAsk")} note={error ?? (signOutFailed ? t(locale, "profileSignOutError") : null)} />
        <form ref={form} className="onb-ways" onSubmit={handleSubmit} noValidate aria-labelledby="onboarding-title">
          <label className="onb-well-label">
            <span className="sr-only">{t(locale, "profileNickname")}</span>
            <input className="onb-well" type="text" name="name" autoComplete="name" value={name} disabled={submitting} required
              placeholder={t(locale, "profileNickname")} onChange={(event) => setName(event.currentTarget.value)} />
          </label>
          <button className="onb-peb onb-peb--lit" type="submit" disabled={submitting}>
            {submitting ? t(locale, "profileSaving") : t(locale, "onboardingContinue")}
          </button>
          {/* THE WAY OUT, one press, named for what it actually does. */}
          <QuietLine>
            {alreadySetUp ? (
              <Link className="onb-quiet" to="/">{t(locale, "profileBackHome")}</Link>
            ) : (
              <button type="button" className="onb-quiet" disabled={submitting} onClick={() => { void logout().catch(() => undefined); }}>
                {t(locale, "signOut")}
              </button>
            )}
            {/* THE LANGUAGE IS THE FIRST PAGE'S OWN QUIET WORD (2026-12-28), for
                whoever did not come by that page; whoever did has just been
                offered it, so it is not asked twice. It relabels this page at
                once, and is the language WAKA writes in. */}
            {introSeenBeforeAccount() ? null : supportedLocales.filter((option) => option.code !== locale).map((option) => (
              <button key={option.code} type="button" className="onb-quiet" lang={option.code} disabled={submitting}
                aria-label={`${t(locale, "profileLanguageLabel")}: ${option.nativeLabel}`}
                onClick={() => setPreferredLocale(option.code)}>{option.nativeLabel}</button>
            ))}
          </QuietLine>
          <Fine />
        </form>
      </div>
    </main>
  );
}
