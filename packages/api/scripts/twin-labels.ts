/**
 * The hidden twins one person's saves have made, as a file to label
 * (`src/lib/twin-labels.ts`). Read-only; no env file is loaded. It prints
 * the words of ONE profile's saves: run it on your own account, or on one
 * whose person agreed, and keep the file to yourself.
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/twin-labels.ts --profile <uuid> [--out twins.csv]
 *
 * Fill the `verdict` column with seen, generic or wrong, then:
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/weekly-seen-report.ts --twin-labels twins.csv
 */
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

import { readTwinPairs, twinLabelsCsv, TWIN_LABELS_NEEDED } from "../src/lib/twin-labels.js";

const { values } = parseArgs({ options: { profile: { type: "string" }, out: { type: "string" }, help: { type: "boolean" } } });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
if (values.help) {
  console.log("twin-labels --profile <uuid> [--out twins.csv]\nRequires explicit DB_CONNECTION_URL. Read-only. Prints one profile's saves: your own, or a consenting person's.");
} else {
  if (!process.env.DB_CONNECTION_URL) throw new Error("Set DB_CONNECTION_URL explicitly; no env file is loaded");
  if (!values.profile || !UUID.test(values.profile)) throw new Error("--profile <uuid> is required: one person's own pairs, never everyone's");
  const client = postgres(process.env.DB_CONNECTION_URL, { max: 1, prepare: false, connection: { default_transaction_read_only: true } });
  try {
    const pairs = await readTwinPairs(drizzle(client), values.profile);
    const csv = twinLabelsCsv(pairs);
    if (values.out) writeFileSync(values.out, csv, { mode: 0o600 }); else process.stdout.write(csv);
    console.error(`${pairs.length} pairs${pairs.length < TWIN_LABELS_NEEDED ? `; ${TWIN_LABELS_NEEDED} are asked for before deciding, so more saves will bring more` : ""}.`);
  } finally {
    await client.end();
  }
}
