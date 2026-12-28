import { useEffect, useRef, useState } from "react";
import { fetchPrincipleRead, requestPrincipleRead, type ApiPrinciple, type ApiPrincipleStatus } from "../lib/api/principles";
import { formatMessage, t, type SupportedLocale } from "../lib/i18n";
import { principleReviewMessage } from "../lib/principle-review-message";

/**
 * The selected profile's principles: a lead line and status. Only the
 * active view reads on entry and briefly checks ongoing work.
 */
export function PrincipleRead({ active, locale, onRead, profileId, name, justAsked }: {
  active: boolean; locale: SupportedLocale; profileId?: string; name?: string;
  onRead?: (rows: ApiPrinciple[]) => void;
  /** The page's own read of the same rows, when it is moments old: opening home asked twice (2026-12-28). */
  justAsked?: () => Promise<ApiPrinciple[]> | null;
}) {
  const [rows, setRows] = useState<ApiPrinciple[]>([]);
  const [status, setStatus] = useState<ApiPrincipleStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const onReadRef = useRef(onRead);
  const retriedAttempt = useRef(0);
  onReadRef.current = onRead;
  const justAskedRef = useRef(justAsked);
  justAskedRef.current = justAsked;
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let running = false;
    let ensured = false;
    let consecutiveFailures = 0;
    let timer: number | undefined;
    let delay: number | undefined;
    let pendingChecks = 0;
    const read = async () => {
      if (running || document.hidden) return;
      window.clearTimeout(timer);
      running = true;
      delay = undefined;
      try {
        const known = justAskedRef.current?.() ?? null;
        const result = await (known ? fetchPrincipleRead(profileId, known) : profileId ? fetchPrincipleRead(profileId) : fetchPrincipleRead());
        if (disposed) return;
        setRows(result.principles);
        onReadRef.current?.(result.principles);
        setStatus(result.status);
        setFailed(false);
        consecutiveFailures = 0;
        if ((result.status.phase === "processing" || result.status.phase === "pending") && pendingChecks++ < 12) delay = 10_000;
        // Refresh requests act as the session's profile. An agent shown by
        // its human owner waits for its own worker rather than refreshing the human.
        if (!profileId && !ensured && (result.status.eligible || result.status.supportPending) && result.status.phase === 'failed' && attempt > retriedAttempt.current) {
          const retry = attempt > retriedAttempt.current;
          retriedAttempt.current = attempt;
          const refreshed = await requestPrincipleRead(retry);
          ensured = true;
          delay = 10_000;
          if (!disposed) setStatus(refreshed);
        }
      } catch {
        consecutiveFailures += 1;
        delay = consecutiveFailures < 3 ? consecutiveFailures * 1_000 : undefined;
        if (!disposed && consecutiveFailures >= 3) setFailed(true);
      } finally {
        running = false;
        if (!disposed && delay !== undefined) timer = window.setTimeout(() => void read(), delay);
      }
    };
    void read();
    const onFocus = () => void read();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [active, locale, attempt, profileId]);
  const error = failed || status?.phase === "failed";
  const visibleRows = rows;
  const reviewMessage = principleReviewMessage(status);
  const message = error ? status?.supportPending ? 'worldSupportCheckFailed' : "worldPrinciplesError"
    : !status ? "worldPrinciplesLoading"
    : reviewMessage ?? (status.supportPending ? 'worldSupportNeedsContext'
    /* STRIPPED: "Principles come from patterns in what you save." for too
       few signals; with nothing to report the line is simply absent.
       Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */
    : status.eligible ? "worldPrinciplesNoCandidate"
    : status.signalCount < 3 ? null
    : status.topOfMindCount < 1 ? "worldPrinciplesNeedRead"
    : "worldPrinciplesNoCandidate");
  return <>
    {/* STRIPPED: "Your principles will form here." on your own wall; another
        profile's wall still names whose. Founder, 2026-11-12: "strip all unnecessary descriptive text across the experience". */}
    {visibleRows.length === 0 && profileId && name ? <p className="jar-values-lead">{formatMessage(locale, "worldValuesLeadOther", { name })}</p> : null}
    {message && (visibleRows.length === 0 || error || reviewMessage) ?
      <p className="jar-values-sub" role={error ? "alert" : reviewMessage ? "status" : undefined}>
        {t(locale, message)}
        {error ? <> <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          {t(locale, "worldPrinciplesRetry")}
        </button></> : null}
      </p> : null}
  </>;
}
