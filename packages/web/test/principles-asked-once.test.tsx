// @vitest-environment jsdom
/** OPENING HOME ASKS ONCE (2026-12-28): it asked for the principles twice and
 * for their status twice.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the wire, which is what is
 * counted. The client, `PrincipleRead` and `useReadingPaused` are real. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { PrincipleRead } from '../src/components/PrincipleRead';
import { fetchPrincipleStatus, fetchPrinciples, type ApiPrinciple } from '../src/lib/api';
import { useReadingPaused } from '../src/lib/use-reading-paused';

const status = { phase: 'ready', eligible: true, signalCount: 3, topOfMindCount: 1 }, rows = [{ id: 'p1', statement: 'Leave room.' }];
let urls: string[], refuse: (url: string) => boolean;
const wire = () => { urls = []; refuse = () => false; vi.stubGlobal('fetch', vi.fn(async (url: string) => { urls.push(String(url).replace(/^.*\/api/, '')); return refuse(String(url)) ? new Response('{}', { status: 500 }) : new Response(JSON.stringify(String(url).includes('status') ? { status } : { principles: rows })); })); };
afterEach(() => vi.unstubAllGlobals());
function Home({ justAsked, onRead }: { justAsked: () => Promise<ApiPrinciple[]> | null; onRead: (rows: ApiPrinciple[]) => void }) { useReadingPaused(true); return <PrincipleRead active locale="en-US" justAsked={justAsked} onRead={onRead} />; }
async function open(justAsked: () => Promise<ApiPrinciple[]> | null) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const root = createRoot(document.createElement('div')), onRead = vi.fn();
  await act(async () => root.render(<Home justAsked={justAsked} onRead={onRead} />));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
  await act(async () => root.unmount());
  return onRead;
}
it('uses the rows home has only just asked for, and one status for both readers', async () => {
  wire(); const asked = fetchPrinciples({ profile: 'me', proposed: true });
  expect(await open(() => asked)).toHaveBeenCalledWith(rows);
  expect(urls).toEqual(['/principles?profile=me&proposed=1', '/principles/status']);
});
it('asks for itself when home has not, or when home’s own read failed', async () => {
  wire(); await open(() => null); expect(urls).toEqual(['/principles?proposed=1', '/principles/status']);
  wire(); expect(await open(() => Promise.reject(new Error('offline')))).toHaveBeenCalledWith(rows); expect(urls).toEqual(['/principles/status', '/principles?proposed=1']);
});
it('shares nothing past the moment, nor between profiles, nor a failure', async () => {
  wire(); await Promise.all([fetchPrincipleStatus(), fetchPrincipleStatus('agent')]); expect(urls).toHaveLength(2);
  await new Promise(resolve => setTimeout(resolve, 5));
  refuse = () => true; await expect(fetchPrincipleStatus()).rejects.toThrow(); await new Promise(resolve => setTimeout(resolve, 5));
  refuse = () => false; await expect(fetchPrincipleStatus()).resolves.toMatchObject({ phase: 'ready' }); expect(urls).toHaveLength(4);
});
