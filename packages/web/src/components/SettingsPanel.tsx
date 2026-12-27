import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { bookmarkletHref } from "../lib/bookmarklet";

import { changePassword, fetchCurrentViewer } from "../lib/api/auth";
import { apiPath, ApiError, getJson } from "../lib/api/http";
import { isMobileBuild, platformServices } from "../lib/platform";
import { checkedNativeApiOrigin } from "../lib/platform/api-origin";
import { fetchProfiles, type ApiOwnedProfile } from "../lib/api/profiles";
import { fetchSessions, revokeSession, type ApiSession } from "../lib/api/sessions";
import { fetchIntroductions, setIntroductionConsent } from "../lib/api/introductions";
import { listPasskeys, removePasskey, type ApiPasskey } from "../lib/api/first-visit";
import { INTRODUCTIONS_CHANGED } from "../lib/introductions";
import { supportedLocales } from "../lib/i18n";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { SurfaceHeader } from "./SurfaceHeader";
const LegalArticle = lazy(() => import("../pages/LegalDocument").then(module => ({ default: module.LegalArticle })));
import { HowItWorksBody } from "./HowItWorksPanel";
import { ConnectTools } from "./ConnectTools";

export interface SettingsPanelProps {
  locale: SupportedLocale;
  /** Who is signed in. The address identifies the account and is not editable. */
  email: string | null;
  name: string;
  onName: (value: string) => void;
  onLocale: (value: SupportedLocale) => void;
  /** True while a name write is in flight. Announced, never locking: the
      write fires while the person may still be typing. */
  nameBusy: boolean;
  /** True while a language write is in flight; locks only the language. */
  localeBusy: boolean;
  /** True when the last write was refused; silence is the success state. */
  failed: boolean;
  onSignOut: () => void;
  /** Given the current password when the account has one. */
  onDeleteAccount: (currentPassword?: string) => Promise<void>;
  onBeforeLeave?: (guard: (() => Promise<boolean>) | null) => void;
  /** Receives this panel's "<" handler (one level up, or close at the root),
      so the card's Escape does exactly what the "<" does. */
  onBackHandler?: (handler: (() => void) | null) => void;
  activeProfileId?: string;
  /** Called after any press that should put the panel away. */
  onClose: () => void;
  /** Opens Trash, where deleted inspirations wait 30 days (founder,
      2026-11-26: "put trash in profile or sth"). */
  onOpenTrash?: () => void;
  /** Closes Settings and has the creature ask for saves from other apps again. */
  onBringIn?: () => void;
  /** Opens what a developer connects (Claude Code, Codex, the browser button). */
  onDeveloper?: () => void;
}

/** The current Settings subpage; null is the overview. */
type Open = null | "account" | "sessions" | "password" | "danger" | "intro" | "info" | "terms" | "privacy";
/* PROGRESSIVE DISCLOSURE (founder, 2026-11-27: "use more progressive
   disclosure"): everything about you sits behind one Account row, and its
   own pages step back to it, not to the overview. */
const PARENT: Record<Exclude<Open, null>, Open> = { account: null, intro: null, info: null, terms: null, privacy: null, password: "account", sessions: "account", danger: "account" };
const TITLE: Record<Exclude<Open, null>, Parameters<typeof t>[1]> = {
  account: "settingsGroupAccount", sessions: "profileSessionsTitle", password: "profileChangePassword", danger: "profileDelete",
  intro: "settingsIntroductions", info: "worldHowItWorksTitle", terms: "legalTermsLink", privacy: "legalPrivacyLink",
};

/* ═══ EVERY PAGE UNDER SETTINGS IS ONE GROUPED LIST (desktop audit,
   2026-12-27, SET-02: "five layouts under one menu, and three button looks
   that exist nowhere else") ═══ The root and Account were the grouped list;
   Devices was bare hairlined rows, Password and Delete a loose sentence over
   an outlined pill, How it works bold headings, Developer grey filled pills.
   Now each page is the one list (`.waka-settings-list`), and what a page
   commits or destroys is the LAST ROW of its group, a word in full ink with
   no box (the fourth of the five looks, six-laws Law 5). A confirm asks in
   the row's own place, Cancel beside the act. A word that acts on one row
   (a device's Sign out, a passkey's Remove) stands at that row's end. */
