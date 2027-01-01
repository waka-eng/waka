import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useAgainByItself } from "../lib/again-by-itself";
import { bookmarkletHref } from "../lib/bookmarklet";

import { changePassword, fetchCurrentViewer } from "../lib/api/auth";
import { answerWaits, askAboutAi, noteAi, sayAi, useAi, useAnswerWaits } from "../lib/ai-yes";
import { ApiError, neverHeard } from "../lib/api/http";
import { isMobileBuild, platformServices } from "../lib/platform";
import { fetchProfiles, type ApiOwnedProfile } from "../lib/api/profiles";
import { fetchSessions, revokeSession, type ApiSession } from "../lib/api/sessions";
import { fetchIntroductions, setIntroductionConsent } from "../lib/api/introductions";
import { listPasskeys, removePasskey, type ApiPasskey } from "../lib/api/first-visit";
import { INTRODUCTIONS_CHANGED } from "../lib/introductions";
import { latePiece } from "./LatePiece";
import { supportedLocales } from "../lib/i18n";
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { publicWebOrigin } from "../lib/public-origins";
import { BringInGroups, BringInLine, useBringIn, type BringIn } from "./SettingsBringIn";
import { RowState, SettingsAsk, SettingsFrame, SettingsGroup, SettingsWait } from "./SettingsFrame";
import { TrashGroups, useTrash } from "./SettingsTrash";
import { readWholeExport } from "../lib/whole-export";
const LegalArticle = lazy(() => import("../pages/LegalDocument").then(module => ({ default: module.LegalArticle })));
import { HowItWorksBody } from "./HowItWorksPanel";
import { ConnectTools } from "./ConnectTools";
import { NoticesRow } from "./NoticesOffer";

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
  /** Which of the two did not go, and whether it goes by itself. */
  said?: MessageKey | null;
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
  /** Something came back from Trash: the saves are read again. */
  onArchiveChanged?: () => void;
  /** The doors saves from other apps come in by (`SettingsBringIn`). */
  bringIn?: BringIn;
  /** The page it opens on, when it was not opened by its own cog. */
  startsAt?: "bring" | "people";
  /** How to keep WAKA on this phone's home screen; absent where it is there already, or cannot be. */
  onHomeScreen?: () => void;
  /** Opens the notepad, from the end of How WAKA works. */
  onSaveOne?: () => void;
  /** Opens the page of the program they are in; absent for everybody without a seat. */
  inProgram?: { name: string; onOpen: () => void };
  /** Opens `/admin` when this verified account is an admin. */
  onAdminHub?: () => void;
}

/** Finding people is a file of its own, brought only by whoever opens it, and its words only where the server says it is there. */
const PeopleLine = latePiece(() => import("./people/PeopleLine").then((m) => m.PeopleLine), { name: "finding people", leave: (p) => p.back.onBack, place: "inside" });
type PeopleSay = typeof import("../lib/people-words").peopleSay;

/** The current Settings subpage; null is the overview. */
type Page = "account" | "sessions" | "password" | "danger" | "intro" | "people" | "bring" | "trash" | "data" | "info" | "terms" | "privacy" | "developer";
/* PROGRESSIVE DISCLOSURE (founder, 2026-11-27: "use more progressive
   disclosure"): how you sign in sits behind one Account row, and its own
   pages step back to it, not to the overview. */
const PARENT: Partial<Record<Page, Page>> = { password: "account", sessions: "account", danger: "account", intro: "account" };
const TITLE: Record<Exclude<Page, "people">, MessageKey> = {
  account: "settingsGroupAccount", sessions: "profileSessionsTitle", password: "profileChangePassword", danger: "profileDelete",
  intro: "settingsIntroductions", bring: "settingsBringIn", trash: "worldDeletedShelf", data: "profileExportPrepare",
  info: "worldHowItWorksTitle", terms: "legalTermsLink", privacy: "legalPrivacyLink", developer: "settingsDeveloper",
};

