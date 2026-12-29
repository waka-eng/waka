/**
 * Calm grouped key/value list shared by `/cohort-console/c/:id/numbers`
 * and `/admin/analytics` (goal `admin-console`).
 */
import type { ReactNode } from "react";

import { t, type SupportedLocale } from "../lib/i18n";

export interface NumberGroupRow {
  key?: string;
  label: string;
  value: ReactNode;
  bar?: string;
}

export function NumberGroup({
  title,
  mark,
  rows,
  caption,
  failed,
  locale,
  children,
}: {
  title: string;
  mark: string;
  rows: NumberGroupRow[];
  caption?: string;
  failed?: boolean;
  locale: SupportedLocale;
  children?: ReactNode;
}): JSX.Element {
  return (
    <section className="waka-console-part" data-number-group={mark}>
      <h2 className="waka-became-what">{title}</h2>
      {failed ? (
        <p className="waka-cohort-saver" role="status" data-group-failed={mark}>
          {t(locale, "consoleNumbersFailed")}
        </p>
      ) : (
        <>
          {rows.length > 0 ? (
            <dl className="waka-console-counts">
              {rows.map((row) => (
                <div key={row.key ?? row.label}>
                  <dt>
                    {row.label}
                    {row.bar ? <span className="waka-analytics-bar"> · {row.bar}</span> : null}
                  </dt>
                  <dd>{row.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {children}
        </>
      )}
      {caption && !failed ? (
        <p className="waka-cohort-saver" data-group-caption={mark}>
          {caption}
        </p>
      ) : null}
    </section>
  );
}