export function SettingsPanel(props: SettingsPanelProps): JSX.Element {
  const say = useCallback((key: Parameters<typeof t>[1]) => t(props.locale, key), [props.locale]);
  const [open, setOpen] = useState<Open>(null);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<Open>(null);
  useEffect(() => {
    if (open !== null) heading.current?.focus();
    else if (previous.current !== null) panel.current?.querySelector<HTMLButtonElement>(`[data-settings-target="${previous.current}"]`)?.focus();
    previous.current = open;
  }, [open]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const stepUp = () => {
    if (open === null) props.onClose();
    else { setConfirmDelete(false); setDeletePassword(""); setDeleteTrouble(undefined); setOpen(PARENT[open]); }
  };
  const stepUpRef = useRef(stepUp); stepUpRef.current = stepUp;
  useEffect(() => {
    props.onBackHandler?.(() => stepUpRef.current());
    return () => props.onBackHandler?.(null);
  }, []);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /* ═══ THE PASSWORD, ONCE MORE, BEFORE THE ONE ACT WITH NO UNDO (G17) ═══
     A session lasts thirty days; an unlocked phone holds one. An account
     that signs in with a password gives it again here. Whether there is one
     is asked when this page opens (`GET /auth/me`), and the server is still
     the judge: if it was needed and not sent, it says so and the field
     appears. An account with no password (Google, Apple) sees no field. */
  const [needsPassword, setNeedsPassword] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteTrouble, setDeleteTrouble] = useState<Parameters<typeof t>[1]>();
  useEffect(() => {
    if (open !== "danger") return;
    let current = true;
    void fetchCurrentViewer().then(viewer => { if (current && viewer?.account.hasPassword) setNeedsPassword(true); }).catch(() => undefined);
    return () => { current = false; };
  }, [open]);
  const commitDelete = () => {
    if (deleting || (needsPassword && !deletePassword)) return;
    setDeleting(true);
    setDeleteTrouble(undefined);
    void props.onDeleteAccount(needsPassword ? deletePassword : undefined).catch((error: unknown) => {
      if (!alive.current) return;
      const code = error instanceof ApiError ? error.code : undefined;
      /* Asked for and not sent: the field is the whole answer, no line. */
      if (code === "password_required") { setNeedsPassword(true); return; }
      setDeletePassword("");
      setDeleteTrouble(code === "incorrect_current_password" ? "profilePasswordIncorrect"
        : error instanceof ApiError && error.status === 429 ? "profilePasswordWait" : "worldDeleteFailed");
    }).finally(() => { if (alive.current) setDeleting(false); });
  };
  const intro = useIntroductions();
  const row = (id: Exclude<Open, null>, label: string, quiet = false) => (
    <button type="button" className={`waka-settings-row${quiet ? " waka-settings-delete" : ""}`} data-settings-target={id} onClick={() => setOpen(id)}>{label}</button>
  );

  return (
    <div ref={panel} className="waka-settings" role="group" aria-label={say("worldSettingsOpen")}>
      <SurfaceHeader locale={props.locale}
        back={{ kind: open === null ? "close" : "back", onBack: stepUp }}
        titleRef={heading}
        title={say(open === null ? "worldSettingsOpen" : TITLE[open])} />
      <div className="waka-settings-content" key={open ?? "overview"}>
      {/* ═══ ONE LIST, ONE ROW (founder, 2026-12-26, of this screen: "I took
          screenshots of all the things that look 'off'"; "Every single text
          and design component must earn its place so we strip out anything
          not absolutely necessary") ═══ It was four boxes under three small
          headings, with three different marks at the rows' ends. A heading
          over one row named the row twice, and a mark on every row told
          nobody anything. Now it is one list of rows that say what they do.
          Replaces "four blocks, each its own" (2026-11-27), the group
          headings (2026-11-26) and the arrow that left Settings for Trash
          (2026-11-27). Everything that was here is here. */}
      {open === null ? (
      <section className="waka-settings-section waka-settings-block" aria-label={say("worldSettingsOpen")}>
        <div className="waka-settings-list">
          <button type="button" className="waka-settings-row waka-settings-me" data-settings-target="account" onClick={() => setOpen("account")}>
            <span className="waka-settings-me-text">
              <span>{props.name || say("settingsGroupAccount")}</span>
              {props.email ? <span className="waka-settings-me-email">{props.email}</span> : null}
            </span>
          </button>
          <ProfileExportControl locale={props.locale} />
          {/* A ROW IS ONE LINE (desktop audit, 2026-12-27, SET-08): the
              introductions switch stood here with two lines of what is
              shared under it, a paragraph inside a list of words. The row
              opens its page now, and the sentence stands there beside the
              switch it is about, so it is read where the choice is made.
              Shown where the feature is offered, and always while it is on. */}
          {intro.shown ? row("intro", say("settingsIntroductions")) : null}
          {/* THE LASTING DOOR IN (goal: principles-as-context, Phase 5). The
              day-one ask comes once; after it, screenshots and notes saved
              elsewhere had no way in but the notepad, where files join one
              note. This closes Settings and the creature asks again, in its
              own bubble, with the same acts: one save per photo or note. */}
          {props.onBringIn ? <button type="button" className="waka-settings-row" data-settings-bring-in
            onClick={() => { props.onClose(); props.onBringIn?.(); }}>
            {say("settingsBringIn")}
          </button> : null}
          {props.onOpenTrash ? <button type="button" className="waka-settings-row" onClick={() => { props.onClose(); props.onOpenTrash?.(); }}>
            {say("worldDeletedShelf")}
          </button> : null}
          {row("info", say("worldHowItWorksTitle"))}
          {/* In Settings, as pages with "<" back (no dead end). */}
          {row("terms", say("legalTermsLink"))}
          {row("privacy", say("legalPrivacyLink"))}
          {/* THE TOOLS A DEVELOPER CONNECTS (Claude Code, Codex, their keys,
              the browser button) are a row of the list (desktop audit,
              2026-12-27, SET-08). It hung under the group as a 13px grey
              word, a second kind of thing on a page of rows. It is the last
              door of the list; Sign out, the way out, closes it. Replaces
              "one quiet word at the very foot" (2026-12-26). */}
          {props.onDeveloper ? <button type="button" className="waka-settings-row" data-settings-developer onClick={props.onDeveloper}>
            {say("settingsDeveloper")}
          </button> : null}
          <button type="button" className="waka-settings-row waka-account-out" onClick={() => { props.onClose(); props.onSignOut(); }}>
            {say("worldSignOutLower")}
          </button>
        </div>
      </section>
      ) : open === "account" ? (
      /* ═══ ONE LIST, AS SETTINGS IS (the second whole-flow walk, 2026-12-26) ═══
          "Placement should also optimize for simplicity and beauty and
          consistent across entire experience." Here the address, the name
          and the language are rows of the list (a small label over the
          value, the field with no box of its own), then the passkeys, then
          devices, password and, last and quieter, delete. */
      <section className="waka-settings-section waka-settings-block" aria-label={say("settingsGroupAccount")}>
        <div className="waka-settings-list">
          {/* WHO THIS IS. Not editable: the address identifies the account
              and changing it is a different act with its own verification. */}
          {props.email ? <div className="waka-account-field waka-settings-field waka-settings-fact">
            <span>{say("settingsEmailLabel")}</span>
            <p className="waka-settings-who">{props.email}</p>
          </div> : null}

          <label className="waka-account-field waka-settings-field">
            <span>{say("profileNickname")}</span>
            <input type="text" value={props.name} aria-busy={props.nameBusy} autoComplete="name"
              onChange={(event) => props.onName(event.currentTarget.value)} />
          </label>

          <label className="waka-account-field waka-settings-field">
            <span>{say("profileLanguageLabel")}</span>
            {/* STRIPPED: "The language WAKA uses with you." under the label.
                Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */}
            <select value={props.locale} disabled={props.localeBusy}
              onChange={(event) => props.onLocale(event.currentTarget.value as SupportedLocale)}>
              {supportedLocales.map((option) => (
                <option key={option.code} value={option.code}>{option.nativeLabel}</option>
              ))}
            </select>
          </label>
          <PasskeysControl locale={props.locale} />
          {row("sessions", say("profileSessionsTitle"))}
          {row("password", say("profileChangePassword"))}
          {/* DELETE ACCOUNT AT THE VERY BOTTOM OF ACCOUNT, as iOS keeps it: never
              on the overview, one page and two presses away. */}
          {row("danger", say("profileDelete"), true)}
        </div>
        {props.failed ? (
          <p className="waka-account-failed" role="alert">{say("profileSaveError")}</p>
        ) : null}
      </section>
      ) : open === "sessions" ? <div className="waka-settings-body"><ProfileConnections locale={props.locale} /></div>
        : open === "password" ? <PasswordChangeForm locale={props.locale} />
        : open === "danger" ? (
      /* ═══ THE ONE IRREVERSIBLE ACT, LAST AND TWICE-PRESSED ═════════════
          Behind Account, behind its own page, behind a second press. A
          destructive confirm always offers Cancel (nav system R8), beside
          the act, in the row the act stood in. */
      <div className="waka-settings-body">
        <section className="waka-settings-section waka-settings-block" aria-label={say("profileDelete")}>
          <div className="waka-settings-list">
            <p className="waka-settings-note">{say("profileDeleteHint")}</p>
            {confirmDelete && !deleting ? <>
              {needsPassword ? <label className="waka-account-field waka-settings-field">
                <span>{say("profileCurrentPassword")}</span>
                <input type="password" autoComplete="current-password" maxLength={200} value={deletePassword} autoFocus
                  onChange={event => setDeletePassword(event.currentTarget.value)}
                  onKeyDown={event => { if (event.key === "Enter") commitDelete(); }} />
              </label> : null}
              <div className="waka-settings-row waka-settings-pair">
                <button type="button" className="waka-over-clear waka-settings-cancel"
                  onClick={() => { setConfirmDelete(false); setDeletePassword(""); setDeleteTrouble(undefined); }}>{say("profileConnectionCancel")}</button>
                {/* Dim until the password is typed, as Change password is. */}
                <button type="button" className="waka-over-clear" data-settings-commit disabled={needsPassword && !deletePassword}
                  onClick={commitDelete}>{say("worldDeleteItAnyway")}</button>
              </div>
            </> : <button type="button" className="waka-settings-row" data-settings-commit disabled={deleting}
              onClick={() => setConfirmDelete(true)}>
              {say(deleting ? "profileRemoving" : "profileDelete")}
            </button>}
          </div>
          {deleteTrouble && !deleting ? <p className="waka-account-failed" role="alert">{say(deleteTrouble)}</p> : null}
        </section>
      </div>
      ) : open === "intro" ? (
      <div className="waka-settings-body">
        <section className="waka-settings-section waka-settings-block" aria-label={say("settingsIntroductions")}>
          <div className="waka-settings-list">
            <p className="waka-settings-note">{say("introSettingsFine")}</p>
            {/* One row that names its act: turn on, or turn off. */}
            <button type="button" className="waka-settings-row" data-settings-commit disabled={intro.busy || !intro.state} aria-pressed={intro.state?.enabled ?? false} onClick={intro.flip}>
              {say(intro.state?.enabled ? "introTurnOff" : "introTurnOn")}
            </button>
          </div>
          {intro.failed ? <p className="waka-account-failed" role="alert">{say("introChangeFailed")}</p> : null}
        </section>
      </div>
      ) : open === "info" ? <div className="waka-settings-body"><HowItWorksBody locale={props.locale} /></div>
        : <div className="waka-settings-body"><Suspense fallback={null}><LegalArticle kind={open === "terms" ? "terms" : "privacy"} /></Suspense></div>}
      </div>
    </div>
  );
}

