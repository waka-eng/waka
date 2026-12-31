// @vitest-environment jsdom
/**
 * "화면을 일부 불러오지 못했어요." SAYS WHICH FILE OR WHICH ERROR IT WAS, AND NOTHING ELSE (2026-12-31). It came once in a
 * long walk, and the report was the one word "render": nobody could say what had failed.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): only `fetch`, so that nothing is sent, and `window.location`, because reports leave
 * from waka.im alone and jsdom cannot reload. The boundary, `analytics.ts` and the installed SDK are the real ones, so what
 * is read here is what would leave the page. Every line and address is invented.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SurfaceBoundary } from '../src/components/SurfaceBoundary';
import { startAnalytics } from '../src/lib/analytics';
import { t } from '../src/lib/locales';
import { toldOf, whatFailed } from '../src/lib/what-failed';

const true_ = window.location, SITE = 'https://waka.im', ID = '11111111-1111-4111-8111-111111111111', THEIRS = '어제 책방에서 적은 말';
const sent: string[] = []; let host: HTMLElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; sent.length = 0; sessionStorage.clear(); sessionStorage.setItem('waka:surface-reloaded', String(Date.now()));
  Object.defineProperty(window, 'location', { configurable: true, writable: true, value: { origin: SITE, hostname: 'waka.im', host: 'waka.im', protocol: 'https:', href: `${SITE}/?chat=${ID}`, pathname: '/', search: `?chat=${ID}`, hash: '', reload: vi.fn(), assign: vi.fn() } });
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1');
  vi.spyOn(console, 'error').mockImplementation(() => undefined); vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const transport = vi.fn(async (_url: unknown, options: RequestInit = {}) => { sent.push(typeof options.body === 'string' ? options.body : await new Response(options.body).text()); return new Response('{}', { status: 200 }); });
  vi.stubGlobal('fetch', transport); window.fetch = transport as never; startAnalytics('phc_public_local_test', 'https://us.i.posthog.com');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); Object.defineProperty(window, 'location', { configurable: true, writable: true, value: true_ }); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
/** The sentence is on the page; what was told of it. */
async function told(error: unknown, page = 'the chat'): Promise<{ said: string; props: Record<string, unknown> }> {
  const Breaks = (): JSX.Element => { throw error; };
  await act(async () => root.render(<SurfaceBoundary surface={page}><Breaks /></SurfaceBoundary>)); expect(host.textContent).toContain(t('en-US', 'surfaceUnavailableTitle'));
  /* React's development build throws it at the window once more, which is told apart as `unhandled`: the page's own is one */
  const mine = () => sent.filter(body => JSON.parse(body).batch[0].properties.failure === 'render');
  await vi.waitFor(() => expect(mine()).toHaveLength(1), { timeout: 5_000 }); return { said: sent.join('\n'), props: JSON.parse(mine()[0]!).batch[0].properties };
}
const thrown = (kind: ErrorConstructor, message: string, ...frames: string[]) => { const error = new kind(message); error.stack = `${kind.name}: ${message}\n${frames.join('\n')}`; return error; };

it('a file that never came: its name, and the page that asked', async () => {
  const { props } = await told(new TypeError(`Failed to fetch dynamically imported module: ${SITE}/assets/ConversationPanel-Ab12_-xY.js`));
  expect(props).toMatchObject({ failure: 'render', kind: 'file_missing', file: 'ConversationPanel-Ab12_-xY.js', page: 'the chat', $exception_fingerprint: 'waka_render_file_missing_ConversationPanel.js' });
  expect((props.$exception_list as Array<{ value: string }>)[0]!.value).toBe('render file_missing ConversationPanel-Ab12_-xY.js');
});
it('an error while drawing: its kind and its place, and not one of its words', async () => {
  const { said, props } = await told(thrown(RangeError, `${THEIRS} ${SITE}/api/conversations/${ID} ${SITE}/assets/Said-By-Them.js`, `    at draw (${SITE}/assets/Home-Zz98aaBB.js:12:3456)`, `    at ${SITE}/assets/react-11112222.js:1:2`));
  expect(props).toMatchObject({ kind: 'RangeError', file: 'Home-Zz98aaBB.js:12:3456', page: 'the chat' });
  for (const never of [THEIRS, ID, 'Said-By-Them', '/api/', 'conversations', SITE]) expect(said).not.toContain(never);
});
it('every kind of failure it can be', () => {
  expect(whatFailed(new Error('Importing a module script failed.'), 'the world')).toEqual({ kind: 'file_missing', file: undefined, page: 'the world' });
  expect(whatFailed(new Error('Unable to preload CSS for /assets/Home-Ab12Cd34.css'))).toEqual({ kind: 'style_missing', file: 'Home-Ab12Cd34.css' });
  expect(whatFailed(thrown(Error, 'Minified React error #310; visit https://react.dev/errors/310 for the full message', `a@${SITE}/assets/react-11112222.js:4:77`), undefined, `\n    at Said (${SITE}/assets/Home-Zz98aaBB.js:3:9)`)).toEqual({ kind: 'react_310', file: 'react-11112222.js:4:77', drawing: 'Home-Zz98aaBB.js:3:9' });
  expect(whatFailed(new DOMException('no such node', 'NotFoundError'))).toMatchObject({ kind: expect.stringMatching(/^(?:NotFoundError|not_an_error)$/) });
  const own = new Error('x'); own.name = THEIRS; own.stack = ''; expect(whatFailed(own)).toEqual({ kind: 'Error', file: undefined }); expect(whatFailed(THEIRS)).toEqual({ kind: 'not_an_error' });
  /* a request of theirs that failed is not a file, and somebody else's file is not ours */
  expect(whatFailed(thrown(TypeError, 'Failed to fetch', `at https://elsewhere.example/assets/x.js:1:1`))).toEqual({ kind: 'TypeError', file: undefined });
});
it('nothing leaves that is not of our own making, whoever hands it over', () => {
  expect(toldOf({ kind: THEIRS })).toBeNull();
  expect(toldOf({ kind: 'TypeError', file: `${SITE}/api/${ID}`, drawing: THEIRS, page: ID })).toEqual({ kind: 'TypeError' });
});
it('every page that can say it is named in plain words that may leave', () => {
  const read = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(one => one.isDirectory() ? read(join(dir, one.name)) : /\.tsx$/.test(one.name) ? [readFileSync(join(dir, one.name), 'utf8')] : []);
  const names = read(join(__dirname, '../src')).flatMap(text => [...text.matchAll(/<SurfaceBoundary surface="([^"]+)"/g), ...text.matchAll(/latePiece[^;]*?name: ?['"]([^'"]+)['"]/g)].map(found => found[1]!));
  expect(names.length).toBeGreaterThan(40); for (const page of names) expect(toldOf({ kind: 'Error', page }), page).toEqual({ kind: 'Error', page });
});
