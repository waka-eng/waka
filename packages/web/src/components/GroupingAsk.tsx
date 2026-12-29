/**
 * WHICH TEAM, WHICH TOUR, WHICH BUS (goal `the-week-comes-home`, Phase 9).
 *
 *   `GroupingDoor`  after joining: WAKA asks, one page a question, on the
 *                   door's own frame. Each answer is said back in the next
 *                   question, and at the end it is on the bus with them.
 *   `GroupingCard`  on the program's page: the same question in a card while
 *                   there is one, then one row that says what they picked and
 *                   opens to change it.
 *
 * What it is for and who sees it stands with the first question and with the
 * open row, whole.
 */
import { useEffect, useState, type ReactNode } from "react";

import { CREATURE_MARK } from "../character/sizes";
import type { ApiCohortMoment, ApiGrouping, ApiGroupingKind } from "../lib/api/cohorts";
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../lib/i18n";
import { GROUPING_ORDER, useMyGroupings, type GroupingQuestion } from "../lib/my-groupings";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { textLang } from "../lib/text-lang";
import { Companion } from "./Companion";
import { Door } from "./Door";

const KIND: Record<ApiGroupingKind, MessageKey> = { team: "groupingTeam", tour: "groupingTour", bus: "groupingBus" };
const ASK: Record<ApiGroupingKind, MessageKey> = { team: "groupingAskTeam", tour: "groupingAskTour", bus: "groupingAskBus" };
const askOf = (question: GroupingQuestion, locale: SupportedLocale) => t(locale, question.now && question.kind === "tour" ? "groupingAskNow" : ASK[question.kind]);
const whyOf = (groupings: readonly ApiGrouping[], locale: SupportedLocale) => t(locale, groupings.some((one) => one.kind === "tour") ? "groupingWhyTour" : "groupingWhy");

function Choices({ of, onPress, label, refused }: { of: readonly ApiGrouping[]; onPress: (one: ApiGrouping) => void; label: string; refused: boolean }): JSX.Element {
  /* lit at the press, and until the answer says what is mine */
  const [pressed, setPressed] = useState<string | null>(null);
  const mine = of.filter((one) => one.mine).map((one) => one.id).join();
  useEffect(() => { setPressed(null); }, [mine, refused]);
  return (
    <div className="waka-pick-list" role="group" aria-label={label}>
      {of.map((one) => (
        <button key={one.id} type="button" className="waka-pick-button" data-pick={one.id} lang={textLang(one.label)} aria-pressed={one.mine}
          data-pressed={pressed === one.id ? "" : undefined} onClick={() => { setPressed(one.id); onPress(one); }}>
          {one.label}
        </button>
      ))}
    </div>
  );
}

const NO_MOMENTS: readonly ApiCohortMoment[] = [];

/** `before` is the page before the first question; `start` on it opens them, or goes on when there is nothing to ask. */
export function GroupingDoor({ scope, groupId, locale, before, goOn }: {
  scope: ProfileStorageScope | null; groupId: string; locale: SupportedLocale;
  before: (start: (() => void) | null) => JSX.Element; goOn: (words: string) => ReactNode;
}): JSX.Element {
  const mine = useMyGroupings({ scope, groupId, moments: NO_MOMENTS });
  const [begun, setBegun] = useState(false), [last, setLast] = useState<ApiGrouping | null>(null), [asked, setAsked] = useState(0);
  const { question } = mine, lang = locale === "ko-KR" ? "ko" : "en";
  if (!begun) return before(question ? () => setBegun(true) : null);
  if (question) {
    const ask = askOf(question, locale);
    return (
      <Door lang={lang} say={{ key: question.key, line: last ? formatMessage(locale, "groupingHeard", { label: last.label, ask }) : ask, note: asked ? null : whyOf(mine.groupings, locale) }}
        above={<>
          <Choices key={question.key} of={question.options} label={ask} refused={mine.said === "worldPressAgain"} onPress={(one) => mine.press(one, () => { setLast(one); setAsked((n) => n + 1); })} />
          {mine.said ? <p className="form-error" role="status" data-press-waits>{t(locale, mine.said)}</p> : null}
        </>}
        quiet={<button type="button" className="onb-quiet" data-act="dont-know" onClick={() => { mine.pass(question); setLast(null); setAsked((n) => n + 1); }}>{t(locale, "groupingDontKnow")}</button>} />
    );
  }
  const bus = mine.groupings.find((one) => one.kind === "bus" && one.mine) ?? null, some = bus ?? last ?? mine.groupings.find((one) => one.mine) ?? null;
  return (
    <Door lang={lang} under={bus ? <span className="waka-bus-seat" lang={textLang(bus.label)}>{bus.label}</span> : null}
      say={{ key: "told", line: some ? formatMessage(locale, bus ? "groupingBusSeat" : "groupingHeld", { label: some.label }) : t(locale, "groupingNone"), note: t(locale, "groupingWhereToChange") }}
      act={goOn(t(locale, "cohortJoinContinue"))} />
  );
}