/* ═══ ONE FRAME, AND EVERY ROW LEADS TO SOMETHING THAT CAN BE FINISHED
   (founder, 2026-12-28) ═══════════════════════════════════════════════════
   "Some of these are dead ends ... Also, like after I click on the first
   section, like my name and email, the next page, it's not consistent. Like
   this one changes size, so it feels weird. I just feel like the settings
   section can be even better."

   THE FRAME is `SettingsFrame`, and every page here is drawn in it: the same
   title line, the same quiet line under it, the first group at the same
   height, rows of one height, the same way out. What a page needs from the
   server is asked for when Settings opens, not when the page does, so a page
   is drawn whole and nothing arrives under the thumb.

   THE PERSON IS THE FIRST PAGE'S TITLE. The name over the address was a row,
   taller than the rest, and pressing it showed the same name and address
   again as two more rows. They stand once now, at the top, and the name is
   changed where it stands.

   THE ROWS are grouped by what somebody came for: how WAKA speaks to me and
   how I sign in; my things, coming in, thrown away, going out; and leaving.
   What is read once (how it works, the terms, the privacy policy) or by few
   (Developer) is four quiet words at the foot. This replaces "Settings is
   one list of rows" (2026-12-26) and "Developer is a row of the list"
   (2026-12-27, SET-08).

   A ROW THAT IS A THING (a device, a passkey, something in Trash) is one
   line, its state at its end, and pressing it asks in its own place, the
   quiet word beside the act. Replaces the word that acted at a row's end
   (2026-12-27, SET-02, SET-04, SET-05). */
