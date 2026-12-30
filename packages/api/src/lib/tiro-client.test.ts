import { describe, expect, it, vi } from 'vitest';

import {
  fetchTiroRecordingForExtraction,
  listTiroRecordings,
  listTiroWorkspaces,
  TIRO_API_ORIGIN,
  TiroClientError,
  tiroConfigured,
} from './tiro-client.js';

const VALID_KEY = 'tiro_ws_01.secret_token_value_123456';

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function textResponse(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

describe('tiro-client', () => {
  it('validates TIRO_API_KEY shape cleanly', () => {
    expect(tiroConfigured({ apiKey: VALID_KEY })).toBe(true);
    expect(tiroConfigured({ apiKey: '' })).toBe(false);
    expect(tiroConfigured({ apiKey: 'no-dot-secret' })).toBe(false);
    expect(tiroConfigured({ apiKey: 'id.short' })).toBe(false);
    expect(tiroConfigured({ apiKey: ` ${VALID_KEY}` })).toBe(false);
    expect(tiroConfigured({ env: { TIRO_API_KEY: VALID_KEY } })).toBe(true);
    expect(tiroConfigured({ env: {} })).toBe(false);

    const prev = process.env.TIRO_API_KEY;
    try {
      process.env.TIRO_API_KEY = VALID_KEY;
      expect(tiroConfigured()).toBe(true);
      expect(tiroConfigured({})).toBe(true);
      delete process.env.TIRO_API_KEY;
      expect(tiroConfigured()).toBe(false);
      expect(tiroConfigured({})).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.TIRO_API_KEY;
      else process.env.TIRO_API_KEY = prev;
    }
  });

  it('lists workspaces and recordings with fixed origin, Bearer auth, redirect:error, and no keyword param', async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url === `${TIRO_API_ORIGIN}/v1/external/workspaces`) {
        return jsonResponse({
          content: [{ workspaceGuid: 'ws_snu_2027', name: 'SNUTI 2027' }],
        });
      }
      if (url === `${TIRO_API_ORIGIN}/v1/external/workspaces/ws_snu_2027/notes?size=50`) {
        return jsonResponse({
          content: [
            {
              noteGuid: 'note_opening_01',
              title: 'Opening Keynote',
              recordingStartAt: '2027-01-10T01:00:00Z',
              recordingDurationSeconds: 2400,
            },
          ],
          nextCursor: 'cur_page_2',
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const workspaces = await listTiroWorkspaces({}, { apiKey: VALID_KEY, fetchImpl });
    expect(workspaces).toEqual([{ id: 'ws_snu_2027', name: 'SNUTI 2027' }]);

    const page = await listTiroRecordings({}, {}, { apiKey: VALID_KEY, fetchImpl });
    expect(page).toEqual({
      workspaceId: 'ws_snu_2027',
      recordings: [
        {
          id: 'note_opening_01',
          title: 'Opening Keynote',
          recordedAt: '2027-01-10T01:00:00Z',
          seconds: 2400,
        },
      ],
      nextCursor: 'cur_page_2',
    });

    for (const call of calls) {
      expect(call.url.startsWith(TIRO_API_ORIGIN)).toBe(true);
      expect(call.url).not.toContain('keyword=');
      expect(call.init?.redirect).toBe('error');
      expect((call.init?.headers as Record<string, string>)?.Authorization).toBe(`Bearer ${VALID_KEY}`);
    }
  });

  it('rejects hostile workspace or recording IDs before making any network request', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    for (const badId of ['../other', 'abc/def', 'note?x=1', 'note#hash', 'note with spaces', '']) {
      await expect(
        listTiroRecordings({ workspaceId: badId || '../x' }, {}, { apiKey: VALID_KEY, fetchImpl }),
      ).rejects.toMatchObject({ code: 'invalid_request' });
      await expect(
        fetchTiroRecordingForExtraction(badId, {}, { apiKey: VALID_KEY, fetchImpl }),
      ).rejects.toMatchObject({ code: 'invalid_request' });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('paginates paragraphs, skips locked passages, tolerates null diarizedSegments, and caps optional summary hint at 4,000 chars', async () => {
    const hugeSummary = 'S'.repeat(6_000);
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/notes/note_abc/paragraphs?size=1000')) {
        return jsonResponse({
          title: 'Founder Fireside',
          content: [
            { paragraphUuid: 'p1', locked: true, transcript: { content: 'SECRET LOCKED LINE' } },
            { paragraphUuid: 'p2', diarizedSegments: null, transcript: { content: 'Public paragraph one.' } },
          ],
          nextCursor: 'c2',
        });
      }
      if (url.endsWith('/notes/note_abc/paragraphs?size=1000&cursor=c2')) {
        return jsonResponse({
          content: [
            {
              paragraphUuid: 'p3',
              diarizedSegments: [{ speakerName: 'Jiyeon', content: 'Public paragraph two.' }],
            },
          ],
          nextCursor: null,
        });
      }
      if (url.endsWith('/notes/note_abc/summaries')) {
        return jsonResponse({ content: [{ summaryId: 'sum_1' }] });
      }
      if (url.endsWith('/notes/note_abc/summaries/sum_1?format=text/plain')) {
        return textResponse(hugeSummary);
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const extracted = await fetchTiroRecordingForExtraction('note_abc', {}, { apiKey: VALID_KEY, fetchImpl });
    expect(extracted.titleHint).toBe('Founder Fireside');
    expect(extracted.paragraphs).toHaveLength(2);
    expect(extracted.locked).toBe(1);
    expect(JSON.stringify(extracted.paragraphs)).not.toContain('SECRET LOCKED LINE');
    expect(extracted.summaryHint?.length).toBe(4_000);

    // Also supports live Tiro numeric summary IDs and ProseMirror JSON summary content
    const richFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/paragraphs')) {
        return jsonResponse({ content: [{ uuid: 'p1', transcript: { content: 'Live Tiro paragraph.' } }] });
      }
      if (url.endsWith('/summaries')) {
        return jsonResponse({ content: [{ id: 42 }], totalSize: 1 });
      }
      if (url.includes('/summaries/42')) {
        return jsonResponse({
          id: 42,
          content: {
            type: 'doc',
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'First bullet.' }, { type: 'text', text: 'Second bullet.' }] }],
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as unknown as typeof fetch;

    const richExtracted = await fetchTiroRecordingForExtraction('note_rich', {}, { apiKey: VALID_KEY, fetchImpl: richFetch });
    expect(richExtracted.summaryHint).toBe('First bullet.\nSecond bullet.');
  });

  it('gives up on an answer that starts and never ends', async () => {
    const fetchImpl = vi.fn(async (_input: unknown, init?: RequestInit) => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"content":['));
        init?.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
      },
    }), { status: 200 })) as unknown as typeof fetch;
    await expect(fetchTiroRecordingForExtraction('note_abc', {}, { apiKey: VALID_KEY, fetchImpl, callTimeoutMs: 30 }))
      .rejects.toMatchObject({ code: 'tiro_unavailable' });
  });

  it('still returns grounded paragraphs when optional summary endpoints fail', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/paragraphs')) {
        return jsonResponse({
          content: [{ paragraphUuid: 'p1', transcript: { content: 'Grounded text survives summary outage.' } }],
        });
      }
      return jsonResponse({ error: 'boom' }, 500);
    }) as unknown as typeof fetch;

    const extracted = await fetchTiroRecordingForExtraction('note_1', {}, { apiKey: VALID_KEY, fetchImpl });
    expect(extracted.paragraphs).toHaveLength(1);
    expect(extracted.summaryHint).toBeNull();
  });

  it('enforces page cap and cumulative byte cap with source_too_long', async () => {
    let pageCalls = 0;
    const pagingFetch = vi.fn(async () => {
      pageCalls += 1;
      return jsonResponse({
        content: [{ paragraphUuid: `p${pageCalls}`, transcript: { content: 'hello' } }],
        nextCursor: `cursor_${pageCalls + 1}`,
      });
    }) as unknown as typeof fetch;

    await expect(
      fetchTiroRecordingForExtraction('note_many', {}, {
        apiKey: VALID_KEY,
        fetchImpl: pagingFetch,
        maxParagraphPages: 3,
      }),
    ).rejects.toMatchObject({ code: 'source_too_long' });
    expect(pageCalls).toBe(3);

    const bigFetch = vi.fn(async () =>
      jsonResponse({
        content: [{ paragraphUuid: 'p1', transcript: { content: 'A'.repeat(2_000) } }],
      }),
    ) as unknown as typeof fetch;

    await expect(
      fetchTiroRecordingForExtraction('note_big', {}, {
        apiKey: VALID_KEY,
        fetchImpl: bigFetch,
        maxTotalBytes: 500,
      }),
    ).rejects.toMatchObject({ code: 'source_too_long' });
  });

  it('maps 401/403, 404, 429, redirects, timeouts, and missing config to sanitized error codes', async () => {
    await expect(listTiroWorkspaces({}, { apiKey: '' })).rejects.toMatchObject({
      code: 'tiro_not_configured',
    });

    for (const [status, expectedCode] of [
      [401, 'tiro_key_refused'],
      [403, 'tiro_key_refused'],
      [404, 'tiro_not_found'],
      [429, 'tiro_unavailable'],
      [503, 'tiro_unavailable'],
    ] as const) {
      const fetchImpl = vi.fn(async () => jsonResponse({ detail: 'raw upstream msg' }, status)) as unknown as typeof fetch;
      const err = await fetchTiroRecordingForExtraction('note_err', {}, { apiKey: VALID_KEY, fetchImpl }).catch(
        (e) => e,
      );
      expect(err).toBeInstanceOf(TiroClientError);
      expect((err as TiroClientError).code).toBe(expectedCode);
      expect((err as Error).message).not.toContain('raw upstream msg');
    }

    // Redirect refusal throws TypeError in fetch(redirect:'error') -> mapped cleanly to tiro_unavailable
    const redirectFetch = vi.fn(async () => {
      throw new TypeError('unexpected redirect');
    }) as unknown as typeof fetch;
    await expect(
      listTiroWorkspaces({}, { apiKey: VALID_KEY, fetchImpl: redirectFetch }),
    ).rejects.toMatchObject({ code: 'tiro_unavailable' });

    // Per-call timeout aborts cleanly
    const hangingFetch = vi.fn(
      (_input: string | URL | Request, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    ) as unknown as typeof fetch;
    await expect(
      listTiroWorkspaces({}, { apiKey: VALID_KEY, fetchImpl: hangingFetch, callTimeoutMs: 25, totalTimeoutMs: 100 }),
    ).rejects.toMatchObject({ code: 'tiro_unavailable' });
  });
});
