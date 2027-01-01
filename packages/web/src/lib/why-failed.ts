/**
 * WHY A REQUEST DID NOT GO THROUGH, IN WORDS A PERSON CAN USE.
 *
 * There were two of these. `Home.tsx`'s `whyFailed` turned an error into a
 * clause — "the server could not be reached", "you are signed out" — and the
 * boot's failure screen built its own from `${err.status} — ${err.message}`.
 * They diverged exactly where it costs most: with the network dead, the world
 * said
 *
 *     That didn't keep. The words are still here — the server could not be reached.
 *
 * and the screen a person meets when the world cannot be poured at all said
 *
 *     0 — Failed to load your captures: network unreachable
 *
 * A status of `0` is the client's way of saying it never got an answer. It is
 * not a number a person has any use for, and printing it is the same mistake
 * as printing `Failed to fetch`: an internal fact rendered as prose. Found by
 * walking the production failure screen, which nothing had ever walked —
 * every other walk runs against a dev build where a fixture wins instead.
 *
 * One function now, two callers. The next divergence has to be deliberate.
 *
 * ── THE LOCALE IS NOT OPTIONAL, AND IT USED TO BE ─────────────────────────
 *
 * Both functions below took `locale: SupportedLocale = "en-US"`. That default
 * is the whole of a localisation bug written as a convenience: omit the third
 * argument and the function still compiles, still returns a sentence, still
 * reads like working code — and a Korean reader gets
 *
 *     저장되지 않았어요 — The server could not be reached.
 *
 * half a sentence in each language, with `worldWhyUnreachable`'s Korean row
 * sitting in the catalogue two inches away and unreachable. There is no
 * caller for whom English-regardless is the right answer: every surface that
 * speaks a failure already holds the reader's locale, because it needed one
 * to write its own fallback clause.
 *
 * SO THE PARAMETER IS REQUIRED. This is deliberately not a test. A test can
 * only fail on the call sites it thought to look at, and the failure mode here
 * is a NEW call site written next year by someone who never read this file —
 * exactly the shape a test cannot cover and a type can. `tsc --noEmit` now
 * refuses the omission at the call site, in the editor, before the code runs:
 * the strongest form of this guarantee available, and the reason no gate was
 * added beside it.
 *
 * The default was also load-bearing in the wrong direction — it made the
 * *absence* of a locale indistinguishable from a deliberate "say this in
 * English", so no reader of a call site could tell which had been meant.
 * Required means every call site states its answer.
 */
import { ApiError } from "./api";
import { PhotoRefused } from "./inspiration-photo";
import { t, type SupportedLocale } from "./locales";

/**
 * EVERY REASON A RESPONSE CAN PUT ON A SCREEN. A response's status picks one
 * of these or nothing; nothing in a response's body is ever printed. Each is
 * a key in both catalogues.
 */
export const SAID_REASONS = ["worldWhyUnreachable", "worldWhySignedOut", "worldWhyOutOfCredit", "worldWhyServerBusy", "worldWhyPayloadTooLarge", "worldWhyInvalidInput"] as const;
type SaidReason = (typeof SAID_REASONS)[number];

/** A 408, a 429 or a 5xx may pass, so it asks for another try. A 413 and a
    400 or 422 say what to change. Any other refusal adds nothing: trying the
    same thing again cannot fix it, and the caller's own sentence stands. */
function serverReason(status: number): SaidReason | null {
  if (status === 0) return "worldWhyUnreachable";
  if (status === 401) return "worldWhySignedOut";
  if (status === 402) return "worldWhyOutOfCredit";
  if (status === 408 || status === 429 || status >= 500) return "worldWhyServerBusy";
  if (status === 413) return "worldWhyPayloadTooLarge";
  if (status === 400 || status === 422) return "worldWhyInvalidInput";
  return null;
}

/**
 * The reason clause on its own — no leading sentence, no trailing full stop
 * discipline beyond what each case needs. Empty string when there is nothing
 * to add beyond the caller's own words. Both languages resolve the same
 * bounded set of statuses (`serverReason`); neither prints the status code,
 * which is not a number a person can use, nor any text from the response.

 */
export function whyOf(err: unknown, locale: SupportedLocale): string {
  /* A PHOTO REFUSED BY THE SNIFFER SPEAKS THE READER'S LANGUAGE. The three
     refusals in `lib/inspiration-photo.ts` used to be finished English
     sentences thrown from a lib and printed verbatim — so a Korean reader
     got their own language for the frame and English for the reason, the
     exact half-translated shape this function's `locale` argument was made
     required to stop.

     IT IS RESOLVED HERE RATHER THAN AT THE FOUR CALL SITES because this is
     the one place that holds both facts: which refusal it was, and whose
     screen it is going to. Three of those call sites are in `Home.tsx`. */
  if (err instanceof PhotoRefused) return t(locale, err.reason);
  if (err instanceof ApiError) {
    /* 402 IS THE MODEL PROVIDER OUT OF CREDIT, which is ours to fix and not
       the reader's. "The server said no (402): …" read like a payment demand
       aimed at them, about a thing they cannot see. What they need to know
       is the two facts that are true: reading has stopped for now, and what
       they kept is kept. */
    /* ═══ NO SENTENCE OF THE SERVER'S IS PRINTED, IN EITHER LANGUAGE (the
       second whole-flow walk, 2026-12-26) ═══ Verified on that walk: with a
       server answering `{ "error": "no" }` and a 500, an English screen said
       "no. Try again." English printed the response's `error` string as the
       reason, whatever it was, while Korean had always resolved a bounded
       set of statuses "because API message text is English". The body's
       text is a route's note about a request: unreviewed, in one language,
       and able to say anything. This narrows the ruling of the same day
       ("only the server's own reason is said"): the server's reason is
       still what is said, as the one of these the response's status names,
       each a catalogue sentence in both languages (`SAID_REASONS`,
       held by `test/why-failed.test.ts`). A screen that knows a response's
       `code` still says its own sentence for it at its own call site. */
    /* Their own no to AI companies held it, not the connection (`ai-yes.ts`). */
    if (err.code === "ai_not_agreed") return t(locale, "aiAskHeld");
    const reason = serverReason(err.status);
    return reason ? t(locale, reason) : "";
  }
  /* Any other error's message is a program's ("Failed to fetch"), in
     English, and not a thing a person can act on: nothing is added. */
  return "";
}

/**
 * A finished sentence: what the caller was trying to do, then why it did not.
 *
 * TWO SENTENCES, NEVER A DASH. Every caller writes its fallback as a
 * finished sentence ("That was not saved.") because that is what it says on
 * its own when there is nothing to add, and every reason `whyOf` returns is a
 * capitalised sentence too. So the two are joined as two sentences with
 * exactly one full stop between them. Appending blindly once produced
 * "That was not saved. — the server said no (500): …" everywhere in the
 * product; the founder's no-dash rule (2026-11-08) retired the dash itself.
 */
export function whyFailed(
  err: unknown,
  fallback: string,
  locale: SupportedLocale,
): string {
  const why = whyOf(err, locale);
  if (why === "") return fallback;
  return `${fallback.replace(/\.\s*$/, "")}. ${why}`;
}
