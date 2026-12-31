/**
 * THE CHARTS OF THE CONSOLE'S OVERVIEW (goal `admin-console`). Each draws numbers
 * that `lib/admin-journey.ts` worked out, and decides nothing.
 *
 * WHAT A MARK SAYS UNDER THE POINTER is in `data-tip`, and what it opens when it
 * is pressed is in `data-open`; `AdminOverview` reads both, once for the page.
 * Everything a press on a mark opens can also be reached from its card's own
 * button, which is what a keyboard and a screen reader use.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import type { Flow, Habit } from "../../lib/admin-journey";

export type Mark = "blue" | "green" | "amber" | "violet" | "rose" | "grey";
export const ink = (mark: Mark) => `var(--adm-mark-${mark})`;
const paint = (mark: Mark, opacity?: number): CSSProperties => ({ fill: ink(mark), ...(opacity === undefined ? {} : { opacity }) });
const tip = (text: string, open?: string) => ({ "data-tip": text, ...(open ? { "data-open": open } : {}) });
export const asShare = (share: number | null) => (share === null ? "–" : `${share}%`);

/** As wide as its place, drawn again when that changes. */
function useWidth<T extends HTMLElement>(): [RefObject<T>, number] {
  const place = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useLayoutEffect(() => {
    const node = place.current;
    if (!node) return;
    const read = () => { if (node.clientWidth > 0) setWidth(node.clientWidth); };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const seen = new ResizeObserver(read);
    seen.observe(node);
    return () => seen.disconnect();
  }, []);
  return [place, width];
}

export function Legend({ items }: { items: ReadonlyArray<readonly [string, Mark]> }): JSX.Element {
  return (
    <ul className="waka-adm-legend">
      {items.map(([label, mark]) => <li key={label}><i style={{ background: ink(mark) }} />{label}</li>)}
    </ul>
  );
}

export function TrendLine({ values }: { values: ReadonlyArray<number | null> }): JSX.Element {
  const known = values.filter((value): value is number => value !== null);
  const low = Math.min(...known), high = Math.max(...known);
  const at = (value: number, i: number) => `${1 + (i * 116) / Math.max(1, values.length - 1)},${26 - ((value - low) / (high - low || 1)) * 22}`;
  return (
    <svg className="waka-adm-trendline" viewBox="0 0 118 30" preserveAspectRatio="none" aria-hidden="true">
      {known.length > 1 ? <polyline points={values.flatMap((value, i) => (value === null ? [] : [at(value, i)])).join(" ")} vectorEffect="non-scaling-stroke" /> : null}
    </svg>
  );
}

export interface Point { value: number | null; label: string; tip: string }

