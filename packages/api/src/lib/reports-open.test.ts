/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing below the routes. The stage is read
 * from the environment, so `vi.stubEnv` says which one it is, and the way in is
 * handed over as `authMiddleware` to show that a closed report never reaches it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReportRoutes } from '../routes/reports.js';
import { reportsOpen } from './reports-open.js';

afterEach(() => vi.unstubAllEnvs());

describe('where a report may be kept', () => {
  it('is shut in production, on a stage nobody named, and on a server that does not say', () => {
    for (const env of [{ WAKA_STAGE: 'production' }, { WAKA_STAGE: 'produciton' }, { WAKA_STAGE: '' }, { NODE_ENV: 'production' }, { SST_RESOURCE_App: '{}' }]) expect(reportsOpen(env), JSON.stringify(env)).toBe(false);
    for (const env of [{ WAKA_STAGE: 'dev' }, { WAKA_STAGE: 'development', NODE_ENV: 'production' }, {}]) expect(reportsOpen(env), JSON.stringify(env)).toBe(true);
  });
  it('answers 404 at every address of it in production, whatever else is set, before asking who it is', async () => {
    const asked = vi.fn(async () => new Response('in', { status: 418 })), app = createReportRoutes({ authMiddleware: asked, getDatabase: () => { throw new Error('the database was reached'); } });
    const every = () => Promise.all([app.request('/'), app.request('/', { method: 'POST' }), app.request('/photos'), app.request('/pages/0', { method: 'PATCH', body: '{}' })].map(async one => (await one).status));
    vi.stubEnv('WAKA_STAGE', 'production'); vi.stubEnv('WAKA_REPORT_WRITER', '1'); vi.stubEnv('VITE_SEASON_FILM', '1');
    expect(await every()).toEqual([404, 404, 404, 404]);
    expect(asked).not.toHaveBeenCalled();
    vi.stubEnv('WAKA_STAGE', 'dev');
    expect(await every()).toEqual([418, 418, 418, 418]);
  });
});
