/**
 * What one piece of work cost, read from what the provider reported.
 *
 * `recordModelUsage` already sees every request's price, but not whose work
 * it was. The queue's drain runs each job inside {@link meterModelSpend}, and
 * so does every signed-in request (`requireAuth`); every model request made
 * while it runs adds its cost here. Outside a meter a note does nothing.
 *
 * THE SAME METER IS WHERE A CEILING REFUSES. The queue holds a job BEFORE it
 * starts (`cohortSpendHold` in the drain), so its meter has no gate. A
 * signed-in request cannot be held for later, so its meter carries one:
 * every model request passes {@link refuseAtModelCeiling} before it leaves
 * (`fetchModelWithTimeout`, the one road to every provider), and past the
 * ceiling it is refused there, unsent and unbilled.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Charged for a request whose price the provider did not report. About the
 * cost of one whole screenshot save in the goal's cost table, so an unpriced
 * request is over-counted rather than free.
 */
export const UNPRICED_REQUEST_MICROS = 5_000;

interface OpenMeter {
  micros: number;
  /** Asked once, on the first model request: is whoever this work is for at a ceiling? */
  atCeiling?: () => Promise<boolean>;
  verdict?: Promise<boolean>;
  refused?: boolean;
}
const meter = new AsyncLocalStorage<OpenMeter>();

/** A model request that was not sent because the account or its cohort is at its ceiling. */
export class ModelCeilingReached extends Error {
  constructor() {
    super('The model ceiling for this account or its cohort is reached');
    this.name = 'ModelCeilingReached';
  }
}

/**
 * Before a request leaves for a provider. Throws {@link ModelCeilingReached}
 * when this work's meter says the ceiling is reached; the ceiling is read
 * once per piece of work, and only if it calls a model at all. A ceiling
 * that cannot be read fails closed and refuses the model call, so a database
 * fault never opens an unbounded model-spend bypass.
 *
 * Null, not a promise, where no ceiling applies (the queue, a tool, a test):
 * the caller then sends in the same tick it always did.
 */
export function refuseAtModelCeiling(): Promise<void> | null {
  const open = meter.getStore();
  if (!open?.atCeiling) return null;
  // Fail closed on spend-check errors so a database fault never opens an
  // unbounded model-spend bypass (security review, 2027-01-02).
  open.verdict ??= open.atCeiling().catch(() => {
    console.warn('[model-ceiling] spend check failed; refusing model call');
    return true;
  });
  return open.verdict.then((reached) => {
    if (!reached) return;
    if (!open.refused) console.log('[model-ceiling] a signed-in request was refused its model call');
    open.refused = true;
    throw new ModelCeilingReached();
  });
}

/** True once this work was refused at its ceiling: nothing it reports after that was sent or billed. */
export function refusedAtModelCeiling(): boolean {
  return meter.getStore()?.refused === true;
}

/** One request's cost. A refused request (`http_error`) with no price was not billed. */
export function noteModelCost(costUsd: number | null, outcome: 'received' | 'http_error' | 'unknown'): void {
  const open = meter.getStore();
  if (!open || open.refused) return;
  if (costUsd !== null) open.micros += Math.ceil(costUsd * 1_000_000);
  else if (outcome !== 'http_error') open.micros += UNPRICED_REQUEST_MICROS;
}

/**
 * Runs the work and hands `spent` its cost, whether the work succeeded or
 * threw. With `atCeiling`, the work's model requests are refused once it
 * answers true.
 */
export async function meterModelSpend<T>(work: () => Promise<T>, spent: (micros: number) => Promise<void>, atCeiling?: () => Promise<boolean>): Promise<T> {
  const open: OpenMeter = { micros: 0, ...(atCeiling ? { atCeiling } : {}) };
  try {
    return await meter.run(open, work);
  } finally {
    if (open.micros > 0) await spent(open.micros);
  }
}
