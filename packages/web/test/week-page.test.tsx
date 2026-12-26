// @vitest-environment jsdom
/**
 * THE WEEK, ON A PHONE (goal `the-week-comes-home`, task E1), pressed end to
 * end: a cohort member opens it during a talk and is typing at once; the
 * moment is the talk on the clock, one tap changes it; "In the cohort" is off
 * for every save until chosen; Save sends the save and puts it in the
 * cohort under the moment, and the classmate who kept the same thing is
 * named while "Saved" stands. With no network the save waits and arrives by
 * itself when the network returns. Anyone outside a cohort is sent home; a
 * phone opened in a dead hall keeps the last seat it saw. A voice recording
 * joins the save.
 *
 * After a save, one thing (founder, 2026-12-26): the first reading when it
 * is offered, else who else, else the earlier save this one connects with,
 * shown as that save with the one line why when one stood, else one plain
 * line that nothing is like it yet. The lights come on only while there are
 * earlier saves to go through, and those pass dim under them. It stays until
 * they touch what they write in. The question waits in
 * Back to you. A line written in the evening lights its place until seen.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `createInspiration` and
 * what a save became (its line, close saves, answers) in
 * `lib/api`, in `lib/api/cohorts` the cohort list, the schedule, who-else
 * and the placement (and, for the cohort place, its people and saves),
 * `uploadInspirationMedia` in `lib/inspiration-media-upload` (the signed
 * upload to storage), the browser's `MediaRecorder` and microphone (stood
 * in for, so a recording can be made in Node), in
 * `lib/api/notes` the note's read and write, and `fetchTopOfMind` in
 * `lib/api/top-of-mind`. `indexedDB` is `fake-indexeddb`; the outbox,
 * the draft store, membership and moment-by-the-clock are the real modules.
 * The session (`useAuth` in `lib/auth-context`) is injected, and
 * `lib/platform` says "not the native build" so drafts use the web format.
 * A cohort request that never answers stands for venue wifi. Words mix Korean and English.
 */
import { IDBFactory } from 'fake-indexeddb';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const NOW = Date.parse('2027-01-24T10:30:00+09:00');
const net = vi.hoisted(() => ({
  up: true, cohorts: [] as Array<{ id: string; name: string; timezone: string }>,
  created: [] as string[], kinds: [] as string[], placed: [] as Array<[string, string, string | null]>, who: [] as Array<{ profileId: string; name: string; hue: number }>,
}));
/* What a save became, as the server would say it. */
const after = vi.hoisted(() => ({ looks: [] as unknown[], opened: [] as string[], line: null as string | null, ask: null as { question: string; options: string[] } | null, close: [] as Array<{ id: string; words: string; photoId: string | null; savedAt: string }>,
  offered: false, down: false, picked: [] as number[], said: [] as Array<[string, string]>, tonight: null as { id: string; evening: string; body: string; saves: never[]; verdict: null; novelty: null } | null, asks: 0 }));
