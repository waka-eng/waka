// @vitest-environment jsdom
/**
 * THE PHONE'S SIDE OF BEING TOLD (2026-12-29): what `lib/platform/native.ts`
 * asks of the push plugin, and that a build which cannot be told has none.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `@capacitor/core` and
 * `@capacitor/push-notifications`, because the plugin's other half is a phone;
 * `@capacitor/filesystem` and `@capacitor/keyboard`, which the platform sets as it opens; and the
 * build's own `import.meta.env` settings `VITE_API_URL`, `VITE_APP_ENVIRONMENT` and `VITE_PUSH_PLATFORMS`.
 */
import { beforeEach, expect, it, vi } from 'vitest';

const P = vi.hoisted(() => ({ os: 'android', calls: [] as string[], on: new Map<string, (event: unknown) => void>(), channel: null as unknown, receive: 'prompt' }));
vi.mock('@capacitor/core', async original => ({ ...await original<object>(), Capacitor: { getPlatform: () => P.os, isNativePlatform: () => true }, CapacitorHttp: {}, registerPlugin: () => ({}) }));
vi.mock('@capacitor/filesystem', () => ({ Directory: { Cache: 'CACHE' }, Encoding: {}, Filesystem: { rmdir: async () => undefined } }));
vi.mock('@capacitor/keyboard', () => ({ Keyboard: { setResizeMode: async () => undefined }, KeyboardResize: {} }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: {
  checkPermissions: async () => ({ receive: P.receive }), requestPermissions: async () => { P.calls.push('ask'); return { receive: 'granted' }; },
  addListener: async (name: string, run: (event: unknown) => void) => { P.calls.push(`on ${name}`); P.on.set(name, run); return { remove: async () => { P.on.delete(name); } }; },
  createChannel: async (channel: unknown) => { P.calls.push('channel'); P.channel = channel; }, register: async () => { P.calls.push('register'); }, unregister: async () => { P.calls.push('unregister'); } } }));
import { nativePlatform } from '../src/lib/platform/native';

beforeEach(() => { P.calls.length = 0; P.on.clear(); P.receive = 'prompt'; vi.stubEnv('VITE_API_URL', 'https://waka.im'); vi.stubEnv('VITE_APP_ENVIRONMENT', 'production'); vi.stubEnv('VITE_PUSH_PLATFORMS', 'ios,android'); });

it('a build that named no phone, or only the other one, has nothing to ask with', async () => {
  P.os = 'android';
  for (const named of ['', 'ios']) { vi.stubEnv('VITE_PUSH_PLATFORMS', named); expect((await nativePlatform()).notices, named).toBeUndefined(); }
});
it('listens before it registers, and only Android is given a channel, which hides its words on a locked phone', async () => {
  for (const os of ['android', 'ios']) {
    P.os = os; P.calls.length = 0; const notices = (await nativePlatform()).notices!, tokens: string[] = [];
    expect(P.calls, 'something was asked by opening').toEqual([]);
    await notices.register('사람들 소식 알림', token => tokens.push(token)); await notices.register('사람들 소식 알림', token => tokens.push(token));
    expect(P.calls).toEqual(['on registration', ...(os === 'android' ? ['channel', 'register', 'channel', 'register'] : ['register', 'register'])]);
    P.on.get('registration')!({ value: 'token-one' }); expect(tokens, 'told twice').toEqual(['token-one']);
    await notices.unregister(); P.on.get('registration')!({ value: 'token-two' }); expect(tokens).toEqual(['token-one']);
  }
  expect(P.channel).toEqual({ id: 'people', name: '사람들 소식 알림', importance: 4, visibility: 0 });
});
it('reads the phone\'s answer, and only a press opens anything', async () => {
  P.os = 'ios'; const notices = (await nativePlatform()).notices!;
  for (const [receive, answer] of [['prompt', 'ask'], ['prompt-with-rationale', 'ask'], ['granted', 'yes'], ['denied', 'no']]) { P.receive = receive!; expect(await notices.permission()).toBe(answer); }
  expect(await notices.ask()).toBe('yes');
  const pressed: unknown[] = []; await notices.onPress(data => pressed.push(data)); const send = P.on.get('pushNotificationActionPerformed')!;
  send({ actionId: 'dismiss', notification: { data: { chatId: 'x' } } }); send({ actionId: 'tap', notification: { data: { chatId: 'x' } } });
  expect(pressed).toEqual([{ chatId: 'x' }]);
});
