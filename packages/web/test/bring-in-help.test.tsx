// @vitest-environment jsdom
/**
 * SINGLE ITEMS COME INTO THE ORDINARY COMPOSER; settings only imports multiple items. The actual save owns the help frame.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing at the module or network seams. The handoff is handed in, as Settings is given it; the browser clipboard property is supplied for the direct-paste checks.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { BringInGroups, useBringIn, type BringIn } from '../src/components/SettingsBringIn';

it('hands sensitive and ordinary single items to the ordinary save without writing here, and keeps text on a refused handoff', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const opened = vi.fn(), onSingle = vi.fn(async () => undefined), bringIn = { state: 'idle', trouble: [], onPhotos: vi.fn(), onFiles: vi.fn(), onSingle, onSeveral: vi.fn(), onSaves: vi.fn() } as unknown as BringIn;
  const Page = () => <BringInGroups locale="ko-KR" bringIn={bringIn} here={useBringIn(bringIn, opened)} />;
  const host = document.createElement('div'), root = createRoot(host); document.body.append(host); await act(async () => root.render(<Page />));
  const paste = async (words: string) => { await act(async () => { const area = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, words); area.dispatchEvent(new Event('input', { bubbles: true })); }); };
  const next = () => act(async () => host.querySelector<HTMLButtonElement>('[data-settings-commit]')!.click());
  try {
    await act(async () => host.querySelector<HTMLButtonElement>('[data-bring="paste"]')!.click());
    await paste('오늘 강연 좋았다'); await next(); expect(onSingle).toHaveBeenCalledExactlyOnceWith('오늘 강연 좋았다'); expect(opened).toHaveBeenCalledOnce();
    onSingle.mockRejectedValueOnce(new Error('no')); await paste('나 진짜 죽고 싶어'); await next(); expect(opened).toHaveBeenCalledOnce(); expect(host.querySelector('textarea')!.value).toBe('나 진짜 죽고 싶어');
    await next(); expect(onSingle).toHaveBeenLastCalledWith('나 진짜 죽고 싶어'); expect(opened).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-help-here], [data-bring-see]')).toBeNull(); // The ordinary save owns the safety frame; Settings never claims it saved.
  } finally { await act(async () => root.unmount()); host.remove(); }
});

/* The browser's clipboard is the only new boundary: a direct press takes
   text into the real import preview, which still owns the save and refusal. */
it('pastes only on a press, hands a single item to the composer, and never reads twice while permission waits', async () => {
  const read = vi.fn(async () => 'A small thought for later.');
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: read } });
  const onSingle = vi.fn(async () => undefined), onSeveral = vi.fn();
  const bringIn: BringIn = { state: 'idle', trouble: [], onPhotos: vi.fn(), onFiles: vi.fn(), onSingle, onSeveral, onSaves: vi.fn() };
  const Page = () => <BringInGroups locale="en-US" bringIn={bringIn} here={useBringIn(bringIn)} />;
  const host = document.createElement('div'), root = createRoot(host); document.body.append(host);
  try {
    await act(async () => root.render(<Page />));
    const paste = host.querySelector<HTMLButtonElement>('[data-bring="paste"]')!;
    expect(read).not.toHaveBeenCalled(); expect(host.querySelector('textarea, [data-settings-commit]')).toBeNull();
    await act(async () => paste.click());
    expect(read).toHaveBeenCalledTimes(1);
    expect(onSingle).toHaveBeenCalledExactlyOnceWith('A small thought for later.');
    expect(host.querySelector('textarea, [data-settings-commit]')).toBeNull();
    // The manual field is only present after the device refuses the direct press.
    read.mockRejectedValueOnce(new Error('Clipboard permission denied'));
    await act(async () => paste.click());
    const field = host.querySelector('textarea')!, save = host.querySelector<HTMLButtonElement>('[data-settings-commit]')!;
    expect(field).not.toBeNull(); expect(document.activeElement).toBe(field);
    let allow!: (words: string) => void;
    read.mockReturnValueOnce(new Promise(resolve => { allow = resolve; }));
    await act(async () => { paste.click(); paste.click(); });
    expect(read).toHaveBeenCalledTimes(3); expect(save.disabled).toBe(true);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'A thought typed while waiting');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => allow('Late clipboard text'));
    expect(field.value).toBe('A thought typed while waiting'); expect(onSingle).toHaveBeenCalledTimes(1);
    read.mockRejectedValueOnce(new Error('Clipboard permission denied'));
    await act(async () => paste.click());
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('A thought typed while waiting');
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Couldn’t paste');
    expect(save.disabled).toBe(false);
  } finally {
    await act(async () => root.unmount()); host.remove();
    if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor); else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('uses the same multi-note preview and blocks other people’s chats after direct paste', async () => {
  const read = vi.fn(async () => '나와의 채팅 님과 카카오톡 대화\n\n2026년 3월 1일 오후 3:05, 민 : 첫 메모\n2026년 3월 1일 오후 4:05, 민 : 두 번째 메모');
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: read } });
  const onSingle = vi.fn(async () => undefined), onSeveral = vi.fn();
  const bringIn: BringIn = { state: 'idle', trouble: [], onPhotos: vi.fn(), onFiles: vi.fn(), onSingle, onSeveral, onSaves: vi.fn() };
  const Page = () => <BringInGroups locale="ko-KR" bringIn={bringIn} here={useBringIn(bringIn)} />;
  const host = document.createElement('div'), root = createRoot(host); document.body.append(host);
  try {
    await act(async () => root.render(<Page />));
    const paste = host.querySelector<HTMLButtonElement>('[data-bring="paste"]')!;
    expect(host.querySelector('textarea')).toBeNull();
    await act(async () => paste.click());
    const field = host.querySelector('textarea')!, save = host.querySelector<HTMLButtonElement>('[data-settings-commit]')!;
    expect(onSeveral).toHaveBeenCalledTimes(1); expect(onSingle).not.toHaveBeenCalled(); expect(save.disabled).toBe(false);
    // The separate review is opened by Paste itself; no second confirmation to get there.
    expect(onSeveral.mock.calls[0]?.[0]).toBeDefined();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, '');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    read.mockResolvedValueOnce('[민] [오후 3:05] 첫 메모\n[솔] [오후 3:06] 다른 사람의 말');
    await act(async () => paste.click());
    const refusedSave = host.querySelector<HTMLButtonElement>('[data-settings-commit]')!;
    expect(refusedSave.disabled).toBe(true); await act(async () => refusedSave.click());
    expect(onSingle).not.toHaveBeenCalled(); expect(onSeveral).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount()); host.remove();
    if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor); else Reflect.deleteProperty(navigator, 'clipboard');
  }
});