export function GroupingCard({ scope, groupId, moments, locale, told }: {
  scope: ProfileStorageScope; groupId: string; moments: readonly ApiCohortMoment[]; locale: SupportedLocale; told: () => void;
}): JSX.Element | null {
  const mine = useMyGroupings({ scope, groupId, moments, told });
  const [open, setOpen] = useState(false), [seat, setSeat] = useState<string | null>(null);
  const { groupings, question } = mine;
  if (!groupings.length) return null;
  const kinds = GROUPING_ORDER.filter((kind) => groupings.some((one) => one.kind === kind));
  const press = (one: ApiGrouping) => mine.press(one, () => setSeat(one.kind === "bus" && !one.mine ? one.label : null));
  const waits = mine.said ? <p className="waka-cohort-saver" role="status" data-press-waits>{t(locale, mine.said)}</p> : null;
  if (question) {
    const ask = askOf(question, locale);
    return (
      <section className="waka-week-card waka-grouping-card" data-grouping-ask={question.key}>
        <div className="waka-grouping-said"><span aria-hidden="true"><Companion size={CREATURE_MARK} label="" pressable={false} /></span><h2 className="waka-cohort-save-words">{ask}</h2></div>
        <p className="waka-cohort-saver">{whyOf(groupings, locale)}</p>
        <Choices key={question.key} of={question.options} label={ask} refused={mine.said === "worldPressAgain"} onPress={press} />
        {waits}
        <button type="button" className="waka-back-act" data-act="dont-know" onClick={() => mine.pass(question)}>{t(locale, "groupingDontKnow")}</button>
      </section>
    );
  }
  const picked = kinds.flatMap((kind) => groupings.filter((one) => one.kind === kind && one.mine).map((one) => one.label)).join(" · ");
  return (
    <section className="waka-week-part" data-my-groupings>
      <div className="waka-week-list">
        <button type="button" className="waka-cohort-moment" data-act="my-groupings" aria-expanded={open} onClick={() => setOpen((is) => !is)}>
          <span>{formatMessage(locale, "groupingMine", { kinds: kinds.map((kind) => t(locale, KIND[kind])).join(" · ") })}</span>
          <span className="waka-cohort-when" lang={textLang(picked)}>{picked || t(locale, "groupingMineNone")}</span>
        </button>
      </div>
      {seat ? (
        <div className="waka-grouping-said" role="status" data-bus-seat><span aria-hidden="true"><Companion size={CREATURE_MARK} label="" pressable={false} /></span><p className="waka-cohort-save-words">{formatMessage(locale, "groupingBusSeat", { label: seat })}</p></div>
      ) : null}
      {open ? (
        <div className="waka-week-card waka-grouping-card" data-grouping-change>
          {kinds.map((kind) => (
            <div key={kind} className="waka-week-part">
              <h3 className="waka-week-head">{t(locale, ASK[kind])}</h3>
              <Choices of={groupings.filter((one) => one.kind === kind)} label={t(locale, ASK[kind])} refused={mine.said === "worldPressAgain"} onPress={press} />
            </div>
          ))}
          {waits}
          <p className="waka-cohort-saver">{whyOf(groupings, locale)}</p>
        </div>
      ) : null}
    </section>
  );
}
