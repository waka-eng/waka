// @vitest-environment jsdom
/**
 * WORDS BROUGHT IN FROM SETTINGS (2026-12-31): the page says "Saved" with home behind it, so the way to somebody stands here.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The save itself is handed in, as Settings is given it.
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { BringInGroups, useBringIn, type BringIn } from '../src/components/SettingsBringIn';

it('has it once such words are saved, not before, and for no others', async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const onWords = vi.fn(async () => undefined), bringIn = { state: 'idle', trouble: [], onPhotos: vi.fn(), onFiles: vi.fn(), onWords, onSeveral: vi.fn(), onSaves: vi.fn() } as unknown as BringIn;
  const Page = () => <BringInGroups locale="ko-KR" bringIn={bringIn} here={useBringIn(bringIn)} />;
  const host = document.createElement('div'), root = createRoot(host); document.body.append(host); await act(async () => root.render(<Page />));
  const paste = async (words: string) => { await act(async () => { const area = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, words); area.dispatchEvent(new Event('input', { bubbles: true })); }); };
  const save = () => act(async () => host.querySelector<HTMLButtonElement>('[data-settings-commit]')!.click()), way = () => host.querySelector('[data-help-here]')?.textContent ?? null;
  await paste('오늘 강연 좋았다'); await save(); expect(way()).toBeNull();
  onWords.mockRejectedValueOnce(new Error('no')); await paste('나 진짜 죽고 싶어'); expect(way()).toBeNull(); await save(); expect(way(), 'said over what was not saved').toBeNull();
  await save(); expect(way()).toBe('사람이 받는 전화 보기');
  await act(async () => root.unmount()); host.remove();
});
