/**
 * ═══ THEIR WORDS STAND STILL WHILE THE ANSWER COMES (founder, 2026-12-30) ═
 *
 * MEASURED before this, an answer of five lines: what they had just said went up 286px in one
 * frame, because the thread was put at its end again whenever it grew.
 *
 * THE SPACE IS MADE WHEN THEY PRESS SEND, which is theirs to move the page by: what they said
 * glides to where an answer fits under it, and stays there. From then on the page is held by
 * their words and not by its end. Whatever comes, goes or changes size around them (the answer,
 * a picture, the questions over the bar, the bar itself) takes from the room under them.
 *
 * `over` and `under` are that room: `over` where a short thread starts lower than the top,
 * `under` what is still empty after its last word. Both are only as large as they must be, so
 * there is never more to scroll than there is to see.
 *
 * A LONGER ANSWER IS FOLLOWED a line at a time, until its first line is at the top. There it
 * stops: going on would take away what is being read. It never follows somebody who has
 * scrolled or is touching the page. WITH LESS MOTION ASKED FOR it does not run after the words:
 * once the last one is out the page is at their end, in one step. It stayed where it was before, and
 * what to ask next ended behind the bar (MEASURED at 390x664, 2026-12-31).
 */
import { settle } from './motion';

/** An answer of a few lines, two inspirations, and two questions over the bar. */
const SPACE = 500;
/** The words nearest the bar and the top fade into it (`chat.css`): this much is kept clear. */
const FOOT = 36, HEAD = 56;
/** The fade over the bar (`chat.css`), and how far the page goes on so that nothing pressable is cut by it. */
const FADE = 28, PEEK = 12;
/** A short line said before theirs stays whole over it while this much is left for the answer. */
const LEAST = 240;
/** Of a long message, this much of its end stays in sight. */
const TAIL = 120;
const GLIDE = 520;