export function SettingsPanel(props: SettingsPanelProps): JSX.Element {
  const { locale } = props;
  const say = useCallback((key: MessageKey) => t(locale, key), [locale]);
  const [open, setOpen] = useState<Page | null>(props.startsAt ?? null);
  /* The English text a Korean reader asked for, read in the same page. */
  const [original, setOriginal] = useState(false);
  const [naming, setNaming] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<Page | null>(null);
  useEffect(() => {
    /* A page begins at its top, however far down the last one was read. */
    const page = panel.current?.closest(".waka-account");
    if (page) page.scrollTop = 0;
    if (open !== null) heading.current?.focus({ preventScroll: true });
    else if (previous.current !== null) panel.current?.querySelector<HTMLButtonElement>(`[data-settings-target="${previous.current}"]`)?.focus({ preventScroll: true });
    previous.current = open;
  }, [open, original]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const go = (page: Page) => { setNaming(false); setOriginal(false); setOpen(page); };
  const peopleBack = useRef<(() => boolean) | null>(null);
  const stepUp = () => {
    if (open === "people" && peopleBack.current?.()) return;
    if (open === null || (open === "people" && props.startsAt === "people")) props.onClose();
    else if (original) setOriginal(false);
    else { setConfirmDelete(false); setDeletePassword(""); setDeleteTrouble(undefined); setOpen(PARENT[open] ?? null); }
  };
  const stepUpRef = useRef(stepUp); stepUpRef.current = stepUp;
  useEffect(() => {
    props.onBackHandler?.(() => stepUpRef.current());
    return () => props.onBackHandler?.(null);
  }, []);
  const ai = useAi(), aiYes = ai?.answer === "yes";
  const [aiSaid, setAiSaid] = useState<"aiAskStopped" | "aiAskNotKept" | null>(null), aiGoing = useRef(false), waits = useAnswerWaits();
  /* An answer on its way says so until the server has it; over a yes, a no has stopped nothing yet. */
  const aiLine = waits ? aiYes && waits === "no" ? "aiAskNoWaits" as const : "aiAskWaits" as const : aiYes && aiSaid !== "aiAskNotKept" ? null : aiSaid;
  const turnAi = async () => {
    if (aiGoing.current) return;
    aiGoing.current = true; setAiSaid(null);
    try { if (aiYes) { await sayAi("no"); setAiSaid("aiAskStopped"); } else await askAboutAi(); } catch { setAiSaid(!answerWaits() ? "aiAskNotKept" : aiYes ? "aiAskStopped" : null); } finally { aiGoing.current = false; }
  };
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /* ═══ THE PASSWORD, ONCE MORE, BEFORE THE ONE ACT WITH NO UNDO (G17) ═══
     A session lasts thirty days from its last use; an unlocked phone holds one. An account
     that signs in with a password gives it again here. Whether there is one
     is asked when Settings opens (`GET /auth/me`), and the server is still
     the judge: if it was needed and not sent, it says so and the field
     appears. An account with no password (Google, Apple) sees no field, and
     is not offered Change password either: it had the row, and learned that
     there was nothing to change only after filling in both fields. */
  const signIn = useSignIn();
  const [askedForPassword, setAskedForPassword] = useState(false);
  const needsPassword = askedForPassword || signIn.hasPassword === true;
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteTrouble, setDeleteTrouble] = useState<MessageKey>();
  const commitDelete = () => {
    if (deleting || (needsPassword && !deletePassword)) return;
    setDeleting(true);
    setDeleteTrouble(undefined);
    void props.onDeleteAccount(needsPassword ? deletePassword : undefined).catch((error: unknown) => {
      if (!alive.current) return;
      const code = error instanceof ApiError ? error.code : undefined;
      /* Asked for and not sent: the field is the whole answer, no line. */
      if (code === "password_required") { setAskedForPassword(true); return; }
      setDeletePassword("");
      setDeleteTrouble(code === "incorrect_current_password" ? "profilePasswordIncorrect"
        : error instanceof ApiError && error.status === 429 && !neverHeard(error) ? "profilePasswordWait" : "worldDeleteFailed");
    }).finally(() => { if (alive.current) setDeleting(false); });
  };
  const intro = useIntroductions();
  const trash = useTrash(props.activeProfileId);
  const here = useBringIn(props.bringIn);
  const row = (id: Page, label: string, options: { quiet?: boolean; state?: string } = {}) => (
    <button type="button" className={`waka-settings-row${options.quiet ? " waka-settings-delete" : ""}`} data-settings-target={id} onClick={() => go(id)}>
      <span>{label}</span>{options.state ? <RowState>{options.state}</RowState> : null}
    </button>
  );
  const page = (body: ReactNode, line?: ReactNode) => (
    <SettingsFrame key={open} locale={locale} back={{ kind: "back", onBack: stepUp }} titleRef={heading} title={say(TITLE[open as keyof typeof TITLE])} line={line}>{body}</SettingsFrame>
  );
  const trouble = props.failed ? <p className="waka-account-failed" role="alert">{say(props.said ?? "profileSaveError")}</p> : null;

  return (
    <div ref={panel} className="waka-settings" role="group" aria-label={say("worldSettingsOpen")}>
      {open === null ? (
      <SettingsFrame locale={locale} back={{ kind: "close", onBack: stepUp }}
        title={naming
          ? <input className="waka-settings-name" type="text" aria-label={say("profileNickname")} value={props.name} aria-busy={props.nameBusy} autoComplete="name" autoFocus
              onChange={(event) => props.onName(event.currentTarget.value)}
              onKeyDown={(event) => { if (event.key !== "Enter" && event.key !== "Escape" || event.nativeEvent.isComposing) return;
                /* Escape puts the field away, never the whole of Settings. */
                event.preventDefault(); event.stopPropagation(); setNaming(false);
                panel.current?.querySelector<HTMLButtonElement>("[data-settings-name]")?.focus({ preventScroll: true });
              }} />
          : props.name || say("worldSettingsOpen")}
        /* The name saves itself as it is typed; Done only puts the field away. */
        right={<button type="button" className="waka-over-clear waka-settings-edit" data-settings-name onClick={() => setNaming(was => !was)}>
          {say(naming ? "settingsEditNameDone" : "settingsEditName")}</button>}
        /* WHO THIS IS. Not editable: the address identifies the account and
           changing it is a different act with its own verification. */
        line={props.email}>
        <SettingsGroup label={say("settingsGroupAccount")} after={trouble}>
          {/* THE WHOLE ROW IS THE PICKER: the device's own list opens wherever
              it is pressed, and the row says the one that is chosen. */}
          <label className="waka-settings-row waka-settings-picks">
            <span>{say("profileLanguageLabel")}</span>
            <span className="waka-settings-state" aria-hidden="true">{supportedLocales.find(option => option.code === locale)?.nativeLabel}</span>
            <select value={locale} disabled={props.localeBusy} onChange={(event) => props.onLocale(event.currentTarget.value as SupportedLocale)}>
              {supportedLocales.map((option) => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}
            </select>
          </label>
          {row("account", say("settingsGroupAccount"))}
        </SettingsGroup>
        <SettingsGroup label={say("settingsThings")}>
          {props.bringIn ? row("bring", say("settingsBringIn")) : null}
          {props.onHomeScreen ? <button type="button" className="waka-settings-row" data-settings-home-screen onClick={props.onHomeScreen}><span>{say("homeScreenPut")}</span></button> : null}
          {isMobileBuild ? <NoticesRow locale={locale} /> : null}
          {/* EMPTY IS SAID ON THE ROW, and then there is nowhere to go. */}
          {!props.activeProfileId ? null : trash.items?.length === 0
            ? <div className="waka-settings-row waka-settings-still" data-settings-empty="trash"><span>{say("worldDeletedShelf")}</span><RowState>{say("settingsTrashEmpty")}</RowState></div>
            : row("trash", say("worldDeletedShelf"))}
          {row("data", say("profileExportPrepare"))}
        </SettingsGroup>
        {/* The yes can be taken back where it can be found (`lib/ai-yes.ts`; only for whoever is asked), and given here too. */}
        {ai?.asks ? <SettingsGroup>
          <button type="button" className="waka-settings-row" data-settings-ai aria-pressed={aiYes} onClick={() => { void turnAi(); }}>
            <span>{say("aiAskSetting")}</span><RowState>{say(aiYes ? "settingsOn" : "settingsOff")}</RowState>
          </button>
          {aiLine ? <p className="waka-settings-note" role="status">{say(aiLine)}</p> : null}
        </SettingsGroup> : null}
        {props.inProgram ? (
          <SettingsGroup>
            <button type="button" className="waka-settings-row" data-settings-program onClick={() => { props.onClose(); props.inProgram!.onOpen(); }}>
              <span>{say("settingsProgram")}</span>{props.inProgram.name ? <RowState>{props.inProgram.name}</RowState> : null}
            </button>
          </SettingsGroup>
        ) : null}
        {props.onAdminHub ? (
          <SettingsGroup>
            <button type="button" className="waka-settings-row" data-settings-admin onClick={() => { props.onClose(); props.onAdminHub!(); }}>
              <span>{say("adminHubTitle")}</span>
            </button>
          </SettingsGroup>
        ) : null}
        <SettingsGroup>
          <button type="button" className="waka-settings-row waka-account-out" onClick={() => { props.onClose(); props.onSignOut(); }}>
            <span>{say("worldSignOutLower")}</span>
          </button>
        </SettingsGroup>
        <nav className="waka-settings-foot" aria-label={say("settingsMore")}>
          {([["info", "settingsHelp"], ["terms", "settingsTerms"], ["privacy", "settingsPrivacy"], ["developer", "settingsDeveloper"]] as const).map(([id, label]) => (
            <button key={id} type="button" className="waka-settings-foot-word" data-settings-target={id} onClick={() => go(id)}>{say(label)}</button>
          ))}
        </nav>
      </SettingsFrame>
      ) : open === "account" ? page(signIn.ready ? <>
        <SettingsGroup label={say("settingsGroupAccount")}>
          {row("sessions", say("profileSessionsTitle"))}
          {signIn.hasPassword === false ? null : row("password", say("profileChangePassword"))}
          <PasskeyRows locale={locale} signIn={signIn} />
          {/* Shown where the feature is offered, and always while it is on. */}
          {intro.people ? row("people", intro.people(locale)("title")) : null}
          {/* On from before: it can still be turned off. */}
          {intro.people ? intro.state?.enabled ? row("intro", say("settingsIntroductions"), { state: say("settingsOn") }) : null : intro.shown ? row("intro", say("settingsIntroductions"), { state: say(intro.state?.enabled ? "settingsOn" : "settingsOff") }) : null}
        </SettingsGroup>
        {/* DELETE ACCOUNT AT THE VERY BOTTOM OF ACCOUNT, as iOS keeps it: never
            on the overview, one page and two presses away. */}
        <SettingsGroup>{row("danger", say("profileDelete"), { quiet: true })}</SettingsGroup>
      </> : <SettingsWait words={say("worldInspirationsLoad")} />, props.email)
        : open === "sessions" ? page(<ProfileConnections locale={locale} />)
        : open === "password" ? page(<PasswordChangeForm locale={locale} />)
        : open === "danger" ? page(
      /* ═══ THE ONE IRREVERSIBLE ACT, LAST AND TWICE-PRESSED ═════════════
          Behind Account, behind its own page, behind a second press. A
          destructive confirm always offers Cancel (nav system R8), beside
          the act, in the row the act stood in. */
        <SettingsGroup label={say("profileDelete")}
          after={deleteTrouble && !deleting ? <p className="waka-account-failed" role="alert">{say(deleteTrouble)}</p> : null}>
          <p className="waka-settings-note">{say("profileDeleteHint")}</p>
          {/* Said before, while there is a page to say it on. We keep no token of
              theirs, so only they can take WAKA out at Apple (Apple's TN3194). */}
          {signIn.withApple ? <p className="waka-settings-note" data-settings-apple>{say("profileDeleteApple")}</p> : null}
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
        </SettingsGroup>)
        : open === "intro" ? page(
        <SettingsGroup label={say("settingsIntroductions")}
          after={intro.failed ? <p className="waka-account-failed" role="alert">{say("introChangeFailed")}</p> : null}>
          <p className="waka-settings-note">{say("introSettingsFine")}</p>
          {/* One row that names its act: turn on, or turn off. */}
          <button type="button" className="waka-settings-row" data-settings-commit disabled={intro.busy || !intro.state} aria-pressed={intro.state?.enabled ?? false} onClick={intro.flip}>
            {say(intro.state?.enabled ? "introTurnOff" : "introTurnOn")}
          </button>
        </SettingsGroup>)
        : open === "people" ? <PeopleLine key="people" locale={locale} titleRef={heading} back={{ kind: props.startsAt === "people" ? "close" : "back", onBack: stepUp }} stepBack={peopleBack} onDone={props.onClose} />
        : open === "bring" ? page(props.bringIn ? <BringInGroups locale={locale} bringIn={props.bringIn} here={here} /> : null,
          props.bringIn ? <BringInLine locale={locale} here={here} onSee={() => { props.onClose(); props.bringIn?.onSaves(); }} /> : null)
        : open === "trash" ? page(props.activeProfileId ? <TrashGroups locale={locale} profileId={props.activeProfileId} trash={trash} onRestored={props.onArchiveChanged} /> : null, say("worldDeletedKeptFor"))
        : open === "data" ? page(<DataGroup locale={locale} />)
        : open === "info" ? page(<SettingsGroup label={say("worldHowItWorksTitle")}>
          <HowItWorksBody locale={locale} />
          {/* READ, THEN DONE: the first of the four steps, where they are read. */}
          {props.onSaveOne ? <button type="button" className="waka-settings-row" data-settings-commit
            onClick={() => { props.onClose(); props.onSaveOne?.(); }}>{say("settingsTryOne")}</button> : null}
        </SettingsGroup>)
        : open === "developer" ? <ConnectPanel key="developer" locale={locale} titleRef={heading} back="back" onClose={stepUp} />
        /* THE LEGAL TEXT IS READ INSIDE SETTINGS, ALL OF IT. The English text
           a translation points to, and the other document, were links that
           left for a full page whose only way out was home. */
        : page(<SettingsGroup><Suspense fallback={<SettingsWait words={say("worldInspirationsLoad")} />}>
          <LegalArticle key={`${open}${original}`} kind={open === "terms" ? "terms" : "privacy"} original={original}
            onOpen={(kind, english) => { setOriginal(english); setOpen(kind); }} />
        </Suspense></SettingsGroup>)}
    </div>
  );
}

/**
 * HOW THIS PERSON SIGNS IN, READ ONCE WHEN SETTINGS OPENS. Account read its
 * passkeys when it was opened and drew them when they came: its group grew
 * 45px under the thumb. `ready` once both have answered, either way; a read
 * that failed hides nothing that matters (the server still judges).
 */
function useSignIn() {
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [withApple, setWithApple] = useState(false);
  const [passkeys, setPasskeys] = useState<ApiPasskey[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void Promise.allSettled([fetchCurrentViewer(), listPasskeys(controller.signal)]).then(([viewer, keys]) => {
      if (controller.signal.aborted) return;
      if (viewer.status === "fulfilled" && typeof viewer.value?.account.hasPassword === "boolean") setHasPassword(viewer.value.account.hasPassword);
      if (viewer.status === "fulfilled" && viewer.value?.ai) noteAi(viewer.value.ai);
      if (viewer.status === "fulfilled") setWithApple(viewer.value?.account.withApple === true);
      if (keys.status === "fulfilled") setPasskeys(keys.value.passkeys ?? []);
      setReady(true);
    });
    return () => controller.abort();
  }, []);
  return { hasPassword, withApple, passkeys, ready, dropPasskey: (id: string) => setPasskeys(rows => rows.filter(row => row.id !== id)) };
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
      else if (neverHeard(error)) setNotice("worldWhyServerBusy");
      else if (error instanceof ApiError && error.status === 429) setNotice("profilePasswordWait");
      else if (error instanceof ApiError && error.status === 401) setNotice("profilePasswordSignIn");
      else setNotice("profilePasswordUnconfirmed");
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  return <form aria-busy={submitting} noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
    <SettingsGroup after={<>
      {notice && notice !== "profilePasswordChanged" ? <p className="waka-account-failed" role="alert">{say(notice)}</p> : null}
      {/* What the change does elsewhere, until it has been done; then that it was. */}
      <p className="waka-settings-note" role={notice === "profilePasswordChanged" ? "status" : undefined}>{say(notice === "profilePasswordChanged" ? notice : "profilePasswordRevokesSessions")}</p>
    </>}>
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
    </SettingsGroup>
  </form>;
}