export function MainChart({ points, percent, label }: { points: readonly Point[]; percent: boolean; label: string }): JSX.Element {
  const [place, width] = useWidth<HTMLDivElement>();
  const height = 264, left = 42, right = 32, top = 16, foot = 28;
  const most = Math.max(...points.map((point) => point.value ?? 0), 1);
  const step = percent ? 25 : [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((size) => most / size <= 5) ?? 10_000;
  const high = percent ? 100 : Math.ceil(most / step) * step;
  const x = (i: number) => left + (i * (width - left - right)) / Math.max(1, points.length - 1);
  const y = (value: number) => height - foot - (value / high) * (height - top - foot);
  const drawn = points.flatMap((point, i) => (point.value === null ? [] : [{ i, value: point.value }]));
  const line = drawn.map(({ i, value }) => `${x(i)},${y(value)}`);
  const each = (width - left - right) / Math.max(1, points.length - 1);
  /* A date is up to 60 wide: some are left out before two touch, and never the last. */
  const every = Math.ceil(64 / each);
  return (
    <div ref={place} className="waka-adm-plot">
      <svg width={width} height={height} role="img" aria-label={label}>
        {Array.from({ length: high / step + 1 }, (_, i) => i * step).map((value) => (
          <g key={value}>
            <line className="waka-adm-rule" x1={left} x2={width - right} y1={y(value)} y2={y(value)} />
            <text x={left - 8} y={y(value) + 4} textAnchor="end">{value}{percent ? "%" : ""}</text>
          </g>
        ))}
        {points.map((point, i) => ((points.length - 1 - i) % every === 0
          ? <text key={point.label} x={x(i)} y={height - 7} textAnchor="middle">{point.label}</text> : null))}
        {drawn.length > 1 ? (
          <>
            <path d={`M${x(drawn[0]!.i)},${y(0)}L${line.join("L")}L${x(drawn.at(-1)!.i)},${y(0)}Z`} style={paint("blue", 0.14)} />
            <path d={`M${line.join("L")}`} className="waka-adm-line" />
          </>
        ) : null}
        {drawn.map(({ i, value }) => <circle key={i} className="waka-adm-dot-ring" cx={x(i)} cy={y(value)} r={i === points.length - 1 ? 5 : 3.5} />)}
        {points.map((point, i) => <rect key={point.label} className="waka-adm-hit" x={x(i) - each / 2} y={0} width={each} height={height} {...tip(point.tip)} />)}
      </svg>
    </div>
  );
}

export function StayCurve({ everybody, each, label, tipOf }: {
  everybody: ReadonlyArray<{ here: number; of: number; share: number | null }>;
  each: ReadonlyArray<ReadonlyArray<number>>;
  label: string;
  tipOf: (week: number) => string;
}): JSX.Element {
  const [place, width] = useWidth<HTMLDivElement>();
  const height = 264, left = 42, right = 46, top = 14, foot = 28;
  const x = (i: number) => left + (i * (width - left - right)) / Math.max(1, everybody.length - 1);
  const y = (share: number) => height - foot - (share / 100) * (height - top - foot);
  const path = (shares: readonly number[]) => `M${shares.map((share, i) => `${x(i)},${y(share)}`).join("L")}`;
  const last = everybody.at(-1);
  return (
    <div ref={place} className="waka-adm-plot">
      <svg width={width} height={height} role="img" aria-label={label}>
        {[0, 50, 100].map((share) => (
          <g key={share}>
            <line className="waka-adm-rule" x1={left} x2={width - right} y1={y(share)} y2={y(share)} />
            <text x={left - 8} y={y(share) + 4} textAnchor="end">{share}%</text>
          </g>
        ))}
        {each.map((shares, i) => (shares.length > 1 ? <path key={i} d={path(shares)} className="waka-adm-line-thin" /> : null))}
        {everybody.length > 1 ? <path d={path(everybody.map((one) => one.share ?? 0))} className="waka-adm-line waka-adm-line--thick" /> : null}
        {everybody.map((one, i) => (
          <g key={i}>
            <circle className="waka-adm-dot-ring" cx={x(i)} cy={y(one.share ?? 0)} r={4} />
            <text x={x(i)} y={height - 7} textAnchor="middle">{i + 1}</text>
            <rect className="waka-adm-hit" x={x(i) - 14} y={0} width={28} height={height} {...tip(tipOf(i))} />
          </g>
        ))}
        {last ? <text className="waka-adm-strong" x={x(everybody.length - 1) + 9} y={y(last.share ?? 0) + 4}>{asShare(last.share)}</text> : null}
      </svg>
    </div>
  );
}

/** From joining to the second week: who went on at each step, who left there, and which of either came back. */
export function FlowChart({ flow, label, words }: {
  flow: Flow;
  label: string;
  words: { steps: readonly string[]; stops: readonly string[]; back: string; gone: string; of: (part: number, of: number) => string };
}): JSX.Element {
  const [place, width] = useWidth<HTMLDivElement>();
  const height = 318, node = 12, top = 26, tall = height - 98;
  const each = tall / Math.max(1, flow.joined);
  const x = (i: number) => 2 + (i * (width - 142)) / 4;
  const floor = top + tall;
  /* Where the people who left are drawn: under the ones who went on, the first of them lowest. */
  const leftAt: number[] = [];
  let low = floor + 62;
  for (let i = 0; i < 3; i++) { low -= flow.stops[i]!.people * each + (i ? 20 : 0); leftAt.push(low); }
  const gone = flow.joined - flow.cameBack, goneAt = floor + 62 - gone * each;
  const band = (from: [number, number], to: [number, number], people: number, mark: Mark, opacity: number, text: string, open?: string) => {
    if (people === 0) return null;
    const middle = (from[0] + to[0]) / 2, thick = people * each;
    return <path key={text} style={paint(mark, opacity)} {...tip(text, open)}
      d={`M${from[0]},${from[1]}C${middle},${from[1]} ${middle},${to[1]} ${to[0]},${to[1]}V${to[1] + thick}C${middle},${to[1] + thick} ${middle},${from[1] + thick} ${from[0]},${from[1] + thick}Z`} />;
  };
  const bar = (at: number, y: number, people: number, mark: Mark, text: string) =>
    <rect key={`bar ${text}`} x={at} y={y} width={node} height={Math.max(people * each, 2)} rx={3} style={paint(mark)} {...tip(text)} />;
  let backTaken = 0, goneTaken = 0;
  return (
    <div className="waka-adm-sideways">
      <div ref={place} className="waka-adm-plot waka-adm-plot--flow">
        <svg width={width} height={height} role="img" aria-label={label}>
          {[0, 1, 2].map((i) => {
            const stop = flow.stops[i]!, on = flow.steps[i + 1]!;
            return [
              band([x(i) + node, top], [x(i + 1), top], on, "blue", 0.32, `${words.steps[i]} → ${words.steps[i + 1]}\n${words.of(on, flow.steps[i]!)}`),
              band([x(i) + node, top + on * each], [x(i + 1), leftAt[i]!], stop.people, "rose", 0.42, `${words.stops[i]}\n${words.of(stop.people, flow.steps[i]!)}`, `stop:${i}`),
            ];
          })}
          {[3, 2, 1, 0].map((i) => {
            const stop = flow.stops[i]!, from: [number, number] = [x(i === 3 ? 3 : i + 1) + node, i === 3 ? top : leftAt[i]!];
            const lost = stop.people - stop.cameBack;
            const both = [
              band(from, [x(4), top + backTaken * each], stop.cameBack, "green", 0.42, `${words.stops[i]}, ${words.back}\n${words.of(stop.cameBack, stop.people)}`, `stop:${i}`),
              band([from[0], from[1] + stop.cameBack * each], [x(4), goneAt + goneTaken * each], lost, "grey", 0.38, `${words.stops[i]}, ${words.gone}\n${words.of(lost, stop.people)}`, `stop:${i}`),
            ];
            backTaken += stop.cameBack; goneTaken += lost;
            return both;
          })}
          {flow.steps.map((people, i) => (
            <g key={i}>
              {bar(x(i), top, people, "blue", `${words.steps[i]}: ${people}`)}
              <text className="waka-adm-soft" x={x(i)} y={16}>{words.steps[i]} <tspan className="waka-adm-strong">{people}</tspan></text>
            </g>
          ))}
          {[0, 1, 2].map((i) => (flow.stops[i]!.people > 0 ? (
            <g key={i}>
              {bar(x(i + 1), leftAt[i]!, flow.stops[i]!.people, "rose", `${words.stops[i]}: ${flow.stops[i]!.people}`)}
              <text className="waka-adm-strong" x={x(i + 1) + node / 2} y={leftAt[i]! - 5} textAnchor="middle">−{flow.stops[i]!.people}</text>
            </g>
          ) : null))}
          {bar(x(4), top, flow.cameBack, "green", `${words.back}: ${flow.cameBack}`)}
          {bar(x(4), goneAt, gone, "grey", `${words.gone}: ${gone}`)}
          {([[top + (flow.cameBack * each) / 2, words.back, flow.cameBack], [goneAt + (gone * each) / 2, words.gone, gone]] as const).map(([y, name, people]) => (
            <g key={name}>
              <text className="waka-adm-soft" x={x(4) + node + 10} y={y - 2}>{name}</text>
              <text className="waka-adm-big" x={x(4) + node + 10} y={y + 20}>{flow.joined ? Math.round((people / flow.joined) * 100) : 0}%</text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

export interface GrowthWeek { label: string; stayed: number; fresh: number; back: number; quiet: number; tip: string; open: string }
export function GrowthBars({ weeks }: { weeks: readonly GrowthWeek[] }): JSX.Element {
  const above = Math.max(...weeks.map((week) => week.stayed + week.fresh + week.back), 1), below = Math.max(...weeks.map((week) => week.quiet), 1);
  const each = Math.min(136 / above, 40 / below);
  const part = (people: number, mark: Mark) => (people > 0 ? <i style={{ height: people * each, background: ink(mark) }} /> : null);
  return (
    <div className="waka-adm-growth" data-weeks={weeks.length}>
      {weeks.map((week, i) => (
        <div key={week.label} {...tip(week.tip, week.open)}>
          <div className="waka-adm-growth-up"><b>{week.stayed + week.fresh + week.back}</b>{part(week.back, "violet")}{part(week.fresh, "green")}{part(week.stayed, "blue")}</div>
          <div className="waka-adm-growth-down">{part(week.quiet, "rose")}</div>
          {/* Dates too close to read are left out: which ones, by how many there are and how wide the page is. */}
          <span data-every={[4, 2, 1].find((step) => (weeks.length - 1 - i) % step === 0)}>{week.label}</span>
        </div>
      ))}
    </div>
  );
}

const heat = (part: number): CSSProperties => ({ background: `color-mix(in srgb, ${ink("blue")} ${Math.round(6 + part * 90)}%, var(--adm-card))` });

/** `cells` in lines, each with its own name; an empty place is one that has no number yet. */
export function HeatGrid({ heads, rows, low = false }: { heads: readonly ReactNode[]; rows: ReadonlyArray<{ name: string; cells: ReadonlyArray<{ part: number; tip: string } | null> }>; low?: boolean }): JSX.Element {
  return (
    <div className={`waka-adm-heat${low ? " waka-adm-heat--low" : ""}`} style={{ gridTemplateColumns: `auto repeat(${heads.length}, minmax(0, 1fr))` }}>
      <span />
      {heads.map((head, i) => <span key={i} className="waka-adm-heat-head">{head}</span>)}
      {rows.flatMap((row) => [
        <span key={row.name}>{row.name}</span>,
        ...row.cells.map((cell, i) => (cell ? <i key={`${row.name} ${i}`} style={heat(cell.part)} {...tip(cell.tip)} /> : <span key={`${row.name} ${i}`} />)),
      ])}
    </div>
  );
}

export function HabitDots({ habits, name, tipOf, label }: { habits: readonly Habit[]; name: (habit: Habit) => string; tipOf: (habit: Habit) => string; label: string }): JSX.Element {
  const [place, width] = useWidth<HTMLDivElement>();
  const each = 36, height = habits.length * each + 26, left = 132;
  const x = (share: number) => left + (share / 100) * (width - left - 24);
  const best = habits.find((one) => !one.few && (one.gap ?? 0) > 0);
  return (
    <div ref={place} className="waka-adm-plot">
      <svg width={width} height={height} role="img" aria-label={label}>
        {[0, 25, 50, 75, 100].map((share) => (
          <g key={share}>
            <line className="waka-adm-rule" x1={x(share)} x2={x(share)} y1={4} y2={height - 24} />
            <text x={x(share)} y={height - 6} textAnchor="middle">{share}%</text>
          </g>
        ))}
        {habits.map((one, i) => {
          const y = i * each + 21, first = one === best;
          return (
            <g key={one.habit}>
              <g opacity={one.few ? 0.38 : 1}>
                <text className={first ? "waka-adm-strong" : "waka-adm-soft"} x={0} y={y + 4}>{name(one)}</text>
                {one.didBack !== null && one.notBack !== null
                  ? <line x1={x(one.notBack)} x2={x(one.didBack)} y1={y} y2={y} style={{ stroke: first ? ink("blue") : ink("grey"), strokeWidth: first ? 6 : 4 }} /> : null}
                {one.notBack !== null ? <circle cx={x(one.notBack)} cy={y} r={6} className="waka-adm-dot-not" /> : null}
                {one.didBack !== null ? <circle cx={x(one.didBack)} cy={y} r={first ? 9 : 7} style={paint("blue")} /> : null}
              </g>
              <rect className="waka-adm-hit" x={0} y={y - 18} width={width} height={each} {...tip(tipOf(one), `habit:${one.habit}`)} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface LandRow { name: string; open: string; share: number | null; parts: ReadonlyArray<{ count: number; mark: Mark; tip: string }> }
export function LandBars({ rows }: { rows: readonly LandRow[] }): JSX.Element {
  return (
    <div className="waka-adm-land">
      {rows.map((row) => (
        <div key={row.open} className="waka-adm-land-row" data-open={row.open}>
          <span>{row.name}</span>
          <div>{row.parts.map((part) => (part.count > 0 ? <i key={part.tip} style={{ flex: part.count, background: ink(part.mark) }} {...tip(part.tip)} /> : null))}</div>
          <b>{asShare(row.share)}</b>
        </div>
      ))}
    </div>
  );
}

export function BarRows({ rows }: { rows: ReadonlyArray<{ name: string; value: number; tip: string }> }): JSX.Element {
  const most = Math.max(...rows.map((row) => row.value), 1);
  return (
    <div className="waka-adm-rows">
      {rows.map((row) => (
        <div key={row.name} {...tip(row.tip)}><span>{row.name}</span><div><i style={{ width: `${(row.value / most) * 100}%` }} /></div><b>{row.value}</b></div>
      ))}
    </div>
  );
}

export function Columns({ columns }: { columns: ReadonlyArray<{ name: string; value: number; tip: string }> }): JSX.Element {
  const most = Math.max(...columns.map((column) => column.value), 1);
  return (
    <div className="waka-adm-columns">
      {columns.map((column) => <div key={column.name} {...tip(column.tip)}><b>{column.value}</b><i style={{ height: (column.value / most) * 128 }} /><span>{column.name}</span></div>)}
    </div>
  );
}

/** Seven small bars beside a number. */
export function DayBars({ values }: { values: ReadonlyArray<number | null> }): JSX.Element {
  const most = Math.max(...values.map((value) => value ?? 0), 1);
  return <span className="waka-adm-daybars" aria-hidden="true">{values.map((value, i) => <i key={i} style={{ height: Math.max(2, ((value ?? 0) / most) * 26) }} />)}</span>;
}
