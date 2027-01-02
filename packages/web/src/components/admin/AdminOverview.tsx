/**
 * THE NUMBERS OF THE CONSOLE'S ANALYTICS (goal `admin-console`): WAKA's pulse
 * (`AdminPulse`), then who comes, what they do first, whether they come back and
 * what they say of WAKA's lines, then the first day and how WAKA answered.
 *
 * EVERY CHART OF HOW PEOPLE MOVE SAYS ONE THING IN WORDS, and opens the numbers behind it
 * (`AdminOverviewDetails`), where the SQL that counted them is too. The two
 * choices above them, who and how far back, change all of them; what they cannot
 * change stands in the sections before and after.
 */
import { useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router-dom";

import {
  allOf, answersIn, busiestPart, FEW, flowOf, FOLLOWED, goodOf, groupOf, habitsOf, HELD_AGAINST, isShare, KINDS, lastWeeks, metricAt, METRICS, SAID,
  share, SPANS, staysOf, timesOf, waysOf, type Metric, type Span, type Who,
} from "../../lib/admin-journey";
import type { AnswerAbout, AnswerSaid, ApiAdminAnalytics, ApiAdminJourney, ApiAdminTotals, ApiAnalyticsAsked, JourneyHabit, JourneyWay } from "../../lib/api/admin-analytics";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { dayIn, shortDateIn } from "../../lib/words";
import { formatDuration } from "./AdminChartPrimitives";
import {
  asShare, BarRows, Columns, DayBars, FlowChart, GrowthBars, HabitDots, HeatGrid, LandBars, Legend, MainChart, StayCurve, TrendLine, type Mark,
} from "./AdminJourneyCharts";
import { AdminOverviewDetails } from "./AdminOverviewDetails";
import { AdminActivation, AdminPulse } from "./AdminPulse";

export type Words = Parameters<typeof t>[1];
export type WorkTile = "line" | "none" | "replies" | "failed";

export const METRIC_WORDS: Record<Metric, readonly [name: Words, meaning: Words]> = {
  part: ["adminOvPart", "adminOvPartSays"], joined: ["adminOvJoined", "adminOvJoinedSays"], quiet: ["adminOvQuiet", "adminOvQuietSays"],
  back: ["adminOvBack", "adminOvBackSays"], first: ["adminOvFirst", "adminOvFirstSays"], good: ["adminOvGood", "adminOvGoodSays"],
};
export const HABIT_WORDS: Record<JourneyHabit, Words> = {
  answered: "adminOvHabitAnswered", savedThree: "adminOvHabitSavedThree", chatted: "adminOvHabitChatted", share: "adminOvWayShare",
  photo: "adminAnalyticsWayPhoto", voice: "adminAnalyticsWayVoice",
};
export const WAY_WORDS: Record<JourneyWay, Words> = {
  words: "adminAnalyticsWayWords", photo: "adminAnalyticsWayPhoto", link: "adminAnalyticsWayLink", share: "adminOvWayShare", voice: "adminAnalyticsWayVoice",
  file: "adminAnalyticsWayFile", chat: "adminAnalyticsWayChat", list: "adminOvWayList",
};
export const KIND_WORDS: Record<AnswerAbout, Words> = { save: "adminOvKindSave", guess: "adminOvKindGuess", home: "adminOvKindHome", week: "adminOvKindWeek" };
export const SAID_WORDS: Record<AnswerSaid, readonly [Words, Mark]> = {
  me: ["adminOvSaidMe", "blue"], moved: ["adminOvSaidMoved", "green"], try: ["adminOvSaidTry", "violet"], think: ["adminOvSaidThink", "amber"],
  partly: ["adminOvSaidPartly", "grey"], no: ["adminOvSaidNo", "rose"],
};
export const STOP_WORDS = ["adminOvStopSave", "adminOvStopLine", "adminOvStopAnswer", "adminOvStopAnswered"] as const satisfies readonly Words[];
export const STEP_WORDS = ["adminOvStepJoined", "adminOvStepSaved", "adminOvStepSaw", "adminOvStepAnswered"] as const satisfies readonly Words[];
export const WORK_WORDS: Record<WorkTile, readonly [name: Words, meaning: Words]> = {
  line: ["adminOvWorkLine", "adminOvWorkLineSays"], none: ["adminOvWorkNone", "adminOvWorkNoneSays"],
  replies: ["adminOvWorkReplies", "adminOvWorkRepliesSays"], failed: ["adminOvWorkFailed", "adminOvWorkFailedSays"],
};
const WHO_WORDS: ReadonlyArray<readonly [Who, Words]> = [["all", "adminOvEveryone"], ["program", "adminOvInProgram"], ["other", "adminOvNoProgram"]];

/** What the charts and the details both read, so that one is never counted another way than the other. */
export function speaker(locale: SupportedLocale) {
  const say = (key: Words) => t(locale, key);
  const fill = (key: Words, values: Parameters<typeof formatMessage>[2]) => formatMessage(locale, key, values);
  const dayName = (day: string) => shortDateIn(Date.parse(`${day}T00:00:00.000Z`), "UTC", locale);
  return {
    locale, say, fill, dayName,
    weekName: (weeks: ApiAdminJourney["weeks"], week: number) => fill("adminOvWeekOf", { day: dayName(weeks[week]!.from) }),
    /** Monday is 0: 4 January 2027 was one. */
    weekday: (at: number) => dayIn(Date.UTC(2027, 0, 4 + at), "UTC", locale),
    hours: (part: number) => fill("adminOvHours", { from: part * 3, to: part * 3 + 3 }),
    people: (count: number) => fill("adminOvPeople", { count }),
    of: (part: number, of: number) => `${fill("adminOvOf", { part, of })}${of > 0 ? ` (${share(part, of)}%)` : ""}`,
  };
}
export type Speaker = ReturnType<typeof speaker>;

/** One number held against an earlier one. Going down is the good way for people who went quiet. */
function changeOf(metric: Metric, now: number | null, before: number | null, { say, fill }: Speaker): { text: string; tone: "good" | "bad" | "same" } | null {
  if (now === null || before === null) return null;
  const weeks = HELD_AGAINST[metric], gap = now - before;
  if (gap === 0) return { text: say(weeks === 1 ? "adminOvSameWeek" : "adminOvSameFour"), tone: "same" };
  const change = `${gap > 0 ? "▲" : "▼"} ${isShare(metric) ? fill("adminOvPoints", { count: Math.abs(gap) }) : Math.abs(gap)}`;
  return { text: fill(weeks === 1 ? "adminOvFromWeek" : "adminOvFromFour", { change }), tone: (gap > 0) === (metric !== "quiet") ? "good" : "bad" };
}

const SPANNED = { 4: "waka-adm-span-4", 6: "waka-adm-span-6", 8: "waka-adm-span-8", 12: "waka-adm-span-12" } as const;

function Card({ size, id, title, says, more, legend, locale, children }: {
  size: 4 | 6 | 8 | 12; id: string; title: string; says: string; more: () => void; legend?: ReactNode; locale: SupportedLocale; children: ReactNode;
}): JSX.Element {
  return (
    <article className={`waka-adm-card waka-adm-chart-card ${SPANNED[size]}`} data-chart={id} data-open={id}>
      <header>
        <div><h3>{title}</h3><p>{says}</p></div>
        <button type="button" className="waka-adm-btn waka-adm-btn--sm" aria-haspopup="dialog" data-details={id}
          aria-label={formatMessage(locale, "adminOvDetailsOf", { title })} onClick={(event) => { event.stopPropagation(); more(); }}>
          {t(locale, "adminOvDetails")}
        </button>
      </header>
      {legend}
      {children}
    </article>
  );
}

function Choice<T extends string | number>({ name, options, chosen, choose }: { name: string; options: ReadonlyArray<readonly [T, string]>; chosen: T; choose: (one: T) => void }): JSX.Element {
  return (
    <div className="waka-adm-choice" role="group" aria-label={name}>
      {options.map(([one, label]) => <button key={one} type="button" aria-pressed={one === chosen} data-choice={one} onClick={() => choose(one)}>{label}</button>)}
    </div>
  );
}

function JourneySection({ journey, speak, metric, choose, open, who, span }: {
  journey: ApiAdminJourney; speak: Speaker; metric: Metric; choose: (metric: Metric) => void; open: (what: string) => void; who: Who; span: Span;
}): JSX.Element {
  const { locale, say, fill, dayName, weekName } = speak;
  const group = groupOf(journey, who);
  const weeks = lastWeeks(span);
  const day = (week: number) => dayName(journey.weeks[week]!.from);
  const now = group.weeks[0]!, before = group.weeks[1]!;
  const flow = flowOf(group, span), habits = habitsOf(group, span), stays = staysOf(group, span), ways = waysOf(group).filter((one) => one.now + one.before > 0), times = timesOf(group, span);

  const losses = flow.stops.slice(0, 3).map((stop) => stop.people), most = Math.max(...losses);
  const bestHabit = habits.find((one) => !one.few && (one.gap ?? 0) > 0);
  const land = KINDS.map((kind) => { const answers = answersIn(group, weeks, [kind]); return { kind, answers, all: allOf(answers), good: share(goodOf(answers), allOf(answers)) }; })
    .filter((one) => one.all > 0);
  const judged = land.filter((one) => one.all >= FEW).sort((one, two) => one.good! - two.good!);
  const every = answersIn(group, weeks);
  const usedOften = now.days.slice(3).reduce((total, people) => total + people, 0);
  const busiest = busiestPart(times), mostAtOnce = Math.max(...times, 1);
  const used = ways.filter((one) => one.now > 0);
  /* A week nobody joined in has nothing to be a share of. */
  const joining = lastWeeks(Math.min(span, FOLLOWED)).map((at) => at + 1).filter((week) => group.joiners[week]!.joined > 0);
  const ownWeeks = Array.from({ length: Math.min(FOLLOWED, Math.max(0, ...joining)) }, (_, own) => own);

  return (
    <>
      <div className="waka-adm-headline" data-core-kpis>
        {METRICS.map((one) => {
          const [name, meaning] = METRIC_WORDS[one];
          const at = metricAt(group, one, 0), change = changeOf(one, at.value, metricAt(group, one, HELD_AGAINST[one]).value, speak);
          return (
            <button key={one} type="button" className="waka-adm-metric" aria-pressed={one === metric} data-metric={one}
              data-tip={`${say(meaning)}${at.of !== null ? `\n${speak.of(at.part, at.of)}` : ""}`} onClick={() => choose(one)}>
              <span>{say(name)}</span>
              <b>{isShare(one) ? asShare(at.value) : at.value}</b>
              <em data-tone={change?.tone ?? "same"}>{change?.text ?? say(at.value === null ? "adminOvNobody" : "adminOvNothingBefore")}</em>
              <TrendLine values={weeks.map((week) => metricAt(group, one, week).value)} />
            </button>
          );
        })}
      </div>

      <div className="waka-adm-board">
        <Card locale={locale} size={8} id="main" title={say(METRIC_WORDS[metric][0])} says={say(METRIC_WORDS[metric][1])} more={() => open("main")}>
          <MainChart percent={isShare(metric)} label={`${say(METRIC_WORDS[metric][0])}: ${weeks.map((week) => `${day(week)} ${isShare(metric) ? asShare(metricAt(group, metric, week).value) : metricAt(group, metric, week).value}`).join(", ")}`}
            points={weeks.map((week) => {
              const at = metricAt(group, metric, week);
              return { value: at.value, label: day(week), tip: `${weekName(journey.weeks, week)}\n${at.of === null ? speak.people(at.part) : at.of === 0 ? say("adminOvNobody") : speak.of(at.part, at.of)}` };
            })} />
        </Card>
        <Card locale={locale} size={4} id="stay" title={say("adminOvStay")} more={() => open("stay")}
          says={flow.joined > 0 ? fill("adminOvStaySays", { share: share(flow.cameBack, flow.joined)! }) : say("adminOvTooEarly")}>
          <StayCurve label={`${say("adminOvStay")} ${stays.map((one, i) => `${fill("adminOvWeekNumber", { count: i + 1 })} ${asShare(one.share)}`).join(", ")}`} everybody={stays}
            each={group.joiners.slice(1, span + 1).filter((one) => one.joined > 0).map((one) => one.kept.slice(0, FOLLOWED).map((here) => share(here, one.joined)!))}
            tipOf={(week) => `${fill("adminOvWeekNumber", { count: week + 1 })}\n${speak.of(stays[week]!.here, stays[week]!.of)}`} />
        </Card>

        <Card locale={locale} size={12} id="flow" title={say("adminOvFlow")} more={() => open("flow")}
          says={flow.joined === 0 ? say("adminOvTooEarly") : most === 0 ? say("adminOvNoLoss")
            : fill((["adminOvLossSave", "adminOvLossLine", "adminOvLossAnswer"] as const)[losses.indexOf(most)]!, { count: most })}>
          {flow.joined > 0 ? (
            <FlowChart flow={flow} label={`${say("adminOvFlow")}: ${STEP_WORDS.map((step, i) => `${say(step)} ${flow.steps[i]}`).join(", ")}, ${say("adminOvCameBack")} ${flow.cameBack}`}
              words={{ steps: STEP_WORDS.map(say), stops: STOP_WORDS.map(say), back: say("adminOvCameBack"), gone: say("adminOvNotBack"), of: speak.of }} />
          ) : null}
        </Card>

        <Card locale={locale} size={6} id="grow" title={say("adminOvGrow")} more={() => open("grow")}
          says={`${fill(now.took > before.took ? "adminOvGrowUp" : now.took < before.took ? "adminOvGrowDown" : "adminOvGrowSame", { count: now.took, before: before.took })} ${fill("adminOvGrowQuiet", { count: now.quiet })}`}
          legend={<Legend items={[[say("adminOvStayed"), "blue"], [say("adminOvFresh"), "green"], [say("adminOvReturned"), "violet"], [say("adminOvQuiet"), "rose"]]} />}>
          <GrowthBars weeks={weeks.map((week) => {
            const at = group.weeks[week]!;
            return {
              label: day(week), stayed: at.stayed, fresh: at.fresh, back: at.back, quiet: at.quiet, open: `grow:${week}`,
              tip: `${weekName(journey.weeks, week)}\n${say("adminOvStayed")} ${at.stayed}, ${say("adminOvFresh")} ${at.fresh}\n${say("adminOvReturned")} ${at.back}, ${say("adminOvQuiet")} ${at.quiet}`,
            };
          })} />
        </Card>
        <Card locale={locale} size={6} id="ret" title={say("adminOvRet")} says={say(joining.length > 0 ? "adminOvRetSays" : "adminOvWaysNone")} more={() => open("ret")}>
          <HeatGrid heads={ownWeeks.map((own) => own + 1)} rows={joining.map((week) => {
            const joiners = group.joiners[week]!;
            return {
              name: day(week),
              cells: ownWeeks.map((own) => (own >= joiners.kept.length ? null : {
                part: joiners.kept[own]! / joiners.joined, tip: `${fill("adminOvJoinedWeek", { day: day(week) })}, ${fill("adminOvWeekNumber", { count: own + 1 })}\n${speak.of(joiners.kept[own]!, joiners.joined)}`,
              })),
            };
          })} />
        </Card>

        <Card locale={locale} size={6} id="habit" title={say("adminOvHabits")} more={() => open("habit")}
          says={bestHabit ? fill("adminOvHabitsSays", { habit: say(HABIT_WORDS[bestHabit.habit]) }) : say(habits.every((one) => one.few) ? "adminOvHabitsFew" : "adminOvHabitsNone")}
          legend={<Legend items={[[say("adminOvDid"), "blue"], [say("adminOvDidNot"), "grey"]]} />}>
          <HabitDots habits={habits} name={(one) => say(HABIT_WORDS[one.habit])}
            label={`${say("adminOvHabits")}: ${habits.map((one) => `${say(HABIT_WORDS[one.habit])} ${asShare(one.didBack)}, ${asShare(one.notBack)}`).join("; ")}`}
            tipOf={(one) => `${say(HABIT_WORDS[one.habit])}\n${say("adminOvDid")}: ${asShare(one.didBack)}, ${speak.people(one.did)}\n${say("adminOvDidNot")}: ${asShare(one.notBack)}, ${speak.people(one.not)}${one.few ? `\n${say("adminOvFew")}` : ""}`} />
        </Card>
        <Card locale={locale} size={6} id="land" title={say("adminOvLand")} more={() => open("land")}
          says={land.length === 0 ? say("adminOvNoAnswers") : judged.length > 1 ? fill("adminOvLandLow", { kind: say(KIND_WORDS[judged[0]!.kind]) })
            : fill("adminOvLandAll", { share: share(goodOf(every), allOf(every))! })}
          legend={<Legend items={SAID.filter((said) => said !== "partly" || every.partly > 0).map((said) => [say(SAID_WORDS[said][0]), SAID_WORDS[said][1]])} />}>
          <LandBars rows={land.map((one) => ({
            name: say(KIND_WORDS[one.kind]), open: `land:${one.kind}`, share: one.good,
            parts: SAID.map((said) => ({ count: one.answers[said], mark: SAID_WORDS[said][1], tip: `${say(KIND_WORDS[one.kind])}\n${say(SAID_WORDS[said][0])}: ${speak.of(one.answers[said], one.all)}` })),
          }))} />
          {land.length > 0 ? <p className="waka-adm-card-meta">{say("adminOvLandShare")}</p> : null}
        </Card>

        <Card locale={locale} size={4} id="ways" title={say("adminOvWays")} more={() => open("ways")}
          says={used.length > 1 ? fill("adminOvWaysTwo", { first: say(WAY_WORDS[used[0]!.way]), second: say(WAY_WORDS[used[1]!.way]) })
            : used.length === 1 ? fill("adminOvWaysOne", { first: say(WAY_WORDS[used[0]!.way]) }) : say("adminOvWaysNone")}>
          <BarRows rows={ways.map((one) => ({ name: say(WAY_WORDS[one.way]), value: one.now, tip: `${say(WAY_WORDS[one.way])}\n${speak.people(one.now)}` }))} />
        </Card>
        <Card locale={locale} size={4} id="days" title={say("adminOvDays")} says={fill("adminOvDaysSays", { count: usedOften, total: now.took })} more={() => open("days")}>
          <Columns columns={now.days.map((people, i) => ({ name: String(i + 1), value: people, tip: `${fill("adminOvDayCount", { count: i + 1 })}\n${speak.people(people)}` }))} />
        </Card>
        <Card locale={locale} size={4} id="busy" title={say("adminOvBusy")} says={busiest === null ? say("adminOvWaysNone") : fill("adminOvBusySays", { from: busiest * 3, to: busiest * 3 + 3 })} more={() => open("busy")}>
          <HeatGrid low heads={Array.from({ length: 8 }, (_, part) => (part % 2 ? "" : part * 3))} rows={Array.from({ length: 7 }, (_, at) => ({
            name: say((["adminOvMon", "adminOvTue", "adminOvWed", "adminOvThu", "adminOvFri", "adminOvSat", "adminOvSun"] as const)[at]!),
            cells: Array.from({ length: 8 }, (_unused, part) => ({
              part: times[at * 8 + part]! / mostAtOnce, tip: `${speak.weekday(at)}, ${speak.hours(part)}\n${fill("adminOvActs", { count: times[at * 8 + part]! })}`,
            })),
          }))} />
        </Card>
      </div>
    </>
  );
}

export function workNumbers(totals: ApiAdminTotals, tile: WorkTile, locale: SupportedLocale): { now: string; days: Array<number | null>; inWords: (value: number | null) => string } {
  const { days, lineMedianMs } = totals.work;
  if (tile === "line") {
    const inWords = (value: number | null) => (value === null ? "–" : formatDuration(value, locale));
    return { now: inWords(lineMedianMs), days: days.map((one) => one.lineMedianMs), inWords };
  }
  const each = days.map((one) => (tile === "none" ? one.noLine : tile === "replies" ? one.failedReplies : one.failedWork));
  return { now: String(each.reduce((all, one) => all + one, 0)), days: each, inWords: (value) => String(value ?? 0) };
}
const WORK_TILES = ["line", "none", "replies", "failed"] as const satisfies readonly WorkTile[];

function WorkTiles({ totals, speak, open }: { totals: ApiAdminTotals; speak: Speaker; open: (what: string) => void }): JSX.Element {
  return (
    <div className="waka-adm-board">
      {WORK_TILES.map((tile) => {
        const { now, days } = workNumbers(totals, tile, speak.locale);
        return (
          <button key={tile} type="button" className="waka-adm-card waka-adm-work" aria-haspopup="dialog" data-work={tile} onClick={() => open(`work:${tile}`)}>
            <span>{speak.say(WORK_WORDS[tile][0])}</span><DayBars values={days} /><b>{now}</b>
          </button>
        );
      })}
    </div>
  );
}

export type Section<T> = (T & ApiAnalyticsAsked) | null;

const VALID_WHO: readonly Who[] = ["all", "program", "other"];
const DEFAULT_WHO: Who = "all";
const DEFAULT_SPAN: Span = 8;
const DEFAULT_METRIC: Metric = "part";

function parseWho(raw: string | null, programsOn: boolean): Who {
  if (!programsOn || !raw) return DEFAULT_WHO;
  return VALID_WHO.includes(raw as Who) ? (raw as Who) : DEFAULT_WHO;
}

function parseSpan(raw: string | null): Span {
  const num = Number(raw);
  return SPANS.includes(num as Span) ? (num as Span) : DEFAULT_SPAN;
}

function parseMetric(raw: string | null): Metric {
  return raw && METRICS.includes(raw as Metric) ? (raw as Metric) : DEFAULT_METRIC;
}

export function AdminOverview({ data, locale }: { data: ApiAdminAnalytics; locale: SupportedLocale }): JSX.Element {
  const speak = speaker(locale), { say, fill } = speak;
  const journey: Section<ApiAdminJourney> = data.journey.state === "ok" ? data.journey : null;
  const totals: Section<ApiAdminTotals> = data.totals.state === "ok" ? data.totals : null;
  const programsOn = data.programs.state !== "off";
  const [searchParams, setSearchParams] = useSearchParams();
  const renderedParamsKey = searchParams.toString();
  const lastParamsKeyRef = useRef(renderedParamsKey);
  const pendingParamsRef = useRef<URLSearchParams | null>(null);
  if (lastParamsKeyRef.current !== renderedParamsKey) {
    lastParamsKeyRef.current = renderedParamsKey;
    pendingParamsRef.current = null;
  }
  const who = parseWho(searchParams.get("who"), programsOn);
  const span = parseSpan(searchParams.get("span"));
  const metric = parseMetric(searchParams.get("metric"));
  const updateParam = (key: "who" | "span" | "metric", value: string, fallback: string) => {
    const next = new URLSearchParams(pendingParamsRef.current ?? searchParams);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    pendingParamsRef.current = next;
    setSearchParams(next, { replace: true });
  };
  const setWho = (next: Who) => updateParam("who", next, DEFAULT_WHO);
  const setSpan = (next: Span) => updateParam("span", String(next), String(DEFAULT_SPAN));
  const setMetric = (next: Metric) => updateParam("metric", next, DEFAULT_METRIC);
  const [opened, setOpened] = useState<string | null>(null);
  const [pointed, setPointed] = useState<{ text: string; x: number; y: number } | null>(null);

  const point = (event: PointerEvent<HTMLElement>) => {
    const text = (event.target as Element).closest<HTMLElement>("[data-tip]")?.dataset.tip;
    /* A finger has no resting place: what it presses opens instead. */
    if (text && event.pointerType !== "touch") setPointed({ text, x: event.clientX, y: event.clientY });
    else if (pointed) setPointed(null);
  };
  const open = (what: string) => { setPointed(null); setOpened(what); };
  const press = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (target.closest("button, a")) return;
    const what = target.closest<HTMLElement>("[data-open]")?.dataset.open;
    if (what) open(what);
  };
  const finished = <span className="waka-adm-fresh">{fill("adminBadgeFinished", { from: data.days.from, to: data.days.to })}</span>;
  const failed = <p className="waka-adm-card" role="status" data-group-failed="totals">{say("consoleNumbersFailed")}</p>;

  return (
    <div className="waka-adm-overview" onPointerMove={point} onPointerLeave={() => setPointed(null)} onClick={press} data-admin-overview>
      <section className="waka-adm-section" data-admin-pulse>
        <header className="waka-adm-section-head">
          <h2 className="waka-adm-section-title">{say("adminSecPulse")}</h2>
          {finished}
        </header>
        {totals ? <AdminPulse totals={totals} days={data.days} locale={locale} /> : failed}
      </section>
      <section className="waka-adm-section">
        <header className="waka-adm-section-head">
          <h2 className="waka-adm-section-title">{say("adminOvSection")}</h2>
          {journey ? (
            <div className="waka-adm-actions">
              {programsOn ? <Choice name={say("adminOvWho")} options={WHO_WORDS.map(([one, words]) => [one, say(words)] as const)} chosen={who} choose={setWho} /> : null}
              <Choice name={say("adminOvPeriod")} options={SPANS.map((weeks) => [weeks, fill("adminOvWeeks", { count: weeks })] as const)} chosen={span} choose={setSpan} />
            </div>
          ) : null}
        </header>
        {journey ? <JourneySection journey={journey} speak={speak} metric={metric} choose={setMetric} open={open} who={who} span={span} />
          : <p className="waka-adm-card" role="status" data-group-failed="journey">{say("consoleNumbersFailed")}</p>}
      </section>
      <section className="waka-adm-section" data-admin-activation>
        <header className="waka-adm-section-head">
          <h2 className="waka-adm-section-title">{say("adminSecActivation")}</h2>
          {finished}
        </header>
        {totals ? (
          <>
            <AdminActivation totals={totals} journey={journey} days={data.days} locale={locale} />
            <WorkTiles totals={totals} speak={speak} open={open} />
          </>
        ) : failed}
      </section>
      {pointed ? (
        <div className="waka-adm-tip" aria-hidden="true" style={{ left: Math.min(pointed.x + 14, window.innerWidth - 256), top: Math.max(8, pointed.y - 12) }}>{pointed.text}</div>
      ) : null}
      {opened ? (
        <AdminOverviewDetails what={opened} open={setOpened} close={() => setOpened(null)} speak={speak} journey={journey} totals={totals}
          running={data.running.state === "ok" ? data.running : null} programsOn={programsOn} who={who} span={span} metric={metric} />
      ) : null}
    </div>
  );
}
