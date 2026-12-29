/**
 * THE FIRST SCREEN, BY ITSELF (2026-12-29).
 *
 * What a stranger meets needs a creature, eleven sentences and three presses.
 * This is those and nothing else: the same `OnboardingIntro` on the same
 * `CreatureStage` that the app draws, in the app's own rules for them (the
 * build cuts them out of its sheet, `hello-only.ts`). Once it is up the app
 * comes in behind it, and the press goes through to it (`lib/front-door.ts`).
 *
 * KEEP WHAT IT IMPORTS SMALL. The build weighs everything the hello waits for
 * and stops when it has grown (`HELLO_BUDGET` in `pages-ahead.ts`).
 *
 * It decides nothing about who is here: that is the server's answer, asked by
 * the document. Unless the answer is "nobody", the app is what opens.
 */
import { StrictMode, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

import { LoadingHome } from "./components/LoadingHome";
import { CreatureStage } from "./components/onboarding/CreatureStage";
import { OnboardingIntro } from "./components/onboarding/OnboardingIntro";
import { goThrough, letIn, standInFront, whenGone, type Way } from "./lib/front-door";
import { watchForHomeScreen } from "./lib/home-screen";
import { applyDocumentLocale, readStoredLocale, writeStoredLocale, type SupportedLocale } from "./lib/i18n";
import "./lib/i18n/hello-words";
import { bringWords } from "./lib/i18n/words";
import { installPebbles } from "./lib/pebble";
import { installPreloadRecovery } from "./lib/preload-recovery";
import "./styles/first-face.css";

/** The words wait this long, at most, for their own letters. */
const FACE_WAIT_MS = 600;
/** No answer about who is here: the app asks on, and has its own way to say so. */
const WHO_WAIT_MS = 8_000;
/** The app is here and has not put up what was pressed: it is shown as it is. */
const STUCK_MS = 4_000;

const later = <T,>(ms: number, then: T) => new Promise<T>((done) => { setTimeout(() => done(then), ms); });

/** The document's own question, read without taking it: the app takes it next. */
async function nobodyHere(): Promise<boolean> {
  const sent = Object.entries(window.__wakaAsked?.sent ?? {}).find(([url]) => url.endsWith("/auth/me"))?.[1];
  return (await sent?.catch(() => null))?.status === 401;
}

const face = () => getComputedStyle(document.body).fontFamily;
/** The letters of the page a press opens (`next-face.woff2`, which holds this one):
 * their not coming never keeps it from opening. */
export const NEXT_LETTER = "계";
const nextLetters = () => Promise.resolve(document.fonts?.load(`500 16px ${face()}`, NEXT_LETTER)).catch(() => undefined);

let app: Promise<unknown> | null = null;
/** One that did not come is asked for again at the next press, or as the line comes back. */
const bringApp = () => (app ??= Promise.all([import("./main"), import("./components/onboarding/Welcome"), bringWords(readStoredLocale()), nextLetters()]).catch((error: unknown) => { app = null; throw error; }));

export function Hello({ onWay }: { onWay: (way: Way) => void }): JSX.Element {
  const [locale, setLocale] = useState<SupportedLocale>(readStoredLocale);
  const [pressed, setPressed] = useState(false);
  const go = (way: Way) => { setPressed(true); onWay(way); };
  return <CreatureStage>
    <OnboardingIntro locale={locale} busy={pressed} onDone={() => go("account")}
      welcome={{ onLocale: (next) => { setLocale(next); writeStoredLocale(next); }, onSignIn: () => go("sign-in") }} />
  </CreatureStage>;
}

function pressedThrough(way: Way): void {
  /* The language can have been changed since the app was asked for. */
  const again = () => bringApp().then(() => bringWords(readStoredLocale())).then(() => { goThrough(way); setTimeout(letIn, STUCK_MS); }, () => {
    /* With a line and still no app, these are an older release's files. */
    if (navigator.onLine) window.location.reload();
    else window.addEventListener("online", again, { once: true });
  });
  void again();
}

async function open(): Promise<void> {
  applyDocumentLocale(readStoredLocale());
  installPreloadRecovery();
  watchForHomeScreen();
  installPebbles();
  if (!await window.__wakaHello?.dressed) { await bringApp(); return; }
  const root: Root = createRoot(standInFront());
  whenGone(() => root.unmount());
  const asked = nobodyHere();
  /* The app's own waiting screen, only where there is something to wait for. */
  if (await Promise.race([asked, later(0, null)]) === null) root.render(<StrictMode><LoadingHome /></StrictMode>);
  if (!await Promise.race([asked, later(WHO_WAIT_MS, false)])) {
    await bringApp();
    /* it draws the same waiting screen; ours goes once it has */
    const mine = document.getElementById("root")!;
    if (mine.childElementCount) letIn();
    else new MutationObserver((_, watch) => { watch.disconnect(); letIn(); }).observe(mine, { childList: true });
    return;
  }
  await Promise.race([document.fonts?.load(`500 16px ${face()}`, readStoredLocale() === "ko-KR" ? "말" : "a").catch(() => undefined), later(FACE_WAIT_MS, undefined)]);
  root.render(<StrictMode><Hello onWay={pressedThrough} /></StrictMode>);
  /* After it is on the screen, and never beside it. */
  requestAnimationFrame(() => setTimeout(() => {
    void bringApp().then(() => window.__wakaHello?.faces(), () => undefined);
  }, 0));
}

if (typeof window !== "undefined" && window.__wakaHello) void open();
