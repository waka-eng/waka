/**
 * THE NUMBERS BEHIND A CHART (goal `admin-console`): a panel at the side of the
 * overview, with the same choice of people and weeks as the chart it was opened
 * from. Its last line opens what each word means and the SQL that counted it.
 *
 * NEVER ABOUT ONE PERSON. A group can be compared with everybody; nobody in it is
 * named, and a group of fewer than five says that it is one.
 */
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import {
  allOf, answersIn, FEW, flowOf, FOLLOWED, goodOf, groupOf, habitsOf, HELD_AGAINST, isShare, KINDS, lastWeeks, metricAt, SAID, share, staysOf, timesOf, waysOf,
  type Metric, type Span, type Who,
} from "../../lib/admin-journey";
import type { AnswerAbout, ApiAdminAnalytics, ApiAdminJourney, ApiAdminTotals, JourneyGroup, JourneyHabit } from "../../lib/api/admin-analytics";
import { DialogSurface } from "../DialogSurface";
import { SurfaceHeader } from "../SurfaceHeader";
import { formatDuration } from "./AdminCharts";
import { asShare } from "./AdminJourneyCharts";
import {
  HABIT_WORDS, KIND_WORDS, METRIC_WORDS, SAID_WORDS, STEP_WORDS, STOP_WORDS, WAY_WORDS, WORK_WORDS, workNumbers,
  type Section, type Speaker, type Words, type WorkTile,
} from "./AdminOverview";
import { CardQuery, type CardQueries } from "./AdminQuery";

type Cell = ReactNode;

