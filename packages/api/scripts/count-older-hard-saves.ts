/**
 * Counts the older saves that our own lists now hear as not wanting to live, or as being hurt by somebody, and that
 * have no such mark (`src/lib/older-hard-saves.ts`). Numbers only, never a word or an id. No env file is loaded, no
 * model is asked, and nothing runs this but a person.
 *
 *   DB_CONNECTION_URL=... npx tsx scripts/count-older-hard-saves.ts
 *
 * MARKING THEM IS THE FOUNDER'S DECISION. It deletes what WAKA wrote from those saves and nobody answered, which
 * cannot be put back, and asks for new readings, which are paid for. It is refused without this, whole:
 *
 *   --write --yes-this-cannot-be-undone
 */
import { parseArgs } from "node:util";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";

import * as schema from "../src/db/index.js";
import { mayWrite, olderHardSaves } from "../src/lib/older-hard-saves.js";

const { values } = parseArgs({ options: { write: { type: "boolean" }, "yes-this-cannot-be-undone": { type: "boolean" } } });
const write = mayWrite(values);
if (!process.env.DB_CONNECTION_URL) throw new Error("Set DB_CONNECTION_URL explicitly; no env file is loaded");
const client = postgres(process.env.DB_CONNECTION_URL, { max: 1, prepare: false, ...(write ? {} : { connection: { default_transaction_read_only: true } }) });
try {
  console.log(JSON.stringify({ wrote: write, ...await olderHardSaves(drizzle(client, { schema }) as never, { write }) }, null, 2));
} catch (error) {
  /* A database's message can carry a row. */
  console.error(`It stopped: ${error instanceof Error ? error.name : "unknown"}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
