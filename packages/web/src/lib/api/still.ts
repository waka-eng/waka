import { apiPath, getJson } from './http';

/** Whether home asks for nothing just now (`api/lib/still-days`). Yes or no, never why. */
export const fetchStill = async (profile: string): Promise<boolean> =>
  (await getJson<{ still: boolean }>(apiPath(`/inspirations/still?profile=${encodeURIComponent(profile)}`), 'Could not read this.')).still === true;