function PasswordChangeForm({ locale }: { locale: SupportedLocale }): JSX.Element {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState<Parameters<typeof t>[1]>();
  const busy = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* NOTHING TO SEND UNTIL BOTH ARE TYPED (desktop audit, 2026-12-27, SET-03).
     The fields were `required`, so an empty press raised the browser's own
     bubble, white with an orange mark and in the browser's language, inside
     a Korean product. The form takes no browser validation now: the act is
     dim until both fields hold something, and what the server refuses is
     said in the page's one trouble line. */
  const ready = currentPassword.length > 0 && newPassword.length > 0;

  const submit = async () => {
    if (busy.current || !ready) return;
    busy.current = true;
    setSubmitting(true);
    setNotice(undefined);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setNotice("profilePasswordChanged");
    } catch (error) {
      if (error instanceof ApiError && error.code === "incorrect_current_password") setNotice("profilePasswordIncorrect");
      else if (error instanceof ApiError && error.code === "password_not_set") setNotice("profilePasswordNotSet");
      else if (error instanceof ApiError && error.status === 400) setNotice("profilePasswordInvalid");
      else if (error instanceof ApiError && error.status === 429) setNotice("profilePasswordWait");
      else if (error instanceof ApiError && error.status === 401) setNotice("profilePasswordSignIn");
      else setNotice("profilePasswordUnconfirmed");
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  return <form className="waka-settings-body" aria-busy={submitting} noValidate
    onSubmit={event => { event.preventDefault(); void submit(); }}>
    <div className="waka-settings-section waka-settings-block"><div className="waka-settings-list">
      <label className="waka-account-field waka-settings-field">
        <span>{say("profileCurrentPassword")}</span>
        <input type="password" autoComplete="current-password" maxLength={200}
          value={currentPassword} disabled={submitting} onChange={event => setCurrentPassword(event.currentTarget.value)} />
      </label>
      <label className="waka-account-field waka-settings-field">
        <span>{say("profileNewPassword")}</span>
        <input type="password" autoComplete="new-password" maxLength={200}
          value={newPassword} disabled={submitting} onChange={event => setNewPassword(event.currentTarget.value)} />
      </label>
      <button type="submit" className="waka-settings-row" data-settings-commit disabled={submitting || !ready}>{say("profileChangePassword")}</button>
    </div>
    {notice && notice !== "profilePasswordChanged" ? <p className="waka-account-failed" role="alert">{say(notice)}</p> : null}
    {/* What the change does elsewhere, until it has been done; then that it was. */}
    <p className="waka-settings-note" role={notice === "profilePasswordChanged" ? "status" : undefined}>{say(notice === "profilePasswordChanged" ? notice : "profilePasswordRevokesSessions")}</p>
    </div>
  </form>;
}

/** How long Download my data waits before it says it failed. */
const EXPORT_DEADLINE_MS = 60_000;

function ProfileExportControl({ locale }: { locale: SupportedLocale }) {
  const pending = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"profileExportTooLarge" | "profileExportFailed">();
  useEffect(() => () => {
    pending.current?.abort();
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);

  async function prepare() {
    if (pending.current || objectUrl.current) return;
    const request = new AbortController();
    pending.current = request;
    setError(undefined);
    setBusy(true);
    /* NEVER STUCK (founder, 2026-11-27: "it's just like stuck here"): a read
       that has not answered in a minute is called failed, with its retry. */
    let timedOut = false;
    const deadline = window.setTimeout(() => { timedOut = true; request.abort(); }, EXPORT_DEADLINE_MS);
    try {
      if (isMobileBuild) {
        await (await platformServices()).openBrowser(checkedNativeApiOrigin());
      } else {
        const bundle = await getJson<{ export: unknown }>(apiPath("/export"), "Could not prepare export", request.signal);
        if (request.signal.aborted) return;
        if (!bundle?.export || typeof bundle.export !== "object") throw new Error("Invalid profile export");
        const blob = new Blob([JSON.stringify(bundle)], { type: "application/json" });
        objectUrl.current = URL.createObjectURL(blob);
        setUrl(objectUrl.current);
        /* ONE PRESS: the file starts downloading as soon as it is ready; the
           row then offers it again by its own link. */
        const link = document.createElement("a");
        link.href = objectUrl.current; link.download = "waka-profile.json";
        document.body.append(link); link.click(); link.remove();
      }
    } catch (failure) {
      if (timedOut) setError("profileExportFailed");
      else if (!request.signal.aborted) {
        setError(failure instanceof ApiError && failure.code === "export_too_large"
          ? "profileExportTooLarge" : "profileExportFailed");
      }
    } finally {
      window.clearTimeout(deadline);
      pending.current = null;
      if (!request.signal.aborted || timedOut) setBusy(false);
    }
  }

  return (
    <div className="waka-settings-export">
      {url ? (
        <a className="waka-settings-row" href={url} download="waka-profile.json">{t(locale, "profileExportDownload")}</a>
      ) : (
        <button type="button" className="waka-settings-row" disabled={busy} onClick={() => void prepare()}>
          {/* GETTING READY IS THE ROW'S OWN WORDS (founder, 2026-11-27: a
              line under it sat outside the panel's padding), not a line below. */}
          <span role={busy ? "status" : undefined}>{t(locale, busy ? "profileExportPreparing" : isMobileBuild ? "profileExportInBrowser" : "profileExportPrepare")}</span>
        </button>
      )}
      {isMobileBuild && <p className="waka-settings-note">{t(locale, "profileExportBrowserHint")}</p>}
      {error && <p className="waka-account-failed" role="alert">{t(locale, error)}</p>}
    </div>
  );
}

/**
 * INTRODUCTIONS, WHERE THE OTHER PRIVACY CONTROLS LIVE (design "Agent
 * introductions", approved 2026-11-27). Read when Settings opens, and again
 * whenever home's bubble flips the switch, so the page never offers the act
 * that was just done. Its row stands where the feature is offered, and
 * always while it is on, so withdrawing never depends on being offered.
 */
function useIntroductions(): { state: { available: boolean; enabled: boolean } | null; shown: boolean; busy: boolean; failed: boolean; flip: () => void } {
  const [state, setState] = useState<{ available: boolean; enabled: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const read = (event?: Event) => (event as CustomEvent<{ source?: string }> | undefined)?.detail?.source === "settings" ? undefined : void fetchIntroductions()
      .then((next) => { if (live) setState({ available: next.available, enabled: next.consent.enabled }); }).catch(() => undefined);
    read();
    window.addEventListener(INTRODUCTIONS_CHANGED, read);
    return () => { live = false; window.removeEventListener(INTRODUCTIONS_CHANGED, read); };
  }, []);
  const flip = () => {
    if (!state) return;
    const enabled = !state.enabled;
    setBusy(true); setFailed(false);
    /* Home hears it too, so its bubble never speaks for the old switch. */
    void setIntroductionConsent(enabled).then(() => {
      setState({ ...state, enabled });
      window.dispatchEvent(new CustomEvent(INTRODUCTIONS_CHANGED, { detail: { enabled, source: "settings" } }));
    })
      .catch(() => setFailed(true)).finally(() => setBusy(false));
  };
  return { state, shown: Boolean(state && (state.available || state.enabled)), busy, failed, flip };
}

/**
 * THE PASSKEYS ON THIS ACCOUNT, shown and removable, so a way in nobody
 * remembers making is never left standing unseen. Absent when there are
 * none. The last way into an account (no password, no Google, no address)
 * is refused by the server, and said so here. No dates: states render,
 * numerals never.
 *
 * A ROW NAMES ITS THING, AND ITS ACT IS A WORD AT THE ROW'S END (desktop
 * audit, 2026-12-27, SET-05). Each passkey was a 12px label, set outside
 * the rows' inset, over a row that said only "Remove": the label was the
 * content and the act looked like the row, twice. One row a passkey now,
 * in Account's own list.
 */
function PasskeysControl({ locale }: { locale: SupportedLocale }): JSX.Element | null {
  const [keys, setKeys] = useState<ApiPasskey[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<"last" | "failed" | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void listPasskeys(controller.signal).then((body) => setKeys(body.passkeys)).catch(() => undefined);
    return () => controller.abort();
  }, []);
  if (!keys?.length) return null;
  const remove = (id: string) => {
    setBusy(id); setProblem(null);
    void removePasskey(id).then(() => setKeys((now) => (now ?? []).filter((key) => key.id !== id)))
      .catch((reason: unknown) => setProblem(reason instanceof ApiError && reason.code === "last_way_in" ? "last" : "failed"))
      .finally(() => setBusy(null));
  };
  return (
    <>
      {keys.map((key) => {
        const name = t(locale, key.synced ? "settingsPasskeySynced" : "settingsPasskeyHere");
        return <div key={key.id} className="waka-settings-row waka-settings-pair" data-passkey>
          <span>{name}</span>
          <button type="button" className="waka-over-clear" disabled={busy !== null} aria-label={`${name}: ${t(locale, "settingsPasskeyRemove")}`} onClick={() => remove(key.id)}>{t(locale, "settingsPasskeyRemove")}</button>
        </div>;
      })}
      {problem ? <p className="waka-account-failed" role="alert">{t(locale, problem === "last" ? "settingsPasskeyLast" : "settingsPasskeyFailed")}</p> : null}
    </>
  );
}

