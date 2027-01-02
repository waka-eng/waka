/**
 * A PAGE OF HOME WHOSE FILE COMES AFTER HOME DOES.
 *
 * Home's one file held every page home can open. On a slow phone all of them
 * travelled before the one line this person came for (2026-12-29), so each is
 * a file of its own now, fetched quietly once home stands
 * (`fetchLatePieces`), before anyone presses.
 *
 * - THERE ALREADY, which is nearly always: it is drawn in the same render as
 *   the press, exactly as when it was part of home. No waiting state is ever
 *   painted. (`React.lazy` cannot promise that: it gives way once even to a
 *   file that is in hand.)
 * - STILL ON ITS WAY: the press opens the page at once, on the three lights,
 *   with its way out in its place.
 * - NEVER CAME: what `SurfaceBoundary` does for any page: one reload where a
 *   reload can help (a deploy took the file away), its screen when it cannot,
 *   and never a reload with no network: "Try again" then asks for the file
 *   again. "Close" there goes back to home, which
 *   is still standing behind it, never to the server.
 */
import { useEffect, useState, type ComponentType, type JSX } from 'react';
import { readStoredLocale, t } from '../lib/locales';
import { SurfaceBoundary } from './SurfaceBoundary';
import { SurfaceHeader } from './SurfaceHeader';

export interface LatePiece<P> {
  (props: P): JSX.Element;
  /** Bring the file. Any number of calls ask once; after a failure the next call asks again. */
  bring: () => Promise<void>;
}

interface Shape<P> {
  /** Names it in the console, as a page's boundary does. */
  name: string;
  /** Its way out, so waiting and failing leave by the handler it leaves by. */
  leave?: (props: P) => (() => void) | undefined;
  /** What home waits to hear from the piece itself, said for it while its file is not here: a page that
      never came must not hold home. Called after every draw of the waiting. */
  absent?: (props: P) => void;
  /** `page` brings its own ground, as the piece will; `inside` stands on one that is already open. */
  place?: 'page' | 'inside';
}

/** Fails as the file did, inside the boundary that knows what to do with it. */
function Failed({ reason }: { reason: unknown }): JSX.Element { throw reason; }

export function latePiece<P extends object>(load: () => Promise<ComponentType<P>>, { name, leave, absent, place = 'page' }: Shape<P>): LatePiece<P> {
  let Here: ComponentType<P> | null = null;
  let coming: Promise<void> | null = null;
  const bring = (): Promise<void> => coming ??= load().then(
    piece => { Here = piece; },
    reason => { coming = null; throw reason; },
  );
  function Late(props: P): JSX.Element {
    const [, arrived] = useState(false);
    const [failed, setFailed] = useState<{ reason: unknown } | null>(null);
    const [asked, askAgain] = useState(0);
    useEffect(() => {
      if (Here) return;
      let gone = false;
      setFailed(null);
      bring().then(() => { if (!gone) arrived(true); }, reason => { if (!gone) setFailed({ reason }); });
      return () => { gone = true; };
    }, [asked]);
    useEffect(() => { if (!Here) absent?.(props); });
    if (Here) {
      return (
        <SurfaceBoundary surface={name} onLeave={leave?.(props)}>
          <Here {...props} />
        </SurfaceBoundary>
      );
    }
    const onLeave = leave?.(props);
    const waiting = (
      <div className={place === 'page' ? 'waka-over waka-late' : 'waka-late'}>
        {failed ? <SurfaceBoundary surface={name} onLeave={onLeave} onAskAgain={() => askAgain(n => n + 1)}><Failed reason={failed.reason} /></SurfaceBoundary> : <>
          {onLeave ? <SurfaceHeader locale={readStoredLocale()} back={{ kind: 'close', onBack: onLeave }} /> : null}
          <span className="chat-thinking-dots" role="status" aria-label={t(readStoredLocale(), 'loading')}><i /><i /><i /></span>
        </>}
      </div>
    );
    return place === 'page' ? <div className="waka-page">{waiting}</div> : waiting;
  }
  return Object.assign(Late, { bring });
}
