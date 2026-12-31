/** Who is typing here, for what they type to be kept under (`typed-answers`). Nobody signed in: nothing is kept. */
import { useMemo } from 'react';

import { useOptionalAuth } from './auth-context';
import type { ProfileStorageScope } from './profile-storage';

export function useTyper(): ProfileStorageScope | null {
  const auth = useOptionalAuth(), accountId = auth?.account?.id, profileId = auth?.profile?.id;
  return useMemo(() => accountId && profileId ? { accountId, profileId } : null, [accountId, profileId]);
}
