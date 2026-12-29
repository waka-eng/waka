/**
 * /@handle — somebody's top of mind, read by somebody else.
 *
 * ──────────────────────────────────────────────────────────────────────────
 * WHY THIS PAGE LOOKED LIKE A DIFFERENT PRODUCT, measured rather than felt.
 * ──────────────────────────────────────────────────────────────────────────
 *
 * Law 5 of `docs/six-laws.md` names this file by name as a surface that had
 * never been through a craft pass, and the founder's sentence for it is the
 * one he has said about every such surface: "why this screen so different? it
 * should get the full changes from [the other screen]."
 *
 * What was here: a wall of five PASTEL POST-IT NOTES. Each note carried its
 * own paper colour and its own ink colour from a table in this file —
 * `#ece4cb` on `#4a3e1f`, `#e8d4ce` on `#6b3c34`, three more — plus a random
 * tilt in degrees, a hand-set width in pixels, and a `--decay` ramp that
 * faded AND DESATURATED each note further down the wall. The notes said
 * `cursor: grab` on a page where nothing can be dragged.
 *
 * Every one of those is a founder ruling broken in place:
 *
 *   LIGHT IS THE ONLY MEANING CHANNEL. Five hues, each meaning "you are the
 *   third note", is a second channel invented to say a thing the first one
 *   already says — and `filter: saturate()` is a third. The product drains
 *   `--error` of hue with the note "there is no red in Waka"; this page had
 *   five colours of paper.
 *
 *   A CONTROL NAMES WHAT IT DOES (Law 1). `cursor: grab` is a control
 *   promising a drag. There is no drag here. Nothing in the public payload
 *   is movable, because nothing on this page belongs to the person reading
 *   it.
 *
 *   ONE FACE, EVERYWHERE. The notes were set in `--font-sans` at weight 450
 *   while every surface the founder has looked at wears `--waka-face` — Jost
 *   at 300. Hierarchy in this product comes from size and weight, never from
 *   a change of face.
 *
 * And the mechanism is Law 3 exactly: `.nc-note` / `.nc-canvas` are the
 * language of the FLAT SCREENS, the ones deleted a week before this pass.
 * This page was the last living reference to them in the entire tree — grep
 * found no other `.tsx` touching `nc-note` — so every ruling that moved the
 * product onto the near-black grainy ground simply did not reach it, because
 * the only screen still wearing the old clothes was one nobody opened.
 *
 * It wears the product's own material now: the page's ground, the page's
 * face, the page's grain, and a single ink ramp where the words nearest the
 * top are the brightest. That last part is the post-it `--decay` kept and
 * said properly — a reading IS ordered by weight, and light is the channel
 * this product has for weight.
 *
 * ──────────────────────────────────────────────────────────────────────────
 * THE WAY OUT (Law 2), AND THE TWO ARRIVALS THAT NEED DIFFERENT ONES.
 * ──────────────────────────────────────────────────────────────────────────
 *
 * A stranger has nowhere behind them: they arrived by link, and the one
 * forward move — find out what this is — is the control in the corner. That
 * is honest, and it is why nothing resembling a back button appears for them.
 *
 * A SIGNED-IN READER DOES, and that is the corner's other face: it returns
 * them to their own world in one press, which is the way out of this surface
 * rather than a destination on it. It was already here and already right; it
 * keeps its place because it is the only control on the page and the page has
 * no chrome of its own to put one in.
 *
 * WHAT IS STILL NOT ANSWERED, and the shape of the question changed under
 * it on 2026-10-11, so the earlier wording is corrected rather than kept: the
 * OWNER reaching their own public page. This used to say the fix "belongs on
 * the link rather than here; see the note at that link in `Profile.tsx`" —
 * but `Profile.tsx` went with the settings page, and `SettingsPanel` renders
 * NO link to the public page at all. So the problem did not get solved; the
 * door it came through was removed.
 *
 * THAT LEAVES A READER UNABLE TO TELL WHICH HAPPENED, which is the reason
 * this is written down. The original defect was Law 2's own example: the
 * owner pressed their public URL from settings, this page replaced the
 * settings page, and the corner's "Open WAKA" took them to the world rather
 * than back where they were standing — reaching it unmounted the world. If
 * a link to the public page is ever put back into `SettingsPanel`, that
 * defect returns with it unless the way back is built at the same time.
 */
