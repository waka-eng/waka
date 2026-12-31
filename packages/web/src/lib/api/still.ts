import { heardCalmFrom } from '../calm-passed';
import { heardResting } from '../resting';
import { heardUnread } from '../unread-save';
import { apiPath, getJson } from './http';

/** Whether home asks for nothing just now (`api/lib/still-days`), opens quietly (`calm`), or only leaves asking for more of theirs to another day. Never why.
    Whether WAKA rests comes with it, and is heard by whoever asks for that (`lib/resting`). */
export const fetchStill = async (profile: string): Promise<boolean | 'later' | 'hello' | 'calm'> => {
  const asked = Date.now();
  const { still, calm, ago, later, hello, resting, unread } = await getJson<{ still: boolean; calm?: boolean; ago?: number; later?: boolean; hello?: boolean; resting?: boolean; unread?: { id: string; for: number } }>(apiPath(`/inspirations/still?profile=${encodeURIComponent(profile)}`), 'Could not read this.');
  /* From when it was asked, so no slow answer makes it newer than it is. */
  heardCalmFrom(profile, calm === true && typeof ago === 'number' ? asked - ago : null);
  heardResting(profile, resting === true);
  heardUnread(profile, unread && typeof unread.id === 'string' && typeof unread.for === 'number' ? unread : null, asked);
  return still === true || (calm === true ? 'calm' : later === true ? hello === true ? 'hello' : 'later' : false);
};
