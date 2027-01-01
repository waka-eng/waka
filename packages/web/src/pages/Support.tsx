import { Fragment, useEffect } from "react";
import { LegalLinks } from "../components/LegalLinks";
import { readStoredLocale } from "../lib/locales";
import { renderBlock } from "./LegalDocument";
import en from "./support/support.md?raw";
import ko from "./support/support.ko.md?raw";

/**
 * HOW TO REACH US, AND HOW TO LEAVE, FOR ANYBODY AND SIGNED OUT. Both stores ask for this
 * address: Apple for a page that leads to a person, Google for one that says how an
 * account is deleted without the app, what goes and what stays. It says no more than the
 * privacy policy does. Whoever checks the app for a store may read neither language of the
 * browser it opens in, so the other one is one press away (`?text=en`, `?text=ko`).
 */
export default function Support() {
  const asked = new URLSearchParams(window.location.search).get("text");
  const korean = asked === "ko" || (asked !== "en" && readStoredLocale() === "ko-KR");
  const [title, ...blocks] = (korean ? ko : en).trim().replace(/\r\n/g, "\n").split(/\n[ \t]*\n/);
  const name = title.replace(/^# /, "");
  useEffect(() => { const before = document.title; document.title = `${name} · WAKA`; return () => { document.title = before; }; }, [name]);
  return (
    <main className="waka-legal-page">
      <div className="waka-legal-column">
        <a href="/" className="waka-legal-home">WAKA</a>
        <article lang={korean ? "ko" : "en"} aria-labelledby="support-title">
          <p className="waka-legal-status"><a href={korean ? "?text=en" : "?text=ko"} lang={korean ? "en" : "ko"}>{korean ? "English" : "한국어"}</a></p>
          <h1 id="support-title">{name}</h1>
          {blocks.map((block, index) => <Fragment key={index}>{renderBlock(block)}</Fragment>)}
        </article>
        <LegalLinks locale={korean ? "ko-KR" : "en-US"} />
      </div>
    </main>
  );
}
