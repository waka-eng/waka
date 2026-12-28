/**
 * ═══ ONE FRAME FOR EVERY PAGE IN SETTINGS (founder, 2026-12-28) ═══════════
 *
 * "like after I click on the first section, like my name and email, the next
 * page, it's not consistent. Like this one changes size, so it feels weird."
 *
 * MEASURED at 390 before: the list's rows were 44 and 45px and its first 55,
 * Account's were 65 and 66, and Account's group grew from 329 to 374px under
 * the thumb about 60ms after it had been drawn, when the passkeys arrived.
 *
 * So a page in Settings is this and cannot be anything else:
 *
 *   the title      the page's first line, at the column's left edge
 *   the line       one quiet line under it, whose room is kept whether or
 *                  not there is something to say, so the first group begins
 *                  at the same height on every page
 *   the groups     `SettingsGroup`: the one card, its rows one height
 *   the way out    the one "<" (`SurfaceHeader`), on the bar's line
 *
 * Moving between pages is no motion at all: the frame stands and what is in
 * it changes. `test/settings-one-frame.test.tsx` opens every page and holds
 * it to this.
 */
import type { ReactNode, Ref } from "react";

import { type SupportedLocale } from "../lib/locales";
import { SurfaceHeader, type BackKind } from "./SurfaceHeader";

export function SettingsFrame({ locale, title, titleRef, line, right, back, children }: {
  locale: SupportedLocale;
  title: ReactNode;
  titleRef?: Ref<HTMLHeadingElement>;
  /** The one quiet line under the title: whose this is, or what is happening. */
  line?: ReactNode;
  /** At most one plain word, on the title's line. */
  right?: ReactNode;
  back: { kind: BackKind; onBack: () => void };
  children: ReactNode;
}): JSX.Element {
  return (
    <div className="waka-settings-frame" data-settings-frame="">
      <SurfaceHeader locale={locale} back={back} titleRef={titleRef} title={title} right={right} />
      <div className="waka-settings-line">{line}</div>
      <div className="waka-settings-content">{children}</div>
    </div>
  );
}

/** One card of rows. `after` stands under it on the rows' inset: a trouble, or what an act does elsewhere. */
export function SettingsGroup({ label, after, busy, children }: { label?: string; after?: ReactNode; busy?: boolean; children: ReactNode }): JSX.Element {
  return (
    <section className="waka-settings-section waka-settings-block" aria-label={label}>
      <div className="waka-settings-list" aria-busy={busy}>{children}</div>
      {after}
    </section>
  );
}

/** What a row says at its end: the state of the thing it opens, in words, never a count. */
export function RowState({ children, live }: { children: ReactNode; live?: boolean }): JSX.Element {
  return <span className="waka-settings-state" role={live ? "status" : undefined}>{children}</span>;
}

/** A question asked in the place of the row it is about: the sentence, then the quiet word beside the act. */
export function SettingsAsk({ question, quiet, onQuiet, act, actLabel, onAct, busy, refQuestion }: {
  question: ReactNode; quiet: string; onQuiet: () => void; act: string; actLabel?: string; onAct: () => void; busy?: boolean;
  refQuestion?: Ref<HTMLParagraphElement>;
}): JSX.Element {
  return (
    <div className="waka-settings-confirm">
      <p ref={refQuestion} tabIndex={-1} className="waka-settings-note">{question}</p>
      <div className="waka-settings-row waka-settings-pair">
        <button type="button" className="waka-over-clear waka-settings-cancel" disabled={busy} onClick={onQuiet}>{quiet}</button>
        <button type="button" className="waka-over-clear" disabled={busy} aria-label={actLabel} onClick={onAct}>{act}</button>
      </div>
    </div>
  );
}

/** Waiting is the app's three lights, with its words kept for a screen reader. */
export function SettingsWait({ words }: { words: string }): JSX.Element {
  return (
    <p className="waka-over-status waka-over-wait" role="status">
      <span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span>
      <span className="sr-only">{words}</span>
    </p>
  );
}