/** How long Download my data waits before it says it failed. */
const EXPORT_DEADLINE_MS = 60_000;

const EXPORT_NAME = "waka-profile.json";

/**
 * ═══ MY DATA, WITH AN END (founder, 2026-12-28: "Some of these are dead
 * ends") ═══ The row downloaded in its own place and then said "Download my
 * data (JSON)": nothing told a person on a phone what was in the file,
 * whether it had arrived, or where it had gone. The page says what is in it,
 * the press makes it, and the row says it is done.
 *
 * ON A PHONE IT GOES THROUGH THE DEVICE'S OWN SHEET, where Save to Files is:
 * a browser's download there lands somewhere most people never look. The
 * sheet may only be opened from a fresh press, and making the file can
 * outlast one, so if the device refuses, the row offers the file it has and
 * the next press opens the sheet.
 */
function DataGroup({ locale }: { locale: SupportedLocale }) {
  const pending = useRef<AbortController | null>(null);
  const objectUrl = useRef<string | null>(null);
  const file = useRef<File | null>(null);
  const [phase, setPhase] = useState<"idle" | "busy" | "ready" | "done">("idle");
  const [failed, setFailed] = useState(false);
  useEffect(() => () => {
    pending.current?.abort();
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  }, []);

  async function deliver() {
    const made = file.current;
    if (!made) return;
    if (isMobileBuild) {
      /* The phone's own sheet, which a web view cannot open for a file it made. */
      try { setPhase(await (await platformServices()).handFile(made, EXPORT_NAME) === "handed" ? "done" : "ready"); } catch { setPhase("ready"); setFailed(true); }
      return;
    }
    if (matches("(pointer: coarse)") && typeof navigator.canShare === "function" && navigator.canShare({ files: [made] })) {
      /* Closed without choosing, or refused for want of a fresh press: the file is still here to save. */
      try { await navigator.share({ files: [made] }); setPhase("done"); } catch { setPhase("ready"); }
      return;
    }
    objectUrl.current ??= URL.createObjectURL(made);
    const link = document.createElement("a");
    link.href = objectUrl.current; link.download = EXPORT_NAME;
    document.body.append(link); link.click(); link.remove();
    setPhase("done");
  }

  async function prepare() {
    if (pending.current) return;
    if (file.current) return deliver();
    const request = new AbortController();
    pending.current = request;
    setFailed(false);
    setPhase("busy");
    /* NEVER STUCK (founder, 2026-11-27: "it's just like stuck here"): a read
       that has not answered in a minute is called failed, with its retry. A
       long archive comes in parts, and each part that arrives starts the minute
       again: slow is not stuck. */
    let timedOut = false;
    const stop = () => { timedOut = true; request.abort(); };
    let deadline = window.setTimeout(stop, EXPORT_DEADLINE_MS);
    try {
      const whole = await readWholeExport(request.signal, () => { window.clearTimeout(deadline); deadline = window.setTimeout(stop, EXPORT_DEADLINE_MS); });
      if (request.signal.aborted) return;
      file.current = new File([JSON.stringify({ export: whole })], EXPORT_NAME, { type: "application/json" });
      /* ONE PRESS: the file is handed over as soon as it is made. */
      await deliver();
    } catch {
      if (timedOut || !request.signal.aborted) setFailed(true);
      if (!request.signal.aborted || timedOut) setPhase("idle");
    } finally {
      window.clearTimeout(deadline);
      pending.current = null;
    }
  }

  return (
    <SettingsGroup label={t(locale, "profileExportPrepare")}
      after={failed ? <p className="waka-account-failed" role="alert">{t(locale, "profileExportFailed")}</p> : null}>
      <p className="waka-settings-note">{t(locale, "settingsExportWhat")}</p>
      <button type="button" className="waka-settings-row" data-settings-commit data-export={phase} disabled={phase === "busy"} onClick={() => void prepare()}>
        <span>{t(locale, "profileExportDownload")}</span>
        {phase === "idle" ? null : <RowState live>{t(locale, phase === "busy" ? "settingsExportPreparing" : phase === "ready" ? "settingsExportReady" : "settingsExportDone")}</RowState>}
      </button>
    </SettingsGroup>
  );
}
const matches = (query: string) => typeof window.matchMedia === "function" && window.matchMedia(query).matches;

