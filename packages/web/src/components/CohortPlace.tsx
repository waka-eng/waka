/**
 * ═══ THE COHORT (goal `the-week-comes-home`, task E4) ═════════════════════
 *
 * The week's talks, and under the one opened, the saves classmates put in
 * the cohort for it; once it has ended, what I marked in it, each with who
 * else kept the same, and what classmates kept that I did not. Then the
 * people, by name and hue, never counted. My own saves here can be taken
 * out in one press; they stay mine. Leaving takes two presses and takes the
 * seat, the consent and every save I put in; the organizer does not leave.
 */
import { useEffect, useState } from "react";

import {
  leaveCohort, listCohortPeople, listCohortSaves, readCohortAfter, takeOutOfCohort,
  type ApiCohortAfter, type ApiCohortMoment, type ApiCohortPerson, type ApiCohortSave,
} from "../lib/api/cohorts";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { timeIn } from "../lib/words";
import { WhoElse } from "./WhoElse";

interface Opened { momentId: string; saves: ApiCohortSave[]; after: ApiCohortAfter | null }

export function CohortPlace({ cohortId, moments, timezone, locale, onLeft }: {
  cohortId: string; moments: ApiCohortMoment[]; timezone: string; locale: SupportedLocale; onLeft: () => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [people, setPeople] = useState<ApiCohortPerson[]>([]);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void listCohortPeople(cohortId, controller.signal).then(setPeople).catch(() => setPeople([]));
    return () => controller.abort();
  }, [cohortId]);

  const open = async (momentId: string) => {
    if (opened?.momentId === momentId) { setOpened(null); return; }
    const [saves, after] = await Promise.all([
      listCohortSaves(cohortId, momentId).catch(() => [] as ApiCohortSave[]),
      readCohortAfter(cohortId, momentId).catch(() => null),
    ]);
    setOpened({ momentId, saves, after: after?.ended ? after : null });
  };
  const takeOut = async (inspirationId: string) => {
    try { await takeOutOfCohort(inspirationId, cohortId); } catch { return; }
    setOpened((current) => current && { ...current, saves: current.saves.filter((save) => save.inspirationId !== inspirationId) });
  };
  const leave = async () => {
    if (!leaving) { setLeaving(true); return; }
    try { await leaveCohort(cohortId); } catch { setLeaving(false); return; }
    forgetCohortMembership();
    onLeft();
  };
  const me = people.find((person) => person.me);

  return (
    <section className="waka-cohort-place" data-cohort-place>
      <ul className="waka-cohort-moments">
        {moments.map((moment) => (
          <li key={moment.id} data-moment={moment.id}>
            <button type="button" className="waka-cohort-moment" aria-expanded={opened?.momentId === moment.id} onClick={() => void open(moment.id)}>
              <span lang={textLang(moment.title)}>{moment.title}</span> · {timeIn(Date.parse(moment.startsAt), timezone, locale)}
            </button>
            {opened?.momentId === moment.id ? (
              <div className="waka-cohort-opened">
                {opened.after?.mine.length ? (
                  <div className="waka-became-part" data-after-mine>
                    <span className="waka-became-what">{say("cohortAfterMine")}</span>
                    <ul className="waka-cohort-saves">
                      {opened.after.mine.map((mark) => (
                        <li key={mark.inspirationId}>
                          <p className="waka-cohort-save-words" lang={textLang(mark.text)}>{mark.text || say("cohortOnlyTheTime")}</p>
                          <WhoElse people={mark.alsoBy} locale={locale} />
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {(opened.after ? opened.after.others : opened.saves.filter((save) => !save.mine)).length ? (
                  <div className="waka-became-part" data-others>
                    <span className="waka-became-what">{say("cohortClassmatesKept")}</span>
                    <ul className="waka-cohort-saves">
                      {(opened.after ? opened.after.others : opened.saves.filter((save) => !save.mine)).map((save) => (
                        <li key={save.inspirationId}>
                          <p className="waka-cohort-save-words" lang={textLang(save.text)}>{save.text}</p>
                          <span className="waka-cohort-saver" lang={textLang(save.saver.name)}>{save.saver.name}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {opened.saves.some((save) => save.mine) ? (
                  <div className="waka-became-part" data-mine-in>
                    <span className="waka-became-what">{say("cohortMineIn")}</span>
                    <ul className="waka-cohort-saves">
                      {opened.saves.filter((save) => save.mine).map((save) => (
                        <li key={save.inspirationId}>
                          <p className="waka-cohort-save-words" lang={textLang(save.text)}>{save.text || say("cohortOnlyTheTime")}</p>
                          <button type="button" className="waka-back-act" data-act="take-out" onClick={() => void takeOut(save.inspirationId)}>{say("cohortTakeOut")}</button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {people.length ? (
        <div className="waka-became-part" data-people>
          <span className="waka-became-what">{say("cohortPeople")}</span>
          <ul className="waka-who-else">
            {people.map((person) => (
              <li key={person.profileId} className="waka-who-else-name" style={{ ["--who-hue" as string]: String(person.hue) }} lang={textLang(person.name)}>{person.name}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {me && !me.organizer ? (
        <button type="button" className="waka-back-act" data-act="leave" onClick={() => void leave()}>
          {say(leaving ? "cohortLeaveConfirm" : "cohortLeave")}
        </button>
      ) : null}
    </section>
  );
}
