// @vitest-environment jsdom
/*
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * Nothing. The router, the address reader and the redirect are the real ones;
 * the page itself is `one-note.test.tsx`'s business.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { SaveLink } from '../src/components/SaveLink';

let host: HTMLDivElement, root: Root;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const Address = () => { const at = useLocation(); return <p>{at.pathname + at.search}</p>; };
const land = async (address: string) => {
  await act(async () => root.render(<MemoryRouter initialEntries={[address]}><Address /><Routes>
    {/* as main.tsx arranges it: a layout that draws no child route */}
    <Route element={<SaveLink><b>the world</b></SaveLink>}><Route path="/" element={<></>} /><Route path="/inspirations/:inspirationId" element={<></>} /></Route></Routes></MemoryRouter>));
  expect(host.querySelector('b')!.textContent).toBe('the world');
  return host.querySelector('p')!.textContent;
};

it('a link to a save lands on the page a press opens', async () => {
  expect(await land('/inspirations/save-1')).toBe('/?open=saves&note=save-1');
});
it.each(['/?view=field&inspiration=save-1', '/inspirations/save-1?reflection=answer-1', '/inspirations/save-1?profile=p2'])('%s is left as it is', async (address) => {
  expect(await land(address)).toBe(address);
});
it('stands around the world in main.tsx, where it can run', () => {
  expect(readFileSync(resolve(__dirname, '../src/main.tsx'), 'utf8')).toContain('<Route element={<SaveLink><ProtectedHome /></SaveLink>}>');
});
