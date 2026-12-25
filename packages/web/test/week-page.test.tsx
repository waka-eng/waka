// @vitest-environment jsdom
/**
 * THE WEEK, ON A PHONE (goal `the-week-comes-home`, task E1), pressed end to
 * end: a cohort member opens it during a talk and is typing at once; the
 * moment is the talk on the clock, one tap changes it; "In the cohort" is off
 * until chosen and remembered after; Save sends the save and puts it in the
 * cohort under the moment, and the classmate who kept the same thing is
 * named while "Saved" stands. With no network the save waits and arrives by
 * itself when the network returns. Anyone outside a cohort is sent home; a
 * phone opened in a dead hall keeps the last seat it saw. A voice recording
 * joins the save.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `createInspiration` in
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
}));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => { if ((net as { cohortsSlow?: boolean }).cohortsSlow) return new Promise<never>(() => {}); if ((net as { cohortsDown?: boolean }).cohortsDown) throw new TypeError('Failed to fetch'); return net.cohorts; },
  listCohortMoments: async () => [
    { id: 'm-1', title: '첫 talk: Founders', speaker: null, startsAt: '2027-01-24T10:00:00+09:00', endsAt: '2027-01-24T11:00:00+09:00' },
    { id: 'm-2', title: 'Second talk: 두 번째', speaker: null, startsAt: '2027-01-24T13:00:00+09:00', endsAt: '2027-01-24T14:00:00+09:00' },
  ],
  getWhoElse: async () => net.who,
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

it('the talk on the clock, the toggle off until chosen and remembered, and who else named', async () => {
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

  /* the choice is remembered for this profile */
  await act(async () => root.unmount());
  root = createRoot(host);
  await open();
  expect($<HTMLInputElement>('[data-act="in-cohort"]')!.checked).toBe(true);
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
