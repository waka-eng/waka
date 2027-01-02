/**
 * THE PULSE OF WAKA (goal `admin-console`): how many there are, who opens it, what
 * they keep and say, day by day, and how deep it goes. Then the first day, the
 * guests, and what people say of WAKA's words.
 *
 * Everybody, whatever is chosen for the charts between the two (`AdminOverview`).
 * Each card has the query that counted it.
 */
import { lazy, Suspense, type ReactNode } from "react";

import { allOf, answersIn, groupOf, share } from "../../lib/admin-journey";
import type { AnalyticsCount, ApiAdminJourney, ApiAdminTotals, ApiAnalyticsAsked } from "../../lib/api/admin-analytics";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { SurfaceBoundary } from "../SurfaceBoundary";
import { ADM_DOT_CLASS, MeterBar, type AdminTone } from "./AdminChartPrimitives";
import { CardQuery, type CardQueries } from "./AdminQuery";

const ActivityChart = lazy(() => import("./AdminCharts").then((m) => ({ default: m.ActivityChart })));

type Words = Parameters<typeof t>[1];
type Totals = ApiAdminTotals & ApiAnalyticsAsked;
const DAY = 86_400_000;
const daysBefore = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
const count = (value: AnalyticsCount) => (value === null ? "–" : String(value));

function PulseCard({ id, title, tone, meta, query, locale, children }: {
  id: string; title: string; tone?: AdminTone; meta?: string; query: CardQueries; locale: SupportedLocale; children: ReactNode;
}): JSX.Element {
  return (
    <article className={`waka-adm-card${tone ? ` ${CARD_CLASS[tone]}` : ""}`} data-pulse={id}>
      <div className="waka-adm-card-head">
        <h3 className="waka-adm-card-title">
          {tone ? <i className={`waka-adm-dot ${ADM_DOT_CLASS[tone]}`} aria-hidden="true" /> : null}
          {title}
        </h3>
        <span className="waka-adm-card-aside">
          {meta ? <span className="waka-adm-card-meta">{meta}</span> : null}
          <CardQuery locale={locale} {...query} />
        </span>
      </div>
      {children}
    </article>
  );
}
const CARD_CLASS: Record<AdminTone, string> = {
  blue: "waka-adm-card--blue", emerald: "waka-adm-card--emerald", amber: "waka-adm-card--amber", violet: "waka-adm-card--violet", cyan: "waka-adm-card--cyan",
  rose: "", silver: "",
};
const NUMBER_CLASS: Partial<Record<AdminTone, string>> = {
  blue: "waka-adm-kpi-num--blue", emerald: "waka-adm-kpi-num--emerald", amber: "waka-adm-kpi-num--amber", violet: "waka-adm-kpi-num--violet", cyan: "waka-adm-kpi-num--cyan",
};

function Big({ value, tone, children }: { value: AnalyticsCount; tone: AdminTone; children?: ReactNode }): JSX.Element {
  return <div className="waka-adm-kpi-row"><span className={`waka-adm-kpi-num ${NUMBER_CLASS[tone] ?? ""}`}>{count(value)}</span>{children}</div>;
}
function Lines({ lines, children }: { lines: ReadonlyArray<readonly [name: string, value: string]>; children?: ReactNode }): JSX.Element {
  return (
    <div className="waka-adm-stack-sm">
      {lines.map(([name, value]) => <div key={name} className="waka-adm-kv"><span className="waka-adm-kv-label">{name}</span><span className="waka-adm-kv-val">{value}</span></div>)}
      {children}
    </div>
  );
}
/** One step of a way down: its name, how much of the whole got there, and the count. The first day's steps have no colour to be known by. */
function Step({ name, part, of, tone, beside, first = false }: { name: string; part: number; of: number; tone: AdminTone; beside?: string; first?: boolean }): JSX.Element {
  const reached = share(part, of);
  return (
    <div className={first ? "waka-adm-funnel-row" : "waka-adm-layer-row"}>
      <span className="waka-adm-kv-label">{first ? null : <i className={`waka-adm-dot ${ADM_DOT_CLASS[tone]}`} aria-hidden="true" />}{name}</span>
      <MeterBar valuePct={reached} tone={tone} tall />
      <span className="waka-adm-funnel-val">
        {part}{reached === null ? null : <span className="waka-adm-card-meta"> ({reached}%)</span>}{beside ? <span className="waka-adm-card-meta"> · {beside}</span> : null}
      </span>
    </div>
  );
}

