import type { AiStanding } from '../ai-yes';
import { apiPath, getJson, putJson } from './http';

/** `GET /auth/me`, for what it says of their answer alone. `asks=ai`: this is an app that asks. */
export async function fetchAiStanding(asks: boolean): Promise<AiStanding | null> {
  return (await getJson<{ ai?: AiStanding }>(apiPath(`/auth/me${asks ? '?asks=ai' : ''}`), 'Failed to load the AI answer')).ai ?? null;
}
/** `PUT /auth/me/ai-answer` */
export const putAiAnswer = (answer: 'yes' | 'no') => putJson<{ ai: AiStanding }>(apiPath('/auth/me/ai-answer'), { answer }, 'Failed to save the AI answer');
