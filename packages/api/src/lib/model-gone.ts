/**
 * A MODEL THAT CANNOT BE REACHED ANY MORE FAILS EVERYBODY, NOT ONE PERSON.
 * It is gone, or no provider that our privacy settings allow has it: the router
 * answers 404 to both.
 *
 * From 2026-12-01 to 12-30 the voice model answered 404 to every recording. Each
 * ended as "unavailable", which is an ordinary outcome, and the general
 * `provider_failure` fault said no more than on any other day. So this has its
 * own code on the same series, said once a day by each running copy with the
 * model's name, and the daily run tells the organizer in words,
 * one notice for each kind of work (`deliverModelGoneNotice`).
 */
import { recordOperationalFault } from './operational-fault.js';

const said = new Set<string>();

/** 404 and 410 always; 400 only when the provider's own error says so of the model. */
export function modelIsGone(status: number, body: string): boolean {
  if (status === 404 || status === 410) return true;
  if (status !== 400) return false;
  try {
    const error = (JSON.parse(body) as { error?: { message?: unknown; code?: unknown } }).error;
    return error?.code === 'model_not_found' || typeof error?.message === 'string'
      && /\bmodel\b[^.]{0,80}\b(retired|decommissioned|discontinued|no longer (available|supported)|does not exist)\b|\bnot a valid model\b/i.test(error.message);
  } catch { return false; }
}

/** Never throws, and says only the model's name, which is ours. */
export function noteModelGone(url: string, sent: unknown, now = new Date()): void {
  let model = /\/models\/([^/:?]+)/.exec(url)?.[1];
  try { model ??= String((JSON.parse(String(sent)) as { model?: unknown }).model); } catch { /* the model stays unknown */ }
  if (!model || !/^[\w./:-]{1,80}$/.test(model)) model = 'unknown';
  const key = `${now.toISOString().slice(0, 10)} ${model}`;
  if (said.has(key)) return;
  if (said.size > 50) said.clear();
  said.add(key);
  console.warn('[model-gone]', JSON.stringify({ model }));
  recordOperationalFault('model_gone');
}
