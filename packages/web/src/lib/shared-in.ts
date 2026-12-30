/**
 * ═══ SHARED TO THE INSTALLED APP (2026-12-30) ═══════════════════════════
 *
 * The website is in Android's share menu through its manifest. The app is there by
 * its own hand: the phone's half puts what was shared down in the app's folder
 * (`android/…/SharedInPlugin.java`, `ios/App/ShareToWaka`), and this carries it to
 * `/share`, which decides everything as it does for the website: whose it is, that a
 * picture is kept for nobody, and that the home asks before anything is saved. A chat
 * with somebody else's words is refused there too (`shares-waiting`).
 *
 * WHEN. On Android they pressed WAKA and WAKA opened, so it is carried at once. An
 * iPhone does not open WAKA, so what waits there is asked about on home with nothing
 * open in front of it, and nobody is taken out of a talk for it. On both it waits
 * while it is not known who is here, while somebody signed in answers the first
 * questions, and while the phone is in somebody else's hands for their card.
 *
 * WITH NOBODY SIGNED IN it is the website's way and no more: the words wait at the
 * door, and no picture is on the phone at all (`missed`), so `/share` steps to the
 * sign-in page, which says to sign in and share it once more.
 */
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { isMobileBuild, platformServices } from './platform';
import type { SharedInbox, SharedShare } from './platform/contracts';
import { dropOldSharedPictures, putSharedPictures } from './shared-pictures';
import { bringToTheDoor } from './shares-waiting';

/** What `/share` is told of one: its words, and the name its pictures now wait under. */
async function layDown(inbox: SharedInbox, share: SharedShare): Promise<URLSearchParams> {
  const said = new URLSearchParams();
  const say = (name: string, value: string | undefined) => { if (value) said.set(name, value); };
  say('title', share.title); say('text', share.text); say('url', share.url); say('left', share.left); say('missed', share.missed);
  if (!share.pictures.length) return said;
  const pictures: File[] = [];
  for (const picture of share.pictures) try { pictures.push(await inbox.read(picture)); } catch { say('missed', '1'); }
  if (pictures.length) try { await putSharedPictures(share.id, pictures); say('in', share.id); }
  catch (reason) { say('missed', (reason as { name?: unknown } | null)?.name === 'QuotaExceededError' ? 'full' : '1'); }
  return said;
}

export interface WhoIsHere { account: string | null; known: boolean; cardHeld: boolean }

export function useSharedIn({ account, known, cardHeld }: WhoIsHere): void {
  const navigate = useNavigate(), { pathname, search } = useLocation();
  const now = useRef({ account, known, cardHeld, pathname, search, navigate });
  now.current = { account, known, cardHeld, pathname, search, navigate };
  const look = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!isMobileBuild) return;
    let stopped = false, busy = false, again = false, release: (() => void) | undefined, under: string | null | undefined;
    void dropOldSharedPictures();
    const once = async (inbox: SharedInbox) => {
      const here = now.current;
      if (!here.known) return;
      if (under !== here.account) { await (here.account ? inbox.belongTo(here.account) : inbox.nobody()); under = here.account; }
      if (!here.account && !inbox.opens) return;
      const ready = () => {
        const { pathname: path, search: asked, cardHeld: held, account: who } = now.current;
        return !stopped && !held && who === here.account && !/^\/(?:share|auth)(?:\/|$)/.test(path) && !(who && /^\/onboarding(?:\/|$)/.test(path)) && (inbox.opens || path === '/' && !asked);
      };
      if (!ready()) return;
      const shares = await inbox.take();
      if (!shares.length) return;
      const said: URLSearchParams[] = [];
      for (const share of shares) said.push(await layDown(inbox, share));
      if (!ready()) return;
      const last = said.pop()!;
      /* a picture that asks for the sign-in is said by the last one, which the page reads */
      for (const one of said) if (bringToTheDoor(one, here.account)) last.set('missed', '1');
      await Promise.allSettled(shares.map((share) => inbox.done(share.id)));
      now.current.navigate(`/share#${last}`, { replace: now.current.pathname === '/' || !here.account });
    };
    const run = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try { do { again = false; await once((await platformServices()).shared); } while (again && !stopped); }
      catch { /* it still waits in the app's folder: looked at again when they come back */ }
      finally { busy = false; }
    };
    look.current = () => { void run(); };
    const back = () => { if (document.visibilityState === 'visible') void run(); };
    document.addEventListener('visibilitychange', back);
    void platformServices().then((services) => services.shared.onCame(() => { void run(); })).then((end) => { if (stopped) end(); else release = end; }).catch(() => undefined);
    return () => { stopped = true; look.current = () => undefined; document.removeEventListener('visibilitychange', back); release?.(); };
  }, []);
  useEffect(() => { look.current(); }, [account, known, cardHeld, pathname, search]);
}
