import { apiPath, getJson } from './http';

/** Whether home asks for nothing just now (`api/lib/still-days`), or only leaves asking for more of theirs to another day. Never why. */
export const fetchStill = async (profile: string): Promise<boolean | 'later'> => {
  const { still, later } = await getJson<{ still: boolean; later?: boolean }>(apiPath(`/inspirations/still?profile=${encodeURIComponent(profile)}`), 'Could not read this.');
  return still === true || (later === true ? 'later' : false);
};