vi.mock('../src/lib/platform', () => ({ isMobileBuild: false }));
/* A fresh profile per test, so membership asked once per profile is asked again. */
vi.mock('../src/lib/auth-context', () => ({ useAuth: () => ({
  account: { id: 'account-a' }, profile: { id: `profile-${(globalThis as { run?: number }).run ?? 0}`, name: '지민 Jimin', preferredLocale: 'ko-KR' },
}) }));
vi.mock('../src/lib/api', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api')>(),
  createInspiration: async (input: { text: string; kind?: string; attachments?: Array<{ type: string }> }, options: { requestId: string }) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    net.created.push(input.text);
    net.kinds.push(`${input.kind}:${(input.attachments ?? []).map((item) => item.type).join(',')}`);
    return { id: `save-${options.requestId.slice(0, 8)}`, text: input.text };
  },
  /* `looks`: what each look answers, in turn (the last one stands). Else the
     earlier save with its line, a question alone, or nothing. */
  fetchSaveReaction: async () => {
    if (after.looks.length) return after.looks.length > 1 ? after.looks.shift() : after.looks[0];
    const save = (await after.close)[0];
    if (save) return after.line ? { phase: 'ready', outcome: 'link_with_why', link: { save, why: after.line }, ask: null } : { phase: 'none', outcome: 'link_only', link: { save, why: null } };
    return after.ask ? { phase: 'ready', outcome: null, link: null, ask: after.ask } : { phase: 'none' };
  },
  markLinkOpened: async (id: string) => { after.opened.push(id); },
  fetchSaveThemes: async () => [],
  fetchCloseSaves: async () => after.close,
  answerSaveReaction: async (_id: string, pick: number) => { after.picked.push(pick); },
  answerInWords: async (_id: string, question: string, answer: string) => { if (after.down) throw new TypeError('Failed to fetch'); after.said.push([question, answer]); },
}));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => { if ((net as { cohortsSlow?: boolean }).cohortsSlow) return new Promise<never>(() => {}); if ((net as { cohortsDown?: boolean }).cohortsDown) throw new TypeError('Failed to fetch'); return net.cohorts; },
  listCohortMoments: async () => [
    { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
    { id: 'm-2', title: 'Second talk: 두 번째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
  ],
  getWhoElse: async () => net.who,
  weekReadingOffered: async () => after.offered,
  readWeekReading: async () => null,
  askWeekReading: async () => { after.asks += 1; return { outcome: 'too_few', reading: null }; },
  readTonightLine: async () => after.tonight,
  listCohortPeople: async () => [],
  listCohortSaves: async () => [],
  placeInCohort: async (inspirationId: string, groupId: string, momentId: string | null) => {
    if (!net.up) throw new TypeError('Failed to fetch');
    net.placed.push([inspirationId, groupId, momentId]);
  },
}));

vi.mock('../src/lib/api/top-of-mind', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/top-of-mind')>(),
  fetchTopOfMind: async () => null,
}));
vi.mock('../src/lib/api/notes', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/notes')>(),
  readMomentNote: async () => null,
  writeMomentNote: async (_momentId: string, text: string) => ({ id: 'note-1', momentId: 'm-1', text, updatedAt: '', marks: [] }),
}));

vi.mock('../src/lib/inspiration-media-upload', () => ({
  uploadInspirationMedia: async ({ media }: { media: Array<{ blob?: Blob }> }) =>
    media.map((item) => ({ ...item, uploaded: { key: `k-${Math.random()}`, contentType: item.blob?.type ?? '', size: item.blob?.size ?? 0 } })),
}));

