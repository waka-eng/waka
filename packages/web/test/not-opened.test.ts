// @vitest-environment jsdom
/** WAKA THAT CANNOT OPEN SAYS SO, AND CAN BE ASKED AGAIN (2026-12-30, `start.ts`, `lib/not-opened.ts`).
 * An invitation whose sheet failed left the document's three lights breathing for ever.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The app's own file (`main`), as one that cannot be had:
 * the build's loader rejects the same way when its sheet fails. Everything else is real. */
import { beforeEach, expect, it, vi } from 'vitest';

let lands: () => void;
vi.mock('../src/main', () => { lands(); throw new Error('Unable to preload CSS for /assets/main.css'); });
beforeEach(() => { vi.resetModules(); localStorage.clear(); lands = () => undefined; delete window.__wakaInvited; delete window.__wakaHello; document.body.innerHTML = '<div id="root"><style></style><div class="on-its-way"><i></i></div></div>'; });
const root = () => document.getElementById('root')!;

it.each(['ko-KR', 'en-US'])('says it in both languages, theirs first (%s), with a press that opens it again', async (mine) => {
  const { LOCALE_KEY } = await import('../pages-ahead'); localStorage.setItem(LOCALE_KEY, mine);
  await import('../src/start');
  await vi.waitFor(() => expect(root().querySelector('[role="alert"]')).not.toBeNull());
  expect(document.querySelector('.on-its-way')).toBeNull();
  const said = [...root().querySelectorAll('main > span')].map((line) => [line.getAttribute('lang'), line.textContent]);
  const both = [['ko-KR', '지금은 WAKA에 연결할 수 없어요.'], ['en-US', 'Can’t reach WAKA right now.']];
  expect(said).toEqual(mine === 'ko-KR' ? both : both.reverse());
  expect(root().querySelector('button')!.textContent).toContain('다시 시도');
});
it('and says nothing over an app that is already drawn', async () => {
  lands = () => { root().innerHTML = '<p>the app</p>'; };
  await import('../src/start'); await new Promise((done) => setTimeout(done, 50));
  expect(root().innerHTML).toBe('<p>the app</p>');
});
