// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): the canvas, which jsdom does not have,
 * answers with bytes or with what a see-through picture gives; `fetch` is the
 * wire, answering as the attachments routes do; `IntersectionObserver` says
 * what is on screen, `navigator` says what the connection is, and the clock is held. The tile, the thumbnail store, the
 * client and the maker are real. The same walk was made in a real browser
 * with real photographs, by hand. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SavedPhoto } from '../src/components/SavedPhoto';
import { ThumbnailProvider } from '../src/lib/thumbnail-reads';

const SMALL = `data:image/jpeg;base64,/9j/${'A'.repeat(40)}`;
let show: (visible?: boolean) => void, sent: Array<{ url: string; small: string }>, asked: string[], stored: Map<string, string>, offers: boolean, putStatus: number, alpha: number, drawn: number;
let roots: Array<ReturnType<typeof createRoot>>;
beforeEach(() => {
  sent = []; asked = []; stored = new Map(); offers = true; putStatus = 200; alpha = 255; drawn = 0; roots = []; localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const seen: Array<[Element, IntersectionObserverCallback]> = [];
  vi.stubGlobal('IntersectionObserver', class { constructor(private call: IntersectionObserverCallback) {} observe(node: Element) { seen.push([node, this.call]); } unobserve() {} disconnect() {} });
  show = (visible = true) => { for (const [node, call] of seen) if (node.isConnected) call([{ target: node, isIntersecting: visible, intersectionRatio: visible ? 1 : 0 } as IntersectionObserverEntry], null as never); };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage() { drawn++; }, getImageData: () => ({ data: new Uint8ClampedArray([1, 2, 3, alpha]) }) } as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(SMALL);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const id = /attachments\/([^/]+)\//.exec(url)![1]!;
    if (init.method === 'PUT') { const { small } = JSON.parse(String(init.body)); sent.push({ url, small }); if (putStatus === 200) stored.set(id, small); return new Response(JSON.stringify({ attachmentId: id, stored: true }), { status: putStatus }); }
    asked.push(url);
    return new Response(JSON.stringify({ attachmentId: id, ...(stored.has(id) ? { url: stored.get(id) } : { url: `https://bucket.test/${id}?signed`, ...(offers ? { makeSmall: true } : {}) }) }));
  }));
});
afterEach(async () => { for (const root of roots) await act(async () => root.unmount()); document.body.innerHTML = ''; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function list(ids: string[], small = true, owner = 'a:p') {
  const host = document.createElement('div'); document.body.append(host); const root = createRoot(host); roots.push(root);
  const render = (who: string | null) => act(async () => root.render(<ThumbnailProvider owner={who}>{ids.map(id => <SavedPhoto key={id} id={id} small={small} />)}</ThumbnailProvider>));
  await render(owner); await act(async () => show()); await settle();
  return { host, render, images: () => [...host.querySelectorAll('img')], leave: () => act(async () => root.unmount()) };
}
/** The browser finished one: jsdom loads no image. */
const loads = (image: HTMLImageElement) => act(async () => { Object.defineProperties(image, { naturalWidth: { value: 3000 }, naturalHeight: { value: 4000 } }); image.dispatchEvent(new Event('load')); });
const fails = (image: HTMLImageElement) => act(async () => { image.dispatchEvent(new Event('error')); });

it('draws the small one from the very image on the tile, stores it, and shows it from then on', async () => {
  const { images } = await list(['one']);
  expect(images()[0]!.getAttribute('src'), 'nothing of ours goes to the file host').toBe('https://bucket.test/one?signed');
  expect(images()[0]!.crossOrigin).toBe('anonymous');
  await loads(images()[0]!); expect(sent).toEqual([]);
  await settle(1_000);
  expect(sent).toEqual([{ url: expect.stringContaining('/attachments/one/small'), small: SMALL }]);
  expect(images()[0]!.getAttribute('src'), 'the picture in front of them does not change').toBe('https://bucket.test/one?signed');
  await act(async () => show(false)); expect(images()).toHaveLength(0);
  await act(async () => show()); expect(images()[0]!.getAttribute('src')).toBe(SMALL); expect(images()[0]!.crossOrigin).toBeNull();
  expect(asked).toHaveLength(1);
});
it('one at a time, and none while the list is moving', async () => {
  const { images } = await list(['a', 'b', 'c']);
  for (const image of images()) await loads(image);
  for (let i = 0; i < 10; i++) { document.dispatchEvent(new Event('scroll')); await settle(200); }
  expect(drawn).toBe(0);
  await settle(101); expect(drawn).toBe(1);
  await settle(2_000); expect(sent.map(row => /attachments\/(.)/.exec(row.url)![1])).toEqual(['a', 'b', 'c']);
});
it('leaves alone what is drawn large, what the server does not offer, and any connection to be spared', async () => {
  for (const [line, online] of [[{ saveData: true }, true], [{ type: 'cellular' }, true], [{ effectiveType: '3g' }, true], [{ effectiveType: '4g' }, false]] as const) {
    vi.stubGlobal('navigator', Object.create(navigator, { connection: { value: line }, onLine: { value: online } }));
    const { images, leave } = await list(['one']); expect(images()[0]!.crossOrigin, JSON.stringify(line)).toBeNull();
    await loads(images()[0]!); await settle(1_000); await leave();
  }
  vi.stubGlobal('navigator', Object.create(navigator, { connection: { value: undefined }, onLine: { value: true } }));
  const large = await list(['one'], false); expect(large.images()[0]!.crossOrigin).toBeNull(); await loads(large.images()[0]!); await large.leave();
  offers = false; const plain = await list(['one']); expect(plain.images()[0]!.crossOrigin).toBeNull(); await loads(plain.images()[0]!);
  await settle(2_000); expect(sent).toEqual([]); expect(drawn).toBe(0);
});
it('a see-through picture stays as it is and is not drawn again on the next visit', async () => {
  alpha = 100; const first = await list(['one']); await loads(first.images()[0]!); await settle(1_000);
  expect(drawn).toBe(1); expect(sent).toEqual([]); await first.leave();
  const next = await list(['one']); expect(next.images()[0]!.crossOrigin).toBeNull(); await loads(next.images()[0]!); await settle(1_000);
  expect(drawn).toBe(1); await next.leave();
  alpha = 255; const someone = await list(['one'], true, 'b:q'); expect(someone.images()[0]!.crossOrigin, 'known of this person\'s only').toBe('anonymous');
});
it('where the file host refuses reading, the picture still shows, and no other is asked that way', async () => {
  const { images } = await list(['one']); await fails(images()[0]!); await settle(1_600);
  expect(images()[0]!.getAttribute('src')).toBe('https://bucket.test/one?signed'); expect(images()[0]!.crossOrigin).toBeNull();
  await loads(images()[0]!); await settle(1_000); expect(sent).toEqual([]);
});
it('one that opens neither way does not stop the others', async () => {
  const { images } = await list(['odd', 'fine']); await fails(images()[0]!); await settle(1_600); await fails(images()[0]!);
  await loads(images().at(-1)!); await settle(5_000); expect(sent.map(row => row.url)).toEqual([expect.stringContaining('/fine/small')]); expect(asked.filter(url => url.includes('odd'))).toHaveLength(2);
});
it('a refusal to store ends it for this visit; one taken away meanwhile does not', async () => {
  putStatus = 404; const gone = await list(['a', 'b']); for (const image of gone.images()) await loads(image); await settle(2_000); expect(sent).toHaveLength(2); await gone.leave();
  sent = []; putStatus = 500; const { images } = await list(['c', 'd']); for (const image of images()) await loads(image); await settle(5_000); expect(sent).toHaveLength(1);
});
it('nothing waits past the person it was for', async () => {
  const { images, render } = await list(['one', 'two']); for (const image of images()) await loads(image);
  await render(null); await settle(5_000); expect(drawn).toBe(0); expect(sent).toEqual([]);
});
