/**
 * THE CONSOLE DOES NOT OPEN, AND SAYS WHY. Whoever runs a program has to be on
 * two lists, and one of them missing used to send them to WAKA's home without a
 * word, on the evening before the first day. So the page names the address they
 * came in with and what is missing for it (`GET /api/groups/console`), and who
 * can put it right. Nothing of the console is drawn, and the server refuses by
 * itself whatever this page says.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { readConsoleStanding, type ApiConsoleStanding } from "../../lib/api/cohorts";
import { useAuth } from "../../lib/auth-context";
import { formatMessage, readStoredLocale, t, type SupportedLocale } from "../../lib/i18n";
import { Door } from "../Door";

type Missing = "consoleMissingOff" | "consoleMissingProven" | "consoleMissingAdmin" | "consoleMissingOrganizer" | "consoleNotYours";

function missingFrom(standing: ApiConsoleStanding | "off"): Missing[] {
  if (standing === "off") return ["consoleMissingOff"];
  if (!standing.proven) return ["consoleMissingProven"];
  const missing: Missing[] = [...(standing.admin ? [] : ["consoleMissingAdmin" as const]), ...(standing.organizer ? [] : ["consoleMissingOrganizer" as const])];
  return missing.length ? missing : ["consoleNotYours"];
}

export default function ConsoleRefused(): JSX.Element {
  const { profile, account } = useAuth();
  const locale: SupportedLocale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [missing, setMissing] = useState<Missing[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    /* Unanswered, it still says who the page is for. */
    void readConsoleStanding(controller.signal).then((standing) => { if (!controller.signal.aborted) setMissing(missingFrom(standing)); }, () => undefined);
    return () => controller.abort();
  }, []);
  const tell = missing.some((one) => one === "consoleMissingOff" || one === "consoleMissingAdmin" || one === "consoleMissingOrganizer");
  return (
    <Door
      lang={locale === "ko-KR" ? "ko" : "en"}
      say={{ key: "not-organizer", line: say("consoleNotOrganizer") }}
      above={missing.length ? (
        <div className="waka-console-missing" role="status" data-missing={missing.join(" ")}>
          {account?.email ? <p>{formatMessage(locale, "consoleMissingAs", { email: account.email })}</p> : null}
          {missing.map((one) => <p key={one}><strong>{say(one)}</strong></p>)}
          {tell ? <p>{say("consoleMissingTell")}</p> : null}
        </div>
      ) : null}
      act={
        <Link to="/" className="onb-peb onb-peb--lit" data-act="go-home">
          {say("cohortJoinContinue")}
        </Link>
      }
    />
  );
}
