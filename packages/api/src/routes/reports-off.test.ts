/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The whole app is asked, and the
 * switch is an environment variable, so `vi.stubEnv` turns it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../index.js';
import { reportAvailable } from '../lib/report-writer-request.js';
import { createReportRoutes } from './reports.js';

afterEach(() => vi.unstubAllEnvs());
const ADDRESSES = [['GET', ''], ['POST', ''], ['GET', '/photos'], ['PATCH', '/pages/0'], ['GET', '/nothing']] as const;
const all = async (answer: Response) => ({ status: answer.status, body: await answer.text(), headers: [...answer.headers].filter(([name]) => !/id$|timing|time$/u.test(name)) });

describe('reports, switched off', () => {
  it('is on for "1" and nothing else', () => {
    for (const value of [undefined, '', '0', 'true', ' 1', 'yes']) expect(reportAvailable({ WAKA_REPORT: value }), String(value)).toBe(false);
    expect(reportAvailable({ WAKA_REPORT: '1' })).toBe(true);
  });
  it.each([undefined, '', '0', 'true'])('every address answers as one that does not exist: %s', async value => {
    vi.stubEnv('WAKA_REPORT', value); vi.stubEnv('WAKA_REPORT_WRITER', '1');
    for (const [method, path] of ADDRESSES) {
      const ask = (at: string) => app.request(`/api/${at}${path}`, { method, ...(method === 'GET' ? {} : { body: '{"out":true}', headers: { 'content-type': 'application/json' } }) });
      const closed = await all(await ask('report'));
      expect(closed.status, `${method} ${path}`).toBe(404);
      expect(closed, `${method} ${path}`).toEqual(await all(await ask('no-such-address')));
    }
  });
  it('asks nobody who they are and reaches no table while it is off, and does once it is on', async () => {
    const asked = vi.fn(async () => new Response(null, { status: 418 })), routes = createReportRoutes({ authMiddleware: asked, getDatabase: () => { throw new Error('a table was reached'); } });
    const every = () => Promise.all(ADDRESSES.map(async ([method, path]) => (await routes.request(path || '/', { method })).status));
    vi.stubEnv('WAKA_REPORT', '0'); expect(new Set(await every())).toEqual(new Set([404])); expect(asked).not.toHaveBeenCalled();
    vi.stubEnv('WAKA_REPORT', '1'); expect(new Set(await every())).toEqual(new Set([418]));
  });
});
