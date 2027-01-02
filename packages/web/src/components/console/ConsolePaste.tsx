/**
 * `…/talks/new?paste` — A whole schedule at once.
 *
 * What was pasted is shown as the talks it will become, on the program's
 * clock, as it is typed. Nothing is saved until they are looked at. A line
 * that could not be read is said, and so is anything that had to be supposed.
 * A talk already on the schedule is not put on it twice.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import { mayGoYet } from "../../lib/again-by-itself";
import { listCohortMoments } from "../../lib/api/cohorts";
import { SCHEDULE_MAX, addTalks, sameTalk, type NewTalk } from "../../lib/change-schedule";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { readSchedule } from "../../lib/paste-schedule";
import { textLang } from "../../lib/text-lang";
import { dateIn, timeIn } from "../../lib/words";
import { useConsoleBase } from "./console-base";
import { ConsoleFrame } from "./ConsoleFrame";

const LOOK = { end: "consolePasteNoEnd", early: "consolePasteEarly", afternoon: "consolePasteAfternoon" } as const;

export function ConsolePaste({ cohortId, programName, timezone, locale, onBack, onDone }: {
  cohortId: string;
  programName: string;
  timezone: string;
  locale: SupportedLocale;
  onBack: () => void;
  onDone: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { base } = useConsoleBase(cohortId);
  const [pasted, setPasted] = useState("");
  const [standing, setStanding] = useState<NewTalk[]>([]);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [status, setStatus] = useState<"" | "again" | "not-saved" | "full">("");
  /* The page is usable without it: saving reads the schedule again and leaves out what is there. */
  useEffect(() => {
    const controller = new AbortController();
    void listCohortMoments(cohortId, controller.signal).then((found) => { if (!controller.signal.aborted) setStanding(found.filter((one) => !one.removed)); }, () => undefined);
    return () => controller.abort();
  }, [cohortId]);

  const words = useDeferredValue(pasted);
  const { talks, unread } = useMemo(() => readSchedule(words, timezone), [words, timezone]);
  const fresh = talks.filter((talk) => !standing.some((one) => sameTalk(one, talk)));

  const days: Array<{ label: string; items: typeof talks }> = [];
  for (const talk of talks) {
    const label = dateIn(Date.parse(talk.startsAt), timezone, locale);
    const day = days.find((one) => one.label === label);
    if (day) day.items.push(talk);
    else days.push({ label, items: [talk] });
  }

  const save = async () => {
    if (busyRef.current || fresh.length === 0) return;
    busyRef.current = true;
    setBusy(true);
    setStatus("");
    try {
      const saved = await addTalks(cohortId, fresh.map(({ title, speaker, startsAt, endsAt }) => ({ title, speaker, startsAt, endsAt })));
      if (saved.ok) onDone();
      else setStatus("full");
    } catch (error) {
      setStatus(mayGoYet(error) ? "again" : "not-saved");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ConsoleFrame locale={locale} programName={programName} back={{ kind: "back", onBack }} gesture={`${base}/talks/new`}>
      <h1 className="waka-console-title">{say("consolePasteTitle")}</h1>
      <section className="waka-console-part" data-paste-schedule>
        <label className="waka-console-field">
          <span>{formatMessage(locale, "consolePasteHint", { timezone })}</span>
          <textarea
            className="waka-bc-textarea"
            rows={8}
            value={pasted}
            disabled={busy}
            placeholder={say("consolePastePlaceholder")}
            onChange={(event) => { setPasted(event.target.value); setStatus(""); }}
          />
        </label>
      </section>

      {unread.length > 0 ? (
        <section className="waka-console-part" data-paste-unread>
          <h2 className="waka-became-what">{say("consolePasteUnread")}</h2>
          <ul className="waka-console-unread">
            {unread.map((line, index) => <li key={`${index}:${line}`} lang={textLang(line)}>{line}</li>)}
          </ul>
        </section>
      ) : null}

      {talks.length > 0 ? (
        <>
          <div className="waka-console-days" data-paste-talks>
            {days.map((day) => (
              <section key={day.label} className="waka-console-part">
                <h2 className="waka-became-what">{day.label}</h2>
                <ul className="waka-week-list">
                  {day.items.map((talk, index) => {
                    const meta = [
                      formatMessage(locale, "consoleTalkSpan", { start: timeIn(Date.parse(talk.startsAt), timezone, locale), end: timeIn(Date.parse(talk.endsAt), timezone, locale) }),
                      talk.speaker,
                    ].filter(Boolean).join(" · ");
                    const marks = [
                      ...(fresh.includes(talk) ? talk.look.map((one) => say(LOOK[one])) : [say("consolePasteThere")]),
                    ];
                    return (
                      <li key={`${index}:${talk.startsAt}`} data-pasted-talk={fresh.includes(talk) ? "new" : "there"}>
                        <div className="waka-cohort-moment waka-console-pasted">
                        <span lang={textLang(talk.title)}>{talk.title}</span>
                        <span className="waka-cohort-when" lang={textLang(meta)}>{meta}</span>
                        {marks.length > 0 ? <span className="waka-bc-error" data-paste-look>{marks.join(" ")}</span> : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
          <div className="waka-bc-acts">
            <button type="button" className="waka-console-button" data-act="save-schedule" aria-busy={busy || undefined} disabled={busy || fresh.length === 0} onClick={() => void save()}>
              {fresh.length === 1 ? say("consolePasteSaveOne") : formatMessage(locale, "consolePasteSave", { count: fresh.length })}
            </button>
          </div>
          <p className="waka-cohort-saver">{say("consoleTalkSaveHint")}</p>
        </>
      ) : null}

      {status ? (
        <p className="waka-bc-error" role="alert" data-paste-status={status}>
          {status === "full" ? formatMessage(locale, "consolePasteFull", { count: SCHEDULE_MAX }) : say(status === "again" ? "worldPressAgain" : "consoleScheduleNotSaved")}
        </p>
      ) : null}
    </ConsoleFrame>
  );
}
