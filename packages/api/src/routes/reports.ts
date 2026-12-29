/**
 * A REPORT ABOUT ME (docs/goals/a-report-about-me.md).
 *
 *   GET   /api/report                what stands. Makes nothing.
 *   POST  /api/report                they asked: the one that stands if nothing is new, else a new one, now.
 *   GET   /api/report/photos         every photo of theirs they may put on a page.
 *   PATCH /api/report/pages/:place   one change to one page: its photo, its title, a word put right, taken out or put back.
 *
 * Shut in production until the privacy policy says WAKA keeps reports (`lib/reports-open.ts`).
 * Only the person, at the app, on their own profile. No model is called here.
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ReportShown } from '../../../web/src/lib/report-parts.js';
import { backgroundJobs } from '../db/index.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { enqueueReport, wakeCommittedBackgroundJobs } from '../lib/queue.js';
import { reportsOpen } from '../lib/reports-open.js';
import { changeReport, makeReport, photoChoices, readReport, REPORT_WORDS_MAX, reportBeingWritten, type ReportRead } from '../lib/reports.js';
import { reportWriterAvailable } from '../lib/report-writer-request.js';

const place = z.coerce.number().int().min(0).max(11);
const slot = z.enum(['title', 'things0', 'things1', 'things2', 'name', 'line', 'then', 'now', 'thing', 'one', 'other']);
const change = z.union([
  z.object({ photo: z.string().uuid().nullable() }).strict(), z.object({ title: z.string().min(1).max(240) }).strict(),
  z.object({ slot, words: z.string().max(REPORT_WORDS_MAX * 2).nullable() }).strict(), z.object({ out: z.boolean() }).strict(),
]);

export function createReportRoutes(options: { getDatabase?: () => ReturnType<typeof getDb>; authMiddleware?: MiddlewareHandler<AuthEnv> } = {}) {
  const routes = new Hono<AuthEnv>(), getDatabase = options.getDatabase ?? getDb;
  routes.use('*', async (c, next) => { if (!reportsOpen()) return c.json({ error: 'Not found' }, 404); return next(); });
  routes.use('*', options.authMiddleware ?? requireAuth, humanSessionsOnly);
  routes.use('*', async (c, next) => { c.header('Cache-Control', 'private, no-store'); await next(); });
  const me = (c: Context<AuthEnv>) => c.get('session').profile.id;
  /** The writer is still at it only while its job says so. */
  const served = async (profileId: string, { season: _, ...report }: ReportRead): Promise<ReportShown> => {
    if (report.state !== 'ready' || !reportWriterAvailable()) return report;
    const [job] = await getDatabase().select({ id: backgroundJobs.id }).from(backgroundJobs).where(reportBeingWritten(profileId)).limit(1);
    return job ? { ...report, state: 'making' } : report;
  };
  routes.get('/', async c => c.json(await served(me(c), await readReport(getDatabase(), me(c)))));
  routes.post('/', async c => {
    const { report, asked } = await makeReport(getDatabase(), me(c), (tx, madeFrom) => enqueueReport(me(c), madeFrom, tx));
    if (asked) await wakeCommittedBackgroundJobs();
    return c.json(await served(me(c), report));
  });
  routes.get('/photos', async c => c.json({ photos: await photoChoices(getDatabase(), me(c)) }));
  routes.patch('/pages/:place', async c => {
    const at = place.safeParse(c.req.param('place')), body = change.safeParse(await c.req.json().catch(() => null));
    if (!at.success || !body.success) return c.json({ error: 'Invalid change' }, 400);
    if (!await changeReport(getDatabase(), me(c), at.data, body.data)) return c.json({ error: 'Page not found' }, 404);
    return c.json(await served(me(c), await readReport(getDatabase(), me(c))));
  });
  return routes;
}