import Week from '../src/pages/Week';

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as { run?: number }).run = ((globalThis as { run?: number }).run ?? 0) + 1;
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  localStorage.clear();
  Object.assign(net, { up: true, cohorts: [{ id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' }], created: [], kinds: [], placed: [], who: [] });
  Object.assign(after, { looks: [], opened: [], line: null, ask: null, close: [], offered: false, down: false, picked: [], said: [], tonight: null, asks: 0 });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const settle = async (n = 30) => { for (let i = 0; i < n; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const open = async () => {
  await act(async () => root.render(
    <MemoryRouter initialEntries={['/week']}><Routes><Route path="/week" element={<Week />} /><Route path="/" element={<p>home</p>} /></Routes></MemoryRouter>,
  ));
  await settle();
};
const $ = <T extends Element>(selector: string) => host.querySelector<T>(selector);
const picked = () => [...host.querySelectorAll('[data-picked]')].map((one) => one.getAttribute('data-picked'));
const type = async (value: string) => {
  const field = $<HTMLTextAreaElement>('.waka-phone-week-field')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
};

it('three places and nothing else: Save, Back to you, Cohort', async () => {
  await open();
  expect([...host.querySelectorAll('[data-place]')].map((b) => b.textContent)).toEqual(['저장', '나에게 돌아온 것', '기수']);
  await act(async () => $<HTMLButtonElement>('[data-place="cohort"]')!.click());
  expect($('[data-cohort-place]')).not.toBeNull();
  expect($('[data-act="save"]')).toBeNull();
  await act(async () => $<HTMLButtonElement>('[data-place="back"]')!.click());
  expect($('[data-back-to-you]')).not.toBeNull();
  await act(async () => $<HTMLButtonElement>('[data-place="save"]')!.click());
  expect($('[data-act="save"]')).not.toBeNull();
});

it('outside a cohort the page is not there: home', async () => {
  net.cohorts = [];
  await open();
  expect(host.textContent).toBe('home');
});

it('opened with no network, the last seat this phone saw is used; it is never sent home for it', async () => {
  await open();
  expect($('[data-act="save"]')).not.toBeNull();
  await act(async () => root.unmount());
  root = createRoot(host);
  (net as { cohortsDown?: boolean }).cohortsDown = true;
  try {
    await open();
    expect($('[data-act="save"]')).not.toBeNull();
    expect(host.textContent).not.toBe('home');
  } finally { (net as { cohortsDown?: boolean }).cohortsDown = false; }
});

it('on wifi that never answers, a seat this phone has seen opens at once (audit finding 14)', async () => {
  await open();
  await act(async () => root.unmount());
  root = createRoot(host);
  (net as { cohortsSlow?: boolean }).cohortsSlow = true;
  try {
    await open();
    expect($('[data-act="save"]')).not.toBeNull();
  } finally { (net as { cohortsSlow?: boolean }).cohortsSlow = false; }
});

it('opening during a talk lands in its note; between talks, in the save field', async () => {
  await open();
  expect(document.activeElement).toBe($('[data-note] textarea'));
  await act(async () => root.unmount());
  root = createRoot(host);
  (globalThis as { run?: number }).run! += 1;
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-24T08:00:00+09:00'));
  await open();
  expect($('[data-note]')).toBeNull();
  expect(document.activeElement).toBe($('.waka-phone-week-field'));
});

it('the library and the camera each add pictures to the save', async () => {
  await open();
  for (const [act_, name] of [['pictures', '앨범 album.png'], ['camera', '카메라 shot.jpg']] as const) {
    const input = $<HTMLInputElement>(`[data-act="${act_}"] input`)!;
    Object.defineProperty(input, 'files', { configurable: true, value: [new File(['p'], name, { type: 'image/png' })] });
    await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })); });
  }
  expect($<HTMLInputElement>('[data-act="camera"] input')!.getAttribute('capture')).toBe('environment');
  expect(picked()).toEqual(['앨범 album.png', '카메라 shot.jpg']);
  /* one press takes one out again, and only it */
  await act(async () => $<HTMLButtonElement>('[data-picked="앨범 album.png"]')!.click());
  expect(picked()).toEqual(['카메라 shot.jpg']);
});

it('a pasted picture joins the save', async () => {
  await open();
  const field = $<HTMLTextAreaElement>('.waka-phone-week-field')!;
  const paste = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown };
  paste.clipboardData = { files: [new File(['p'], '화면 screenshot.png', { type: 'image/png' })] };
  await act(async () => { field.dispatchEvent(paste); });
  expect(paste.defaultPrevented).toBe(true);
  expect(picked()).toEqual(['화면 screenshot.png']);
  expect($<HTMLButtonElement>('[data-act="save"]')!.disabled).toBe(false);
});

