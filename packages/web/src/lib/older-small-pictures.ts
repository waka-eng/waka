/**
 * A PICTURE SAVED BEFORE THERE WERE SMALL ONES (2026-12-28: 73 of them were
 * 28.9 MB on one scroll) is opened whole by a list once. Its small one is then
 * drawn from the very image on the screen and stored, so it is heavy once.
 *
 * One at a time, when the list has been still a moment and the browser has
 * nothing to do; never over a connection the browser calls slow, costly or
 * off. What is not done waits for the next time the picture is opened whole.
 */
import { ApiError } from './api';
import { storeSmallPicture } from './api/attachments';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';
import { drawSmall } from './small-picture';

/** Still this long before the first is made, and this long between two. */
const STILL_MS = 300, NEXT_MS = 50;
/** Pictures held open to be made small; past it they wait for another visit. */
const HELD = 24;
/** The pictures this browser found can have none (see-through parts), so they
    are not drawn again on every visit. */
const NONE = 'noSmallPicture', NONE_KEPT = 200;

type Connection = { saveData?: boolean; type?: string; effectiveType?: string };
/** The browser says to spare the connection. Safari says nothing. */
function sparing(): boolean {
  const line = (navigator as Navigator & { connection?: Connection }).connection;
  return navigator.onLine === false || line?.saveData === true || line?.type === 'cellular' || /2g|3g/.test(line?.effectiveType ?? '');
}

export class OlderSmallPictures {
  private waiting = new Map<string, HTMLImageElement>();
  private timer: number | undefined;
  private idle: number | undefined;
  private working: AbortController | undefined;
  private refused = false;
  private movedAt = 0;
  private scope: ProfileStorageScope;
  constructor(owner: string, private done: (id: string, url: string) => void) {
    const [accountId = '', profileId = ''] = owner.split(':');
    this.scope = { accountId, profileId };
  }
  private none() { return readProfileText(this.scope, NONE).split(',').filter(Boolean); }
  /** False: open it as it always was. */
  wants(id: string) { return !this.refused && !sparing() && !this.none().includes(id); }
  add(id: string, image: HTMLImageElement) {
    if (this.waiting.size >= HELD || !this.wants(id)) return;
    this.waiting.set(id, image);
    if (this.waiting.size === 1) document.addEventListener('scroll', this.moved, { capture: true, passive: true });
    if (this.timer === undefined && this.idle === undefined && !this.working) this.later();
  }
  private moved = () => { this.movedAt = Date.now(); this.later(); };
  private later(ms = STILL_MS) {
    this.rest();
    if (!this.waiting.size) { document.removeEventListener('scroll', this.moved, true); return; }
    if (this.working) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      if (typeof window.requestIdleCallback === 'function') this.idle = window.requestIdleCallback(this.next);
      else this.next();
    }, ms);
  }
  private rest() {
    window.clearTimeout(this.timer); this.timer = undefined;
    if (this.idle !== undefined) { window.cancelIdleCallback(this.idle); this.idle = undefined; }
  }
  private next = () => { this.idle = undefined; void this.one(); };
  private async one() {
    const [first] = this.waiting;
    if (!first) return this.later();
    const [id, image] = first, working = new AbortController();
    this.waiting.delete(id); this.working = working;
    try {
      if (sparing()) return;
      const small = drawSmall(image, image.naturalWidth, image.naturalHeight);
      if (!small) return writeProfileText(this.scope, NONE, [...this.none(), id].slice(-NONE_KEPT).join(','));
      if ((await storeSmallPicture(id, small, working.signal)).stored && !working.signal.aborted) this.done(id, small);
    } catch (error) {
      /* One taken away meanwhile is only that one. Any other refusal ends it for this visit. */
      if (!working.signal.aborted && error instanceof ApiError && error.status !== 404) { this.refused = true; this.waiting.clear(); }
    } finally {
      if (this.working === working) { this.working = undefined; this.later(Date.now() - this.movedAt < STILL_MS ? STILL_MS : NEXT_MS); }
    }
  }
  stop() {
    this.rest(); this.waiting.clear(); this.working?.abort(); this.working = undefined;
    document.removeEventListener('scroll', this.moved, true);
  }
}
