/**
 * ═══ SOMETHING SHARED TO WAKA ARRIVES HERE ═══
 *
 * "Mindless means capturing from where the user already is." Two doors open
 * onto this address, and both say the same three things in its query:
 *
 *   - the phone's share sheet, through the web manifest's `share_target`:
 *     words, a link or pictures go to `/share/in`, where the share worker
 *     (`public/share-worker.js`) puts pictures down on the device and comes
 *     here with the words after the `#` (`/share#text=…&in=…`). An app
 *     installed before that still opens `/share?title=…&text=…&url=…`;
 *   - the bookmarklet in Settings, from any page on a desktop
 *     (`/share?…&via=bookmarklet`, opened as a small window).
 *
 * This page shows nothing. It hands what was shared to the home — in this
 * tab's session storage, because it must survive the step through sign-in
 * when the visitor is signed out — and steps to the home with `replace`, so
 * Back does not return to it. The home puts it in the notepad and waits for
 * Save: any site can open this address, so nothing is kept without a press.
 * It waits there, on the device, until it is saved or put away
 * (`lib/shares-waiting`).
 *
 * IT STANDS IN FRONT OF THE SIGN-IN GATE, NOT BEHIND IT. Behind it, a
 * signed-out visitor's share was carried only as the address to come back
 * to — and the way back drops an address past 2048 characters, which a
 * bookmarklet's selection (Korean especially) easily is. So the share is put
 * down here first, and the visitor goes to `/`, which signs them in and
 * onboards them as usual. Writing to this tab's storage is all it does, so
 * there is nothing here a signed-out visitor could not already do.
 *
 * A PICTURE DOES NOT WAIT THROUGH THE DOOR. Words wait in this tab's own
 * storage; a picture would have to be kept on the device before anyone is
 * known here, which nothing in WAKA does. So signed out, it is deleted and the
 * sign-in page asks for it once more; the words that came with it stay.
 */
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';

import { useOptionalAuth } from '../lib/auth-context';
import { letSharedPicturesGo } from '../lib/shared-pictures';
import { leaveAtTheDoor, SHARED_KEY, sharedText, type SharedPayload } from '../lib/shares-waiting';

export { SHARED_KEY, sharedText, type SharedPayload };

export function ShareArrival(): JSX.Element | null {
  const location = useLocation();
  const auth = useOptionalAuth();
  const [next, setNext] = useState<{ to: string; state?: unknown } | null>(null);
  const params = useMemo(() => new URLSearchParams([...new URLSearchParams(location.search), ...new URLSearchParams(location.hash.slice(1))]), [location.search, location.hash]);
  const pictures = params.get('in'), left = params.get('left'), missed = params.get('missed');
  const needsOwner = Boolean(pictures || left || missed);
  const undecided = needsOwner && auth?.isLoading === true;
  const account = auth?.account && !auth.account.guest ? auth.account.id : null;
  useEffect(() => {
    if (undecided) return;
    const payload: SharedPayload = {
      title: (params.get('title') ?? '').slice(0, 2000),
      text: (params.get('text') ?? '').slice(0, 20000),
      url: (params.get('url') ?? '').slice(0, 4000),
      via: params.get('via') === 'bookmarklet' ? 'bookmarklet' : 'share',
      at: Date.now(),
      ...(needsOwner && account ? {
        account,
        ...(pictures ? { pictures } : {}),
        ...(left === 'large' || left === 'many' ? { left } : {}),
        ...(missed ? { missed: missed === 'full' ? 'full' as const : 'unknown' as const } : {}),
      } : {}),
    };
    if (sharedText(payload).text || payload.account) {
      leaveAtTheDoor(payload);
    }
    if (needsOwner && !account) {
      if (pictures) void letSharedPicturesGo(pictures);
      setNext({ to: '/login', state: { from: '/', shareAgain: true } });
    } else setNext({ to: '/' });
  }, [params, undecided, account, needsOwner, pictures, left, missed]);
  return next ? <Navigate to={next.to} state={next.state} replace /> : null;
}
