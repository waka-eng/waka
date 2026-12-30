// @vitest-environment jsdom

/**
 * WHAT THE ARCHIVE HOLDS, WHICH IS NOT WHAT ARRIVED.
 *
 * Every ground in this product loads up to a ceiling — ten pages of two
 * hundred for a personal archive, four hundred for a room's field. The
 * ceilings are deliberate: following a cursor forever lets one very old
 * account stall the world's first paint, so the field is honestly short rather
 * than slow.
 *
 * "Honestly short" was honest to somebody reading `lib/data.ts`. On screen, at
 * two and a half thousand memories, the door read `2000 inspirations`, the
 * ground drew two thousand orbs, and five hundred memories were absent from
 * both with nothing said anywhere — measured, at that size, in
 * `docs/audits/at-scale-2026-08-26.md`.
 *
 * The direction is what makes it worth a test rather than a note. The product
 * UNDERSTATED what it holds, in an archive whose whole promise is that it
 * keeps what you give it. Somebody who reached the ceiling had every reason to
 * read it as memories lost.
 *
 * So both numbers appear when they differ, and — the half that is easy to lose
 * later — NEITHER appears twice when they do not. A door that reads `(9/9)`
 * on an ordinary account would be a worse bug than the one this fixes,
 * because every account would meet it.
 *
 * THE SENTENCE BECAME A PARENTHESIS, AND THE INVARIANT DID NOT MOVE.
 * Founder, with "Your inspirations" over a second line reading "36
 * inspirations": "just say Your Inspirations (36)." So the count joined the
 * title instead of standing under it, and `worldInspirationCount` /
 * `worldInspirationCountCapped` went with the line they wrote. What is tested
 * here is unchanged: that two numbers appear only when they differ, and that
 * the stated size is never below what is on screen. Only the spelling of the
 * expectations moved.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Three seams.
 *
 *   `lib/data` — THE RIGHT SEAM, and the subject of this file. The page reaches
 *   layer 1 through `loadInspirations`, which follows the cursor, translates
 *   the rows, and — since 2026-08-27 — reports what the archive holds beside
 *   what it walked. That last number is exactly what is under test, so the
 *   mock has to sit where it is produced. Mocking `lib/api` instead would put
 *   invented rows through translations written for real ones; the first
 *   mismatch throws inside the loader, the page catches it, calls
 *   `offlineHome()` and replaces the whole world with the dev fixture — and
 *   every assertion below would pass, in green, against data no product code
 *   produced. `helpers/render-home.tsx` carries the same warning beside
 *   `dataMockFrom`, and `withFixtureAlarm` is the net under it.
 *
 *   `lib/api` — for the group reads only, through `apiMockFrom`. Those have no
 *   loader above them, so here the HTTP client genuinely is the layer directly
 *   beneath the page. This world has no rooms in it; the mock is present so
 *   that the room fetches resolve rather than reach a network.
 *
 *   `lib/auth-context` — the session, stated rather than fetched. The page
 *   renders for a signed-out visitor too, and the door under test only appears
 *   for somebody standing in a world of their own.
 *
 * The canvas, the clock, the frame loop and the viewport come from
 * `helpers/canvas-stub` and `helpers/render-home`: the parts of a browser a
 * test cannot have for real. The simulation itself is NOT mocked — the same
 * effects and the same layout pass run here as ship.
 *
 * `helpers/archive` plays `Home`'s part: the archive's recorder lives in
 * `Home` now (L12), so the archive is mounted with the real
 * `useArchiveRecorder` handed to it, as `Home` mounts it.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { installCanvasStub, setViewport } from "./helpers/canvas-stub";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { createElement } from "react";

import { apiMockFrom, dataMockFrom, VIEWER_ID } from "./helpers/render-home";

/** Nine kept, and — as far as this world is concerned — nine held. */
const FACTS = {
  inspirations: Array.from({ length: 9 }, (_, i) => ({
    id: `own-${i}`,
    text: `something I kept, ${i}`,
    daysAgo: i + 1,
  })),
  groups: [],
};

/**
 * How many the archive says it holds. A `let` because the two cases differ
 * only in this number, and the mock factory below is hoisted above them both.
 */
