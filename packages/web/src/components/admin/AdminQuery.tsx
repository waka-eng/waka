/**
 * HOW A NUMBER IS COUNTED (goal `admin-console`): a small button on each card
 * of the dashboard. It opens what the number means in plain words, then the
 * SQL that read it, as the server ran it (`lib/analytics-queries.ts`).
 */
import { useState } from "react";
import { createPortal } from "react-dom";

import type { ApiAnalyticsAsked } from "../../lib/api/admin-analytics";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { dateStamp, timeOf } from "../../lib/words";
import { DialogSurface } from "../DialogSurface";
import { McpCopyBlock } from "../McpCopyBlock";
import { SurfaceHeader } from "../SurfaceHeader";

type Words = Parameters<typeof t>[1];

export interface CardQueries {
  title: Words;
  how: Words;
  /** Each query behind the card, with the words for what it reads. */
  asks: ReadonlyArray<readonly [id: string, reads: Words]>;
  /** The section the numbers came with: one card can need two. */
  from: ReadonlyArray<ApiAnalyticsAsked | null>;
  /** False where the card does not count people with an account. */
  people?: boolean;
  /** Read now, not kept for a finished day. */
  live?: boolean;
  ran?: Words;
}

export function CardQuery({ locale, title, how, asks, from, people = true, live = false, ran = "adminQueryRan" }: CardQueries & {
  locale: SupportedLocale;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const say = (key: Words) => t(locale, key);
  const name = formatMessage(locale, "adminQueryTitle", { title: say(title) });
  const countedAt = from.find((section) => section?.countedAt)?.countedAt;
  const all = from.flatMap((section) => section?.queries ?? []);
  const shown = asks.flatMap(([id, reads]) => {
    const found = all.find((query) => query.id === id);
    return found ? [{ ...found, reads: say(reads) }] : [];
  });

  return (
    <>
      <button
        type="button"
        className="waka-adm-btn waka-adm-btn--ghost waka-adm-btn--sm waka-adm-query-open"
        aria-label={name}
        aria-haspopup="dialog"
        data-card-query={how}
        onClick={() => setOpen(true)}
      >
        {say("adminQueryButton")}
      </button>
      {open
        ? createPortal(
            <div className="waka-adm-query-veil" onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
              <DialogSurface className="waka-adm-query" aria-label={name} focusFirst={false} onClose={() => setOpen(false)}>
                <SurfaceHeader locale={locale} back={{ kind: "close", onBack: () => setOpen(false) }} title={name} className="waka-adm-query-head" />
                <div className="waka-adm-query-body">
                  <p>{say(how)}</p>
                  {people ? <p>{say("adminQueryWho")}</p> : null}
                  {countedAt ? (
                    <p className="waka-adm-card-meta">
                      {formatMessage(locale, live ? "adminQueryLive" : "adminQueryKept", {
                        time: `${dateStamp(Date.parse(countedAt), locale)} ${timeOf(Date.parse(countedAt), locale)}`,
                      })}
                    </p>
                  ) : null}
                  {shown.length > 0 ? <p className="waka-adm-card-meta">{say(ran)}</p> : null}
                  {shown.map((query) => (
                    <section key={query.id} className="waka-adm-query-sql" data-query={query.id}>
                      <h3 className="waka-adm-card-title">{query.reads}</h3>
                      <McpCopyBlock locale={locale} text={query.sql} copyLabel={say("adminQueryCopy")} />
                    </section>
                  ))}
                </div>
              </DialogSurface>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
