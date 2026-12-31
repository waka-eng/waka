/**
 * THE MOMENT'S NOTE (goal `the-week-comes-home`, task E2), mounted at
 * `/api/notes`, behind WAKA_COHORTS like every cohort door.
 *
 *   GET  /moment/:momentId          my note for a talk, or null
 *   PUT  /moment/:momentId {text, was?}
 *                                   write it (one note a talk; again replaces).
 *                                   `was`: the text it was begun from, '' for
 *                                   none. Not what is held: 409
 *                                   changed_elsewhere, with what is held
 *   POST /:id/marks {lineStart, lineEnd, inCohort?}
 *                                   the marked lines become a save, private
 *                                   unless put in the cohort under the talk
 *   GET  /:id/export                the note as Markdown, one press
 *
 * A note is only ever its writer's: every read and write is scoped to the
 * session's profile, and a talk is writable only by someone in its cohort.
 * Agents are turned away (a note is a person's page, not a tool's).
 */
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { eq } from 'drizzle-orm';

import { groupMoments } from '../db/index.js';
import { cohortsAvailable } from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { humanSessionsOnly, onlyWhoPressed, requireAuth, type AuthEnv } from '../lib/middleware.js';
import { markNote, momentIsTheirs, noteMarkdown, NOTE_MAX_CHARS, readNote, readNoteById, writeTalkNote } from '../lib/moment-notes.js';
import { recordOperationalFault } from '../lib/operational-fault.js';
import { enqueueMarkQuotes, enqueueTonightLine, wakeCommittedBackgroundJobs } from '../lib/queue.js';
import { talkRecordingIsIn } from '../lib/talk-recordings.js';
import { quoteFromTranscript } from '../lib/talk-transcript.js';

const uuid = z.string().uuid();
const writeSchema = z.object({ text: z.string().max(NOTE_MAX_CHARS), was: z.string().max(NOTE_MAX_CHARS).optional() }).strict();
const markSchema = z.object({ lineStart: z.number().int().min(0).max(10_000), lineEnd: z.number().int().min(0).max(10_000), inCohort: z.boolean().optional(),
  expected: z.string().max(NOTE_MAX_CHARS).optional(), clientMarkId: uuid.optional(), markedAt: z.string().datetime().optional() }).strict()
  .refine((mark) => mark.lineEnd >= mark.lineStart && mark.lineEnd - mark.lineStart < 200, 'A mark covers a few lines');
const NOT_AVAILABLE = { error: 'Not found' } as const;

export interface NoteRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  available?: () => boolean;
}

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  try { const parsed = schema.safeParse(await c.req.json()); return parsed.success ? parsed.data : null; } catch { return null; }
}

export function createNoteRoutes(deps: NoteRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const available = deps.available ?? (() => cohortsAvailable());
  routes.use('*', async (c, next) => { c.header('Cache-Control', 'private, no-store'); await next(); });
  routes.use('*', deps.authMiddleware ?? requireAuth);
  routes.use('*', humanSessionsOnly);
  routes.use('*', onlyWhoPressed);
  routes.use('*', async (c, next) => (available() ? next() : c.json(NOT_AVAILABLE, 404)));
  const me = (c: Context<AuthEnv>) => c.get('session').profile.id;

  routes.get('/moment/:momentId', async (c) => {
    const momentId = uuid.safeParse(c.req.param('momentId'));
    if (!momentId.success || !await momentIsTheirs(getDatabase(), me(c), momentId.data)) return c.json(NOT_AVAILABLE, 404);
    return c.json({ note: await readNote(getDatabase(), me(c), momentId.data) });
  });

  routes.put('/moment/:momentId', async (c) => {
    const momentId = uuid.safeParse(c.req.param('momentId'));
    const body = await readBody(c, writeSchema);
    if (!momentId.success || !body) return c.json({ error: 'Invalid note' }, 400);
    if (!await momentIsTheirs(getDatabase(), me(c), momentId.data)) return c.json(NOT_AVAILABLE, 404);
    const { note, changed } = await writeTalkNote(getDatabase(), { profileId: me(c), momentId: momentId.data, ...body });
    return changed ? c.json({ error: 'This note changed on another device. Nothing was written.', code: 'changed_elsewhere', note }, 409) : c.json({ note });
  });

  routes.post('/:id/marks', async (c) => {
    const id = uuid.safeParse(c.req.param('id'));
    const body = await readBody(c, markSchema);
    if (!id.success || !body) return c.json({ error: 'Invalid mark' }, 400);
    const marked = await markNote(getDatabase(), { profileId: me(c), noteId: id.data, ...body, markedAt: body.markedAt ? new Date(body.markedAt) : undefined });
    if (!marked.ok && marked.reason === 'not_found') return c.json(NOT_AVAILABLE, 404);
    if (!marked.ok) return c.json({ error: marked.reason === 'changed' ? 'The note changed' : 'Too long for one save', reason: marked.reason }, marked.reason === 'changed' ? 409 : 413);
    /* a marked line is a save too: it asks for tonight's line (F1) */
    try { await enqueueTonightLine(me(c), new Date(), { skipWake: true }); } catch { recordOperationalFault('maintenance'); }
    /* and if the talk's recording is already in, for what was being said (F3) */
    try {
      const momentId = (await readNoteById(getDatabase(), me(c), id.data))?.momentId;
      if (momentId && await talkRecordingIsIn(getDatabase(), momentId)) {
        /* a transcript answers here; only its Korean, or a sound, is work for the queue */
        const waiting = await quoteFromTranscript(getDatabase(), { momentId, profileId: me(c) });
        if (!waiting || waiting.length) await enqueueMarkQuotes(me(c), momentId);
      }
    } catch { recordOperationalFault('maintenance'); }
    await wakeCommittedBackgroundJobs();
    const { ok: _ok, ...kept } = marked;
    return c.json(kept, 201);
  });

  routes.get('/:id/export', async (c) => {
    const id = uuid.safeParse(c.req.param('id'));
    const note = id.success ? await readNoteById(getDatabase(), me(c), id.data) : null;
    if (!note) return c.json(NOT_AVAILABLE, 404);
    const [moment] = note.momentId
      ? await getDatabase().select({ title: groupMoments.title }).from(groupMoments).where(eq(groupMoments.id, note.momentId))
      : [];
    c.header('Content-Type', 'text/markdown; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="note-${note.id.slice(0, 8)}.md"`);
    return c.body(noteMarkdown(note, moment?.title ?? 'Note'));
  });

  return routes;
}
