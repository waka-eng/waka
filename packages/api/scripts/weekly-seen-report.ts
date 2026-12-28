/**
 * The weekly "that's me" reading (`src/lib/seen-evaluation.ts`): verdicts,
 * the post-save question and its holdout, time to the first "true", and, when the
 * founder's files are given, judge kappas and lineup tests. Read-only; no
 * env file is loaded; no save's words are read or printed. It also sets today's
 * order of home's lines beside the order by what lands (docs/what-lands.md).
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/weekly-seen-report.ts \
 *     [--to 2026-12-07] [--group <group uuid>] [--labels labels.csv] [--lineups lineups.csv] [--twin-labels twins.csv] [--out report.md]
 *
 * labels.csv: id,founder,<judge>,...  (each cell seen | generic | wrong)
 * lineups.csv: design,hits,trials
 * twins.csv: the file `scripts/twin-labels.ts` wrote, its verdict column filled
 */
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

import { judgeKappas, lineupResults, readSeenWeek, renderSeenReport } from "../src/lib/seen-evaluation.js";
import { readLandingReport } from "../src/lib/line-landing-report.js";
import { joinTwinOutcomes, twinLabelVerdict } from "../src/lib/twin-labels.js";

const { values } = parseArgs({ options: {
  to: { type: "string" }, group: { type: "string" }, labels: { type: "string" }, lineups: { type: "string" }, "twin-labels": { type: "string" }, out: { type: "string" }, help: { type: "boolean" },
} });
if (values.help) {
  console.log("weekly-seen-report [--to YYYY-MM-DD] [--group <group uuid>] [--labels labels.csv] [--lineups lineups.csv] [--twin-labels twins.csv] [--out report.md]\nRequires explicit DB_CONNECTION_URL. Read-only connection. Prints ids-free counts only.");
} else {
  if (!process.env.DB_CONNECTION_URL) throw new Error("Set DB_CONNECTION_URL explicitly; no env file is loaded");
  const to = values.to ? new Date(`${values.to}T00:00:00Z`) : new Date();
  if (Number.isNaN(to.getTime())) throw new Error("--to must be YYYY-MM-DD");
  if (values.group && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(values.group)) throw new Error("--group must be a group's uuid");
  const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  const client = postgres(process.env.DB_CONNECTION_URL, { max: 1, prepare: false, connection: { default_transaction_read_only: true } });
  try {
    const db = drizzle(client);
    const week = await readSeenWeek(db, from, to, { groupId: values.group });
    const report = renderSeenReport(week, {
      landing: await readLandingReport(db as never, to, { groupId: values.group }),
      judges: values.labels ? judgeKappas(readFileSync(values.labels, "utf8")) : undefined,
      lineups: values.lineups ? lineupResults(readFileSync(values.lineups, "utf8")) : undefined,
      twins: values["twin-labels"] ? await joinTwinOutcomes(db, twinLabelVerdict(readFileSync(values["twin-labels"], "utf8"))) : undefined,
    });
    if (values.out) writeFileSync(values.out, report); else process.stdout.write(report);
  } finally {
    await client.end();
  }
}