/* ═══ WHEN A DEVICE WAS LAST USED IS A STATE, NOT A READOUT (desktop audit,
   2026-12-27, SET-04; founder law: states render, numerals never) ═══ Each
   device printed "Last used 2026. 12. 26. 오전 2:53", a timestamp to the
   minute, four times down the page. What the person is deciding is whether
   a device is still theirs to keep signed in, and three states answer it:
   used today, this week, or not for a while. By calendar day, in the
   reader's own zone. */
export function deviceUsed(usedAt: number, now: number): "profileConnectionUsedToday" | "profileConnectionUsedThisWeek" | "profileConnectionUsedAWhileAgo" {
  const day = (ms: number) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const days = Math.round((day(now) - day(usedAt)) / 86_400_000);
  return days <= 0 ? "profileConnectionUsedToday" : days < 7 ? "profileConnectionUsedThisWeek" : "profileConnectionUsedAWhileAgo";
}

/** Device access can be revoked without selecting or deleting a memory owner. */
function ProfileConnections({ locale }: { locale: SupportedLocale }): JSX.Element {
  const say = useCallback((key: Parameters<typeof t>[1]) => t(locale, key), [locale]);
  const [sessions, setSessions] = useState<ApiSession[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<"load" | "end" | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const confirmation = useRef<HTMLParagraphElement>(null);
  const previousConfirmation = useRef<string | null>(null);
  useEffect(() => {
    if (confirm !== null) confirmation.current?.focus();
    else if (previousConfirmation.current !== null) list.current?.querySelector<HTMLButtonElement>(`[data-session-id="${previousConfirmation.current}"]`)?.focus();
    previousConfirmation.current = confirm;
  }, [confirm]);
  const alive = useRef(true);
  /* READ WHEN THE PAGE OPENS (desktop audit, 2026-12-27, SET-02): a "Refresh"
     word stood beside "Sign out everywhere else", a second act on a line
     that had one. Opening the page reads the list; when the read fails, the
     trouble line carries Try again, as trouble does everywhere. */
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchSessions();
      if (alive.current) setSessions(rows);
    } catch {
      if (alive.current) setError("load");
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => { alive.current = false; };
  }, [load]);

  const disconnect = async (session: ApiSession) => {
    setBusy(session.id);
    setError(null);
    setNotice("");
    try {
      await revokeSession(session.id);
      if (alive.current) {
        setSessions((rows) => rows?.filter((row) => row.id !== session.id) ?? null);
        setConfirm(null);
        setNotice(formatMessage(locale, "profileConnectionDisconnected", { name: session.deviceLabel || say("profileConnectionUnnamed") }));
      }
    } catch {
      if (alive.current) setError("end");
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  // The current browser already has Sign out. Never offer to disconnect it here.
  const now = Date.now();
  const live = sessions?.filter(row => new Date(row.expiresAt).getTime() > now);
  const current = live?.find(row => row.current);
  const others = live?.filter(row => !row.current);

  /* ONE PRESS FOR EVERY OTHER DEVICE (craft audit, 2026-11-26: thirty
     identical cards and no way out of them but thirty presses). The API
     revokes one session at a time, so this asks once and then revokes each
     in turn; any that fail stay on screen with the error. */
  const disconnectOthers = async () => {
    if (!others?.length) return;
    setBusy("others");
    setError(null);
    setNotice("");
    const ended: string[] = [];
    for (const session of others) {
      try { await revokeSession(session.id); ended.push(session.id); } catch { /* reported below */ }
      if (!alive.current) return;
    }
    setSessions(rows => rows?.filter(row => !ended.includes(row.id)) ?? null);
    setConfirm(null);
    setBusy(null);
    if (ended.length === others.length) setNotice(say("profileConnectionSignOutOthersDone"));
    else setError("end");
  };

  /* A confirm stands in the row it answers: the question, then Cancel
     beside the act. */
  const ask = (key: string, question: string, act: string, label: string | undefined, onYes: () => void) => (
    <div key={key} className="waka-settings-confirm">
      <p ref={confirmation} tabIndex={-1} className="waka-settings-note">{question}</p>
      <div className="waka-settings-row waka-settings-pair">
        <button type="button" className="waka-over-clear waka-settings-cancel" disabled={busy !== null} onClick={() => setConfirm(null)}>{say("profileConnectionCancel")}</button>
        <button type="button" className="waka-over-clear" disabled={busy !== null} aria-label={label} onClick={onYes}>{act}</button>
      </div>
    </div>
  );

  return <section className="waka-settings-section waka-settings-block" aria-label={say("profileSessionsTitle")}>
    {error ? <p className="waka-account-failed" role="alert">{say(error === "load" ? "profileConnectionsError" : "profileConnectionDisconnectError")}
      {error === "load" ? <>{" "}<button type="button" className="waka-over-clear" onClick={() => void load()}>{say("worldRetry")}</button></> : null}</p> : null}
    {loading && !sessions ? <p className="waka-settings-note" role="status">{say("worldInspirationsLoad")}</p> : null}
    {live ? <div ref={list} className="waka-settings-list" aria-busy={loading}>
      {/* THIS DEVICE FIRST, so the list starts from the one you are holding. */}
      {current ? <div className="waka-settings-row waka-settings-me">
        <span className="waka-settings-me-text">
          <span>{current.deviceLabel || say("profileConnectionUnnamed")}</span>
          <span className="waka-settings-me-email">{say("profileConnectionThisDevice")}</span>
        </span>
      </div> : null}
      {others?.length === 0 ? <p className="waka-settings-note">{say("profileAccountConnectionsEmpty")}</p> : null}
      {others?.map((session) => {
        const name = session.deviceLabel || say("profileConnectionUnnamed");
        if (confirm === session.id) return ask(session.id, formatMessage(locale, "profileConnectionDisconnectHint", { name }),
          say(busy === session.id ? "profileConnectionDisconnecting" : "profileConnectionDisconnect"),
          formatMessage(locale, "profileConnectionDisconnectLabel", { name }), () => void disconnect(session));
        return <div key={session.id} className="waka-settings-row waka-settings-pair waka-settings-me" data-session>
          <span className="waka-settings-me-text">
            <span>{name}</span>
            <span className="waka-settings-me-email">{say(deviceUsed(new Date(session.verifiedAt ?? session.lastSeenAt).getTime(), now))}</span>
          </span>
          <button type="button" className="waka-over-clear" disabled={loading || busy !== null} onClick={() => { setConfirm(session.id); setNotice(""); }}
            data-session-id={session.id}
            aria-label={formatMessage(locale, "profileConnectionDisconnectLabel", { name })}>
            {say("profileConnectionDisconnect")}
          </button>
        </div>;
      })}
      {/* THE PAGE'S ONE ACT IS ITS LAST ROW. */}
      {others && others.length > 1 ? (confirm === "others"
        ? ask("others", say("profileConnectionSignOutOthersHint"), say(busy === "others" ? "profileConnectionDisconnecting" : "profileConnectionSignOutOthersConfirm"), undefined, () => void disconnectOthers())
        : <button type="button" className="waka-settings-row" data-settings-commit data-session-id="others" disabled={loading || busy !== null}
          onClick={() => { setConfirm("others"); setNotice(""); }}>{say("profileConnectionSignOutOthers")}</button>) : null}
    </div> : null}
    {notice ? <p className="waka-settings-note" role="status">{notice}</p> : null}
  </section>;
}

/**
 * ═══ CONNECT (founder, 2026-11-27: "workflows that we want people to do such
 * as use WAKA in Claude Code or Codex ... should be a lot more prominent ...
 * a separate button outside of settings with a connector icon") ═══
 * The doors in and out of WAKA, together: your AI tools reading what WAKA
 * knows about you (Claude Code, Codex, their keys and what they read), and
 * the browser button that brings a page in.
 */
export function ConnectPanel({ locale, onClose, back = "close" }: {
  locale: SupportedLocale; onClose: () => void;
  /** "back" when it was reached from Settings: its "<" steps back there. */
  back?: "close" | "back";
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* React will not render a `javascript:` href, by design; the bookmarklet's
     one is set on the element after it mounts. */
  const bookmarklet = useRef<HTMLAnchorElement>(null);
  useEffect(() => { bookmarklet.current?.setAttribute('href', bookmarkletHref(window.location.origin)); });
  const [dragHint, setDragHint] = useState(false);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [profile, setProfile] = useState<ApiOwnedProfile | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetchProfiles(controller.signal).then(rows => {
      if (controller.signal.aborted) return;
      const human = rows.find(row => row.type === 'human');
      if (!human) throw new Error('Personal profile missing');
      setProfile(human);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);
  return (
    <div className="waka-settings" role="group" aria-label={say("settingsDeveloper")}>
      <SurfaceHeader locale={locale} back={{ kind: back, onBack: onClose }} title={say("settingsDeveloper")} />
      <div className="waka-settings-content">
        {/* NO HEADINGS (2026-12-26): a tool's name and whether it is
            connected say what its row is; a line above them said it again. */}
        <section className="waka-settings-section" aria-label={say("connectToolsHeading")}>
          {profile ? <ConnectTools key={profile.id} locale={locale} profile={profile} />
            /* TROUBLE IS ONE LINE, TRY AGAIN A WORD INSIDE IT (six-laws Law 5,
               "trouble has one place"; desktop audit 2026-12-27, SET-02: this
               one stood as a boxed button under its sentence). */
            : failed ? <p className="waka-account-failed" role="alert">{say('profilePersonalMcpLoadError')}{' '}
              <button type="button" className="waka-over-clear" onClick={() => setAttempt(n => n + 1)}>{say('worldRetry')}</button></p>
            : <p className="waka-settings-note" role="status">{say('worldInspirationsLoad')}</p>}
        </section>
        {isMobileBuild ? null : <section className="waka-settings-section waka-save-anywhere" aria-label={say("connectBringIn")}>
          {/* SAVE FROM ANYWHERE, behind its own row: the bookmarklet opens this
              app's /share with the page it was pressed on (lib/bookmarklet.ts). */}
          <section className="waka-connect-tool" aria-label={say("connectBrowserButton")}>
            <button type="button" className="waka-connect-tool-head" aria-expanded={browserOpen} onClick={() => setBrowserOpen(was => !was)}>
              <span className="waka-connect-tool-name"><span>{say("connectBrowserButton")}</span>
                <span className="waka-connect-tool-status">{say("connectBrowserStatus")}</span></span>
            </button>
            {/* THREE STEPS, BECAUSE IT DID NOT WORK AS ONE LINE (founder,
                2026-11-27: "how is this supposed to work? it doesn't work at
                all"): the bookmarks bar is hidden by default, so a drag had
                nowhere to land, and a press here can do nothing. */}
            {browserOpen ? <ol className="waka-connect-steps">
              <li><span className="waka-connect-step-title">{say("connectBrowserStepBar")}</span></li>
              <li><span className="waka-connect-step-title">{say("connectBrowserStepDrag")}</span>
                <a ref={bookmarklet} className="waka-bookmarklet" draggable
                  onClick={(event) => { event.preventDefault(); setDragHint(true); }}>{say("profileBookmarkletName")}</a>
                {dragHint ? <p className="waka-settings-note" role="status">{say("profileBookmarkletDragHint")}</p> : null}</li>
              <li><span className="waka-connect-step-title">{say("connectBrowserStepUse")}</span></li>
            </ol> : null}
          </section>
        </section>}
      </div>
    </div>
  );
}
