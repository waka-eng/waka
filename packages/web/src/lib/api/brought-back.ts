import type { ApiWeekReading } from './cohorts';
import { apiPath, getJson, postJson, putJson } from './http';

export type BroughtKind = 'evening' | 'week' | 'quiet' | 'stayed' | 'alone';
export type BroughtAnswer = 'picked' | 'passed' | 'sent' | 'did' | 'still' | 'gone_quiet';
export interface BroughtItem { id: string; words: string; savedAt: string; answer: BroughtAnswer | null }
/** One of their own brought back to them, or a few to go through (`api/lib/brought-back.ts`). */
export interface BroughtBack { kind: BroughtKind; groupId: string | null; items: BroughtItem[];
  /** `week`: what the program is called. */ program?: string;
  /** `week`: the week's reading, or null where they can ask for one. */ reading?: Pick<ApiWeekReading, 'id' | 'body' | 'verdict' | 'novelty'> | null }

/** The start of their own day, from their clock. */
const today = () => new Date(new Date().setHours(0, 0, 0, 0)).toISOString();

export async function fetchBroughtBack(signal?: AbortSignal): Promise<BroughtBack | null> {
  return (await getJson<{ back: BroughtBack | null }>(apiPath(`/brought-back?${new URLSearchParams({ today: today() })}`), 'Could not read what was brought back', signal)).back;
}
export async function reportBroughtShown(kind: BroughtKind, id: string | null): Promise<void> {
  await postJson(apiPath('/brought-back/shown'), { kind, id, today: today() }, 'Could not keep it');
}
/** Null takes the press back. */
export async function answerBroughtBack(kind: BroughtKind, id: string, answer: BroughtAnswer | null): Promise<void> {
  await putJson(apiPath('/brought-back/answer'), { kind, id, answer, today: today() }, 'Could not keep the answer');
}
