/**
 * Shared join-link card for both `/admin/c/:groupId` and `/cohort-console/c/:groupId`.
 *
 * Shows the link as selectable text (`user-select: all`) beside a one-tap Copy
 * button, with one plain line explaining what the link does.
 */
import { useState } from "react";

import { t, type SupportedLocale } from "../../lib/i18n";
import { publicWebOrigin } from "../../lib/public-origins";

export function JoinLink({
  joinCode,
  locale,
}: {
  joinCode: string | null | undefined;
  locale: SupportedLocale;
}): JSX.Element | null {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [copied, setCopied] = useState<"" | "yes" | "no">("");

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

  return (
    <section className="waka-console-part" data-link>
      <div className="waka-console-link">
        <div className="waka-console-link-head">
          <span className="waka-became-what">{say("consoleLink")}</span>
          <button
            type="button"
            className="waka-console-button"
            data-act="copy-link"
            onClick={() => void copy()}
          >
            {say("consoleLinkCopy")}
          </button>
        </div>
        <span className="waka-console-link-url" data-link-url>
          {link}
        </span>
        {copied ? (
          <p className="waka-cohort-saver" role="status" data-copied>
            {say(copied === "yes" ? "consoleLinkCopied" : "consoleLinkCopyFailed")}
          </p>
        ) : null}
      </div>
      <p className="waka-cohort-saver">{say("consoleLinkHint")}</p>
    </section>
  );
}
