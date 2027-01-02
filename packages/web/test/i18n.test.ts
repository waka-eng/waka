/**
 * TWO LANGUAGES, THE SAME SENTENCES, AND NO GAPS IN THEM.
 *
 * This header used to say English was the product's only language, citing a
 * founder ruling of 2026-08-22 that retired the Korean catalog. THAT RULING
 * WAS REVERSED on 2026-08-31, and Korean now drives what the memory itself is
 * written in rather than only the chrome — `ko-KR.json` sits at full key
 * parity with `en-US.json`. A test header that describes a retired catalog as
 * retired, while the suite below tests it as live, is the kind of false claim
 * this repo treats as a defect; corrected here because this file's own
 * subject is the thing that changed.
 *
 * The failure modes it keeps visible: an unsupported preference must
 * normalize to the default rather than crash or leak, the catalog must never
 * ship a blank or missing line, and no concept may wear two names.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing, and there is nothing under it
 * to mock. `lib/locales` is a message catalog and the pure functions that
 * read it — no fetch, no storage, no clock, no DOM. Give it a locale and a
 * number and it hands back a string. The seam a mock would go at IS the
 * subject, so replacing anything would leave nothing being tested.
 *
 * That absence is also why the expected strings below are written out in
 * full instead of computed. A case that compared against `t(locale, key)`
 * would pass on a catalog that had lost every line, because both sides would
 * be reading the same wrong row.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  DEFAULT_LOCALE,
  isSupportedLocale,
  messageCatalogs,
  normalizeSupportedLocale,
  supportedLocaleValues,
  t,
} from "../src/lib/locales";

describe("i18n catalog", () => {
  it("supports English and Korean, defaulting to English", () => {
    // REVERSED 2026-08-31: ko-KR returned as a first-class choice — the
    // person picks the language their memory is WRITTEN in. The chrome
    // catalog for ko-KR is an explicit alias of English until translated.
    expect(supportedLocaleValues).toEqual(["en-US", "ko-KR"]);
    expect(DEFAULT_LOCALE).toBe("en-US");
  });

  /**
   * ONE CONCEPT, ONE USER-FACING NAME — layer four, in both languages.
   *
   * Measured on `dev` at b9c4cd9: the sky's signpost said "philosophies &
   * values" (`worldPhilosophiesValues`) and its lead line said "Your
   * philosophies and values will form here", while the verbs INSIDE that same
   * sky said "this principle in your own words" and "a principle of your
   * own", and the profile, the aria labels, the schema, the routes and the
   * MCP door all said principles. One object, two names, two feet apart on
   * one screen. Korean carried the split intact: 철학과 가치 against 원칙.
   *
   * `principles` won because it is what everything that is not a label
   * already says — the canon, the API, the docs — and because it is one word
   * that translates to one word. "Philosophies & values" is a good subtitle
   * and a poor name, and a name is what a signpost is.
   *
   * The rule is deliberately narrow in two ways, both chosen rather than
   * overlooked.
   *
   * IT GOVERNS VALUES, NOT KEYS. `worldPhilosophiesValues` keeps its name and
   * now holds "principles", which reads oddly for about a second and buys
   * something worth more: not one call site moves, so this change is five
   * strings in two JSON files and can be reverted by reverting them. A key is
   * not a name a person meets.
   *
   * IT GOVERNS THE CATALOGS, NOT PROSE. Comments and docs may still say
   * philosophies — several quote founder rulings verbatim, and rewriting a
   * quotation to match a later decision is how a record stops being one.
   * Describing is not naming.
   */
  it("gives layer four one name, in both languages", () => {
    const BANNED = {
      "en-US": { word: /philosoph/i, say: "principles" },
      "ko-KR": { word: /철학/, say: "원칙" },
    } as const;
    const offenders: string[] = [];
    for (const locale of supportedLocaleValues) {
      const { word, say } = BANNED[locale];
      for (const [key, value] of Object.entries(messageCatalogs[locale])) {
        if (typeof value === "string" && word.test(value)) {
          offenders.push(`${locale} ${key}: "${value.slice(0, 60)}" — say ${say}`);
        }
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  /**
   * ONE WORD PER CONCEPT (language audit, 2026-11-08). The act is Save, the
   * list is Saved (founder, 2026-11-10: "save instead of keep", and the bar
   * says "Save an inspiration", so that word is no longer retired), one
   * thing is an inspiration (founder, 2026-11-10: "dont say note. always
   * say inspiration"), the sentence about you is "On your
   * mind", a repeated theme is a pattern. These are the words the catalogs
   * had drifted through for those concepts, retired so they do not drift
   * back one string at a time. Korean speaks 해요체, with no 당신.
   *
   * THE KOREAN VOICE AUDIT (founder, 2026-12-27: "남겼어요 도 좀 이상해 ...
   * audit the language and korean term used to make it feel natural for
   * 대학교 1학년 학생들"). The glossary is `docs/korean-voice.md`. Its words
   * are held here: the act is 저장 (남기다 needs an object, and its doer is
   * the writer, so WAKA saying 남겼어요 had the wrong subject); a piece in
   * progress is 쓰던 글 or 임시저장, never 초안; WAKA does not 드리다; what a
   * person wrote is 쓴 내용, never 작성한; a sentence 나온 from a save, it
   * has no 바탕이 된 one. 남겨 둘게요 (WAKA leaving a passkey in place) and
   * 남아 있어요 (something remains) are other verbs and stay legal.
   */
  it("speaks one vocabulary, in both languages", () => {
    const RETIRED = {
      "en-US": [/top.of.mind/i, /\bKept\b/, /(?<!\{)\bnotes?\b(?! ·)(?!\})/i, /\bKeep (?:a|as|from|in|this note)\b/, /\bsignals?\b/i, /\bclaims?\b/i, /\barchive\b/i, /\bCould not\b/, /\bFailed to\b/, /Please try again/],
      "ko-KR": [/탑 오브|톱 오브/, /영감/, /시그널|신호/, /보물상자/, /니다[.!?]?$/m, /당신/, /메모리/, /노트(?!북)/, /간직/, /리뷰/, /남기기|남겼어요|남기지|남길|남긴/, /초안/, /드릴게요|드려요|드리고|드릴 /, /작성한/, /바탕이 된/],
    } as const;
    /* THE FOUNDER'S EXCEPTION (2026-12-28: "그냥 영감 저장 이렇게만 해"): the
       hint in an empty save field, those words exactly. And, the same day, of
       "내가 저장한 것": "그냥 내 영감 이렇게 하는 게 나을 것 같아": the name of all
       of them together, wherever it stands as a name. The program toggle
       names that same destination to distinguish it from the shared original. */
    const FOUNDER_SAID: Record<string, string> = {
      ...Object.fromEntries(["worldKeepPlaceholderMine", "worldKeepPlaceholderTouch", "worldComposeBodyPlaceholder", "worldBarThoughtPrompt", "worldBarKeepThought",
        /* and on an empty page, which begins one by the same press (2026-12-30) */
        "worldBubbleActAdd", "worldCaptureInspiration", "worldDockSaves"].map((key) => [key, "영감 저장"])),
      ...Object.fromEntries(["worldMenuField", "worldBarSaves"].map((key) => [key, "내 영감"])),
      /* "Maybe it's like something that can better indicate like from these inspirations" (founder, 2026-12-30) */
      lineCameFrom: "이런 영감에서 나왔어요",
      // The direct saved-reading control names related inspirations as such.
      worldNoteRelated: "관련 영감",
      /* Jan 3: a shared program card must be removable from 내 영감; the
         original remains visible. The name refers to the personal shelf. */
      programLineRemove: "내 영감에서 빼기",
      programLineRemoved: "내 영감에서 뺐어요",
      programLineRemoveEdited: "수정한 내 영감은 휴지통으로 이동해요. 공유된 원본은 그대로예요.",
      programLineRemoveError: "내 영감을 빼지 못했어요. 다시 시도해 주세요.",
      /* Founder, 2027-01-03: explicitly distinguish externally sourced and previously saved inspirations. */
      worldNewInspiration: "새로운 영감",
      worldPastInspirationAsk: "지난 영감 · 지금도 와닿나요?",
      worldPastReadingAsk: "지난 영감에서 · 지금도 와닿나요?",
    };
    const offenders: string[] = [];
    for (const locale of supportedLocaleValues) {
      for (const [key, value] of Object.entries(messageCatalogs[locale])) {
        if (locale === "ko-KR" && FOUNDER_SAID[key] === value) continue;
        /* And the label over the first bubble, in his words (2026-12-28):
           "first speech bubble should be labeled in smaller text as Top of Mind". */
        if (locale === "en-US" && key === "worldTopOfMind" && value === "Top of Mind") continue;
        /* Another app's own name is not a word of ours. */
        const said = typeof value === "string" ? value.replace("Apple Notes", "") : value;
        for (const word of RETIRED[locale]) {
          if (typeof said === "string" && word.test(said)) offenders.push(`${locale} ${key}: "${value.slice(0, 60)}" (${word})`);
        }
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  /* A second line under a key that stands replaces the first with no word from
     anybody: a photo's "Download original" became "Download" that way (2026-12-29). */
  it("says each key once", () => {
    for (const locale of supportedLocaleValues) {
      const keys = [...readFileSync(new URL(`../src/lib/i18n/messages/${locale}.json`, import.meta.url), "utf8").matchAll(/^\s*"([^"]+)":/gm)].map((one) => one[1]!);
      expect(keys.length).toBeGreaterThan(100);
      expect(keys.filter((key, at) => keys.indexOf(key) !== at), locale).toEqual([]);
    }
  });

  it("does not ship undefined or blank catalog values", () => {
    for (const locale of supportedLocaleValues) {
      for (const [key, value] of Object.entries(messageCatalogs[locale])) {
        expect(value, `${locale}.${key}`).toEqual(expect.any(String));
        expect(value.trim(), `${locale}.${key}`).not.toBe("");
      }
    }
  });

  it("normalizes null, undefined, and unsupported locales to the default — and honors ko-KR", () => {
    // ko-KR rows that waited out the English-only year come back to life:
    // the stored value reads as itself again, never coerced to the default.
    expect(isSupportedLocale("ko-KR")).toBe(true);
    expect(isSupportedLocale("fr-FR")).toBe(false);
    expect(normalizeSupportedLocale("ko-KR")).toBe("ko-KR");
    expect(normalizeSupportedLocale(null)).toBe(DEFAULT_LOCALE);
    expect(normalizeSupportedLocale(undefined)).toBe(DEFAULT_LOCALE);
    expect(normalizeSupportedLocale("fr-FR")).toBe(DEFAULT_LOCALE);
    expect(t(null, "signOut")).toBe(t(DEFAULT_LOCALE, "signOut"));
    // and the ko-KR chrome genuinely speaks Korean now
    expect(t("ko-KR", "signOut")).not.toBe(t(DEFAULT_LOCALE, "signOut"));
    expect(/[가-힣]/.test(t("ko-KR", "signOut"))).toBe(true);
  });
});
