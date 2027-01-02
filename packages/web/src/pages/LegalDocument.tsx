import { Fragment, useEffect, type MouseEvent, type ReactNode } from "react";
import { LegalLinks, legalPaths } from "../components/LegalLinks";
import { readStoredLocale } from "../lib/locales";
import { t } from "../lib/i18n";
import terms from "./legal/terms-of-service.md?raw";
import privacy from "./legal/privacy-policy.md?raw";
import termsKo from "./legal/terms-of-service.ko.md?raw";
import privacyKo from "./legal/privacy-policy.ko.md?raw";

/**
 * A KOREAN READER READS KOREAN, MARKED AS A TRANSLATION (decision 8, made on
 * the founder's behalf, 2026-12-27). `*.ko.md` translate the English
 * documents sentence for sentence: no new promise, nothing removed. They
 * were bundled and shown to nobody until a review ("THE KOREAN TEXT IS A
 * DRAFT, NOT REVIEWED", goal `the-week-comes-home`, task C), so a Korean
 * student was linked to "이용약관(영문)" and could not read what they agreed
 * to. They are shown now, under one line that says what they are: a
 * translation, and the English text governs. That line links to the
 * English (`?text=en`), which stays the text in force.
 *
 * STILL PENDING: a lawyer's review of the Korean, and the university's word
 * on whether it must approve it. When that lands, date it here. The cohort
 * notice and its consent wording are a different text and are not touched.
 */
export const KOREAN_LEGAL_SHOWN = true;

const drafts = { "en-US": { terms, privacy }, "ko-KR": { terms: termsKo, privacy: privacyKo } };
type LegalLanguage = keyof typeof drafts;
/** `?text=en` on the page's address asks for the governing English. */
const ORIGINAL = "text=en";
function legalLanguage(korean: boolean): LegalLanguage {
  const original = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("text") === "en";
  return korean && !original && readStoredLocale() === "ko-KR" ? "ko-KR" : "en-US";
}
/** The one line over a translation: what it is, which text governs, and the way to that text. */
function TranslationNote({ kind, language }: { kind: keyof typeof legalPaths; language: LegalLanguage }) {
  if (language !== "ko-KR") return null;
  return (
    <p className="waka-legal-status waka-legal-translation" data-translation-note>
      {t("ko-KR", "legalTranslationNote")} <a href={`${legalPaths[kind]}?${ORIGINAL}`} lang="ko">{t("ko-KR", "legalTranslationOriginal")}</a>
    </p>
  );
}
/* The documents' own date, written out as each document writes it. Not in the
   message catalog (a catalog line holding "18일" reads to the interval gate as
   a promise of eighteen days) and not formatted here (`lib/words.ts` is the
   one place the product formats a date). */
const UPDATED = { iso: "2026-11-18", "en-US": "November 18, 2026", "ko-KR": "2026년 11월 18일" } as const;
const langAttr = (language: LegalLanguage) => (language === "ko-KR" ? "ko" : "en");

function renderText(text: string): ReactNode {
  const pieces: ReactNode[] = [];
  let start = 0;
  for (const link of text.matchAll(/\[([^\]\n]+)\]\(([^\s()]+)\)/g)) {
    const [literal, label, href] = link;
    const safe = href === legalPaths.terms || href === legalPaths.privacy || /^(https:\/\/|mailto:)/.test(href);
    pieces.push(text.slice(start, link.index), safe ? <a key={link.index} href={href}>{label}</a> : literal);
    start = link.index + literal.length;
  }
  return <>{pieces}{text.slice(start)}</>;
}

// These bundled drafts use headings, paragraphs and flat lists. All document
// text stays in React text nodes instead of being interpreted as HTML.
function renderBlock(block: string) {
  if (block.startsWith("## ")) return <h2>{renderText(block.slice(3))}</h2>;
  if (block.startsWith("### ")) return <h3>{renderText(block.slice(4))}</h3>;
  const lines = block.split("\n");
  if (lines.every(line => line.startsWith("- "))) {
    return <ul>{lines.map((line, index) => <li key={index}>{renderText(line.slice(2))}</li>)}</ul>;
  }
  return <p>{renderText(lines.join(" "))}</p>;
}

/** The document's words alone, for Settings to show as its own page with
    "<" back to Settings (founder, 2026-11-27: "from the Terms of Service,
    there's no way to close it again"). */
/* AND ITS OWN LINKS OPEN IN PLACE (founder, 2026-12-28: "Some of these are
   dead ends"): the governing English and the other document were links to the
   full page, which has no way back to Settings. The addresses are still
   links, so a new tab opens them as before; a plain press asks `onOpen`. */
export function LegalArticle({ kind, korean = KOREAN_LEGAL_SHOWN, original = false, onOpen }: {
  kind: keyof typeof legalPaths; korean?: boolean;
  /** The governing English, asked for from the translation. */
  original?: boolean;
  onOpen?: (kind: keyof typeof legalPaths, original: boolean, link: number) => void;
}) {
  const language = legalLanguage(korean && !original);
  const follow = (event: MouseEvent<HTMLElement>) => {
    if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const anchor = (event.target as Element).closest?.("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    const [path, query] = href.split("?");
    const next = path === legalPaths.terms ? "terms" as const : path === legalPaths.privacy ? "privacy" as const : null;
    if (!next) return;
    event.preventDefault();
    onOpen(next, original || query === ORIGINAL, [...event.currentTarget.querySelectorAll("a")].indexOf(anchor));
  };
  const [titleLine, ...blocks] = drafts[language][kind].trim().replace(/\r\n/g, "\n").split(/\n[ \t]*\n/);
  return (
    <article className="waka-legal-inline" onClick={follow} lang={langAttr(language)} aria-label={titleLine.replace(/^# /, "")}>
      <TranslationNote kind={kind} language={language} />
      <p className="waka-legal-status">{t(language, "legalLastUpdated")} <time dateTime={UPDATED.iso}>{UPDATED[language]}</time></p>
      {blocks.map((block, index) => <Fragment key={index}>{renderBlock(block)}</Fragment>)}
    </article>
  );
}

export default function LegalDocument({ document: kind, korean = KOREAN_LEGAL_SHOWN }: { document: keyof typeof legalPaths; korean?: boolean }) {
  const language = legalLanguage(korean);
  const [titleLine, ...blocks] = drafts[language][kind].trim().replace(/\r\n/g, "\n").split(/\n[ \t]*\n/);
  const title = titleLine.replace(/^# /, "");
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · WAKA`;
    return () => { document.title = previous; };
  }, [title]);

  return (
    <main className="waka-legal-page">
      <div className="waka-legal-column">
        <a href="/" className="waka-legal-home">WAKA</a>
        <article lang={langAttr(language)} aria-labelledby="legal-title">
          <TranslationNote kind={kind} language={language} />
          <p className="waka-legal-status">{t(language, "legalLastUpdated")} <time dateTime={UPDATED.iso}>{UPDATED[language]}</time></p>
          <h1 id="legal-title">{title}</h1>
          {blocks.map((block, index) => <Fragment key={index}>{renderBlock(block)}</Fragment>)}
        </article>
        <LegalLinks current={kind} locale={readStoredLocale()} />
      </div>
    </main>
  );
}
