/**
 * Web app entry point.
 *
 * Mounts React, boots the AuthProvider, and configures the React Router
 * route table that ships in the SST StaticSite bundle.
 *
 * Routes
 * ------
 *   /login   → public. Hosts the signup + login forms. Authenticated users
 *              that wander here are nudged onward via the success-path
 *              logic inside <LoginPage />, but the route itself stays
 *              reachable so users can sign out and back in.
 *
 *   /        → protected. Wrapped in <RequireAuth> so anonymous visitors
 *              are redirected to /login (with the attempted path captured
 *              in `location.state.from` for post-auth round-tripping).
 *
 *   *        → catch-all. Anything else is treated as a typo'd protected
 *              URL — the guard handles the redirect for unauthenticated
 *              users, and authenticated users get sent to "/" so the app
 *              stays self-healing instead of leaving 404 dead-ends.
 *
 * Pulls in the global stylesheet that defines the WAKA color tokens and
 * the shared page layout primitives.
 */

import { WeekOutboxFlush } from "./components/WeekOutboxFlush";
import React, { Suspense, lazy as comesAlone, useEffect, useLayoutEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";

import { arriveAtTodaysAddress } from "./lib/old-addresses";

import { SaveLink } from "./components/SaveLink";
import { NotReached, RequireAuth } from "./components/RequireAuth";
import { ShareArrival } from "./components/ShareArrival";
import { AuthDone } from "./components/AuthDone";
import { returnPageAttempt } from "./lib/auth-popup";
import { PASSWORD_FIRST_PATH } from "./lib/password-first";
import { SurfaceBoundary } from "./components/SurfaceBoundary";
import { AuthProvider, rememberedProfileId, useAuth } from "./lib/auth-context";
import { readHomeAhead } from "./lib/home-ahead";
import { ArchiveRecordingBoundary } from "./lib/archive-recording-boundary";
import { watchForHomeScreen } from "./lib/home-screen";
import { installPreloadRecovery } from "./lib/preload-recovery";
import { LoadingHome } from "./components/LoadingHome";
import NotHere from "./pages/NotHere";
import LoginPage from "./pages/Login";
import { legalPaths } from "./components/LegalLinks";
import { MobileShell } from './components/MobileShell';
import { CardGate } from './components/CardGate';
import { AnalyticsNavigation } from './components/AnalyticsNavigation';
import { startAnalytics } from './lib/analytics';
import { installPebbles } from './lib/pebble';
import { applyDocumentLocale, readStoredLocale } from './lib/locales';
import { firstTheInvitation, letIn, pageIsHere, useWayThrough } from './lib/front-door';
import { dressed } from './lib/dress';
import { standUp } from './lib/stand-up';
import { forgetLegacyHeldStores } from './lib/onboarding-answers';
import { installShareWorker, SHARE_IN } from './lib/share-worker';
/* An invitation where nobody is known stands in the rules cut for it; the whole sheet leaves once it can be pressed. */
if (window.__wakaInvited) firstTheInvitation(import("./pages/JoinCohort"));
// The one typeface, from the app's own origin, for the web and the phone
// build alike. These hold only @font-face rules, so they may stand before the
// layer order below. The files' own rules follow the page: without them the
// words stand in the device's face, on the same lines.
import "./styles/fonts.css";
void pageIsHere().then(dressed).then(() => import("./styles/font-files.css")).catch(() => undefined);
// FIRST, ALWAYS: declares the layer order every other stylesheet relies on.
// A @layer statement must precede the rules it orders, so this import cannot
// move without silently restoring bundle-order precedence.
import "./styles/layers.css";
// The creature's curves, as the tokens every sheet after this one moves on.
import "./styles/motion.css";
import "./styles/global.css";
// Loaded after global.css and deliberately wins. See the header of that file
// for what it supersedes and why it is separable rather than merged.
import "./styles/system.css";
// `surface.css` was imported here, before chrome.css, because chrome.css
// declared itself "the final word over surface.css". Both the stylesheet and
// the screens it dressed were deleted on 2026-08-25 — see the note beside the
// routes below. chrome.css stays: it dresses `/login`, which is not a flat
// screen in the sense that was retired. There is no memory to stand in
// before you are authenticated.
// IT USED TO SAY "`/login` and `/profile`". The settings page took `/profile`
// with it on 2026-10-11, so half the reason this import survives was naming a
// route that no longer answers — and a justification that cites a deleted
// thing is how an import outlives its reason without anyone noticing.
import "./styles/chrome.css";
// The landing, the menu and the claim queue — the three-surface IA.
import "./styles/claims.css";
import "./styles/legal.css";
// The one material every surface wears, last in the chrome layer but for
// onboarding's sheet below, whose page-scoped rules keep the last word on
// the pages before home.
import "./styles/material.css";
import "./styles/under-waka.css";
import "./styles/opened.css";
// Onboarding's material: the first screen anybody sees, and the sign-in beat
// on `/login`, which the eager login page draws before onboarding's own
// chunk could bring it.
import "./styles/onboarding.css";
import { startSharpnessReadout } from "./lib/sharpness-readout";

/*
  THE WORLD IS HOME.

  It is canvas-heavy and carries its own stylesheet, so it splits out of the
  main bundle: the login screen and the public profile must not pay for a
  renderer they never start. Everything it draws is the same three layers the
  rest of the app is built on — captures in the field, patterns in the sky,
  the one artifact in between — read through `lib/data`.

  THERE ARE NO LIST SURFACES ANY MORE. This comment used to end "`/inspirations`
  and `/signals` remain addressable", and on 2026-08-26 that stopped being
  true: the flat screens were deleted and all eleven of their routes now
  redirect here. A comment that names an address which answers with a redirect
  is worse than no comment — it is a map of a building that has been pulled
  down, and the next person reads it as the current shape of the product.
*/
/* A page of its own file waits for the app's sheet too, which comes late behind a hello (`lib/dress.ts`). */
const lazy = <T extends React.ComponentType<any>>(open: () => Promise<{ default: T }>) => comesAlone(() => Promise.all([open(), dressed()]).then(([page]) => page));
const openHome = () => import("./pages/Home");
const HomePage = lazy(openHome);
// Secondary routes load their own screens. Days must not pull its
// Menu/settings/chat dependencies into the public login's startup bundle.
// Login stays eager so the first screen adds no extra module round trip.
const Days = lazy(() => import("./pages/Days").then(module => ({ default: module.Days })));
const openOnboarding = () => import("./pages/Onboarding");
const OnboardingPage = lazy(openOnboarding);
/* Not `lazy`: its rules can come before the app's (`start.ts`). Where they do not, the whole sheet came first. */
const JoinCohort = comesAlone(() => import("./pages/JoinCohort"));
const PeopleLink = lazy(() => import("./pages/PeopleLink"));
const openTogether = () => import("./pages/Together");
const Together = lazy(openTogether);
const Week = lazy(() => import("./pages/Week"));
const BroadcastSitting = lazy(() => import("./pages/BroadcastSitting"));
const ListDetail = lazy(() => import("./pages/ListDetail"));
const CohortConsole = lazy(() => import("./pages/CohortConsole"));
const AdminHub = lazy(() => import("./pages/AdminHub"));
const ShareSetup = lazy(() => import("./pages/ShareSetup"));
const PasswordFirst = lazy(() => import("./pages/PasswordFirst"));
/* Each is in the build only where it is asked for (`vite.config.ts`); elsewhere neither the page nor its address is there. */
const SeasonFilm = import.meta.env.VITE_SEASON_FILM === "1" ? lazy(() => import("./pages/SeasonFilm")) : null;
const WakaCard = import.meta.env.VITE_WAKA_CARD === "1" ? lazy(() => import("./pages/WakaCard")) : null;
/* While somebody else holds the phone their card stands in front of every address. */
const InFront = import.meta.env.VITE_WAKA_CARD === "1" ? CardGate : React.Fragment;
const FilmTry = import.meta.env.VITE_FILM_TRY === "1" ? lazy(() => import("./pages/FilmTry")) : null;
const SecretTry = import.meta.env.VITE_WAKA_SECRET === "1" ? lazy(() => import("./pages/SecretTry")) : null;
const HomeScreen = lazy(() => import("./pages/HomeScreen"));
/* All but this one: its rules come before it (`dressDoor`). */
const openWelcome = () => import("./components/onboarding/Welcome");
const WelcomePage = comesAlone(() => openWelcome().then((module) => ({ default: module.Welcome })));
const PublicProfilePage = lazy(() => import("./pages/PublicProfile"));
const LegalDocument = lazy(() => import("./pages/LegalDocument"));
const AiAsk = import.meta.env.VITE_BUILD_TARGET === 'mobile' && import.meta.env.VITE_ASK_AI === '1' ? lazy(() => import('./components/AiAsk').then(page => ({ default: page.AiAsk }))) : null;
const Support = lazy(() => import("./pages/Support"));
const MobileChecks = import.meta.env.VITE_BUILD_TARGET === 'mobile' && import.meta.env.VITE_MOBILE_DIAGNOSTICS === '1' ? lazy(() => import('./pages/MobileChecks')) : null;

/**
 * THE WORLD CAN BE LOOKED AT WITHOUT A SESSION, IN DEV ONLY.
 *
 * Every wall-specific behaviour in this product — a room's ground, the
 * per-member hues, the legend, pixelated agent memories, the machine hand,
 * the crossing quantization — was unreachable without signing in, so it could
 * only ever be checked by the person holding the password. Several of them
 * shipped broken because of exactly that.
 *
 * In dev the guard steps aside and the world renders its fixture, which now
 * describes all four rooms. `import.meta.env.DEV` is compiled out of a
 * production build entirely, so this cannot open a real deployment: there,
 * RequireAuth is the only path and a signed-out visitor still gets the door.
 */
function ProtectedHome() {
  /* The boundary sits OUTSIDE the Suspense on purpose. `fallback` answers
     "not yet"; only a boundary answers "never", and until one existed a
     rejected lazy import left an empty fallback on screen permanently — the
     black rectangle of 2026-08-22. Loading forever and failing instantly
     rendered identically, and the product chose the silent one. */
  if (import.meta.env.DEV) {
    return (
      <SurfaceBoundary surface="the world">
        <Suspense fallback={<LoadingHome />}>
          <HomePage />
        </Suspense>
      </SurfaceBoundary>
    );
  }
  return (
    <RequireAuth>
      {/* THE SAME WAITING SCREEN ON BOTH SIDES OF THIS (2026-12-29). The guard
          above draws it and home's own first frame draws it, with nothing
          between them: on a slow phone the creature stood, went out for a
          quarter of a second and came back. It stays now. */}
      <SurfaceBoundary surface="the world">
        <Suspense fallback={<LoadingHome />}>
          <HomePage />
        </Suspense>
      </SurfaceBoundary>
    </RequireAuth>
  );
}


/**
 * ONBOARDING COMES BEFORE THE ACCOUNT (founder, 2026-11-30). Signed out, it
 * is the first screen anybody sees (`Welcome`, answers held on the device);
 * signed in, it is the onboarding it always was, behind the guard.
 */
function OnboardingRoute() {
  const { isAuthenticated, isLoading, unanswered, askAgain } = useAuth();
  /* WHAT COMES AFTER THE ACCOUNT IS FETCHED WHILE THEY MAKE IT (2026-12-29). The
     three questions' page and home were asked for only once the server had said
     yes, and on a hall's line home alone was three seconds more. */
  const newcomer = !isLoading && !isAuthenticated && !unanswered;
  useEffect(() => { if (newcomer) void pageIsHere().then(() => Promise.all([dressed(), openOnboarding()])).then(openHome).catch(() => undefined); }, [newcomer]);
  if (isLoading) return <LoadingHome />;
  if (!isAuthenticated && unanswered) return <NotReached askAgain={askAgain} />;
  if (!isAuthenticated) return <Suspense fallback={<LoadingHome />}><WelcomePage /></Suspense>;
  return <RequireAuth><Suspense fallback={<LoadingHome />}><OnboardingPage /></Suspense></RequireAuth>;
}

/** The press on the hello that stood in front while this came (`lib/front-door.ts`).
 * Begin is `Welcome`'s to answer; the sign-in line is answered here, and so is a
 * press that finds somebody already here. */
function ThroughTheHello() {
  const through = useWayThrough(), navigate = useNavigate(), { pathname } = useLocation(), { isAuthenticated } = useAuth();
  /* Once only: `navigate` is a new one at every address, and a second step onto /login cost a second Back. */
  useEffect(() => { if (through === "sign-in" && !isAuthenticated && pathname !== "/login") navigate("/login"); }, [through, isAuthenticated, navigate, pathname]);
  useLayoutEffect(() => { if (through && (isAuthenticated || pathname === "/login")) letIn(); }, [through, isAuthenticated, pathname]);
  return null;
}

/* Before React mounts, so a stylesheet that never arrives cannot cost the
   screen that needed it. See lib/preload-recovery.ts for why this is narrow
   rather than a blanket ignore. */
applyDocumentLocale(readStoredLocale());
if (!window.__wakaHello) installPreloadRecovery();
/* Onboarding's answers live in memory now; the stores that once held them go. */
forgetLegacyHeldStores();
startAnalytics();
/* Android's share menu can send a picture (`lib/share-worker.ts`). */
installShareWorker();
/* The phone's own offer to hold WAKA waits for the creature's (`lib/home-screen.ts`). */
if (!window.__wakaHello) watchForHomeScreen();
// Every pebble answers a press with light and a spring (`lib/pebble.ts`).
if (!window.__wakaHello) installPebbles();

/* Someone is known here: the page they are going to, and home's reading,
   leave with the question of who they are (`lib/home-ahead.ts`). */
const remembered = rememberedProfileId();
if (remembered) {
  const going = window.location.pathname;
  if (going === "/") { void openHome().catch(() => undefined); readHomeAhead(remembered); }
  if (going === "/week" || going === "/together" || going.startsWith("/together/")) void openTogether().catch(() => undefined);
}

const root = document.getElementById("root");
if (!root) {
  throw new Error(
    "Could not find #root element to mount the React app. Check index.html.",
  );
}

/* `?sharpness`: what each canvas was drawn at (lib/sharpness-readout.ts). */
startSharpnessReadout();

/* An old address is rewritten to today's before anything reads it (audit ADDR-02). */
arriveAtTodaysAddress();

/* A GOOGLE OR APPLE POPUP'S RETURN PAGE never draws the app: it reports to
   the page that opened it and closes (`lib/auth-popup.ts`, `AuthDone`). */
if (returnPageAttempt() !== null) void standUp(root, () => <AuthDone />);
else void standUp(root, () => (
  <React.StrictMode>
    <BrowserRouter>
      <AnalyticsNavigation />
      {/*
        AuthProvider wraps the router so every route — public or private —
        can call useAuth() without prop drilling. It hydrates from
        localStorage synchronously and re-validates against /auth/me on mount.
      */}
      <AuthProvider>
        <MobileShell />
        {AiAsk && <Suspense fallback={null}><AiAsk /></Suspense>}
        <ThroughTheHello />
        <WeekOutboxFlush />
        <ArchiveRecordingBoundary>
        <InFront>
        <Routes>
          {MobileChecks && <Route path="/mobile-check" element={<Suspense fallback={null}><MobileChecks /></Suspense>} />}
          {/* EVERY ROUTE HAS A CRASH BOUNDARY, not only home. A render error
              on the door, the days page, onboarding or a public page took
              the whole tree down to a blank screen with nothing to press —
              the one place a person cannot even reload from, because they
              do not know anything is wrong. `SurfaceBoundary` says what
              broke and offers the way back. */}
          <Route path="/login" element={<SurfaceBoundary surface="the door"><LoginPage /></SurfaceBoundary>} />
          <Route path={PASSWORD_FIRST_PATH} element={<SurfaceBoundary surface="the door"><Suspense fallback={<LoadingHome />}><PasswordFirst /></Suspense></SurfaceBoundary>} />
          <Route path={legalPaths.terms} element={<SurfaceBoundary surface="terms"><Suspense fallback={<LoadingHome />}><LegalDocument document="terms" /></Suspense></SurfaceBoundary>} />
          <Route path={legalPaths.privacy} element={<SurfaceBoundary surface="privacy"><Suspense fallback={<LoadingHome />}><LegalDocument document="privacy" /></Suspense></SurfaceBoundary>} />
          <Route path="/support" element={<SurfaceBoundary surface="help and contact"><Suspense fallback={<LoadingHome />}><Support /></Suspense></SurfaceBoundary>} />
          {/* What the phone's share sheet and the bookmarklet send. In front
              of the sign-in gate: it only hands the share to this tab and
              steps to `/`, which signs in and onboards as usual. */}
          {/* THE COHORT LINK (goal `the-week-comes-home`). Signed out works; the
              server answers "not available" while WAKA_COHORTS is unset, and
              the page then says the link is not open. */}
          <Route path="/join/:code" element={<SurfaceBoundary surface="a cohort link"><Suspense fallback={<LoadingHome />}><JoinCohort /></Suspense></SurfaceBoundary>} />
          {/* A FRIEND'S LINK INTO A GROUP. Off, the server knows none and the page says so. */}
          <Route path="/sit" element={<SurfaceBoundary surface="a friend's link"><Suspense fallback={<LoadingHome />}><PeopleLink /></Suspense></SurfaceBoundary>} />
          <Route path="/share" element={<ShareArrival />} />
          {/* Where the share menu sends a picture; the worker answers it. A
              page load here (Back, a reload) has nothing to show. */}
          <Route path={SHARE_IN} element={<ShareArrival />} />
          {/* Where Google or Apple, opened in a popup from onboarding's
              remember beat, land: it tells the page that opened it, and closes. */}
          <Route path="/auth/done" element={<AuthDone />} />
          {/* THE ARCHIVE AND THE PRINCIPLES ARE NOT PAGES ANY MORE.
              Founder: "for your inspirations, after I click on it, I feel
              like I'm lost how to go back to the previous screen, and I
              didn't realise clicking on top of mind would leave me there. So
              maybe for your inspirations, this should just be a modal that
              you can escape to go back to your top of mind."

              They were places the camera travelled to, then they were pages
              with their own addresses, and both were wrong in the same way:
              reaching them UNMOUNTED THE WORLD. A page was given everything a
              page can have — a URL, a working browser Back, a switcher naming
              it — and still felt like a trap, because once the world is gone
              there is nothing to go back to, only somewhere else to go. They
              are overlays now, held up in front of a world that never left.
              See `ViewOpen` in `lib/view-location`.

              THE OLD ADDRESSES STILL ANSWER. Links were sent and bookmarks
              were made while these were pages, and a 404 would be this
              change breaking something for the sake of tidiness. They land on
              the world with the overlay already up, which is what the address
              always meant. `replace` so Back does not bounce through the
              redirect. */}
          <Route path="/inspirations" element={<Navigate to="/?open=saves" replace />} />
          <Route path="/principles" element={<Navigate to="/?open=principles" replace />} />
          {/* The admin program console: strictly admin-only, all sub-pages in one lazy chunk. */}
          <Route path="/cohort-console" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/new" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="new" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="home" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/talks" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="talks" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/talks/new" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="talk-new" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/talks/:momentId" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="talk" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/groupings" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="groupings" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/lists" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="lists" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/people" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="people" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/meetings" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="meetings" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/pods" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="pods" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/cohort-console/c/:groupId/numbers" element={<RequireAuth requireAdmin cohortPlace><SurfaceBoundary surface="the cohort console"><Suspense fallback={<LoadingHome />}><CohortConsole view="numbers" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="home" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/analytics" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="analytics" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/people" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="people" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/reports" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="reports" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/send" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="send" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/push" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="push" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/programs" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="programs" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="program" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId/people" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><AdminHub view="program-people" /></Suspense></SurfaceBoundary></RequireAuth>} />
          {/* The rest of a program, inside the admin menu: the console's own pages at a second address. */}
          <Route path="/admin/c/:groupId/talks" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><CohortConsole view="talks" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId/talks/new" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><CohortConsole view="talk-new" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId/talks/:momentId" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><CohortConsole view="talk" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId/groupings" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><CohortConsole view="groupings" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId/meetings" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><CohortConsole view="meetings" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId/pods" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><CohortConsole view="pods" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/admin/c/:groupId/numbers" element={<RequireAuth requireAdmin><SurfaceBoundary surface="admin"><Suspense fallback={<LoadingHome />}><CohortConsole view="numbers" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/share-setup" element={<RequireAuth><SurfaceBoundary surface="saving from the share button"><Suspense fallback={<LoadingHome />}><ShareSetup /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/home-screen" element={<SurfaceBoundary surface="WAKA on the home screen"><Suspense fallback={<LoadingHome />}><HomeScreen /></Suspense></SurfaceBoundary>} />
          {SeasonFilm ? <Route path="/season-film" element={<RequireAuth><SurfaceBoundary surface="the film of a season"><Suspense fallback={<LoadingHome />}><SeasonFilm /></Suspense></SurfaceBoundary></RequireAuth>} /> : null}
          {WakaCard ? <Route path="/card" element={<RequireAuth><SurfaceBoundary surface="their card"><Suspense fallback={<LoadingHome />}><WakaCard /></Suspense></SurfaceBoundary></RequireAuth>} /> : null}
          {FilmTry ? <Route path="/season-film/try" element={<SurfaceBoundary surface="trying the film on this phone"><Suspense fallback={<LoadingHome />}><FilmTry /></Suspense></SurfaceBoundary>} /> : null}
          {SecretTry ? <Route path="/secret/try" element={<SurfaceBoundary surface="trying the secret on this phone"><Suspense fallback={<LoadingHome />}><SecretTry /></Suspense></SurfaceBoundary>} /> : null}
          <Route path="/week" element={<RequireAuth cohortPlace><SurfaceBoundary surface="the week"><Suspense fallback={<LoadingHome />}><Week /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/together" element={<RequireAuth><SurfaceBoundary surface="together"><Suspense fallback={<LoadingHome />}><Together /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/together/c/:groupId" element={<RequireAuth><SurfaceBoundary surface="together"><Suspense fallback={<LoadingHome />}><Together view="home" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/together/c/:groupId/t/:momentId" element={<RequireAuth><SurfaceBoundary surface="talk"><Suspense fallback={<LoadingHome />}><Together view="talk" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/together/c/:groupId/people" element={<RequireAuth><SurfaceBoundary surface="people"><Suspense fallback={<LoadingHome />}><Together view="people" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/together/c/:groupId/week" element={<RequireAuth><SurfaceBoundary surface="your week"><Suspense fallback={<LoadingHome />}><Together view="week" /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/lists/waiting" element={<RequireAuth><SurfaceBoundary surface="shared inspirations"><Suspense fallback={<LoadingHome />}><BroadcastSitting /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/lists/:id" element={<RequireAuth><SurfaceBoundary surface="a shared list"><Suspense fallback={<LoadingHome />}><ListDetail /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/days" element={<RequireAuth><SurfaceBoundary surface="your days"><Suspense fallback={<LoadingHome />}><Days /></Suspense></SurfaceBoundary></RequireAuth>} />
          <Route path="/:handle" element={<SurfaceBoundary surface="a public page"><Suspense fallback={<LoadingHome />}><PublicProfilePage /></Suspense></SurfaceBoundary>} />
          <Route path="/onboarding" element={<SurfaceBoundary surface="onboarding"><OnboardingRoute /></SurfaceBoundary>} />
          {/* ═══ `/profile` IS GONE, AND SO IS THE IDEA OF IT ═══════════
              Founder: "I want all setting-related stuff to be only
              accessible through the drop down and not be its own thing."

              The page rendered inside the world's layout, so it wore the
              corner switcher and a chevron saying "YOUR TOP OF MIND" — a
              screen about your account dressed as a screen about your
              material, with its own column against the left edge while the
              thing it was nested in centres. Both symptoms were read in one
              glance and neither is a layout bug: a settings page is not a
              destination in a product whose destinations are what you kept,
              what it is thinking, and what has endured.

              `SettingsPanel`, in the gear's own card, is where all of this
              lives now; its header lists the five sections that did not
              survive the prune and the reasoning for each. */}
          {/*
            The home route is protected. <RequireAuth> handles three cases:
              - still hydrating  → render a neutral loading state,
              - anonymous        → <Navigate> to /login with state.from set,
              - authenticated    → render the underlying page.
          */}
          {/* Home is the layout. */}
          {/* TALKING IS NOT A PLACE YOU TRAVEL TO EITHER.
              Founder: "also dont move talk to waka in a new page. find
              better transition."

              This was the last surface still doing the thing every other one
              stopped doing. The archive and the principles became overlays
              because reaching them UNMOUNTED THE WORLD — and a conversation
              unmounted it hardest, since the chat page mounted its own
              chrome, its own corners and its own idea of where you were. The
              founder's judgement of that page, "the most confusing chat
              experience ever", had two causes: the controls inside it (now
              cut back to a transcript and a box) and the fact that opening it
              threw the world away. The second one is this line.

              So it joins the layout. `readViewLocation` already parsed
              `/chat/:id` into `view.conversationId` and `viewHref` already
              emitted it — the view model has always known a conversation is
              a thing you can be looking at, and only the router disagreed.
              The address is unchanged, so every link ever sent still opens
              the same conversation; what changed is that the world is behind
              it when it does. */}
          <Route element={<SaveLink><ProtectedHome /></SaveLink>}>
            <Route path="/" element={<></>} />
            <Route path="/chat/:conversationId" element={<></>} />
            <Route path="/w/:wall/:label?" element={<></>} />
            <Route path="/inspirations/:inspirationId" element={<></>} />
            <Route path="/principles/:principleId" element={<></>} />
            <Route path="/principles/:principleId/share" element={<></>} />
          </Route>
          {/* One parent keeps the world mounted across URL changes. Wall IDs
              and optional labels identify a place; query metadata identifies
              its section, date, open inspiration and saved reflection. */}
          {/*
            THE ARCHIVE IS GONE. It was the same three layers in a list — the
            layout does everything it did, verified affordance by affordance
            rather than by call site, and every one of its verbs has an
            equivalent here: search is the seek line, "read this again" is
            reflecting, "take it down" is letting a pattern go, and both
            inline edits are the panel's own.

            Its four paths are deliberately NOT redirected to "/". They fall
            to the catch-all below, which routes through the guard so an
            anonymous visitor still lands on /login with their path kept. A
            bookmark to /inspirations now opens the layout, which is where
            those memories actually are.
          */}
          {/*
            THE FLAT SCREENS ARE GONE, AND THIS IS WHERE THEY WERE.

            Eleven routes stood here — `/capture`, `/inspirations`, `/signals`,
            `/principles`, `/top-of-mind`, `/rooms`, `/agents`, `/graph` — under
            a comment saying the world kept what was spatial and the flat
            screens kept what was a list. `everything-in-the-world.md` then
            called them a parking lot: a feature waited here until it had been
            designed into the world, and the routes stayed addressable
            throughout.

            The founder closed that on 2026-08-25 (`one-product-one-system.md`):
            the routes go. Every capability they held was built into the world
            first and each was seen working in a browser before anything was
            deleted — agent credentials, a pattern's own words, the five
            principle verbs, a room's board re-read, and the one edge the graph
            existed for. One was deliberately NOT migrated and says so there:
            a hard `deleteSignal` contradicts `fading never deletes`, and the
            world already answers a wrong pattern better, with a counted stance
            that can be undone.

            The catch-all below takes these paths: an old bookmark is told
            the page is not here and given the way to WAKA.
          */}
          {/* an address with nothing at it says so (audit ADDR-01, 2026-12-27); it
              used to draw home, or the first-run hello, without a word */}
          <Route path="*" element={<SurfaceBoundary surface="an address with nothing at it"><NotHere /></SurfaceBoundary>} />
        </Routes>
        </InFront>
        </ArchiveRecordingBoundary>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
));
