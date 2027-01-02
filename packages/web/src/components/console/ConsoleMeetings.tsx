/**
 * `/cohort-console/c/:groupId/meetings` — Evening round of 1:1 suggestions.
 *
 * Explains what pressing does (immediate, no undo, no notification), asks for
 * confirmation before suggesting, and shows only the four aggregate totals.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { useAgainByItself } from "../../lib/again-by-itself";
import { readMeetingTotals, suggestMeetings, type ApiMeetingTotals } from "../../lib/api/cohorts";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { useConsoleBase } from "./console-base";
import { ConsoleFrame } from "./ConsoleFrame";

const MEETING_ROWS: Array<{ key: keyof ApiMeetingTotals; label: Parameters<typeof t>[1] }> = [
  { key: "suggested", label: "consoleCountSuggested" },
  { key: "answered", label: "consoleCountMeetingAnswered" },
  { key: "mutual", label: "consoleCountMutual" },
  { key: "people", label: "consoleCountPeople" },
];

export function ConsoleMeetings({
  cohortId,
  programName,
  locale,
  onBack,
}: {
  cohortId: string;
  programName: string;
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { base } = useConsoleBase(cohortId);
  const [totals, setTotals] = useState<ApiMeetingTotals | null>(null);
  const [unread, setUnread] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [said, setSaid] = useState<{ kind: "none" | "failed" | "done" | "done-few"; count?: number } | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const read = await readMeetingTotals(cohortId, signal);
        if (signal?.aborted) return;
        setTotals(read);
        setUnread(false);
      } catch {
        if (!signal?.aborted) setUnread(true);
      }
    },
    [cohortId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setTotals(null);
    setUnread(false);
    setConfirming(false);
    setSaid(null);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useAgainByItself(unread, () => load());

  const suggest = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setSaid(null);
    try {
      const round = await suggestMeetings(cohortId);
      setTotals(round.totals);
      setConfirming(false);
      if (round.suggested === 0) setSaid({ kind: "none" });
      else if (round.suggested === null) setSaid({ kind: "done-few" });
      else setSaid({ kind: "done", count: round.suggested });
    } catch {
      setConfirming(false);
      setSaid({ kind: "failed" });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ConsoleFrame
      locale={locale}
      programName={programName}
      back={{ kind: "back", onBack }}
      gesture={`${base}/meetings`}
    >
      <h1 className="waka-console-title">{say("consoleMeetings")}</h1>

      <section className="waka-console-part" data-meetings>
        <p className="waka-cohort-saver">{say("consoleMeetExplain")}</p>
        <p className="waka-cohort-saver">{say("consoleMeetCadence")}</p>

        {confirming ? (
          <div className="waka-bc-confirm" role="status" data-meet-confirm>
            <p className="waka-bc-error">{say("consoleMeetConfirm")}</p>
            <div className="waka-console-row">
              <button
                type="button"
                className="waka-console-button"
                data-act="confirm-suggest-meetings"
                aria-busy={busy || undefined}
                disabled={busy}
                onClick={() => void suggest()}
              >
                {say("consoleMeetConfirmYes")}
              </button>
              <button
                type="button"
                className="waka-console-button"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
                {say("broadcastCancelEdit")}
              </button>
            </div>
          </div>
        ) : (
          <div className="waka-console-row">
            <button
              type="button"
              className="waka-console-button"
              data-act="suggest-meetings"
              disabled={busy}
              onClick={() => {
                setSaid(null);
                setConfirming(true);
              }}
            >
              {say("consoleMeetSuggest")}
            </button>
          </div>
        )}

        {said ? (
          <p className="waka-cohort-saver" role="status" data-meet-said>
            {said.kind === "none"
              ? say("consoleMeetNone")
              : said.kind === "failed"
                ? say("consoleMeetNotChanged")
                : said.kind === "done-few"
                  ? say("consoleMeetDoneFew")
                  : formatMessage(locale, "consoleMeetDone", { count: said.count ?? 0 })}
          </p>
        ) : null}
      </section>

      <section className="waka-console-part">
        <h2 className="waka-became-what">{say("consoleMeetSoFar")}</h2>
        {unread ? (
          <p className="waka-cohort-saver" role="status" data-meeting-totals-failed>
            {say("worldReadsItself")}
          </p>
        ) : totals ? (
          MEETING_ROWS.some(({ key }) => key in totals) ? (
            <dl className="waka-console-counts" data-meeting-totals>
              {MEETING_ROWS.flatMap(({ key, label }) =>
                key in totals ? (
                  <div key={key}>
                    <dt>{say(label)}</dt>
                    <dd>{totals[key]}</dd>
                  </div>
                ) : [],
              )}
            </dl>
          ) : (
            <p className="waka-cohort-saver">{say("consoleHubMeetingsNone")}</p>
          )
        ) : null}
        <p className="waka-cohort-saver">{say("consoleMeetPrivacy")}</p>
      </section>
    </ConsoleFrame>
  );
}
