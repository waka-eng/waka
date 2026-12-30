import { heardResting } from '../resting';
import { apiPath, getJson } from './http';

/** Whether home asks for nothing just now (`api/lib/still-days`), or only leaves asking for more of theirs to another day. Never why.
    Whether WAKA rests comes with it, and is heard by whoever asks for that (`lib/resting`). */
export const fetchStill = async (profile: string): Promise<boolean | 'later' | 'hello'> => {
  const { still, later, hello, resting } = await getJson<{ still: boolean; later?: boolean; hello?: boolean; resting?: boolean }>(apiPath(`/inspirations/still?profile=${encodeURIComponent(profile)}`), 'Could not read this.');
  heardResting(profile, resting === true);
  return still === true || (later === true ? hello === true ? 'hello' : 'later' : false);
};
