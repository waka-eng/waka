import { Fragment, useEffect, type ReactNode } from "react";
import { LegalLinks, legalPaths } from "../components/LegalLinks";
import { readStoredLocale } from "../lib/locales";
import { t } from "../lib/i18n";
import terms from "./legal/terms-of-service.md?raw";
import privacy from "./legal/privacy-policy.md?raw";
import termsKo from "./legal/terms-of-service.ko.md?raw";
import privacyKo from "./legal/privacy-policy.ko.md?raw";

/**
 * THE KOREAN TEXT IS A DRAFT, NOT REVIEWED (goal `the-week-comes-home`, task
 * C). `*.ko.md` translate the English documents. Until the founder has read
 * them and the university has said whether it must approve them, nobody is
 * shown them: a Korean reader keeps reading the English, which is the text
 * that is in force. Flip this after the review, in the same diff that dates it.
 */
export const KOREAN_LEGAL_REVIEWED = false;

const drafts = { "en-US": { terms, privacy }, "ko-KR": { terms: termsKo, privacy: privacyKo } };
type LegalLanguage = keyof typeof drafts;
function legalLanguage(reviewed: boolean): LegalLanguage {
  return reviewed && readStoredLocale() === "ko-KR" ? "ko-KR" : "en-US";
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
export function LegalArticle({ kind, koreanReviewed = KOREAN_LEGAL_REVIEWED }: { kind: keyof typeof legalPaths; koreanReviewed?: boolean }) {
  const language = legalLanguage(koreanReviewed);
  const [titleLine, ...blocks] = drafts[language][kind].trim().replace(/\r\n/g, "\n").split(/\n[ \t]*\n/);
  return (
    <article className="waka-legal-inline" lang={langAttr(language)} aria-label={titleLine.replace(/^# /, "")}>
      <p className="waka-legal-status">{t(language, "legalLastUpdated")} <time dateTime={UPDATED.iso}>{UPDATED[language]}</time></p>
      {blocks.map((block, index) => <Fragment key={index}>{renderBlock(block)}</Fragment>)}
    </article>
  );
}

export default function LegalDocument({ document: kind, koreanReviewed = KOREAN_LEGAL_REVIEWED }: { document: keyof typeof legalPaths; koreanReviewed?: boolean }) {
  const language = legalLanguage(koreanReviewed);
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
          <p className="waka-legal-status">{t(language, "legalLastUpdated")} <time dateTime={UPDATED.iso}>{UPDATED[language]}</time></p>
          <h1 id="legal-title">{title}</h1>
          {blocks.map((block, index) => <Fragment key={index}>{renderBlock(block)}</Fragment>)}
        </article>
        <LegalLinks current={kind} locale={readStoredLocale()} />
      </div>
    </main>
  );
}