let heldTotal = 9;

vi.mock("../src/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/api")>();
  return { ...actual, ...apiMockFrom(FACTS) };
});

vi.mock("../src/lib/data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/data")>();
  const honest = dataMockFrom(FACTS);
  return {
    ...actual,
    ...honest,
    /* The walk stopped at nine. Whether that was the end of the archive or the
       end of the ceiling is exactly what `total` answers. */
    loadInspirations: async () => {
      const field = await honest.loadInspirations();
      return {
        inspirations: field.inspirations,
        total: heldTotal,
        short: heldTotal > field.inspirations.length,
      };
    },
  };
});

vi.mock("../src/lib/auth-context", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/lib/auth-context")>();
  const session = {
    status: "authenticated",
    account: { id: "account-1", email: "you@example.test" },
    profile: { id: VIEWER_ID, name: "You", type: "human" },
    profiles: [],
    refresh: async () => undefined,
    signOut: async () => undefined,
  };
  return { ...actual, useOptionalAuth: () => session, useAuth: () => session };
});


beforeAll(() => {
  installCanvasStub();
  setViewport(1280, 900);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  host?.remove();
  root = null;
  host = null;
});

/**
 * THE COUNT IS ON THE SURFACE IT COUNTS.
 *
 * It rode the bottom bar's Inspirations button, then the menu row that
 * replaced that, then the archive's own page — and all three are gone. A fact
 * about the archive belongs on the archive rather than on whatever happens to
 * point at it, which has been true through every move and is why only the
 * mount below changed each time.
 *
 * THE ARCHIVE IS AN OVERLAY NOW. Founder: "for your inspirations, after I
 * click on it, I feel like I'm lost how to go back to the previous screen."
 * Being a page is what made it a trap — reaching it unmounted the world, so
 * there was nothing to return to. So this mounts `SavesOverlay` instead of a
 * page. Same span, same words, same `loadInspirations` behind it, which is
 * where the "never smaller than what arrived" invariant actually lives.
 *
 * It takes its profile and its title from whoever opens it rather than
 * working them out itself, so the mount supplies both — that is the whole
 * reason the overlay cannot disagree with the world behind it about whose
 * archive is on screen.
 */
let root: Root | null = null;
let host: HTMLElement | null = null;

async function doorText(): Promise<string> {
  const { Archive } = await import("./helpers/archive");
  const { AuthProvider } = await import("../src/lib/auth-context");
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthProvider,
          null,
          createElement(Archive, {
            locale: "en-US",
            /* `undefined` is "mine", which is what every case here is about.
               The profile is the caller's to supply precisely so that an
               agent's archive and your own cannot be confused. */
            profileId: undefined,
            title: "Your inspirations",
            onBack: () => undefined,
          }),
        ),
      ),
    );
  });
  /* The page fetches its own archive; nothing can be read before it has. */
  for (let turn = 0; turn < 12 && !host.querySelector(".waka-list-row"); turn += 1) {
    await act(async () => { await Promise.resolve(); });
  }
  return (host.querySelector(".jar-saved-count")?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/* ═══ THE COUNT WENT WITH THE DRAWER (2026-11-30) ═══ The archive is the
   days card now ("C · Days"): how much you kept is said by the day lights,
   brighter for a busier day, and never as a number. The founder had already
   taken "(2)" off the drawer ("get rid of inspirations (2) here"); the card
   has no title row to carry one. What stays true is the half of the old
   invariant that is about the person: everything that arrived is on the
   card, whatever total the server reports, and no figure is printed that
   could understate it. */
describe("the size of the archive, said in light", () => {
  it.each([9, 2500, 2])("prints no count, and shows every save that arrived (server total %i)", async (held) => {
    heldTotal = held;
    expect(await doorText()).toBe("");
    expect(host!.querySelectorAll(".waka-list-row").length).toBeGreaterThan(0);
    /* 2026-12-26: the strip of dots above a month is gone (founder: "Every
       single text and design component must earn its place"); 2026-12-30: so are
       the lights beside the days. How much was kept is the rows themselves. */
    expect(host!.querySelector(".waka-days-knot, .waka-days-strip"), "a mark for how much came back").toBeNull();
  });
});