import { useAgainByItself } from "../lib/again-by-itself";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { Door } from "../components/Door";
import NotHere from "./NotHere";
import { CreatureSlot, CreatureStage } from "../components/onboarding/CreatureStage";
import { SayBubble } from "../components/onboarding/SayBubble";
import { Fine, QuietLine } from "../components/onboarding/Skeleton";
import { ApiError, fetchPublicProfile, type FetchPublicProfileResponse } from "../lib/api";
import { textLang } from "../lib/text-lang";
import { useOptionalAuth } from "../lib/auth-context";
import { formatMessage, normalizeSupportedLocale, readStoredLocale, t } from "../lib/locales";

export default function PublicProfilePage(): JSX.Element {
  const { handle = "" } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const auth = useOptionalAuth();
  const [data, setData] = useState<FetchPublicProfileResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  /**
   * FAILED, NOT THE SENTENCE IT FAILED WITH.
   *
   * This held the `ApiError`'s own message — and then rendered
   * `publicProfileMissingBody` regardless, so the string was written, stored,
   * and never shown. The only thing anything read off it was whether it was
   * truthy. A piece of state whose value nothing consumes is a bug waiting
   * for somebody to "fix" it by printing the API client's voice to a
   * stranger; `Login` has a long comment about the day that happened there.
   */
  /* TWO DIFFERENT WAYS FOR THERE TO BE NO PAGE, and they used to be one.
     `missing` is the server saying so (a 404): the handle is not shared, and
     "This page is not here" is the truth. `failed` is everything else — a
     500, a dead connection, a request that never came back — where the page
     may well be there and we simply could not read it. Telling a stranger a
     friend's page does not exist because the server hiccuped is a false
     statement about somebody else, so a failure says it failed and offers to
     try again. */
  const [failed, setFailed] = useState<"missing" | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const quietly = useRef(false);
  const isPublicHandleRoute = handle.startsWith("@");

  useEffect(() => {
    if (!isPublicHandleRoute) return;
    let cancelled = false;
    const controller = new AbortController();
    /* A BOUND ON THE WAIT. A request that never answers left "Opening this
       page…" up forever, with nothing on screen to do about it. Fifteen
       seconds is past any honest response and short enough that a person is
       still looking; it ends in the failed state below, which has a retry. */
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    /* Asked again by itself: the page keeps saying so until there is one. */
    if (!quietly.current) { setIsLoading(true); setFailed(null); setData(null); }
    quietly.current = false;
    (async () => {
      try {
        const next = await fetchPublicProfile(handle, controller.signal);
        if (!cancelled) { setFailed(null); setData(next); }
      } catch (err) {
        /* Only a dead connection, a timeout or a 5xx (and 408/429, "try
           later") is retryable; any other answer — a 404, a 400, a response
           that did not parse as a page — is the server's "not here". */
        const retryable = !(err instanceof ApiError) || err.status === 0 || err.status >= 500 || err.status === 408 || err.status === 429;
        if (!cancelled) setFailed(retryable ? "failed" : "missing");
      } finally {
        window.clearTimeout(timeout);
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [handle, isPublicHandleRoute, attempt]);

  useAgainByItself(failed === "failed", () => { quietly.current = true; setAttempt((n) => n + 1); });

  /* A one-word address that is not a handle is an address with nothing at
     it. It used to send the visitor home without a word (audit ADDR-01). */
  if (!isPublicHandleRoute) {
    return <NotHere />;
  }

  const locale = auth?.profile?.preferredLocale ?? readStoredLocale();
  /*
    The page shows the artifact's statements and only those. Entry ids and the
    signals behind them are the owner's, not the visitor's, so the public
    payload never carries them and there is nothing here to strip.
  */
  const entries = data?.topOfMind?.entries ?? [];

  function goToPrivateApp(): void {
    if (auth?.isAuthenticated) {
      navigate("/");
      return;
    }
    navigate("/login", { state: { from: location.pathname } });
  }

  /* THE WAY ON IS THE PEBBLE AT THE FOOT (audit PUB-01, 2026-12-27). It was
     a 13px word in the top corner, and on a phone, signed in, it stood left
     of the title and pushed it right. It is a way out for a reader who has a
     WAKA and a way in for one who does not, and it says which. */
  const lang = locale === "ko-KR" ? "ko" : "en";
  const handleShown = `@${handle.replace(/^@+/, "")}`;
  const onward = (lit: boolean) => (
    <button className={lit ? "onb-peb onb-peb--lit waka-public-enter" : "onb-quiet waka-public-enter"} type="button" onClick={goToPrivateApp}>
      {t(locale, auth?.isAuthenticated ? "publicProfileOpen" : "publicProfileStart")}
    </button>
  );

  /* OPENING, NOT OPENED, NOT HERE: ONE SKELETON (`components/Door.tsx`), the
     one a closed cohort link uses. Each of the three had its own 40px title
     over 13px words on an empty page. */
  if (isLoading) {
    /* The way in is there while we wait: it does not depend on the read, so
       a slow server never makes a page with no way out. */
    return <Door lang={lang} above={<p className="sr-only" role="status">{t(locale, "publicProfileLoading")}</p>} act={onward(true)} />;
  }

  if (failed === "failed") {
    return (
      <Door lang={lang}
        say={{ key: "failed", line: t(locale, "publicProfileFailedTitle"), note: t(locale, "publicProfileFailedBody"), titleId: "public-failed-title" }}
        above={<p className="onb-ways-hint waka-public-handle">{handleShown}</p>}
        act={<button className="onb-peb onb-peb--lit waka-public-enter" type="button" data-act="retry" onClick={() => setAttempt((n) => n + 1)}>{t(locale, "worldRetry")}</button>}
        quiet={onward(false)} />
    );
  }

  if (!data || failed) {
    /* THE HANDLE, BECAUSE IT IS THE ONLY THING KNOWN. On a page that is not
       here, the one fact the visitor has is the address they typed, and
       repeating it is how they see the typo. */
    return (
      <Door lang={lang}
        say={{ key: "missing", line: t(locale, "publicProfileMissingTitle"), note: t(locale, "publicProfileMissingBody"), titleId: "public-missing-title" }}
        above={<p className="onb-ways-hint waka-public-handle">{handleShown}</p>}
        act={onward(true)} />
    );
  }

  /* LIGHT, AND NOTHING ELSE, CARRIES THE WEIGHTING. One number from 1 down,
     spent by `claims.css` on ink alone: no hue, no saturation, no tilt.
     Floored so the last line of a long reading is still read and not merely
     present: fading never deletes. */
  const weight = (index: number) => ({ "--waka-said-weight": Math.max(0.55, 1 - index * 0.1).toFixed(2) } as React.CSSProperties);
  /* a sentence breaks as the language it is written in, whatever theirs is set to */
  const theirs = normalizeSupportedLocale(data.profile.preferredLocale);
  const [first, ...rest] = entries;
  /* The product's own sentence for this state, not a second one written for
     this page: one state gets one sentence everywhere (Law 3). */
  const aside = (changed?: boolean) => changed ? <p className="waka-public-aside">{t(locale, "worldReadingSupportChanged")}</p> : null;

  /* THE PAGE A STRANGER SEES IS THE PRODUCT (audit PUB-01, 2026-12-27). It had
     no creature and no light, and five sizes of type from a left edge of its
     own. Now it is the skeleton every page before home stands on: the
     creature on the centre line at its present size, what is most on this
     person's mind in its bubble at the one reading size, the rest as a short
     list under it in falling ink, and the one act as the lit pebble at the
     foot, where the next page's pebble stands. */
  return (
    <CreatureStage>
      <main className="onb onb--lift onb-entry waka-public" lang={lang} data-locale={locale}>
        <div className="onb-stage">
          <div className="onb-entry-top">
            <div className="onb-entry-say">
              <SayBubble say="public" className="onb-entry-bubble waka-public-bubble">
                <h1 className="jar-char-bubble-of waka-public-title">{formatMessage(locale, "publicProfileTitle", { name: data.profile.name })}</h1>
                {first ? (
                  <div className="waka-public-said" style={weight(0)}>
                    <p className="waka-public-body" lang={textLang(first.body) ?? theirs}>{first.body}</p>
                    {aside(first.supportChanged)}
                  </div>
                ) : <p className="waka-public-state">{t(locale, "publicProfileEmpty")}</p>}
              </SayBubble>
            </div>
            <div className="onb-tail-gap" />
            <CreatureSlot size="large" />
            {rest.length > 0 ? (
              /* AN ORDERED LIST, BECAUSE THE ORDER IS THE MEANING. A reading
                 is ranked, and the ink ramp is only legible as a ramp if the
                 markup agrees it is a sequence. It starts at two: the first
                 line is the one in the bubble. */
              <ol className="waka-public-reading" start={2}>
                {rest.map((entry, index) => (
                  <li className="waka-public-said" key={`${entry.body}-${index}`} style={weight(index + 1)}>
                    <p className="waka-public-body" lang={textLang(entry.body) ?? theirs}>{entry.body}</p>
                    {aside(entry.supportChanged)}
                  </li>
                ))}
              </ol>
            ) : null}
          </div>
          <div className="onb-ways">
            {onward(true)}
            <QuietLine />
            <Fine />
          </div>
        </div>
      </main>
    </CreatureStage>
  );
}
