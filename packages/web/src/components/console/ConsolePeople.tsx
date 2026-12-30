/**
 * `/cohort-console/c/:groupId/people` — Who joined, single consent summary,
 * and pod state (never repeats "Said yes" on every row).
 */
import { useCallback, useEffect, useState } from "react";

import { useAgainByItself } from "../../lib/again-by-itself";
import { readCohortRoster, type ApiCohortRoster } from "../../lib/api/cohorts";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { useConsoleBase } from "./console-base";
import { ConsoleFrame } from "./ConsoleFrame";
import { JoinLink } from "./JoinLink";

export function ConsolePeople({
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
  const [roster, setRoster] = useState<ApiCohortRoster | null>(null);
  const [unread, setUnread] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const read = await readCohortRoster(cohortId, signal);
        if (signal?.aborted) return;
        setRoster(read);
        setUnread(false);
      } catch {
        if (!signal?.aborted) setUnread(true);
      }
    },
    [cohortId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setRoster(null);
    setUnread(false);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useAgainByItself(unread, () => load());

  const students = roster ? roster.people.filter((person) => !person.organizer) : [];
  const withAnyConsent = students.filter((person) => person.consent !== null).length;
  const olderConsentCount = roster ? Math.max(0, withAnyConsent - roster.counts.consented) : 0;

  return (
    <ConsoleFrame
      locale={locale}
      programName={programName}
      back={{ kind: "back", onBack }}
      gesture={`${base}/people`}
    >
      <h1 className="waka-console-title">{say("consolePeople")}</h1>

      {unread ? (
        <p className="waka-cohort-saver" role="status">
          {say("worldReadsItself")}
        </p>
      ) : !roster ? null : students.length === 0 ? (
        <section className="waka-console-part" data-roster>
          <p className="waka-cohort-saver" data-nobody>
            {say("consolePeopleNone")}
          </p>
          <JoinLink cohortId={cohortId} joinCode={roster.joinCode} joinOpen={roster.joinOpen} closes={roster.linkCloses === true} locale={locale} />
        </section>
      ) : (
        <section className="waka-console-part" data-roster>
          {olderConsentCount > 0 ? (
            <p className="waka-cohort-saver" data-consent-summary="older">
              {formatMessage(locale, "consoleConsentOlder", { count: olderConsentCount })}
            </p>
          ) : withAnyConsent === students.length ? (
            <p className="waka-cohort-saver" data-consent-summary="current">
              {say("consoleConsentAll")}
            </p>
          ) : null}

          <ul className="waka-console-list">
            {students.map((person) => {
              const podLabel = person.inPod
                ? say("consolePersonInPod")
                : person.podYes
                  ? say("consolePodYes")
                  : null;
              return (
                <li key={person.profileId} className="waka-console-person" data-person>
                  <span lang={textLang(person.name)}>{person.name}</span>
                  <span className="waka-console-person-meta">
                    {!person.consent ? (
                      <span className="waka-cohort-saver" data-no-consent>
                        {say("consoleConsentNone")}
                      </span>
                    ) : null}
                    {podLabel ? (
                      <span className="waka-cohort-saver" data-pod-state={person.inPod ? "in" : "yes"}>
                        {podLabel}
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </ConsoleFrame>
  );
}
