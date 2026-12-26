/**
 * Pick your own of three (`src/lib/pick-of-three.ts`): a paper test of
 * whether a person can tell the line written from their saves from two
 * written the same way for somebody else. A test tool, not a screen.
 * No env file is loaded; nothing is written to the database; no model is
 * called.
 *
 * 1. Make the sheets (read-only connection):
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/pick-of-three.ts sheets \
 *     (--profiles <uuid>,<uuid>,... | --group <group uuid>) \
 *     --out <new folder for the sheets> --key <path for the key, outside that folder> \
 *     [--seed <any words>] [--foil-file foils.json] [--foils-from-participants]
 *
 *   Writes <out>/<CODE>.html per person (two pages: the pick, then the page
 *   handed over after the pick), <out>/all.html, and <out>/results.csv to
 *   fill in. The key goes only to --key. Sheets carry a random code and
 *   the lines; never a name, an address or an id.
 *
 *   Foils are about no real person: the pretend cohort's lines and the
 *   eval fixtures' readings. foils.json adds more of the same kind:
 *   [{ "locale": "ko-KR", "line": "..." }]. --foils-from-participants shows
 *   one participant's line to another; the founder has not ruled that this
 *   is allowed, and it is off unless asked for.
 *
 * 2. Read the filled-in results (no database):
 *
 *   npx tsx scripts/pick-of-three.ts readout --key <key path> --results results.csv [--cohort] [--out report.md]
 *
 *   results.csv: code,picked,answer   picked is 1, 2 or 3; answer is knew, new or not_true.
 *   Prints counts against the bars. --cohort applies the cohort bars and the floor of five.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

import * as schema from "../src/db/index.js";
import { isSupportedLocale } from "../src/lib/locales.js";
import { PRETEND_COHORT_LINES } from "../src/lib/pick-of-three-foils.js";
import { buildPickSheets, pickReadout, readOwnLines, readPickKey, readPickResults, renderPickReadout, renderPickSheets, resultsTemplate, type Foil } from "../src/lib/pick-of-three.js";
import { goodReadings } from "../test/fixtures/specific-readings.js";

const HELP = `pick-of-three sheets (--profiles <uuid>,... | --group <uuid>) --out <folder> --key <path> [--seed s] [--foil-file foils.json] [--foils-from-participants]
pick-of-three readout --key <path> --results results.csv [--cohort] [--out report.md]
sheets needs an explicit DB_CONNECTION_URL and opens it read-only. readout needs no database. No env file is loaded.`;

const CONSENT_WARNING = `
CONSENT. --foils-from-participants prints one participant's line on another
participant's sheet. The founder has NOT ruled that this is allowed. Use
these sheets only if every person in this run has agreed, in writing and
beforehand, that their line may be shown to the others. If not, stop, delete
the folder, and run again without the flag.
`;

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  profiles: { type: "string" }, group: { type: "string" }, out: { type: "string" }, key: { type: "string" }, seed: { type: "string" },
  "foil-file": { type: "string" }, "foils-from-participants": { type: "boolean" },
  results: { type: "string" }, cohort: { type: "boolean" }, help: { type: "boolean" },
} });
const command = positionals[0];

/** The foils that are nobody's: the pretend cohort, the eval fixtures, and the tester's own file. */
function pretendFoils(file: string | undefined): Foil[] {
  const pool: Foil[] = [
    ...PRETEND_COHORT_LINES.map((foil) => ({ ...foil, source: "pretend" as const })),
    ...goodReadings.map((fixture) => ({ id: `specific-readings/${fixture.id}`, locale: fixture.locale, line: fixture.reading, source: "pretend" as const })),
  ];
  if (file) {
    const added = JSON.parse(readFileSync(file, "utf8")) as Array<{ locale?: unknown; line?: unknown }>;
    if (!Array.isArray(added)) throw new Error("--foil-file must hold a JSON list of { locale, line }");
    added.forEach((entry, index) => {
      if (!isSupportedLocale(entry?.locale) || typeof entry.line !== "string" || !entry.line.trim()) throw new Error(`--foil-file entry ${index + 1} needs a locale (en-US or ko-KR) and a line`);
      pool.push({ id: `foil-file/${index + 1}`, locale: entry.locale, line: entry.line.trim(), source: "pretend" });
    });
  }
  return pool;
}

async function sheets() {
  if (!process.env.DB_CONNECTION_URL) throw new Error("Set DB_CONNECTION_URL explicitly; no env file is loaded");
  if (Boolean(values.profiles) === Boolean(values.group)) throw new Error("Give --profiles <uuid>,... or --group <uuid>, one of the two");
  if (!values.out || !values.key) throw new Error("--out <folder> and --key <path> are both required");
  const out = resolve(values.out), keyPath = resolve(values.key);
  if (!relative(out, keyPath).startsWith("..")) throw new Error("--key must be outside --out: the sheets folder is what gets printed and passed around");
  if (existsSync(keyPath)) throw new Error("--key already exists; a key is never overwritten, because its sheets may already be printed");
  if (existsSync(out) && readdirSync(out).length) throw new Error("--out must be a new or empty folder");
  const pretend = pretendFoils(values["foil-file"]);
  const fromParticipants = values["foils-from-participants"] === true;
  if (fromParticipants) console.error(CONSENT_WARNING);
  const client = postgres(process.env.DB_CONNECTION_URL, { max: 1, prepare: false, connection: { default_transaction_read_only: true } });
  let lines;
  try {
    lines = await readOwnLines(drizzle(client, { schema }), values.group ? { groupId: values.group } : { profileIds: values.profiles!.split(",").map((id) => id.trim()).filter(Boolean) });
  } finally {
    await client.end();
  }
  const built = buildPickSheets({ lines, pretend, seed: values.seed ?? randomBytes(16).toString("hex"), fromParticipants });
  mkdirSync(out, { recursive: true });
  for (const sheet of built.sheets) writeFileSync(resolve(out, `${sheet.code}.html`), renderPickSheets([sheet]));
  writeFileSync(resolve(out, "all.html"), renderPickSheets(built.sheets));
  writeFileSync(resolve(out, "results.csv"), resultsTemplate(built.key));
  writeFileSync(keyPath, `${JSON.stringify(built.key, null, 2)}\n`, { mode: 0o600, flag: "wx" });
  console.error(`${built.sheets.length} sheet(s) in ${out}; ${built.key.skipped.length} of the people given have no line today and got none.`);
  console.error(`The key is at ${keyPath}. It is the only file that ties a code to a person: keep it off the table and delete it when the read-out is done.`);
  console.error(fromParticipants ? "Foils: other participants' lines where they fit, pretend lines otherwise." : "Foils: pretend lines only. No participant's words are on anyone else's sheet.");
}

function readout() {
  if (!values.key || !values.results) throw new Error("--key <path> and --results results.csv are both required");
  const report = renderPickReadout(pickReadout(readPickKey(readFileSync(values.key, "utf8")), readPickResults(readFileSync(values.results, "utf8"))), { cohort: values.cohort === true });
  if (values.out) writeFileSync(values.out, report); else process.stdout.write(report);
}

if (values.help || !command) console.log(HELP);
else if (command === "sheets") await sheets();
else if (command === "readout") readout();
else throw new Error(`Unknown command "${command}".\n${HELP}`);
