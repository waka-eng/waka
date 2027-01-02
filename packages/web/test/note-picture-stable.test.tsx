// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6): the `lib/picture-download` transport's
 * presigned read and CORS probe, because delay, failure, and cancellation
 * are network behavior and must be controlled without fetching private
 * bytes. The real NotePicture component allocates the frame, handles
 * decoding events, and replaces its state on attachment changes.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NotePicture } from '../src/components/NotePicture';

const pending = vi.hoisted(() => new Map<string, { resolve: (url: string) => void; reject: () => void; signal?: AbortSignal }>());
vi.mock('../src/lib/picture-download', async original => ({
  ...(await original<typeof import('../src/lib/picture-download')>()),
  freshPictureUrl: (id: string, signal?: AbortSignal) => new Promise<string>((resolve, reject) => pending.set(id, { resolve, reject: () => reject(new Error('offline')), signal })),
  storeAnswersCors: () => false,
}));

let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; pending.clear(); host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const frame = () => host.querySelector<HTMLElement>('.waka-note-picture-open')!;
const draw = async (id: string, size?: { width: number; height: number }) => act(async () => root.render(<NotePicture id={id} label="Synthetic photo" locale="en-US" size={size} />));
const land = async (id: string) => act(async () => pending.get(id)!.resolve(`https://synthetic.test/${id}.png`));
const decode = async () => act(async () => {
  const image = host.querySelector<HTMLImageElement>('img')!;
  Object.defineProperty(image, 'naturalWidth', { value: 2400 });
  Object.defineProperty(image, 'naturalHeight', { value: 1200 });
  image.dispatchEvent(new Event('load'));
});
it('reserves one frame through a deliberately delayed URL and mismatched decoded size', async () => {
  await draw('a', { width: 900, height: 1600 });
  const aspect = frame().style.aspectRatio;
  expect(aspect).toBe('900 / 1600');
  expect(frame().getAttribute('aria-busy')).toBe('true');
  expect(host.textContent).toContain('Loading');
  await land('a');
  expect(frame().style.aspectRatio).toBe(aspect);
  await decode();
  expect(frame().style.aspectRatio).toBe(aspect);
  expect(frame().getAttribute('aria-busy')).toBe('false');
  expect(host.textContent).not.toContain('Loading');
});
it('keeps the same fallback frame on failure and retry, and aborts stale attachment reads', async () => {
  await draw('a');
  const aspect = frame().style.aspectRatio;
  await act(async () => pending.get('a')!.reject());
  expect(frame().style.aspectRatio).toBe(aspect);
  expect(host.querySelector('[role="alert"]')).not.toBeNull();
  await act(async () => frame().querySelector('button')!.click());
  expect(frame().style.aspectRatio).toBe(aspect);
  const abandoned = pending.get('a')!;
  await draw('b', { width: 1600, height: 900 });
  expect(abandoned.signal?.aborted).toBe(true);
  await act(async () => abandoned.resolve('https://synthetic.test/old.png'));
  expect(host.querySelector('img')).toBeNull();
  await land('b'); await decode();
  expect(host.querySelector('img')!.getAttribute('src')).toContain('/b.png');
  expect(frame().style.aspectRatio).toBe('1600 / 900');
});
