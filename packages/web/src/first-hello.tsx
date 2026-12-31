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
import { StrictMode, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

import { LoadingHome } from "./components/LoadingHome";
import { CreatureStage } from "./components/onboarding/CreatureStage";
import { OnboardingIntro } from "./components/onboarding/OnboardingIntro";
import { HOP_MS } from "./character/hop";
import { dressDoor, dressed, dressLater } from "./lib/dress";
import { firstThisPage, goThrough, letIn, standInFront, whenGone, type Way } from "./lib/front-door";
import { watchForHomeScreen } from "./lib/home-screen-watch";
import { applyDocumentLocale, readStoredLocale, writeStoredLocale, type SupportedLocale } from "./lib/i18n";
import "./lib/i18n/hello-words";
import { canStandIn, wordsFor } from "./lib/i18n/words";
import { notOpened } from "./lib/not-opened";
import { installPebbles } from "./lib/pebble";
import { installPreloadRecovery } from "./lib/preload-recovery";
import "./styles/first-face.css";

/** The words wait this long, at most, for their own letters. */
const FACE_WAIT_MS = 600;
/** No answer about who is here: the app asks on, and has its own way to say so. */
const WHO_WAIT_MS = 8_000;
/** Before that the app is brought in behind, so its own waiting has begun by then. */
const BRING_ANYWAY_MS = 1_500;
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

let app: Promise<unknown> | null = null, here = false;
/** A press would be answered by the page itself, in this very moment. */
const opensNow = () => here && canStandIn(readStoredLocale());
let door: Promise<unknown> | null = null;
/** One that did not come is asked for again at the next press. */
function bringApp(): Promise<unknown> {
  if (app) return app;
  const all = Promise.all([door ??= dressDoor(window.__wakaHello!.door), import("./main"), import("./components/onboarding/Welcome"), wordsFor(readStoredLocale()), nextLetters()]);
  firstThisPage(all);
  return app = all.then(() => { here = true; void dressed(); }).catch((error: unknown) => { app = null; throw error; });
}

/* A PRESS ENDS IN THE PAGE IT OPENS, IN ONE RELOAD THAT BRINGS IT ALONG, OR IN A
   SENTENCE (2026-12-30). Never in a button that waits for good, never in the
   browser's own error page, and never in the same hello with nothing said. */

/** Nothing at all has landed for this long: what is asked for hangs. A slow line lands something. */
const STILL_MS = 15_000;
/** Whether WAKA can be had again is known within this. */
const ASK_MS = 8_000;
const CARRIED = "waka.hello.pressed", CARRIED_FOR_MS = 60_000;

/** The press this page was opened again for, taken once. */
export function carried(): Way | null {
  try {
    const [way, at] = (sessionStorage.getItem(CARRIED) ?? "").split("|");
    sessionStorage.removeItem(CARRIED);
    return (way === "account" || way === "sign-in") && Date.now() - Number(at) < CARRIED_FOR_MS ? way : null;
  } catch { return null; }
}
/** Rejects once nothing has landed for `STILL_MS`. */
function unlessStill<T>(coming: Promise<T>): Promise<T> {
  return new Promise((done, fail) => {
    let timer = 0;
    const wait = () => { clearTimeout(timer); timer = window.setTimeout(() => { hangs = true; fail(new Error("still")); }, STILL_MS); };
    const watch = typeof PerformanceObserver === "undefined" ? null : new PerformanceObserver(wait);
    watch?.observe({ type: "resource" });
    wait();
    void coming.then(done, fail).finally(() => { clearTimeout(timer); watch?.disconnect(); });
  });
}
const canBeHad = () => Promise.race([fetch(window.location.href, { cache: "no-store" }).then((answer) => answer.ok, () => false), later(ASK_MS, false)]);

/** What was asked for hangs, so only a fresh page can ask again. */
let hangs = false;
/** This page is itself the reload for a press: another would be a circle. */
let again = false;

/** False when what the press opens cannot be had. */
async function pressedThrough(way: Way): Promise<boolean> {
  /* WAKA hops to say it heard (`OnboardingIntro`), and lands before the page changes. */
  const landed = opensNow() ? undefined : later(HOP_MS, undefined);
  if (here || !hangs) {
    try {
      /* The language can have been changed since the app was asked for. */
      await unlessStill(bringApp().then(() => wordsFor(readStoredLocale())));
      await landed;
      goThrough(way); setTimeout(letIn, STUCK_MS);
      return true;
    } catch { if (hangs) return false; }
  }
  /* With a line and still no app, these are an older release's files. */
  if (again || !await canBeHad()) { again = false; return false; }
  try { sessionStorage.setItem(CARRIED, `${way}|${Date.now()}`); } catch { /* then it is pressed once more */ }
  window.location.reload();
  return new Promise(() => undefined);
}

export function Hello({ onWay, going = null, missed = false }: { onWay: (way: Way) => unknown; /** a press brought over a reload */ going?: Way | null; /** the app could not be had */ missed?: boolean }): JSX.Element {
  const [locale, setLocale] = useState<SupportedLocale>(readStoredLocale);
  const [waits, setWaits] = useState<Way | null>(going), [last, setLast] = useState<Way>(going ?? "account"), [trouble, setTrouble] = useState(missed);
  const go = (way: Way) => {
    setLast(way);
    if (!opensNow()) setWaits(way);
    void Promise.resolve(onWay(way)).then((came) => { if (came === false) { setWaits(null); setTrouble(true); } });
  };
  useEffect(() => { if (going) go(going); }, []);
  return <CreatureStage>
    <OnboardingIntro locale={locale} waitsFor={waits} trouble={trouble} onDone={() => go(trouble ? last : "account")}
      welcome={{ onLocale: (next) => { setLocale(next); writeStoredLocale(next); }, onSignIn: () => go("sign-in") }} />
  </CreatureStage>;
}

async function open(): Promise<void> {
  applyDocumentLocale(readStoredLocale());
  installPreloadRecovery();
  watchForHomeScreen();
  installPebbles();
  dressLater(window.__wakaHello?.sheets ?? []);
  if (!await window.__wakaHello?.dressed) { await dressed(); await bringApp(); return; }
  window.__wakaHello?.ahead();
  const root: Root = createRoot(standInFront());
  whenGone(() => root.unmount());
  const asked = nobodyHere();
  /* The app's own waiting screen, only where there is something to wait for. */
  if (await Promise.race([asked, later(0, null)]) === null) root.render(<StrictMode><LoadingHome /></StrictMode>);
  let answered = false;
  void asked.finally(() => { answered = true; });
  setTimeout(() => { if (!answered) void bringApp().catch(() => undefined); }, BRING_ANYWAY_MS);
  if (!await Promise.race([asked, later(WHO_WAIT_MS, false)])) {
    void dressed();
    try { await unlessStill(bringApp()); } catch { root.render(<StrictMode><Hello missed onWay={(way) => pressedThrough(way)} /></StrictMode>); return; }
    /* it draws the same waiting screen; ours goes once it has */
    const mine = document.getElementById("root")!;
    if (mine.childElementCount) letIn();
    else new MutationObserver((_, watch) => { watch.disconnect(); letIn(); }).observe(mine, { childList: true });
    return;
  }
  await Promise.race([document.fonts?.load(`500 16px ${face()}`, readStoredLocale() === "ko-KR" ? "말" : "a").catch(() => undefined), later(FACE_WAIT_MS, undefined)]);
  const going = carried();
  again = going !== null;
  root.render(<StrictMode><Hello going={going} onWay={(way) => pressedThrough(way)} /></StrictMode>);
  /* After it is on the screen, and never beside it. */
  requestAnimationFrame(() => setTimeout(() => {
    void bringApp().then(dressed).then(() => window.__wakaHello?.faces(), () => undefined);
  }, 0));
}

if (typeof window !== "undefined" && window.__wakaHello) void open().catch(notOpened);
