/**
 * ═══ WHICH FILE, OR WHICH ERROR (2026-12-31) ═══
 *
 * "화면을 일부 불러오지 못했어요." came once in a long walk and never again, and nothing could say
 * why: all that was told was that something had failed to draw. This says what it was, and only in
 * words of our own.
 *
 * NEVER THE ERROR'S OWN SENTENCE. It can hold an address with an id in it, or what somebody wrote.
 * What leaves is one word from `KINDS`, the name of a file WE built (`/assets/Name-hash.js`, from
 * this very site) with a line and a column in it, and which page asked. `analytics.ts` holds each
 * to its shape once more on the way out.
 */
export interface WhatFailed { /** what went wrong */ kind: string; /** the built file it was in, or that never came */ file?: string; /** the part being drawn */ drawing?: string; /** the page it stood on, as `SurfaceBoundary` is told */ page?: string }

const NAMES = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'EvalError', 'URIError', 'AggregateError', 'ApiError', 'AbortError', 'NotFoundError', 'NotSupportedError', 'InvalidStateError', 'SecurityError', 'QuotaExceededError', 'NetworkError', 'HierarchyRequestError', 'InvalidCharacterError', 'DataCloneError'];
const KINDS = new Set([...NAMES, 'file_missing', 'style_missing', 'not_an_error']);
const REACT = /^react_\d{1,3}$/;
const FILE = /^[A-Za-z0-9_.-]{1,80}\.(?:js|css)(?::\d{1,7}:\d{1,7})?$/;
const PAGE = /^[A-Za-z][A-Za-z' ]{1,48}$/;
/** What may be told of it, or null. */
export const toldOf = (what: Partial<Record<keyof WhatFailed, unknown>>): WhatFailed | null => {
  const fits = (value: unknown, shape: RegExp) => typeof value === 'string' && shape.test(value) ? value : undefined;
  if (typeof what.kind !== 'string' || !KINDS.has(what.kind) && !REACT.test(what.kind)) return null;
  const file = fits(what.file, FILE), drawing = fits(what.drawing, FILE), page = fits(what.page, PAGE);
  return { kind: what.kind, ...(file ? { file } : {}), ...(drawing ? { drawing } : {}), ...(page ? { page } : {}) };
};

/** The first file of ours named in it. */
function ours(text: string, place = true): string | undefined {
  const site = `${window.location.origin}/assets/`, at = text.indexOf(site);
  const found = at < 0 ? null : /^([A-Za-z0-9_.-]+\.(?:js|css))(?:\?[^\s:)]*)?(:\d+:\d+)?/.exec(text.slice(at + site.length));
  return found ? found[1] + (place ? found[2] ?? '' : '') : undefined;
}
/** Not a plain "Failed to fetch": that is a request, not a file. */
const MISSING = /dynamically imported module|Importing a module script failed/i;

/** `drawn`: React's list of what was being drawn, the innermost first. */
export function whatFailed(error: unknown, page?: string, drawn?: string | null): WhatFailed {
  const drawing = ours(drawn ?? '');
  const also = { ...(drawing ? { drawing } : {}), ...(page ? { page } : {}) };
  if (!(error instanceof Error)) return { kind: 'not_an_error', ...also };
  const style = /^Unable to preload CSS for (\/assets\/\S+)/.exec(error.message);
  if (style) return { kind: 'style_missing', file: ours(window.location.origin + style[1], false), ...also };
  if (MISSING.test(error.message)) return { kind: 'file_missing', file: ours(error.message, false), ...also };
  const react = /^Minified React error #(\d{1,3});/.exec(error.message);
  /* a browser repeats the sentence at the head of the stack: only its places are read */
  const places = (error.stack ?? '').replace(error.message, '');
  return { kind: react ? `react_${react[1]}` : KINDS.has(error.name) ? error.name : 'Error', file: ours(places), ...also };
}
