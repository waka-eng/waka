/**
 * Shared join-link card for both `/admin/c/:groupId` and `/cohort-console/c/:groupId`.
 *
 * Shows the link as selectable text (`user-select: all`) beside a one-tap Copy
 * button, with one plain line explaining what the link does. The link can be
 * closed when everybody is in, and the same one opened again: one press each
 * way, since neither takes anything from anybody. Where the server would refuse
 * that press (`closes`), there is no such button.
 */
import { useEffect, useRef, useState } from "react";

import { setAdminJoinLink } from "../../lib/api/lists";
import { t, type SupportedLocale } from "../../lib/i18n";
import { publicWebOrigin } from "../../lib/public-origins";

export function JoinLink({
  cohortId,
  joinCode,
  joinOpen = true,
  closes = true,
  locale,
  onChanged,
}: {
  cohortId: string;
  joinCode: string | null | undefined;
  joinOpen?: boolean;
  closes?: boolean;
  locale: SupportedLocale;
  onChanged?: (open: boolean) => void;
}): JSX.Element | null {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const [open, setOpen] = useState(joinOpen);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setOpen(joinOpen), [joinOpen, cohortId]);

  if (!joinCode) return null;
  const link = `${publicWebOrigin()}/join/${joinCode}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
  };

  const change = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    setCopied("");
    try {
      const now = await setAdminJoinLink(cohortId, !open);
      setOpen(now);
      onChanged?.(now);
    } catch {
      setFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <section className="waka-console-part" data-link={open ? "open" : "closed"}>
      <div className="waka-console-link">
        <div className="waka-console-link-head">
          <span className="waka-became-what">{say("consoleLink")}</span>
          <div className="waka-bc-acts">
            {open ? (
              <button
                type="button"
                className="waka-console-button"
                data-act="copy-link"
                onClick={() => void copy()}
              >
                {say("consoleLinkCopy")}
              </button>
            ) : null}
            {closes ? (
              <button type="button" className="waka-console-button" data-act={open ? "close-link" : "open-link"} aria-busy={busy || undefined} disabled={busy} onClick={() => void change()}>
                {say(open ? "consoleLinkClose" : "consoleLinkOpen")}
              </button>
            ) : null}
          </div>
        </div>
        {open ? (
          <span className="waka-console-link-url" data-link-url>
            {link}
          </span>
        ) : null}
        {copied ? (
          <p className="waka-cohort-saver" role="status" data-copied>
            {say(copied === "yes" ? "consoleLinkCopied" : "consoleLinkCopyFailed")}
          </p>
        ) : null}
      </div>
      <p className="waka-cohort-saver" role="status">{say(open ? "consoleLinkHint" : "consoleLinkClosedHint")}</p>
      {failed ? <p className="waka-bc-error" role="alert">{say("worldPressAgain")}</p> : null}
    </section>
  );
}