it('the talk on the clock, the toggle off for every save until chosen, and who else named', async () => {
  net.who = [{ profileId: 'p-b', name: '학생 B', hue: 200 }];
  await open();
  const moment = $<HTMLButtonElement>('[data-act="moment"]')!;
  expect(moment.textContent).toBe('첫 talk: Founders · 오전 10:00');
  await act(async () => moment.click());
  expect(moment.textContent).toBe('Second talk: 두 번째 · 오후 1:00');
  await act(async () => moment.click());
  expect(moment.textContent).toBe('강연 고르기');
  await act(async () => moment.click());
  expect(moment.getAttribute('aria-pressed')).toBe('true');

  const toggle = $<HTMLInputElement>('[data-act="in-cohort"]')!;
  expect(toggle.checked).toBe(false);
  await act(async () => toggle.click());
  expect(toggle.checked).toBe(true);
  expect($<HTMLButtonElement>('[data-act="save"]')!.disabled).toBe(true);

  await type('작은 팀이 big company보다 빨리 배운다');
  await act(async () => $<HTMLButtonElement>('[data-act="save"]')!.click());
  await settle();
  expect(net.created).toEqual(['작은 팀이 big company보다 빨리 배운다']);
  expect(net.placed).toEqual([[expect.stringMatching(/^save-/), 'cohort-1', 'm-1']]);
  expect($('[data-saved]')?.textContent).toContain('저장했어요');
  expect([...host.querySelectorAll('.waka-who-else-name')].map((li) => li.textContent)).toEqual(['학생 B']);
  expect($<HTMLTextAreaElement>('.waka-phone-week-field')!.value).toBe('');

  /* the next save starts private again, now and when the page is opened again */
  expect($<HTMLInputElement>('[data-act="in-cohort"]')!.checked).toBe(false);
  await act(async () => root.unmount());
  root = createRoot(host);
  await open();
  expect($<HTMLInputElement>('[data-act="in-cohort"]')!.checked).toBe(false);
});

it('a private save is never put in the cohort', async () => {
  await open();
  await type('나만 볼 생각 private');
  await act(async () => $<HTMLButtonElement>('[data-act="save"]')!.click());
  await settle();
  expect(net.created).toEqual(['나만 볼 생각 private']);
  expect(net.placed).toEqual([]);
});

it('with the network cut the save waits, and arrives by itself when the network returns', async () => {
  await open();
  net.up = false;
  await type('지하 강의실, no signal');
  await act(async () => $<HTMLButtonElement>('[data-act="save"]')!.click());
  await settle();
  expect(net.created).toEqual([]);
  expect($('[data-waiting]')?.textContent).toBe('네트워크를 기다리는 중이에요. 연결되면 알아서 보내요.');
  net.up = true;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await settle();
  expect(net.created).toEqual(['지하 강의실, no signal']);
  expect($('[data-waiting]')).toBeNull();
});

it('a voice recording joins the save as sound, and the save sends it', async () => {
  class FakeRecorder {
    static isTypeSupported() { return true; }
    state = 'inactive'; mimeType = 'audio/webm';
    ondataavailable: ((e: { data: Blob }) => void) | null = null; onstop: (() => void) | null = null; onerror: (() => void) | null = null;
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['voice'], { type: 'audio/webm' }) }); void this.onstop?.(); }
  }
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop() {}, addEventListener() {}, removeEventListener() {} }] }) } });
  await open();
  const voice = $<HTMLButtonElement>('[data-act="voice"]')!;
  expect(voice.getAttribute('aria-label')).toBe('음성 녹음');
  await act(async () => voice.click());
  await settle();
  expect(voice.getAttribute('aria-pressed')).toBe('true');
  expect(voice.getAttribute('aria-label')).toBe('완료');
  await act(async () => voice.click());
  await settle();
  expect(picked()).toEqual(['Recording.webm']);
  await act(async () => $<HTMLButtonElement>('[data-act="save"]')!.click());
  await settle();
  expect(net.created).toEqual(['']);
  expect(net.kinds).toEqual(['audio:audio']);
});

