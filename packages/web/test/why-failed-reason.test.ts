/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. `whyOf` is a pure function of
 * an error and a locale; the errors are the API client's own `ApiError`. */
import { describe, expect, it } from "vitest";

import { ApiError } from "../src/lib/api";
import { t } from "../src/lib/locales";
import { SAID_REASONS, whyFailed, whyOf } from "../src/lib/why-failed";
import en from "../src/lib/i18n/messages/en-US.json";
import ko from "../src/lib/i18n/messages/ko-KR.json";

/* CODE REVIEW, 2026-11-09: the language pass turned every refusal into
   "Something went wrong. Try again." — so a 413 (too large), a 422 (not
   valid) or a 409 (changed elsewhere) told the person to retry the one thing
   retrying cannot fix.

   REPLACED IN PART, 2026-12-26 (the second whole-flow walk; founder: "every
   single text ... must earn its place"). That review also had English print
   the response's own `error` string as the reason. The walk met "no. Try
   again." on an English screen, from a server that answered `{error: "no"}`.
   The retry rule stands. The reason is now one of `SAID_REASONS`, chosen by
   the response's status, in both languages; no text from a response's body
   is printed. */
const SERVER_TEXT = "SYNTHETIC_SERVER_SENTENCE";
describe("a refusal says a reason this app wrote, and offers a retry only when one can help", () => {
  it("prints nothing a response's body said, at any status, in either language", () => {
    const known = new Set<string>(["", ...(["en-US", "ko-KR"] as const).flatMap((locale) => SAID_REASONS.map((key) => t(locale, key)))]);
    for (const locale of ["en-US", "ko-KR"] as const) {
      for (const status of [0, 200, 400, 401, 402, 403, 404, 408, 409, 410, 413, 415, 422, 429, 500, 502, 503, 504]) {
        const said = whyOf(new ApiError({ status, message: SERVER_TEXT }), locale);
        expect(said, `${locale} ${status}`).not.toContain(SERVER_TEXT);
        expect(known.has(said), `${locale} ${status} said a sentence outside the known set: ${said}`).toBe(true);
        expect(said, `${status} printed its status code`).not.toMatch(/\d{3}/);
        expect(whyFailed(new ApiError({ status, message: SERVER_TEXT }), "It stays.", locale)).not.toContain(SERVER_TEXT);
      }
    }
  });
  it("every known reason is a sentence in both catalogues", () => {
    for (const key of SAID_REASONS) {
      expect(en[key], key).toBeTruthy();
      expect(ko[key], key).toBeTruthy();
      expect(ko[key], `${key} is the same in both languages`).not.toBe(en[key]);
      expect(en[key], `${key} takes a blank a response could fill`).not.toContain("{");
      expect(ko[key]).not.toContain("{");
    }
    expect(Object.keys(en).filter((key) => /^worldWhyServer(SaidNo|TryAgain)$/.test(key)), "the rows that printed a response's sentence are back").toEqual([]);
  });
  it("says what to change for a refusal retrying cannot fix, with no Try again", () => {
    expect(whyOf(new ApiError({ status: 413, message: SERVER_TEXT }), "en-US")).toBe(t("en-US", "worldWhyPayloadTooLarge"));
    expect(whyOf(new ApiError({ status: 422, message: SERVER_TEXT }), "en-US")).toBe(t("en-US", "worldWhyInvalidInput"));
    expect(whyOf(new ApiError({ status: 409, message: SERVER_TEXT }), "en-US")).toBe("");
    for (const status of [400, 409, 413, 422]) expect(whyOf(new ApiError({ status, message: SERVER_TEXT }), "en-US"), `${status} offered a retry that cannot help`).not.toMatch(/try again/i);
  });
  it("asks for another try when the trouble may pass", () => {
    for (const status of [408, 429, 500, 502, 503]) {
      expect(whyOf(new ApiError({ status, message: SERVER_TEXT }), "en-US"), `${status}`).toMatch(/Try again/);
      expect(whyOf(new ApiError({ status, message: "" }), "ko-KR"), `${status}`).toMatch(/다시 시도/);
    }
  });
  it("uses no dashes", () => {
    for (const status of [409, 500]) expect(whyOf(new ApiError({ status, message: "x" }), "en-US")).not.toMatch(/—|–| - /);
  });
});


it("keeps Korean status explanations actionable without using English API text", () => {
  const message = "SYNTHETIC_RAW_ENGLISH";
  const cases = [[413, "worldWhyPayloadTooLarge"], [422, "worldWhyInvalidInput"], [503, "worldWhyServerBusy"]] as const;
  for (const [status, key] of cases) {
    expect(whyOf(new ApiError({ status, message }), "ko-KR")).toBe(t("ko-KR", key));
  }
  expect(whyOf(new ApiError({ status: 409, message }), "ko-KR")).toBe("");
  expect(whyOf(new Error(message), "ko-KR")).toBe("");
});

/* FOUNDER, 2026-12-26, on home: "Failed to load your captures (HTTP 404)".
   When the server gives no reason the client writes its own note for the
   console, status code and all (`ApiError.unsaid`). That note is never
   said to a person, in either language; nor is a plain program error's
   message ("Failed to fetch"). */
it("never says the client's own note, a status code or a program's error", () => {
  for (const locale of ["en-US", "ko-KR"] as const) {
    const gone = new ApiError({ status: 404, message: "Failed to load your captures (HTTP 404). Please try again.", unsaid: true });
    expect(whyOf(gone, locale), `${locale}, 404`).toBe("");
    expect(whyFailed(gone, t(locale, "homeLoadFailed"), locale)).toBe(t(locale, "homeLoadFailed"));
    const busy = whyOf(new ApiError({ status: 503, message: "Failed to load your week (HTTP 503). Please try again.", unsaid: true }), locale);
    expect(busy, `${locale}, 503`).toBe(t(locale, "worldWhyServerBusy"));
    expect(whyOf(new ApiError({ status: 200, message: "Could not verify this save" }), locale), `${locale}, an answer the client refused`).toBe("");
    expect(whyOf(new TypeError("Failed to fetch"), locale), `${locale}, a program's error`).toBe("");
  }
});