/**
 * INTRODUCTIONS, WHERE THE OTHER PRIVACY CONTROLS LIVE (design "Agent
 * introductions", approved 2026-11-27). Read when Settings opens, and again
 * whenever home's bubble flips the switch, so the page never offers the act
 * that was just done. Its row stands where the feature is offered, and
 * always while it is on, so withdrawing never depends on being offered.
 */
function useIntroductions(): { state: { available: boolean; enabled: boolean } | null; people: PeopleSay | null; shown: boolean; busy: boolean; failed: boolean; flip: () => void } {
  const [state, setState] = useState<{ available: boolean; enabled: boolean } | null>(null);
  const [people, setPeople] = useState<{ say: PeopleSay } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const read = (event?: Event) => (event as CustomEvent<{ source?: string }> | undefined)?.detail?.source === "settings" ? undefined : void fetchIntroductions()
      .then((next) => { if (live) { if (next.people) void import("../lib/people-words").then((words) => { if (live) setPeople({ say: words.peopleSay }); }, () => undefined); setState({ available: next.available, enabled: next.consent.enabled }); } }).catch(() => undefined);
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
  return { state, people: people?.say ?? null, shown: Boolean(state && (state.available || state.enabled)), busy, failed, flip };
}

/**
 * THE PASSKEYS ON THIS ACCOUNT, shown and removable, so a way in nobody
 * remembers making is never left standing unseen. Absent when there are
 * none. The last way into an account (no password, no Google, no address)
 * is refused by the server, and said so here. No dates: states render,
 * numerals never.
 *
 * A PASSKEY IS A ROW, AND PRESSING IT ASKS FIRST (founder, 2026-12-28). Its
 * Remove stood at the row's end and acted on the one press, with no
 * question, on a way into the account.
 */
