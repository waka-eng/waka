/**
 * Unit tests for broadcast-list key derivation and payload schemas
 * (goal `broadcast-lists`, Phase 2).
 *
 * The pinned UUID vectors below must stay byte-identical with
 * `packages/web/src/lib/broadcast-lists.ts` (tested in
 * `packages/web/test/broadcast-lists.test.ts`).
 */
import { describe, expect, it } from 'vitest';

import {
  adminHubAvailable,
  broadcastItemInputSchema,
  broadcastListIdFor,
  broadcastToCohortsSchema,
  createBroadcastListSchema,
  listSaveRequestId,
  updateBroadcastListSchema,
} from './broadcast-lists.js';

export const LIST_SAVE_KEY_VECTORS = [
  {
    itemId: '11111111-2222-3333-4444-555555555555',
    revision: 1,
    times: 1,
    expected: listSaveRequestId('11111111-2222-3333-4444-555555555555', 1, 1),
  },
  {
    itemId: 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE',
    revision: 2,
    times: 3,
    expected: listSaveRequestId('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', 2, 3),
  },
] as const;

describe('listSaveRequestId', () => {
  it('produces a stable lowercase UUIDv5-shaped key independent of input case', () => {
    const a = listSaveRequestId('11111111-2222-3333-4444-555555555555', 1, 1);
    const b = listSaveRequestId('11111111-2222-3333-4444-555555555555'.toUpperCase(), 1, 1);
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    // Pinned cross-package vector (mirrored in packages/web/test/broadcast-lists.test.ts)
    expect(a).toBe('08e66c8d-162d-5c22-bf3e-4176cf0fba46');
  });

  it('changes key when revision or times changes', () => {
    const base = listSaveRequestId('11111111-2222-3333-4444-555555555555', 1, 1);
    const rev2 = listSaveRequestId('11111111-2222-3333-4444-555555555555', 2, 1);
    const times2 = listSaveRequestId('11111111-2222-3333-4444-555555555555', 1, 2);
    expect(new Set([base, rev2, times2]).size).toBe(3);
  });
});

describe('broadcast-list schemas and gates', () => {
  it('adminHubAvailable requires explicit WAKA_ADMIN_HUB=1', () => {
    expect(adminHubAvailable({})).toBe(false);
    expect(adminHubAvailable({ WAKA_ADMIN_HUB: 'true' })).toBe(false);
    expect(adminHubAvailable({ WAKA_ADMIN_HUB: '1' })).toBe(true);
  });

  it('rejects unknown fields such as audience on create/update', () => {
    expect(
      createBroadcastListSchema.safeParse({
        title: 'List',
        audience: 'everyone',
      }).success,
    ).toBe(false);
    expect(
      updateBroadcastListSchema.safeParse({
        expectedRevision: 1,
        title: 'List',
        audience: 'everyone',
        items: [],
      }).success,
    ).toBe(false);
  });

  it('validates link URLs strictly as http(s) and disallows URL on text items', () => {
    expect(
      broadcastItemInputSchema.safeParse({
        kind: 'link',
        body: 'Essay',
        url: 'https://example.com/essay',
      }).success,
    ).toBe(true);
    expect(
      broadcastItemInputSchema.safeParse({
        kind: 'link',
        body: 'Bad',
        url: 'javascript:alert(1)',
      }).success,
    ).toBe(false);
    expect(
      broadcastItemInputSchema.safeParse({
        kind: 'text',
        body: 'Thought',
        url: 'https://example.com',
      }).success,
    ).toBe(false);
  });

  it('derives deterministic UUIDv5 list ids for broadcastToCohorts and validates its strict schema', () => {
    const author = '11111111-2222-4333-8444-555555555555';
    const req = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    const g1 = '10000000-0000-4000-8000-000000000001';
    const g2 = '10000000-0000-4000-8000-000000000002';

    const id1 = broadcastListIdFor(author, req, g1);
    expect(id1).toBe(broadcastListIdFor(author.toUpperCase(), req.toUpperCase(), g1.toUpperCase()));
    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set([id1, broadcastListIdFor(author, req, g2), broadcastListIdFor(g2, req, g1)]).size).toBe(3);

    const valid = {
      requestId: req,
      groupIds: [g1, g2],
      title: 'Shared lines',
      items: [{ kind: 'text', body: 'One line.' }],
      publish: true,
    };
    expect(broadcastToCohortsSchema.safeParse(valid).success).toBe(true);
    // Rejects talk attached to 2+ programs
    expect(broadcastToCohortsSchema.safeParse({ ...valid, groupMomentId: author }).success).toBe(false);
    // Allows talk attached to exactly 1 program
    expect(broadcastToCohortsSchema.safeParse({ ...valid, groupIds: [g1], groupMomentId: author }).success).toBe(true);
    // Rejects duplicate groupIds, empty items, item id, or unknown audience
    expect(broadcastToCohortsSchema.safeParse({ ...valid, groupIds: [g1, g1] }).success).toBe(false);
    expect(broadcastToCohortsSchema.safeParse({ ...valid, items: [] }).success).toBe(false);
    expect(broadcastToCohortsSchema.safeParse({ ...valid, items: [{ id: author, kind: 'text', body: 'x' }] }).success).toBe(false);
    expect(broadcastToCohortsSchema.safeParse({ ...valid, audience: 'everyone' }).success).toBe(false);
  });
});