export function AdminPulse({ totals, days, locale }: { totals: Totals; days: { from: string; to: string }; locale: SupportedLocale }): JSX.Element {
  const say = (key: Words) => t(locale, key);
  const fill = (key: Words, values: Parameters<typeof formatMessage>[2]) => formatMessage(locale, key, values);
  const { opened, openedSince: since, layers, chats, inspirations } = totals;
  /* A week that began before openings were written down is no share of anybody. */
  const wholeWeek = since !== null && since <= days.from, wholeMonth = since !== null && since <= daysBefore(days.to, 27);
  const activeShare = wholeWeek && opened.week !== null ? share(opened.week, totals.accounts) : null;
  const sinceNote = since ? fill("adminActiveSince", { day: since }) : say("adminActiveUnrecorded");

  return (
    <>
      <div className="waka-adm-grid-4">
        <PulseCard id="users" locale={locale} tone="blue" title={say("adminKpiTotalUsers")} meta={say("adminKpiAllTime")}
          query={{ title: "adminKpiTotalUsers", how: "adminHowUsers", from: [totals], asks: [["accounts", "adminKpiTotalUsers"], ...(totals.guests ? [["guests", "adminGuestsTitle"] as const] : [])] }}>
          <Big value={totals.accounts} tone="blue" />
          <Lines lines={[
            [say("adminAnalyticsNewWeek"), count(totals.newAccounts.week)], [say("adminAnalyticsNewYesterday"), count(totals.newAccounts.yesterday)],
            ...(totals.guests ? [[say("adminKpiGuestsLive"), count(totals.guests.live)] as const] : [])]} />
        </PulseCard>
        <PulseCard id="active" locale={locale} tone="emerald" title={say("adminKpiActiveUsers")} meta={say("adminKpiThisWeek")}
          query={{ title: "adminKpiActiveUsers", how: "adminHowActive", from: [totals], asks: [["opened", "adminKpiActiveUsers"], ["activity", "adminKpiTookPart"]] }}>
          <Big value={opened.week} tone="emerald">
            {activeShare === null ? null : <span className="waka-adm-pill waka-adm-pill--emerald">{fill("adminKpiOfUsers", { pct: activeShare })}</span>}
          </Big>
          <Lines lines={[
            [say("adminAnalyticsActiveYesterday"), count(opened.yesterday)], [say("adminKpiActiveMonth"), count(opened.month)],
            [say("adminKpiReturningWeek"), count(totals.returning)], [say("adminKpiTookPart"), count(totals.tookPart)]]}>
            {wholeMonth ? null : <p className="waka-adm-card-meta" data-active-since>{sinceNote}</p>}
          </Lines>
        </PulseCard>
        <PulseCard id="saved" locale={locale} tone="amber" title={say("adminKpiSavedInspirations")} meta={say("adminKpiAllTime")}
          query={{ title: "adminKpiSavedInspirations", how: "adminHowSaved", from: [totals], asks: [["inspirations", "adminKpiSavedInspirations"], ["ownSaves", "adminAnalyticsOwnSavers"]] }}>
          <Big value={inspirations.total} tone="amber" />
          <Lines lines={[
            [say("adminKpiThisWeek"), count(inspirations.week)], [say("adminKpiYesterday"), count(inspirations.yesterday)],
            [say("adminAnalyticsOwnSavers"), count(totals.savers.people)], [say("adminAnalyticsMedianPerPerson"), count(totals.savers.middle)]]}>
            <p className="waka-adm-card-meta">{fill("adminKpiOwnVsLists", { own: inspirations.ownWeek, lists: inspirations.fromListsWeek })}</p>
          </Lines>
        </PulseCard>
        <PulseCard id="chats" locale={locale} tone="violet" title={say("adminKpiChatTitle")} meta={say("adminKpiThisWeek")}
          query={{ title: "adminKpiChatTitle", how: "adminHowChats", from: [totals], asks: [["chats", "adminKpiChatTitle"]] }}>
          <Big value={chats.messagesWeek} tone="violet"><span className="waka-adm-kpi-unit">{say("adminKpiMessagesUnit")}</span></Big>
          <Lines lines={[
            [say("adminKpiChattersWeek"), count(chats.peopleWeek)], [say("adminKpiMedianPerChatter"), count(chats.medianPerPerson)],
            [say("adminKpiTotalMessages"), count(chats.totalMessages)]]} />
        </PulseCard>
      </div>

      <div className="waka-adm-grid-2">
        <PulseCard id="activity" locale={locale} title={say("adminTrendTitle")}
          query={{ title: "adminTrendTitle", how: "adminHowTrend", from: [totals], asks: [["activity", "adminTrendTitle"]] }}>
          <SurfaceBoundary surface="activity chart">
            <Suspense fallback={<div className="waka-adm-trend-box" style={{ minHeight: 204 }} aria-busy="true" />}>
              <ActivityChart daily={totals.daily} weekly={totals.weekly} since={since} sinceNote={sinceNote} locale={locale} />
            </Suspense>
          </SurfaceBoundary>
        </PulseCard>
        <PulseCard id="layers" locale={locale} title={say("adminLayersTitle")}
          query={{ title: "adminLayersTitle", how: "adminHowLayers", from: [totals], asks: [["layers", "adminLayersTitle"], ["mcp", "adminLayerMcp"]] }}>
          <p className="waka-adm-sub">{say("adminLayersSub")}</p>
          <div className="waka-adm-layers">
            <Step name={say("adminLayer1")} part={layers.inspirations} of={totals.accounts} tone="amber" />
            <Step name={say("adminLayer2")} part={layers.signals} of={totals.accounts} tone="blue" beside={fill("adminLayerArtifactsSignals", { count: layers.activeSignals })} />
            <Step name={say("adminLayer3")} part={layers.topOfMind} of={totals.accounts} tone="violet" />
            <Step name={say("adminLayer4")} part={layers.principles} of={totals.accounts} tone="emerald" beside={fill("adminLayerArtifactsPrinciples", { count: layers.heldPrinciples })} />
            <div className="waka-adm-divider" aria-hidden="true" />
            <Step name={say("adminLayerMcp")} part={totals.mcp.peopleMonth} of={totals.accounts} tone="cyan" beside={fill("adminLayerArtifactsMcp", { count: totals.mcp.readsMonth })} />
          </div>
        </PulseCard>
      </div>
    </>
  );
}