function PasskeyRows({ locale, signIn }: { locale: SupportedLocale; signIn: ReturnType<typeof useSignIn> }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const [asked, setAsked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"last" | "failed" | null>(null);
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (asked) question.current?.focus({ preventScroll: true }); }, [asked]);
  const remove = (id: string) => {
    setBusy(true); setProblem(null);
    void removePasskey(id).then(() => signIn.dropPasskey(id))
      .catch((reason: unknown) => setProblem(reason instanceof ApiError && reason.code === "last_way_in" ? "last" : "failed"))
      .finally(() => { setBusy(false); setAsked(null); });
  };
  return (
    <>
      {signIn.passkeys.map((key) => asked === key.id
        ? <SettingsAsk key={key.id} refQuestion={question} busy={busy} question={say("settingsPasskeyAsk")}
          quiet={say("worldCancel")} onQuiet={() => setAsked(null)} act={say("settingsPasskeyRemove")} onAct={() => remove(key.id)} />
        : <button key={key.id} type="button" className="waka-settings-row" data-passkey={key.id} disabled={busy}
          onClick={() => { setAsked(key.id); setProblem(null); }}>
          <span>{say(key.synced ? "settingsPasskeySynced" : "settingsPasskeyHere")}</span>
        </button>)}
      {problem ? <p className="waka-account-failed" role="alert">{say(problem === "last" ? "settingsPasskeyLast" : "settingsPasskeyFailed")}</p> : null}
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
  useAgainByItself(error === "load", load);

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

  const ask = (key: string, question: string, act: string, label: string | undefined, onYes: () => void) => (
    <SettingsAsk key={key} refQuestion={confirmation} question={question} quiet={say("profileConnectionCancel")} onQuiet={() => setConfirm(null)}
      act={act} actLabel={label} onAct={onYes} busy={busy !== null} />
  );
  if (!live) return error
    ? <section className="waka-settings-section"><p className="waka-account-failed" role="alert">{say("profileConnectionsError")}{" "}
      <button type="button" className="waka-over-clear" onClick={() => void load()}>{say("worldRetry")}</button></p></section>
    : <SettingsWait words={say("worldInspirationsLoad")} />;

  return <div ref={list}>
    <SettingsGroup label={say("profileSessionsTitle")} busy={loading} after={<>
      {error ? <p className="waka-account-failed" role="alert">{say("profileConnectionDisconnectError")}</p> : null}
      {notice ? <p className="waka-settings-note" role="status">{notice}</p> : null}
    </>}>
      {/* THIS DEVICE FIRST, so the list starts from the one you are holding. */}
      {current ? <div className="waka-settings-row waka-settings-still" data-session-here>
        <span className="waka-settings-one-line">{current.deviceLabel || say("profileConnectionUnnamed")}</span>
        <RowState>{say("profileConnectionThisDevice")}</RowState>
      </div> : null}
      {others?.length === 0 ? <p className="waka-settings-note">{say("profileAccountConnectionsEmpty")}</p> : null}
      {others?.map((session) => {
        const name = session.deviceLabel || say("profileConnectionUnnamed");
        const act = formatMessage(locale, "profileConnectionDisconnectLabel", { name });
        if (confirm === session.id) return ask(session.id, formatMessage(locale, "profileConnectionDisconnectHint", { name }),
          say(busy === session.id ? "profileConnectionDisconnecting" : "profileConnectionDisconnect"), act, () => void disconnect(session));
        const used = say(deviceUsed(new Date(session.verifiedAt ?? session.lastSeenAt).getTime(), now));
        return <button key={session.id} type="button" className="waka-settings-row" data-session data-session-id={session.id}
          disabled={loading || busy !== null} aria-label={`${name}, ${used}. ${act}`} onClick={() => { setConfirm(session.id); setNotice(""); }}>
          <span className="waka-settings-one-line">{name}</span><RowState>{used}</RowState>
        </button>;
      })}
      {/* THE PAGE'S ONE ACT IS ITS LAST ROW. */}
      {others && others.length > 1 ? (confirm === "others"
        ? ask("others", say("profileConnectionSignOutOthersHint"), say(busy === "others" ? "profileConnectionDisconnecting" : "profileConnectionSignOutOthersConfirm"), undefined, () => void disconnectOthers())
        : <button type="button" className="waka-settings-row" data-settings-commit data-session-id="others" disabled={loading || busy !== null}
          onClick={() => { setConfirm("others"); setNotice(""); }}>{say("profileConnectionSignOutOthers")}</button>) : null}
    </SettingsGroup>
  </div>;
}

