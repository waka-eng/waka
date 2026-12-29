// @vitest-environment jsdom
/**
 * WHAT LEAVES THE INSTALLED APP (2026-12-29). A web view downloads nothing, has
 * no second tab, and lives at an address nobody else can open. A picture, a file
 * and a link each go out by the phone's own way, and nothing says it went when it did not.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/platform` (the app's build, its phone
 * services recorded), `@capacitor/core`, `@capacitor/filesystem`, `@capacitor/share`,
 * `@capacitor/app`, `@capacitor/browser` and `@capacitor/keyboard` (the phone, which is not here), and
 * `lib/api` for `fetchAttachmentUrl` alone. `window.open` is watched: it may not be used. `navigator`'s `userAgent` names the phone.
 * The env `VITE_PUBLIC_WEB_URL`, `VITE_API_URL` name the site. The hook and components are real.
 */
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ handFile: vi.fn(), openFile: vi.fn(async () => undefined), share: vi.fn(), write: vi.fn(), clear: vi.fn(async () => undefined), platform: 'ios' }));
vi.mock('../src/lib/platform', async original => ({ ...await original<typeof import('../src/lib/platform')>(), isMobileBuild: true,
  platformServices: async () => ({ handFile: phone.handFile, openFile: phone.openFile }) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchAttachmentUrl: vi.fn(async (id: string) => `https://store.example.test/${id}`) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => phone.platform }, CapacitorHttp: {}, registerPlugin: () => ({}) }));
vi.mock('@capacitor/app', () => ({ App: {} }));
vi.mock('@capacitor/browser', () => ({ Browser: {} }));
vi.mock('@capacitor/keyboard', () => ({ Keyboard: { setResizeMode: async () => undefined }, KeyboardResize: { Native: 'native' } }));
vi.mock('@capacitor/share', () => ({ Share: { share: phone.share } }));
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE', Data: 'DATA' }, Encoding: { UTF8: 'utf8' }, Filesystem: { writeFile: phone.write, rmdir: phone.clear } }));

import { MessageAttachments } from '../src/components/MessageAttachments';
import { JoinLink } from '../src/components/console/JoinLink';
import { nativePlatform } from '../src/lib/platform/native';
import { useShareImage } from '../src/lib/use-share-image';

let root: Root, host: HTMLDivElement;
const open = vi.fn();
const picture = new Blob(['picture'], { type: 'image/png' });
const NAMES = { download: 'waka-home.png', share: 'waka-home.png' };
let sheet: ReturnType<typeof useShareImage>;
function Sheet() { const made = useShareImage(picture, NAMES, { fallback: 'copy' }); useEffect(() => { sheet = made; }); return null; }
beforeEach(() => {
  vi.clearAllMocks(); phone.platform = 'ios';
  vi.stubEnv('VITE_PUBLIC_WEB_URL', 'https://waka.im'); vi.stubEnv('VITE_API_URL', 'https://waka.im');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(window, 'open').mockImplementation(open);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

it('a picture goes to the phone\'s sheet, there is no download to promise, and closing the sheet says nothing', async () => {
  await act(async () => root.render(<Sheet />));
  expect(sheet).toMatchObject({ canShare: true, canDownload: false });
  phone.handFile.mockResolvedValueOnce('closed');
  await act(async () => sheet.share());
  expect(phone.handFile.mock.calls[0]).toEqual([expect.objectContaining({ size: picture.size }), 'waka-home.png']);
  expect(sheet.notice).toBeNull();
  phone.handFile.mockRejectedValueOnce(new Error('no sheet'));
  await act(async () => sheet.share());
  expect(sheet.notice).toBe('downloadFailed');
});
it('a file in a chat opens over the app, never in a tab of it', async () => {
  await act(async () => root.render(<MessageAttachments locale="ko-KR" attachments={[{ id: 'f-1', conversationId: 'c', messageId: 'm', staged: false, createdAt: '2026-12-29T00:00:00Z', type: 'file', name: '계획.pdf', contentType: 'application/pdf', size: 9 }]} />));
  await act(async () => { host.querySelector<HTMLElement>('.chat-attachment-file')!.click(); });
  await vi.waitFor(() => expect(phone.openFile).toHaveBeenCalledWith('https://store.example.test/f-1'));
  expect(open).not.toHaveBeenCalled();
});
it('a link to give somebody is the site\'s, not the app\'s own', async () => {
  await act(async () => root.render(<JoinLink locale="ko-KR" joinCode="abc" />));
  expect(host.innerHTML).toContain('waka.im/join/abc'); expect(host.innerHTML).not.toContain('localhost');
});
it('the file is written to the cache, handed over by its address, and let go of once an iPhone is done with it', async () => {
  const services = await nativePlatform();
  phone.write.mockResolvedValue({ uri: 'file:///cache/waka-handed/waka-home.png' }); phone.share.mockResolvedValueOnce({});
  phone.clear.mockClear();
  expect(await services.handFile(picture, 'waka-home.png')).toBe('handed');
  expect(phone.write).toHaveBeenCalledWith({ path: 'waka-handed/waka-home.png', data: btoa('picture'), directory: 'CACHE', recursive: true });
  expect(phone.share).toHaveBeenCalledWith({ files: ['file:///cache/waka-handed/waka-home.png'] });
  expect(phone.clear).toHaveBeenCalledTimes(2);
  phone.share.mockRejectedValueOnce(new Error('Share canceled'));
  expect(await services.handFile(picture, 'waka-home.png')).toBe('closed');
  phone.share.mockRejectedValueOnce(new Error('disk'));
  await expect(services.handFile(picture, 'waka-home.png')).rejects.toThrow('disk');
  await expect(services.handFile(picture, '../secret.png')).rejects.toThrow('file name');
});
it('on Android it stays until the next opening: the app it went to may still be reading', async () => {
  phone.platform = 'android';
  const services = await nativePlatform();
  phone.write.mockResolvedValue({ uri: 'file:///cache/waka-handed/a.png' }); phone.share.mockResolvedValue({}); phone.clear.mockClear();
  await services.handFile(picture, 'a.png');
  expect(phone.clear).toHaveBeenCalledTimes(1);
});
it('Android is asked for a photo in the one word its web view opens the camera for', async () => {
  const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 15; Pixel 9; wv)');
  vi.resetModules();
  expect((await import('../src/lib/inspiration-photo')).CAMERA_ACCEPT).toBe('image/*');
  agent.mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)'); vi.resetModules();
  expect((await import('../src/lib/inspiration-photo')).CAMERA_ACCEPT).toBe('image/jpeg,image/png,image/webp,image/gif,image/avif');
});