export function AdminActivation({ totals, journey, days, locale }: {
  totals: Totals; journey: (ApiAdminJourney & ApiAnalyticsAsked) | null; days: { from: string; to: string }; locale: SupportedLocale;
}): JSX.Element {
  const say = (key: Words) => t(locale, key);
  const fill = (key: Words, values: Parameters<typeof formatMessage>[2]) => formatMessage(locale, key, values);
  const { firstDay, guests, weekReadings } = totals;
  /* The same answers the charts above are made of: one press counted once, and a no as a yes is. */
  const said = journey ? answersIn(groupOf(journey, "all"), [0]) : null;
  const all = said ? allOf(said) : 0;
  const words: ReadonlyArray<readonly [name: Words, count: number, dot: string, bar: string]> = said ? [
    ["adminAnalyticsTrue", said.me + said.moved + said.try, ADM_DOT_CLASS.emerald, "waka-adm-seg-true"], ["adminAnalyticsPartly", said.partly, ADM_DOT_CLASS.amber, "waka-adm-seg-partly"],
    ["adminOvSaidThink", said.think, ADM_DOT_CLASS.blue, "waka-adm-seg-think"], ["adminAnalyticsNotTrue", said.no, ADM_DOT_CLASS.rose, "waka-adm-seg-not"]] : [];
  const good = share((words[0]?.[1] ?? 0) + (words[1]?.[1] ?? 0), all), low = share(words[3]?.[1] ?? 0, all);

  return (
    <div className={guests ? "waka-adm-grid-3" : "waka-adm-grid-2"}>
      <PulseCard id="first-day" locale={locale} title={say("adminChartFirstDayFunnel")}
        query={{ title: "adminChartFirstDayFunnel", how: "adminHowFirstDay", from: [totals], asks: [["accounts", "adminChartFirstDayFunnel"]] }}>
        <p className="waka-adm-card-meta">{fill("adminFirstDayRange", { from: days.from, to: daysBefore(days.to, 1) })}</p>
        <div className="waka-adm-stack-sm">
          <Step first name={say("adminAnalyticsNewEarlier")} part={firstDay.joined} of={firstDay.joined} tone="blue" />
          <Step first name={say("adminAnalyticsFirstDaySaved")} part={firstDay.saved} of={firstDay.joined} tone="amber" />
          <Step first name={say("adminAnalyticsFirstDayLine")} part={firstDay.gotLine} of={firstDay.joined} tone="emerald" />
        </div>
      </PulseCard>
      {guests ? (
        <PulseCard id="guests" locale={locale} tone="cyan" title={say("adminGuestsTitle")}
          query={{ title: "adminGuestsTitle", how: "adminHowGuests", from: [totals], people: false, asks: [["guests", "adminGuestsTitle"]] }}>
          <Big value={guests.live} tone="cyan"><span className="waka-adm-kpi-unit">{say("adminGuestsUnit")}</span></Big>
          <Lines lines={[
            [say("adminGuestsWithSaves"), guests.live > 0 ? `${guests.withSaves} · ${share(guests.withSaves, guests.live)}%` : "0"],
            [say("adminGuestsTotalSaves"), count(guests.saves)], [say("adminGuestsStartedYesterday"), count(guests.startedYesterday)]]}>
            <MeterBar valuePct={share(guests.withSaves, guests.live)} tone="cyan" />
          </Lines>
        </PulseCard>
      ) : null}
      <PulseCard id="truth" locale={locale} title={say("adminChartTruthfulness")} meta={say("adminKpiThisWeek")}
        query={{
          title: "adminChartTruthfulness", how: "adminHowTruth", from: [journey, totals],
          asks: [["journeyAnswers", "adminChartTruthfulness"], ["weekReadings", "adminAnalyticsWeekAnswered"], ["putRight", "adminAnalyticsPutRight"]],
        }}>
        {said === null ? <p className="waka-adm-card-meta" role="status">{say("consoleNumbersFailed")}</p> : good === null || low === null ? <p className="waka-adm-card-meta">{say("adminTruthNoAnswers")}</p> : (
          <>
            <div className="waka-adm-actions">
              <span className={`waka-adm-pill ${good >= 60 ? "waka-adm-pill--emerald" : "waka-adm-pill--amber"}`}>{fill("adminTruthTargetGood", { pct: good })}</span>
              <span className={`waka-adm-pill ${low <= 20 ? "waka-adm-pill--emerald" : "waka-adm-pill--rose"}`}>{fill("adminTruthTargetLow", { pct: low })}</span>
            </div>
            <div className="waka-adm-seg-bar" role="img" aria-label={words.map(([name, people]) => `${say(name)} ${share(people, all)}%`).join(", ")}>
              {words.map(([name, people, , bar]) => (people > 0 ? <div key={name} className={bar} style={{ flexGrow: people }} /> : null))}
            </div>
            <div className="waka-adm-seg-legend">
              {words.map(([name, people, dot]) => <span key={name}><i className={`waka-adm-dot ${dot}`} aria-hidden="true" />{say(name)}: {people} ({share(people, all)}%)</span>)}
            </div>
          </>
        )}
        <div className="waka-adm-well">
          <Lines lines={[[`${say("adminAnalyticsWeekAnswered")} / ${say("adminAnalyticsWeekGiven")}`, `${weekReadings.answered} / ${weekReadings.given}`]]} />
          <MeterBar valuePct={share(weekReadings.answered, weekReadings.given)} gatePct={60} gateLabel={say("adminChartGate60")} tone="emerald" />
          <Lines lines={[[say("adminAnalyticsPutRight"), count(totals.putRight)]]} />
        </div>
      </PulseCard>
    </div>
  );
}
