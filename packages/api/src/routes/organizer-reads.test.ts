/**
 * WHAT AN ORGANIZER CAN READ, ROUTE BY ROUTE ("what has to be true", 4:
 * a program is paid for without selling the people in it).
 *
 * The rule: no endpoint, export or report gives an organizer, a host, a
 * program or a third party a named student's words, readings or pods unless
 * that student made that exact item visible to them. A test must fail if such
 * a path exists.
 *
 * This is that test's first half: every route the API serves to an organizer
 * is listed here with what it gives back. A new organizer route, or an
 * organizer check appearing in another route file, fails until somebody reads
 * it and writes down which kind it is. The payloads of the "counts" routes
 * are checked against real rows in `cohort-baseline.db.test.ts` and
 * `meetings.db.test.ts`.
 *
 * TWO KNOWN EXCEPTIONS, HELD FOR THE FOUNDER'S RULING (goal Log, 2026-12-26):
 * the roster (names, who said yes to a pod, who is in one) and the pod
 * proposals (names, city, the words of saves placed in the cohort). Both
 * show an organizer named students. They are listed as `named` so nobody
 * adds a third without noticing, not because they are settled. Until the
 * ruling, every read through them is written in the read ledger: each
 * `named` route must be a door of `lib/read-ledger.ts`, and
 * `read-ledger.db.test.ts` checks the lines against what was served.
 *
 * THE OUTCOMES REPORT (`GET /:groupId/outcomes`) is `counts`: its payload is
 * held to no person, no id and no word, and to the small-group floor, in
 * `read-ledger.db.test.ts`.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). It mocks nothing: it reads the route
 * files off disk.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { READ_DOORS } from '../lib/read-ledger.js';

const DIR = join(import.meta.dirname, '.');
/** `speech`: what the speaker said from the stage, and no student's anything. */
type Kind = 'counts' | 'writes' | 'named' | 'speech';
/** Every organizer route, and what it returns. */
const ORGANIZER_ROUTES: Record<string, Kind> = {
  'POST /:groupId/moments/:momentId/recording': 'writes',
  'POST /:groupId/moments/:momentId/recording/arrived': 'writes',
  'POST /:groupId/moments/:momentId/recording/transcript': 'writes',
  'GET /:groupId/moments/:momentId/recording/lines': 'speech',
  'PUT /:groupId/moments/:momentId/recording/lines/:position/speaker': 'writes',
  'DELETE /:groupId/moments/:momentId/recording': 'writes',
  'PUT /:groupId/groupings': 'writes',
  'GET /:groupId/grouping-totals': 'counts',
  'GET /:groupId/roster': 'named',
  'GET /:groupId/lists': 'counts',
  'POST /:groupId/lists': 'writes',
  'PUT /:groupId/lists/:listId': 'writes',
  'POST /:groupId/lists/:listId/publish': 'writes',
  'POST /:groupId/lists/:listId/archive': 'writes',
  'POST /:groupId/pod-steps': 'writes',
  'GET /:groupId/reading-totals': 'counts',
  'GET /:groupId/meeting-totals': 'counts',
  'GET /:groupId/outcomes': 'counts',
  'GET /:groupId/month-on': 'counts',
  'POST /:groupId/meetings': 'writes',
  'GET /:groupId/pod-proposals': 'named',
  'POST /:groupId/pod-proposals': 'named',
  'POST /:groupId/pod-proposals/:proposalId/decision': 'named',
};

/**
 * Files that speak of an organizer only to say one gets nothing, each read by hand, with the check that stands
 * before every route in it. `admin-people-reports.ts` DOES show words two people wrote each other, copied when one
 * of them reported the other: to the named readers alone, never to somebody for being an organizer.
 */
const READ_AND_REFUSED: Record<string, string> = { 'admin-people-reports.ts': 'mayReadReports' };

function organizerRoutes(source: string): string[] {
  const starts = [...source.matchAll(/routes\.(get|put|post|delete|patch)\('([^']+)'/g)];
  return starts.flatMap((match, index) => {
    /* the handler alone: up to its own closing line, so a helper defined after it is not counted as its body */
    const rest = source.slice(match.index, starts[index + 1]?.index ?? source.length), end = rest.indexOf('\n  });');
    const body = end < 0 ? rest : rest.slice(0, end);
    return /await (organizer|recordingOf)\(c\)/.test(body) ? [`${match[1]!.toUpperCase()} ${match[2]}`] : [];
  });
}

describe('what an organizer can read', () => {
  it('every organizer route is listed with what it gives back', () => {
    const found = organizerRoutes(readFileSync(join(DIR, 'cohorts.ts'), 'utf8'));
    expect(found.sort()).toEqual(Object.keys(ORGANIZER_ROUTES).sort());
  });

  it('no other route file serves an organizer', () => {
    const others = readdirSync(DIR).filter((file) => file.endsWith('.ts') && !file.includes('.test.') && file !== 'cohorts.ts')
      .filter((file) => /organizer/i.test(readFileSync(join(DIR, file), 'utf8')));
    expect(others).toEqual(Object.keys(READ_AND_REFUSED));
  });

  it('a file listed as refusing organizers has none in its code, and asks its own check before any route', () => {
    for (const [file, check] of Object.entries(READ_AND_REFUSED)) {
      const code = readFileSync(join(DIR, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(code, file).not.toMatch(/organizer/i);
      const asked = code.search(new RegExp(`routes\\.use\\("\\*", async[\\s\\S]*?!${check}\\([^)]*\\)\\) return c\\.notFound\\(\\)`)), served = code.search(/routes\.(get|put|post|delete|patch)\(/);
      expect(asked, file).toBeGreaterThan(-1);
      expect(served, file).toBeGreaterThan(asked);
    }
  });

  it('only the two held exceptions name a student, and both are still awaiting the ruling', () => {
    const named = Object.entries(ORGANIZER_ROUTES).filter(([, kind]) => kind === 'named').map(([route]) => route.split(' ')[1]!.split('/')[2]);
    expect([...new Set(named)].sort()).toEqual(['pod-proposals', 'roster']);
  });

  it('every route that names a student to the organizer writes the read ledger', () => {
    const named = Object.entries(ORGANIZER_ROUTES).filter(([, kind]) => kind === 'named').map(([route]) => route);
    expect(named.filter((route) => !READ_DOORS[route])).toEqual([]);
    /* and no route listed as counts or a write is a door: it must hold no person at all */
    expect(Object.entries(ORGANIZER_ROUTES).filter(([route, kind]) => kind !== 'named' && READ_DOORS[route])).toEqual([]);
  });
});

it('what is counted before small numbers are held back is served by no route', () => {
  for (const name of readdirSync(DIR).filter((file) => /\.ts$/.test(file) && !/\.test\.ts$/.test(file)))
    expect(readFileSync(join(DIR, name), 'utf8'), name).not.toMatch(/\b(countMeetings|countWeekReadings)\b/);
});

/* Ids of who kept the same, for a whole program (`db/schema-cohorts.ts`). An organizer has no use of it that is
   not about named students, so no door but a member's own question may come near it. */
it('who kept the same is read by the one file that answers a member, and by no route', () => {
  const src = join(DIR, '..'), naming = (readdirSync(src, { recursive: true }) as string[])
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && /groupAlike|group_alike/.test(readFileSync(join(src, file), 'utf8'))).sort();
  /* the table itself, the export that says why it is left out, and the reader */
  expect(naming).toEqual(['db/schema-cohorts.ts', 'lib/profile-export.ts', 'lib/who-else.ts']);
});