/**
 * ═══ CONNECT (founder, 2026-11-27: "workflows that we want people to do such
 * as use WAKA in Claude Code or Codex ... should be a lot more prominent ...
 * a separate button outside of settings with a connector icon") ═══
 * The doors in and out of WAKA, together: your AI tools reading what WAKA
 * knows about you (Claude Code, Codex, their keys and what they read), and
 * the browser button that brings a page in.
 */
export function ConnectPanel({ locale, onClose, back = "close", titleRef }: {
  locale: SupportedLocale; onClose: () => void; titleRef?: Ref<HTMLHeadingElement>;
  /** "back" when it was reached from Settings: its "<" steps back there. */
  back?: "close" | "back";
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* React will not render a `javascript:` href, by design; the bookmarklet's
     one is set on the element after it mounts. */
  const bookmarklet = useRef<HTMLAnchorElement>(null);
  useEffect(() => { bookmarklet.current?.setAttribute('href', bookmarkletHref(window.location.origin)); });
  /* ═══ WHAT A PHONE CANNOT FINISH IS SAID, NOT OFFERED (founder,
     2026-12-28: "Some of these are dead ends") ═══ Connecting is pasting a
     message into a program on a computer, with a key that is shown once. On
     a phone the first step could be pressed and the third could not, and the
     key was spent. There it is one sentence and the address to open; a tool
     already connected is still here, to see what it read or cut it off. */
  const [onPhone] = useState(() => matches("(pointer: coarse)"));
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
  useAgainByItself(failed, () => setAttempt(n => n + 1));
  return (
    <SettingsFrame locale={locale} back={{ kind: back, onBack: onClose }} titleRef={titleRef} title={say("settingsDeveloper")}>
        {/* NO HEADINGS (2026-12-26): a tool's name and whether it is
            connected say what its row is; a line above them said it again. */}
        <section className="waka-settings-section" aria-label={say("connectToolsHeading")}>
          {profile ? <ConnectTools key={profile.id} locale={locale} profile={profile} connectedOnly={onPhone} />
            /* TROUBLE IS ONE LINE, TRY AGAIN A WORD INSIDE IT (six-laws Law 5,
               "trouble has one place"; desktop audit 2026-12-27, SET-02: this
               one stood as a boxed button under its sentence). */
            : failed ? <p className="waka-account-failed" role="alert">{say('profilePersonalMcpLoadError')}{' '}
              <button type="button" className="waka-over-clear" onClick={() => setAttempt(n => n + 1)}>{say('worldRetry')}</button></p>
            : <SettingsWait words={say('worldInspirationsLoad')} />}
          {onPhone ? <OnAComputer locale={locale} /> : null}
        </section>
        {isMobileBuild || onPhone ? null : <section className="waka-settings-section waka-save-anywhere" aria-label={say("connectBringIn")}>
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
    </SettingsFrame>
  );
}

/** Where the connecting is done, and the address to do it at. */
function OnAComputer({ locale }: { locale: SupportedLocale }): JSX.Element {
  const site = publicWebOrigin();
  const [copied, setCopied] = useState<"done" | "failed" | null>(null);
  const copy = async () => {
    try { await navigator.clipboard.writeText(site); setCopied("done"); } catch { setCopied("failed"); }
  };
  return (
    <SettingsGroup after={copied === "failed" ? <p className="waka-account-failed" role="alert">{t(locale, "profileConnectionCopyError")}</p> : null}>
      <p className="waka-settings-note">{formatMessage(locale, "settingsDeveloperElsewhere", { site: site.replace(/^https?:\/\//, "") })}</p>
      <button type="button" className="waka-settings-row" data-settings-commit onClick={() => void copy()}>
        <span>{t(locale, "settingsDeveloperCopy")}</span>{copied === "done" ? <RowState live>{t(locale, "profileConnectionCopied")}</RowState> : null}
      </button>
    </SettingsGroup>
  );
}