const keep = async (text: string) => { await type(text); await act(async () => $<HTMLButtonElement>('[data-act="save"]')!.click()); await settle(60); };
const press = async (selector: string) => { await act(async () => $<HTMLButtonElement>(selector)!.click()); await settle(); };
const DAY_ONE = { id: 'old-1', words: '작은 팀이 더 빨리 배운다\n큰 회사는 회의가 많다', photoId: null, savedAt: '2027-01-23T02:00:00+09:00' };

it('after a save: ONE thing, the earlier save itself under the one line why, opened where it stands', async () => {
  Object.assign(after, { line: '셋이서 만든 것도 작은 팀도 빨리 배워요', close: [DAY_ONE, { ...DAY_ONE, id: 'old-2', words: '둘째' }] });
  await open();
  await keep('Three people shipped this');
  const card = $('[data-saved]')!;
  expect(card.querySelector('[role="status"]')?.textContent).toBe('저장했어요');
  expect(card.querySelector('[role="status"]')?.className, 'heard, not printed beside the line').toBe('sr-only');
  expect(card.querySelector('[data-line]')?.textContent).toBe('셋이서 만든 것도 작은 팀도 빨리 배워요');
  expect(card.querySelectorAll('button'), 'one thing to press').toHaveLength(1);
  expect(card.querySelectorAll('[data-linked-save]'), 'one earlier save, not a list').toHaveLength(1);
  expect($('[data-linked-save="old-1"]')!.className, 'drawn as the saves list draws a save').toContain('waka-list-row');
  expect(card.textContent, 'a label stood over the save').not.toMatch(/가까운|비슷한|관련/);
  expect($('[data-linked-save="old-1"]')?.textContent).not.toContain('큰 회사는 회의가 많다');
  await press('[data-linked-save="old-1"]');
  expect($('[data-linked-save="old-1"]')?.getAttribute('aria-expanded')).toBe('true');
  expect($('[data-linked-save="old-1"]')?.textContent).toContain('큰 회사는 회의가 많다');
  expect(after.opened, 'the press was not counted once').toHaveLength(1);
  /* a touch on what they write in clears it */
  await act(async () => { $('.waka-phone-week-field')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); });
  expect($('[data-saved]')).toBeNull();
});

/* THE MIDDLE STATE (founder, 2026-12-26: "Light while it looks, but also if
   it found nothing, make clear what happened"). */
it('after a save with nothing like it: one plain line, and no lights at any point', async () => {
  after.looks = [{ phase: 'pending', candidates: [] }];
  await open();
  await type('처음 보는 것');
  await act(async () => $<HTMLButtonElement>('[data-act="save"]')!.click());
  const lights: boolean[] = [];
  for (let i = 0; i < 40; i += 1) { await settle(1); lights.push(Boolean($('[data-saved] .chat-thinking-dots'))); }
  expect(lights.some(Boolean), 'lights though the check found nothing').toBe(false);
  expect($('[data-saved] [data-first]')?.textContent).toBe('이런 건 아직 처음이에요. 가까이 둘게요.');
  expect($('[data-saved]')!.querySelectorAll('button, [data-linked-save]')).toHaveLength(0);
});

it('while it looks, the earlier saves pass under its lights, and it ends in the nearest one alone when no line stood', async () => {
  after.looks = [{ phase: 'pending' }, { phase: 'pending', candidates: [DAY_ONE, { ...DAY_ONE, id: 'old-2', words: '둘째' }] }, { phase: 'none', outcome: 'link_only', link: { save: DAY_ONE, why: null } }];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const tick = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
    await act(async () => root.render(<MemoryRouter initialEntries={['/week']}><Routes><Route path="/week" element={<Week />} /></Routes></MemoryRouter>));
    await tick(50); await tick(50);
    await type('Three people shipped this');
    await act(async () => $<HTMLButtonElement>('[data-act="save"]')!.click());
    for (let i = 0; i < 60 && !$('[data-saved] .chat-thinking-dots'); i += 1) await tick(50);
    expect($('[data-saved] .chat-thinking-dots'), 'no lights though there were saves to go through').not.toBeNull();
    expect($('[data-saved] .waka-saved-looking .sr-only')?.textContent).toBe('남겨 둔 것들을 살펴보는 중');
    expect([...host.querySelectorAll('[data-saved] .waka-looking-save .waka-list-lead')].map((one) => one.textContent)).toEqual(['작은 팀이 더 빨리 배운다', '둘째']);
    await tick(1_500); await tick(1_500);
    expect($('[data-saved] .chat-thinking-dots'), 'the lights stayed on').toBeNull();
    expect($('[data-saved] [data-linked-save="old-1"]')).not.toBeNull();
    expect($('[data-saved] [data-line]'), 'a line with no line to say').toBeNull();
  } finally { vi.useRealTimers(); }
});