function Table({ heads, rows, chosen = -1 }: { heads: readonly string[]; rows: ReadonlyArray<readonly Cell[]>; chosen?: number }): JSX.Element {
  return (
    <div className="waka-adm-table-wrap">
      <table className="waka-adm-details-table">
        <thead><tr>{heads.map((head, i) => <th key={i} scope="col">{head}</th>)}</tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i} data-chosen={i === chosen || undefined}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
function Facts({ facts }: { facts: ReadonlyArray<readonly [string, string | number]> }): JSX.Element {
  return <dl className="waka-adm-facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

interface Details { title: string; says: string; body: ReactNode; notes?: string[]; how: Words; asks: CardQueries["asks"]; people?: boolean; back?: string }

export function AdminOverviewDetails({ what, open, close, speak, journey, totals, running, programsOn, who, span, metric }: {
  what: string; open: (what: string) => void; close: () => void; speak: Speaker; journey: Section<ApiAdminJourney>; totals: Section<ApiAdminTotals>;
  running: Extract<ApiAdminAnalytics["running"], { state: "ok" }> | null; programsOn: boolean; who: Who; span: Span; metric: Metric;
}): JSX.Element | null {
  const { locale, say, fill, dayName } = speak;
  const [kind = "", part] = what.split(":") as [string, string | undefined];
  const signed = (gap: number, inWords: (size: number) => string = String) => (gap === 0 ? "0" : `${gap > 0 ? "+" : "−"}${inWords(Math.abs(gap))}`);
  const points = (count: number) => fill("adminOvPoints", { count });

  const told = (): Details | null => {
    if (kind === "totals") return totals && totalsDetails(totals);
    if (kind === "work") return totals && workDetails(totals, part as WorkTile);
    return journey && journeyDetails(journey);
  };

  function journeyDetails(from: ApiAdminJourney): Details | null {
    const group = groupOf(from, who), weeks = lastWeeks(span).reverse();
    const day = (week: number) => dayName(from.weeks[week]!.from);
    /* The same thing for each group beside each other: only where nobody was left out by the choice above. */
    const eachGroup = (row: (group: JourneyGroup) => Cell[]): Cell[][] => (programsOn && who === "all"
      ? (["program", "other"] as const).map((one) => [say(one === "program" ? "adminOvInProgram" : "adminOvNoProgram"), ...row(from.groups[one])]) : []);

    if (kind === "main") {
      const [name, meaning] = METRIC_WORDS[metric], back = HELD_AGAINST[metric];
      const at = (week: number, of = group) => metricAt(of, metric, week);
      const shown = (value: number | null) => (isShare(metric) ? asShare(value) : value ?? "–");
      const known = weeks.flatMap((week) => at(week).value ?? []);
      const groups = eachGroup((one) => [shown(at(0, one).value), shown(at(back, one).value)]);
      const before = say(back === 1 ? "adminOvLastWeek" : "adminOvFourAgo");
      return {
        title: say(name), says: say(meaning),
        body: (
          <>
            <Facts facts={[[say("adminOvNow"), shown(at(0).value)], [before, shown(at(back).value)],
              [say("adminOvBest"), known.length > 0 ? shown(metric === "quiet" ? Math.min(...known) : Math.max(...known)) : "–"]]} />
            {groups.length > 0 ? <><h3>{say("adminOvByGroup")}</h3><Table heads={["", say("adminOvNow"), before]} rows={groups} /></> : null}
            <h3>{say("adminOvByWeek")}</h3>
            <Table heads={[say("adminOvWeekFrom"), isShare(metric) ? say("adminOvShare") : say("adminOvPeopleHead"), isShare(metric) ? say("adminOvCounts") : say("adminOvChange")]}
              rows={weeks.map((week) => [day(week), shown(at(week).value), isShare(metric)
                ? (at(week).of ? fill("adminOvOf", { part: at(week).part, of: at(week).of! }) : "–")
                : week < 12 ? signed(at(week).part - at(week + 1).part) : "–"])} />
          </>
        ),
        how: metric === "back" ? "adminHowStays" : metric === "first" ? "adminHowFlow" : metric === "good" ? "adminHowAnswers" : metric === "joined" ? "adminHowUsers" : "adminHowTookPart",
        asks: [[metric === "good" ? "journeyAnswers" : metric === "first" ? "journeyFirstWeek" : metric === "part" || metric === "quiet" ? "journeyWeeks" : "journeyStays", name]],
      };
    }
    if (kind === "stay") {
      const groups = eachGroup((one) => { const flow = flowOf(one, span); return [fill("adminOvOf", { part: flow.cameBack, of: flow.joined }), asShare(share(flow.cameBack, flow.joined))]; });
      return {
        title: say("adminOvStay"), says: say("adminOvStayDetails"),
        body: (
          <>
            <h3>{say("adminOvStayAll")}</h3>
            <Table heads={[say("adminOvOwnWeek"), say("adminOvPeopleHead"), say("adminOvShare")]} rows={staysOf(group, span).map((one, i) => [i + 1, fill("adminOvOf", { part: one.here, of: one.of }), asShare(one.share)])} />
            {groups.length > 0 ? <><h3>{say("adminOvBackByGroup")}</h3><Table heads={["", say("adminOvPeopleHead"), say("adminOvShare")]} rows={groups} /></> : null}
          </>
        ),
        notes: [say("adminOvStayNote")], how: "adminHowStays", asks: [["journeyStays", "adminOvStay"]],
      };
    }
    if (kind === "ret") {
      return {
        title: say("adminOvRet"), says: say("adminOvRetDetails"),
        body: <Table heads={[say("adminOvJoinedHead"), say("adminOvPeopleHead"), ...[1, 2, 3, 4].map((count) => fill("adminOvWeekShort", { count }))]}
          rows={Array.from({ length: Math.min(span, FOLLOWED) }, (_, i) => i + 1).map((week) => {
            const joiners = group.joiners[week]!;
            return [day(week), joiners.joined, ...[0, 1, 2, 3].map((own) => (own < joiners.kept.length ? asShare(share(joiners.kept[own]!, joiners.joined)) : ""))];
          })} />,
        notes: [say("adminOvRetNote")], how: "adminHowStays", asks: [["journeyStays", "adminOvRet"]],
      };
    }
    if (kind === "flow" || kind === "stop") {
      const flow = flowOf(group, span);
      const asks = [["journeyFirstWeek", "adminOvFlow"]] as const;
      if (kind === "flow") {
        return {
          title: say("adminOvFlow"), says: fill("adminOvFlowDetails", { count: flow.joined, weeks: span }),
          body: (
            <>
              <h3>{say("adminOvEachStep")}</h3>
              <Table heads={[say("adminOvStep"), say("adminOvPeopleHead"), say("adminOvKept"), say("adminOvLeft")]}
                rows={flow.steps.map((people, i) => [say(STEP_WORDS[i]!), people, i ? asShare(share(people, flow.steps[i - 1]!)) : "", i ? flow.steps[i - 1]! - people : ""])} />
              <h3>{say("adminOvWhoCameBack")}</h3>
              <Table heads={[say("adminOvFirstWeek"), say("adminOvPeopleHead"), say("adminOvCameBack"), say("adminOvShare")]}
                rows={flow.stops.map((stop, i) => [
                  <button key={i} type="button" className="waka-adm-details-link" data-open-stop={i} onClick={() => open(`stop:${i}`)}>{say(STOP_WORDS[i]!)}</button>,
                  stop.people, stop.cameBack, asShare(share(stop.cameBack, stop.people))])} />
            </>
          ),
          notes: [say("adminOvFlowNote")], how: "adminHowFlow", asks,
        };
      }
      const at = Number(part), stop = flow.stops[at];
      if (!stop) return null;
      const inPrograms = flowOf(from.groups.program, span);
      const did = (habit: JourneyHabit) => [say(HABIT_WORDS[habit]), asShare(share(stop.did[habit], stop.people)), asShare(share(flow.everybody.did[habit], flow.joined))];
      return {
        title: say(STOP_WORDS[at]!), says: say((["adminOvStopSaveSays", "adminOvStopLineSays", "adminOvStopAnswerSays", "adminOvStopAnsweredSays"] as const)[at]!), back: "flow",
        body: (
          <>
            <Facts facts={[[say("adminOvPeopleHead"), stop.people], [say("adminOvCameBack"), asShare(share(stop.cameBack, stop.people))],
              [say("adminOvSavesEach"), stop.people ? Math.round((stop.saves / stop.people) * 10) / 10 : "–"]]} />
            <h3>{say("adminOvAgainstAll")}</h3>
            <Table heads={["", say("adminOvThisGroup"), say("adminOvEveryone")]} rows={[
              ...(programsOn && who === "all" ? [[say("adminOvInProgram"), asShare(share(inPrograms.stops[at]!.people, stop.people)), asShare(share(inPrograms.joined, flow.joined))]] : []),
              did("chatted"), ...(at > 0 ? [did("photo"), did("share"), did("savedThree")] : []),
              [say("adminOvCameBack"), asShare(share(stop.cameBack, stop.people)), asShare(share(flow.cameBack, flow.joined))],
            ]} />
          </>
        ),
        notes: [...(stop.people < FEW ? [say("adminOvFewNote")] : []), ...(at === 1 ? [say("adminOvStopLineNote")] : [])], how: "adminHowFlow", asks,
      };
    }
    if (kind === "grow") {
      return {
        title: say("adminOvGrow"), says: say("adminOvGrowDetails"),
        body: <Table chosen={part === undefined ? -1 : weeks.indexOf(Number(part))} heads={[say("adminOvWeekFrom"), say("adminOvStayed"), say("adminOvFresh"), say("adminOvReturned"), say("adminOvQuiet")]}
          rows={weeks.map((week) => { const at = group.weeks[week]!; return [day(week), at.stayed, at.fresh, at.back, at.quiet]; })} />,
        notes: [say("adminOvGrowNote")], how: "adminHowTookPart", asks: [["journeyWeeks", "adminOvGrow"]],
      };
    }
    if (kind === "habit") {
      const habits = habitsOf(group, span);
      return {
        title: say("adminOvHabits"), says: say("adminOvHabitsDetails"),
        body: <Table chosen={habits.findIndex((one) => one.habit === part)} heads={[say("adminOvFirstWeek"), say("adminOvPeopleHead"), say("adminOvDidHead"), say("adminOvDidNot"), say("adminOvGap")]}
          rows={habits.map((one) => [
            <>{say(HABIT_WORDS[one.habit])}{one.few ? <small>{say("adminOvFew")}</small> : null}</>,
            fill("adminOvOf", { part: one.did, of: one.did + one.not }), asShare(one.didBack), asShare(one.notBack), one.gap === null ? "–" : signed(one.gap, (size) => points(size))])} />,
        notes: [say("adminOvHabitsNote")], how: "adminHowHabits", asks: [["journeyFirstWeek", "adminOvHabits"]],
      };
    }
    if (kind === "land") {
      const about = part ? [part as AnswerAbout] : KINDS;
      const answers = answersIn(group, weeks, about), all = allOf(answers);
      return {
        title: part ? say(KIND_WORDS[part as AnswerAbout]) : say("adminOvLand"), says: say("adminOvLandDetails"), ...(part ? { back: "land" } : {}),
        body: (
          <>
            <Facts facts={[[say("adminOvAnswers"), all], [say("adminOvPositive"), asShare(share(goodOf(answers), all))], [say("adminOvSaidNo"), answers.no]]} />
            <h3>{say("adminOvAnswers")}</h3>
            <Table heads={["", say("adminOvCount"), say("adminOvShare")]} rows={SAID.filter((said) => said !== "partly" || answers.partly > 0).map((said) => [say(SAID_WORDS[said][0]), answers[said], asShare(share(answers[said], all))])} />
            {part ? null : (
              <>
                <h3>{say("adminOvByLine")}</h3>
                <Table heads={["", say("adminOvAnswers"), say("adminOvPositive")]} rows={KINDS.map((one) => {
                  const own = answersIn(group, weeks, [one]);
                  return [<button key={one} type="button" className="waka-adm-details-link" data-open-kind={one} onClick={() => open(`land:${one}`)}>{say(KIND_WORDS[one])}</button>, allOf(own), asShare(share(goodOf(own), allOf(own)))];
                })} />
              </>
            )}
            <h3>{say("adminOvByWeek")}</h3>
            <Table heads={[say("adminOvWeekFrom"), say("adminOvAnswers"), say("adminOvPositive")]}
              rows={weeks.map((week) => { const own = answersIn(group, [week], about); return [day(week), allOf(own), asShare(share(goodOf(own), allOf(own)))]; })} />
          </>
        ),
        notes: [say("adminOvLandNote")], how: "adminHowAnswers", asks: [["journeyAnswers", "adminOvLand"]],
      };
    }
    if (kind === "ways") {
      return {
        title: say("adminOvWays"), says: say("adminOvWaysDetails"),
        body: <Table heads={["", say("adminOvThisWeek"), say("adminOvLastWeek"), say("adminOvChange")]} rows={waysOf(group).map((one) => [say(WAY_WORDS[one.way]), one.now, one.before, signed(one.now - one.before)])} />,
        how: "adminHowWays", asks: [["journeyWays", "adminOvWays"]],
      };
    }
    if (kind === "days") {
      const [now, before] = [group.weeks[0]!, group.weeks[1]!];
      return {
        title: say("adminOvDays"), says: say("adminOvDaysDetails"),
        body: <Table heads={[say("adminOvDaysHead"), say("adminOvThisWeek"), say("adminOvShare"), say("adminOvLastWeek")]} rows={now.days.map((people, i) => [i + 1, people, asShare(share(people, now.took)), before.days[i]!])} />,
        how: "adminHowTookPart", asks: [["journeyWeeks", "adminOvDays"]],
      };
    }
    if (kind === "busy") {
      const times = timesOf(group, span), all = times.reduce((total, one) => total + one, 0);
      const top = times.map((acts, at) => ({ acts, at })).filter((one) => one.acts > 0).sort((one, two) => two.acts - one.acts).slice(0, 5);
      return {
        title: say("adminOvBusy"), says: say("adminOvBusyDetails"),
        body: (
          <>
            {top.length > 0 ? <><h3>{say("adminOvBusyTop")}</h3><Table heads={[say("adminOvDayHead"), say("adminOvTimeHead"), say("adminOvActsHead")]} rows={top.map((one) => [speak.weekday(Math.floor(one.at / 8)), speak.hours(one.at % 8), one.acts])} /></> : null}
            <h3>{say("adminOvByDay")}</h3>
            <Table heads={["", say("adminOvActsHead"), say("adminOvShare")]} rows={Array.from({ length: 7 }, (_, at) => {
              const acts = times.slice(at * 8, at * 8 + 8).reduce((total, one) => total + one, 0);
              return [speak.weekday(at), acts, asShare(share(acts, all))];
            })} />
          </>
        ),
        how: "adminHowBusy", asks: [["journeyTimes", "adminOvBusy"]],
      };
    }
    return null;
  }

  function workDetails(from: ApiAdminTotals, tile: WorkTile): Details {
    const [name, meaning] = WORK_WORDS[tile], { now, days, inWords } = workNumbers(from, tile, locale);
    const beside = (at: number) => { const one = from.work.days[at]!; return tile === "none" ? one.saves : tile === "replies" ? one.replies : null; };
    const whole = from.work.days.reduce((total, _one, at) => total + (beside(at) ?? 0), 0);
    return {
      title: say(name), says: say(meaning),
      body: (
        <>
          <Facts facts={[[say("adminOvThisWeek"), now],
            ...(tile === "line" ? [[say("adminOvSlowest"), from.work.lineP90Ms === null ? "–" : formatDuration(from.work.lineP90Ms, locale)] as const] : []),
            ...(tile === "none" ? [[say("adminOvSavesOwed"), whole] as const] : []), ...(tile === "replies" ? [[say("adminOvRepliesAsked"), whole] as const] : []),
            ...(tile === "failed" && running ? [[say("adminOvLateNow"), running.waiting.overdue] as const] : [])]} />
          <h3>{say("adminOvSevenDays")}</h3>
          <Table heads={[say("adminOvDayHead"), say(name), ...(tile === "none" ? [say("adminOvSavesOwed")] : tile === "replies" ? [say("adminOvRepliesAsked")] : [])]}
            rows={from.work.days.map((one, at) => [dayName(one.day), inWords(days[at]!), ...(beside(at) === null ? [] : [beside(at)!])]).reverse()} />
        </>
      ),
      ...(tile === "none" ? { notes: [say("adminOvWorkNoneNote")] } : {}),
      how: "adminHowWork", people: tile !== "failed", asks: [[tile === "line" ? "lineDays" : "workDays", name]],
    };
  }

  function totalsDetails(from: ApiAdminTotals): Details {
    const { opened, inspirations, chats, mcp, weekReadings, guests } = from;
    const row = (name: Words, ...values: Array<number | null | "">): Cell[] => [say(name), ...values.map((value) => value ?? "–")];
    return {
      title: say("adminOvTotals"), says: say("adminOvTotalsDetails"),
      body: (
        <>
          <h3>{say("adminOvOpened")}</h3>
          <Table heads={["", say("adminOvPeopleHead")]} rows={[row("adminKpiYesterday", opened.yesterday), row("adminKpiThisWeek", opened.week), row("adminKpiActiveMonth", opened.month), row("adminKpiTotalUsers", from.accounts)]} />
          <p className="waka-adm-details-note" data-opened-since>{from.openedSince ? fill("adminActiveSince", { day: from.openedSince }) : say("adminActiveUnrecorded")}</p>
          <h3>{say("adminOvKeptAndSaid")}</h3>
          <Table heads={["", say("adminKpiThisWeek"), say("adminKpiAllTime")]} rows={[
            row("adminKpiSavedInspirations", inspirations.week, inspirations.total), row("adminOvMessages", chats.messagesWeek, chats.totalMessages),
            row("adminOvChatters", chats.peopleWeek, ""), row("adminOvMedian", chats.medianPerPerson, ""),
            row("adminOvReadingsGiven", weekReadings.given, ""), row("adminOvReadingsAnswered", weekReadings.answered, ""), row("adminOvPutRight", from.putRight, "")]} />
          <h3>{say("adminOvMcp")}</h3>
          <Table heads={["", say("adminKpiActiveMonth")]} rows={[row("adminOvPeopleHead", mcp.peopleMonth), row("adminOvMcpReads", mcp.readsMonth)]} />
          {guests ? (
            <>
              <h3>{say("adminOvGuests")}</h3>
              <Table heads={["", say("adminOvNow")]} rows={[row("adminOvGuestsLive", guests.live), row("adminOvGuestsWithSaves", guests.withSaves), row("adminKpiSavedInspirations", guests.saves), row("adminOvGuestsYesterday", guests.startedYesterday)]} />
            </>
          ) : null}
        </>
      ),
      how: "adminHowTotals",
      asks: [["accounts", "adminKpiTotalUsers"], ["opened", "adminOvOpened"], ["inspirations", "adminKpiSavedInspirations"], ["chats", "adminOvMessages"], ["mcp", "adminOvMcp"],
        ["weekReadings", "adminOvWeekReadings"], ["putRight", "adminOvPutRight"], ["guests", "adminOvGuests"]],
    };
  }

  const details = told();
  if (!details) return null;
  const scope = kind === "totals" || kind === "work" ? null
    : [...(programsOn ? [say(who === "all" ? "adminOvEveryone" : who === "program" ? "adminOvInProgram" : "adminOvNoProgram")] : []), fill("adminOvWeeks", { count: span })].join(" · ");
  const leave = () => (details.back ? open(details.back) : close());
  return createPortal(
    <div className="waka-adm-query-veil waka-adm-details-veil" onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <DialogSurface className="waka-adm-query waka-adm-details" aria-label={details.title} focusFirst={false} onClose={close} data-admin-details={kind}>
        <SurfaceHeader locale={locale} back={{ kind: details.back ? "back" : "close", onBack: leave }} title={details.title} className="waka-adm-query-head" />
        <div key={what} className="waka-adm-query-body waka-adm-details-body">
          {scope ? <p className="waka-adm-card-meta" data-details-scope>{scope}</p> : null}
          <p>{details.says}</p>
          {details.body}
          {details.notes?.map((note) => <p key={note} className="waka-adm-details-note">{note}</p>)}
          <footer>
            <span>{say("adminOvHowCounted")}</span>
            <CardQuery locale={locale} title={details.asks.length === 1 ? details.asks[0]![1] : "adminOvTotals"} how={details.how} asks={details.asks}
              from={[kind === "totals" || kind === "work" ? totals : journey]} people={details.people ?? true} />
          </footer>
        </div>
      </DialogSurface>
    </div>,
    document.body,
  );
}
