import type { AiStanding } from '../ai-yes';
import { apiPath, getJson, pressedAs, putJson } from './http';

/** `GET /auth/me`, for what it says of their answer alone. `asks=ai`: this is an app that asks. */
export async function fetchAiStanding(asks: boolean): Promise<AiStanding | null> {
  return (await getJson<{ ai?: AiStanding }>(apiPath(`/auth/me${asks ? '?asks=ai' : ''}`), 'Failed to load the AI answer')).ai ?? null;
}
/** `PUT /auth/me/ai-answer`. `as`: whose it is, their own profile; a no is sent again later by itself. */
export const putAiAnswer = (answer: 'yes' | 'no', as?: string) => putJson<{ ai: AiStanding }>(apiPath(`/auth/me/ai-answer${pressedAs(as)}`), { answer }, 'Failed to save the AI answer');