/** Carried over the moment a new chat gets its address, when this page is drawn again. */
let carried: { words: string; at: number; to: number; when: number } | null = null;
const still = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class TheirWordsStay {
  private at: number | null = null;
  private to = 0;
  private from: { at: number; when: number } | null = null;
  private frame = 0;
  private last = 0;
  private put = -1;
  private edge: (() => number | 'end' | null) | null = null;
  private mine: HTMLElement | null = null;
  private words = '';
  constructor(private node: HTMLElement) {}
  private get page() { return this.node.firstElementChild as HTMLElement | null; }
  private get theirs(): HTMLElement | null {
    if (this.mine?.isConnected) return this.mine;
    const all = this.node.querySelectorAll<HTMLElement>('.chat-message[data-role="user"]'); return this.mine = all[all.length - 1] ?? null;
  }
  /** The empty room under the last word, and what stands at the end of the thread (what to ask next). */
  private get under() { return parseFloat(this.page?.style.getPropertyValue('--chat-under') ?? '') || 0; }
  private get asks() { const page = this.page, last = this.node.lastElementChild; return page && last && last !== page ? last.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom : 0; }
  get holds() { return this.at !== null; }

  /** They pressed Send, and their words are on the page. */
  pressed(words: string, again = false): void {
    this.mine = null; const mine = this.theirs; if (!mine) return;
    const box = this.node.getBoundingClientRect(), here = mine.getBoundingClientRect(), tall = this.node.clientHeight;
    if (!tall || !here.height) return; /* not drawn: nothing to hold it by */
    this.words = words; this.edge = null;
    if (again && carried) { this.at = carried.at; this.to = carried.to; }
    else {
      const seen = Math.min(here.height, TAIL), space = Math.min(SPACE, tall - seen - HEAD);
      this.at = Math.min(here.top - box.top, tall - here.height);
      /* the end of what they said, and the room under it */
      this.to = Math.round(Math.min(this.at, Math.max(HEAD - here.height + seen, tall - space - here.height, this.before(mine, here, tall))));
    }
    this.glide();
  }
  /** WHAT THEY ANSWERED STAYS WHOLE (2026-12-30): one line of WAKA's was cut through its letters at the top, over an
      empty page. Where theirs may stand so that the whole of it is over them; a long one goes up as before. */
  private before(mine: HTMLElement, here: DOMRect, tall: number): number {
    const all = [...this.node.querySelectorAll<HTMLElement>('.chat-message')], at = all.indexOf(mine), said = all[at - 1]; if (!said) return 0;
    const box = said.getBoundingClientRect(), clear = at > 1 ? HEAD : Math.min(HEAD, box.top - (this.page?.getBoundingClientRect().top ?? box.top));
    const whole = Math.round(clear + here.top - box.top);
    return box.height <= TAIL && tall - whole - here.height >= LEAST ? whole : 0;
  }
  /** Drawn again under its new address: the same words, where they were. */
  resumes(words: string): boolean {
    if (!carried || carried.words !== words || Date.now() - carried.when > 20_000) return false;
    this.pressed(words, true); return true;
  }
  /** Something changed size. True when the page is held by their words, so nothing else may move it. */
  settle(): boolean {
    if (this.at === null) return false;
    this.lay(); return true;
  }
  /** `edge`: the foot of what has been said so far, from the top of the thread; 'end' once all of it has; null when it is over. */
  follow(edge: (() => number | 'end' | null) | null): void { this.edge = edge; if (edge && this.at !== null) this.run(); }
  /** They moved the page: it stays where they put it, and follows nothing. */
  moved(): void {
    if (this.at === null || !this.theirs || Math.abs(this.node.scrollTop - this.put) < 1.5) return;
    this.from = null; this.edge = null; window.cancelAnimationFrame(this.frame); this.frame = 0;
    this.at = this.to = this.theirs.getBoundingClientRect().top - this.node.getBoundingClientRect().top;
    this.keep();
  }
  /** They are touching it. */
  touched(): void { this.edge = null; }
  /** The end of the thread, for somebody who was at it when the page became shorter. */
  end(): void {
    const page = this.page, mine = this.theirs; if (this.at === null || !page || !mine) return;
    const here = page.getBoundingClientRect(), foot = here.height - this.under - (mine.getBoundingClientRect().top - here.top) + this.asks;
    const most = this.node.clientHeight - foot; if (Math.max(this.at, this.to) <= most || this.edge) { this.lay(); return; }
    this.at = this.to = Math.min(this.to, most); this.from = null; this.lay();
  }
  /** How far the last word is under the page's foot. */
  below(): number {
    const page = this.page; if (!page) return 0;
    return page.getBoundingClientRect().bottom - this.under + this.asks - this.node.getBoundingClientRect().top - this.node.clientHeight;
  }
  let(): void { window.cancelAnimationFrame(this.frame); this.frame = 0; this.at = null; this.edge = null; this.page?.style.removeProperty('--chat-over'); this.page?.style.removeProperty('--chat-under'); }
  /** On the page again (or still): what was under way goes on. */
  stays(): void { if (this.from || this.edge) this.run(); }
  leave(): void { window.cancelAnimationFrame(this.frame); this.frame = 0; }

  private keep() { if (this.at !== null) carried = { words: this.words, at: this.at, to: this.to, when: Date.now() }; }
  private glide(): void {
    if (this.at === null) return;
    if (Math.abs(this.at - this.to) < 1 || still()) { this.at = this.to; this.from = null; this.lay(); return; }
    this.from = { at: this.at, when: performance.now() }; this.lay(); this.run();
  }
  private run(): void {
    if (this.frame) return; this.last = performance.now();
    const step = (now: number) => {
      this.frame = 0; if (this.at === null || !this.node.isConnected) return;
      if (this.from) {
        const done = Math.min(1, Math.max(0, (now - this.from.when) / GLIDE));
        this.at = this.from.at + (this.to - this.from.at) * settle(done);
        if (done === 1) { this.at = this.to; this.from = null; }
        this.lay();
      } else if (this.edge) {
        const foot = this.edge(), page = this.page;
        if (foot === null || !page) this.edge = null;
        else if (foot === 'end' || !still()) {
          const where = foot === 'end' ? this.below() : foot + page.getBoundingClientRect().top - this.node.getBoundingClientRect().top - (this.node.clientHeight - FOOT);
          const more = foot === 'end' ? this.whole(Math.min(where, this.free())) : Math.min(where, this.free());
          if (more > 0.5) { this.at -= still() ? more : Math.min(more, Math.max(0.5, more * (1 - Math.exp(-(now - this.last) / 140)))); this.to = this.at; this.lay(); }
        }
      }
      this.last = now;
      if (this.from || this.edge) this.frame = window.requestAnimationFrame(step);
    };
    this.frame = window.requestAnimationFrame(step);
  }
  /** How far the page may go before the answer's first line leaves its top. */
  private free(): number {
    const all = this.node.querySelectorAll<HTMLElement>('.chat-message[data-role="assistant"]'), answer = all[all.length - 1];
    return answer ? answer.getBoundingClientRect().top - this.node.getBoundingClientRect().top - HEAD : 0;
  }
  /** Where it comes to rest, nothing that can be pressed is cut in two: a little further to show it, or it waits below. */
  private whole(more: number): number {
    const top = this.node.getBoundingClientRect().top + more, tall = this.node.clientHeight;
    for (const row of this.node.querySelectorAll<HTMLElement>('.chat-save-card, .chat-ask')) {
      const box = row.getBoundingClientRect(), from = box.top - top, to = box.bottom - top;
      if (from < tall - PEEK && to > tall - FADE) return to - (tall - FADE) <= FADE ? more + to - (tall - FADE) : more - (tall - PEEK - from);
    }
    return more;
  }
  private lay(): void {
    const page = this.page, mine = this.theirs; if (this.at === null || !page || !mine) return;
    const here = page.getBoundingClientRect(), from = mine.getBoundingClientRect().top - here.top, words = here.height - this.under + this.asks, tall = this.node.clientHeight;
    const over = Math.max(0, this.at - from), top = Math.max(0, from - this.at), under = Math.max(0, tall - over - words + top);
    page.style.setProperty('--chat-over', `${over}px`); page.style.setProperty('--chat-under', `${under}px`);
    this.node.scrollTop = top; this.put = this.node.scrollTop; this.keep();
  }
}