it('in Back to you the question is one press, or their own words, which stay in the field when keeping them fails', async () => {
  Object.assign(after, { ask: { question: '팀이 작아서였나요?', options: ['작아서', '빨라서'] } });
  await open();
  await keep('Three people shipped this');
  expect($('[data-saved]')?.textContent, 'the question waits in Back to you').not.toContain('팀이 작아서였나요?');
  await press('[data-place="back"]');
  await press('[data-act="say-more"]');
  const field = $<HTMLInputElement>('[data-more]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, '나도 셋이서 해 보고 싶어서');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  after.down = true;
  await press('[data-act="add-more"]');
  expect($<HTMLInputElement>('[data-more]')!.value).toBe('나도 셋이서 해 보고 싶어서');
  after.down = false;
  await press('[data-act="add-more"]');
  expect(after.said).toEqual([['팀이 작아서였나요?', '나도 셋이서 해 보고 싶어서']]);
  await press('[data-place="save"]'); await press('[data-place="back"]');
  await press('[data-answer="1"]');
  expect(after.picked).toEqual([1]);
  expect($('[data-answer="0"]')).toBeNull();
});

it('when there is a reading to be had it is the one thing offered, and one press asks for it', async () => {
  Object.assign(after, { line: '셋이서 만들었네요', offered: true });
  await open();
  await keep('셋째 save');
  expect($('[data-act="read-now"]')?.textContent).toBe('지금까지 저장한 걸로 나를 읽어 주기');
  expect($('[data-saved]')!.querySelectorAll('button')).toHaveLength(1);
  expect(after.asks, 'nothing is read until they press').toBe(0);
  await press('[data-act="read-now"]');
  expect($('[data-back-to-you]')).not.toBeNull();
  expect(after.asks).toBe(1);
});

it('gone on writing before anything came back: nothing arrives under their hands', async () => {
  await open();
  let land = () => {};
  const slow = new Promise<void>((done) => { land = done; });
  const real = after.close;
  Object.defineProperty(after, 'close', { configurable: true, get: () => slow.then(() => [DAY_ONE]) });
  try {
    await keep('Three people');
    await type('이어서 쓰는 중');
    land(); await settle();
    expect($('[data-linked-save]')).toBeNull();
    expect($('[data-saved]')?.textContent).toBe('저장했어요');
  } finally { Object.defineProperty(after, 'close', { configurable: true, writable: true, value: real }); }
});

it("a line written this evening lights Back to you until it is looked at", async () => {
  after.tonight = { id: 't-1', evening: '2027-01-24', body: '작은 팀 쪽에 두 번 멈췄어요', saves: [], verdict: null, novelty: null };
  await open();
  const back = () => $<HTMLButtonElement>('[data-place="back"]')!;
  expect(back().hasAttribute('data-waiting-line')).toBe(true);
  expect(back().getAttribute('title')).toBe('새로 돌아온 것이 있어요');
  await press('[data-place="back"]');
  expect(back().hasAttribute('data-waiting-line')).toBe(false);
  await act(async () => root.unmount()); root = createRoot(host);
  await open();
  expect(back().hasAttribute('data-waiting-line')).toBe(false);
});
