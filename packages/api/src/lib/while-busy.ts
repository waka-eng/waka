import { databaseSqlState } from './error-diagnostics.js';

/** What a person wrote, written once more when Postgres gave way to somebody else's work (`40P01`): that undid all of it,
 * and the other one is done by now. Every order of locks is meant to make this idle; it stands for the one nobody thought of. */
export async function onceMore<T>(run: () => Promise<T>): Promise<T> {
  try { return await run(); }
  catch (error) { if (databaseSqlState(error) !== '40P01') throw error; }
  await new Promise(resolve => setTimeout(resolve, 50));
  return run();
}

const WAITS_MS = [300, 900, 2_000, 4_000];

/** Runs a transaction again when another one held a row it needs. What was
 * read and paid for stays in memory meanwhile. Nothing of the run before was
 * written: a refused lock undoes the whole transaction. */
export async function whileBusy<T>(run: () => Promise<T>, waits: readonly number[] = WAITS_MS): Promise<T> {
  for (let tried = 0; ; tried += 1) {
    try { return await run(); }
    catch (error) {
      const wait = waits[tried];
      if (wait === undefined || !['55P03', '40P01'].includes(databaseSqlState(error) ?? '')) throw error;
      await new Promise(resolve => setTimeout(resolve, wait + Math.random() * wait / 3));
    }
  }
}
