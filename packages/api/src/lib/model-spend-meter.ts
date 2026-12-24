/**
 * What one piece of work cost, read from what the provider reported.
 *
 * `recordModelUsage` already sees every request's price, but not whose work
 * it was. The queue's drain runs each job inside {@link meterModelSpend}, and
 * every request made while it runs adds its cost here. Outside a meter a
 * note does nothing.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Charged for a request whose price the provider did not report. About the
 * cost of one whole screenshot save in the goal's cost table, so an unpriced
 * request is over-counted rather than free.
 */
export const UNPRICED_REQUEST_MICROS = 5_000;

const meter = new AsyncLocalStorage<{ micros: number }>();

/** One request's cost. A refused request (`http_error`) with no price was not billed. */
export function noteModelCost(costUsd: number | null, outcome: 'received' | 'http_error' | 'unknown'): void {
  const open = meter.getStore();
  if (!open) return;
  if (costUsd !== null) open.micros += Math.ceil(costUsd * 1_000_000);
  else if (outcome !== 'http_error') open.micros += UNPRICED_REQUEST_MICROS;
}

/** Runs the work and hands `spent` its cost, whether the work succeeded or threw. */
export async function meterModelSpend<T>(work: () => Promise<T>, spent: (micros: number) => Promise<void>): Promise<T> {
  const open = { micros: 0 };
  try {
    return await meter.run(open, work);
  } finally {
    if (open.micros > 0) await spent(open.micros);
  }
}
