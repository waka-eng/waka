import { heardResting } from '../resting';
import { apiPath, getJson } from './http';

/** Whether home asks for nothing just now (`api/lib/still-days`), opens quietly (`calm`), or only leaves asking for more of theirs to another day. Never why.
    Whether WAKA rests comes with it, and is heard by whoever asks for that (`lib/resting`). */
export const fetchStill = async (profile: string): Promise<boolean | 'later' | 'hello' | 'calm'> => {
  const { still, calm, later, hello, resting } = await getJson<{ still: boolean; calm?: boolean; later?: boolean; hello?: boolean; resting?: boolean }>(apiPath(`/inspirations/still?profile=${encodeURIComponent(profile)}`), 'Could not read this.');
  heardResting(profile, resting === true);
  return still === true || (calm === true ? 'calm' : later === true ? hello === true ? 'hello' : 'later' : false);
};
