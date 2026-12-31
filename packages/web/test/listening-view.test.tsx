// @vitest-environment jsdom
/**
 * ═══ A ROOM TO TALK IN (founder, 2026-11-09) ═══════════════════════════════
 *
 * "space feels so limited i dont feel like i can talk for hours". The view
 * held the words as one short centred line. What is held here: a long talk
 * is rendered in full inside a page that scrolls (never clipped to a line),
 * the newest words stay in view unless the person scrolled up to reread,
 * and the words still being guessed at arrive softly until they settle.
 * jsdom has no layout, so the scroll geometry is given by hand and the CSS is
 * read for the rules that would clip.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `components/Companion` stands in for
 * the creature, which draws on a canvas, and records what it is told it hears. The view's own words, scroll and
 * settling run.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ListeningView, settledLength } from '../src/components/ListeningView';

const hearing = vi.fn();
vi.mock('../src/components/Companion', () => ({ Companion: (props: { hearing?: number }) => { hearing(props.hearing); return null; } }));

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

const show = (words: string) =>
  act(async () => root.render(<ListeningView locale="en-US" words={words} onDone={() => {}} />));
const page = () => host.querySelector<HTMLDivElement>('.waka-listening-page')!;
const words = () => host.querySelector<HTMLElement>('.waka-listening-words')!;
/** jsdom lays nothing out; give the page a height and a scroll height. */
const geometry = (el: HTMLElement, scrollHeight: number, clientHeight: number) => {
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => scrollHeight });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => clientHeight });
};
const css = readFileSync(join(__dirname, '..', 'src', 'styles', 'claims.css'), 'utf8');
const rule = (selector: string) => {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(match => match[1]!.replace(/\/\*[\s\S]*?\*\//g, '').split(',').some(part => part.trim() === selector));
  return found?.[2] ?? '';
};

it('renders a long talk in full inside a page that scrolls, not cut to one line', async () => {
  const talk = Array.from({ length: 60 }, (_, at) => `This is sentence number ${at + 1} of a long talk about the coffee shop.`).join(' ')
    + '\n\nAnd a second paragraph after a pause.';
  await show(talk);
  expect(words().textContent, 'the transcript was shortened').toBe(talk);
  expect(page().contains(words()), 'the words are not inside the scrolling page').toBe(true);
  expect(rule('.waka-listening-page'), 'the page does not scroll').toMatch(/overflow-y:\s*auto/);
  const look = rule('.waka-listening-words');
  expect(look, 'the words do not keep their line breaks').toMatch(/white-space:\s*pre-wrap/);
  expect(look, 'the words are clipped to a line').not.toMatch(/nowrap|line-clamp|text-overflow|max-height/);
  /* The words are not a live region; "Listening…" is the one thing said. */
  expect(words().closest('[aria-live], [role="status"], [role="log"]')).toBeNull();
});

it('keeps the newest words in view, but not while the person has scrolled up to reread', async () => {
  await show('first words');
  const el = page();
  geometry(el, 2000, 500);
  await show('first words and more');
  expect(el.scrollTop, 'the newest words were not brought into view').toBe(2000);

  /* Up to reread: the page holds still as more words arrive. */
  el.scrollTop = 300; await act(async () => el.dispatchEvent(new Event('scroll')));
  geometry(el, 2400, 500);
  await show('first words and more and even more');
  expect(el.scrollTop, 'the page yanked the reader back down').toBe(300);

  /* Back down near the end: it follows again. */
  el.scrollTop = 1880; await act(async () => el.dispatchEvent(new Event('scroll')));
  geometry(el, 2800, 500);
  await show('first words and more and even more and the end');
  expect(el.scrollTop).toBe(2800);
});

it('lets the words still being guessed at arrive softly, then settle', async () => {
  vi.useFakeTimers();
  await show('what I wrote before.');
  expect(host.querySelector('.waka-listening-arriving'), 'the note already there read as arriving').toBeNull();
  await show('what I wrote before. the guy at the cof');
  expect(host.querySelector('.waka-listening-arriving')?.textContent).toBe(' the guy at the cof');
  await show('what I wrote before. the guy at the coffee shop');
  expect(host.querySelector('.waka-listening-arriving')?.textContent, 'a rewritten guess did not stay soft').toBe('coffee shop');
  await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
  expect(host.querySelector('.waka-listening-arriving'), 'the words never settled').toBeNull();
  expect(words().textContent).toBe('what I wrote before. the guy at the coffee shop');
});

it('rests what was said a while ago in dimmer ink than the last stretch', async () => {
  const long = 'An earlier thought that goes on for a while. '.repeat(20);
  await show(long);
  expect(host.querySelector('.waka-listening-earlier')?.textContent?.length).toBeGreaterThan(0);
  expect(host.querySelector('.waka-listening-recent')?.textContent?.length).toBeGreaterThan(0);
  expect(words().textContent).toBe(long);
});

it('finds where a new result stops matching the last, at a word\'s start', () => {
  expect(settledLength('the guy at the cof', 'the guy at the coffee shop')).toBe('the guy at the '.length);
  expect(settledLength('same', 'same')).toBe(4);
  expect(settledLength('', 'hello')).toBe(0);
  expect(settledLength('one two', 'one two three')).toBe('one two'.length);
  expect(settledLength('one tw', 'one two')).toBe('one '.length);
});

/* The line about where speech goes is gone (founder, 2026-11-10: "remove"). */
it('has Done as a word and nothing else in its foot', async () => {
  await show('');
  const foot = host.querySelector('.waka-listening-foot')!;
  expect(foot.querySelector('.waka-listening-notice')).toBeNull();
  expect(foot.querySelector('.waka-listening-done')?.textContent).toBe('Done');
  expect(document.activeElement).toBe(foot.querySelector('.waka-listening-done'));
});

/* 2026-12-30 */
it('WAKA hears the words as they arrive, and stands straight while it is paused', async () => {
  await show('the guy'); expect(hearing).toHaveBeenLastCalledWith(2);
  await act(async () => root.render(<ListeningView locale="en-US" words="the guy" onDone={() => {}} dictation={{ held: true, pause: () => {}, resume: () => {}, discard: () => {} }} />));
  expect(hearing).toHaveBeenLastCalledWith(undefined);
});

/* A misheard word is put right BEFORE it is saved, by pressing it (2026-12-30). */
it('opens the note at the letter pressed, for a thumb, and at the end for a screen reader, whose button is named', async () => {
  const mend = vi.fn(), held = { held: true, pause: () => {}, resume: () => {}, discard: () => {} };
  const talk = 'what I wrote. the guy at the coffee shop said nobody rushes';
  const say = (text: string, paused = false) => act(async () => root.render(<ListeningView locale="ko-KR" words={text} onDone={() => {}} onSave={() => {}} onMend={mend} dictation={paused ? held : { ...held, held: false }} />));
  await say(''); expect(host.querySelector('.waka-listening-mend'), 'nothing said yet, and it can be put right').toBeNull();
  await say('what I wrote.'); await say(talk);
  const parts = [...words().querySelectorAll('span')]; expect(parts.length).toBeGreaterThan(1);
  const last = parts.at(-1)!, page = document as unknown as { caretPositionFromPoint?: unknown };
  page.caretPositionFromPoint = () => ({ offsetNode: last.firstChild, offset: 5 });
  try {
    await act(async () => last.click()); expect(mend).toHaveBeenLastCalledWith(talk.length - last.textContent!.length + 5);
    await say(talk, true); await act(async () => words().click()); expect(mend, 'paused, the words do not answer').toHaveBeenCalledTimes(2);
  } finally { delete page.caretPositionFromPoint; }
  const named = host.querySelector<HTMLButtonElement>('.waka-listening-mend')!;
  expect(named.textContent).toBe('고치기'); expect(named.classList.contains('sr-only')).toBe(true);
  await act(async () => named.click()); expect(mend).toHaveBeenLastCalledWith(null);
});

it('saves with the press that ends it where the note is new, and never an empty one', async () => {
  const saved = vi.fn(), done = vi.fn(), last = () => host.querySelector<HTMLButtonElement>('.waka-listening-done')!;
  const say = (words: string) => act(async () => root.render(<ListeningView locale="ko-KR" words={words} onDone={done} onSave={saved} />));
  await say(''); expect(last().textContent).toBe('저장'); expect(last().disabled).toBe(true);
  await say('버스에서 생각난 것'); await act(async () => last().click());
  expect(saved).toHaveBeenCalledTimes(1); expect(done).not.toHaveBeenCalled();
  await act(async () => { host.querySelector('.waka-listening')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
  expect(done, 'Escape threw the words at a save').toHaveBeenCalledTimes(1); expect(saved).toHaveBeenCalledTimes(1);
});

it('shows the recording clock, unlocks Save when audio is captured, and shows transcribing state', async () => {
  const discard = vi.fn(), pause = vi.fn(), resume = vi.fn(), saved = vi.fn();
  const base = { held: false, pause, resume, discard };
  await act(async () => root.render(
    <ListeningView
      locale="ko-KR"
      words=""
      onDone={() => {}}
      onSave={saved}
      dictation={{ ...base, seconds: 12, hasAudio: true, transcribing: false }}
    />,
  ));
  expect(host.querySelector('.waka-listening-clock')?.textContent).toBe('0:12');
  const saveBtn = host.querySelector<HTMLButtonElement>('.waka-listening-done')!;
  expect(saveBtn.disabled).toBe(false);

  await act(async () => root.render(
    <ListeningView
      locale="ko-KR"
      words=""
      onDone={() => {}}
      onSave={saved}
      dictation={{ ...base, seconds: 12, hasAudio: true, transcribing: true }}
    />,
  ));
  expect(host.querySelector('.waka-listening-label')?.textContent).toBe('말한 내용을 글로 옮기는 중…');
  expect(host.querySelector('.waka-listening-clock')).toBeNull();
  expect(host.querySelector('.waka-listening-working')).toBeTruthy();
  const acts = host.querySelectorAll<HTMLButtonElement>('.waka-listening-act');
  expect(acts[0]!.disabled).toBe(false); // Discard remains active to cancel
  expect(acts[1]!.disabled).toBe(true); // Pause disabled while transcribing
  expect(host.querySelector<HTMLButtonElement>('.waka-listening-done')!.disabled).toBe(true);
  expect(hearing).toHaveBeenLastCalledWith(undefined);
});

it('offers 1-tap retry and subscribes cleanly to live meter updates', async () => {
  const discard = vi.fn(), pause = vi.fn(), resume = vi.fn(), retry = vi.fn();
  let snapshot = { seconds: 5 as number | null, activity: 1 };
  const listeners = new Set<() => void>();
  const subscribeMeter = (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); };
  const getMeterSnapshot = () => snapshot;

  await act(async () => root.render(
    <ListeningView
      locale="ko-KR"
      words=""
      onDone={() => {}}
      onSave={() => {}}
      dictation={{
        held: false,
        pause,
        resume,
        discard,
        hasAudio: true,
        subscribeMeter,
        getMeterSnapshot,
      }}
    />,
  ));
  expect(host.querySelector('.waka-listening-clock')?.textContent).toBe('0:05');
  expect(hearing).toHaveBeenLastCalledWith(1);

  await act(async () => {
    snapshot = { seconds: 6, activity: 3 };
    listeners.forEach((fn) => fn());
  });
  expect(host.querySelector('.waka-listening-clock')?.textContent).toBe('0:06');
  expect(hearing).toHaveBeenLastCalledWith(3);

  await act(async () => root.render(
    <ListeningView
      locale="ko-KR"
      words=""
      onDone={() => {}}
      onSave={() => {}}
      dictation={{
        held: true,
        pause,
        resume,
        discard,
        retry,
        canRetry: true,
        error: 'dictation-failed',
        hasAudio: true,
      }}
    />,
  ));
  expect(host.querySelector('.waka-listening-label')?.getAttribute('role')).toBe('alert');
  const retryBtn = host.querySelectorAll<HTMLButtonElement>('.waka-listening-act')[1]!;
  expect(retryBtn.textContent).toBe('다시 시도');
  await act(async () => retryBtn.click());
  expect(retry).toHaveBeenCalledOnce();
});
