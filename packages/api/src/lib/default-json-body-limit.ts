/**
 * Safe default payload cap for JSON `/api/*` requests.
 *
 * Individual routes with stricter caps (e.g. 16 KiB auth routes) still enforce
 * their own tighter `bodyLimit`. Routes that deliberately accept larger JSON
 * payloads (broadcast extraction at 5 MiB, talk transcripts at 2 MiB) are
 * skipped here and enforce their own explicit bounds.
 */
import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';

export const DEFAULT_JSON_BODY_LIMIT_BYTES = 512 * 1024;

const BODY_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const BINARY_OR_MULTIPART_TYPES: readonly RegExp[] = [
  /^audio\//i,
  /^image\//i,
  /^video\//i,
  /^multipart\//i,
  /^application\/octet-stream(?:\s*;|$)/i,
];

const DEDICATED_LARGE_JSON_PATHS: readonly RegExp[] = [
  /^\/api\/admin\/cohorts\/broadcast\/extract$/,
  /^\/api\/groups\/[^/]+\/moments\/[^/]+\/recording\/transcript$/,
];

export function shouldApplyDefaultJsonBodyLimit(method: string, path: string, contentType: string | undefined): boolean {
  if (!BODY_METHODS.has(method.toUpperCase())) return false;
  if (DEDICATED_LARGE_JSON_PATHS.some((rule) => rule.test(path))) return false;
  if (!contentType) return true;
  const trimmed = contentType.trim();
  if (!trimmed) return true;
  return !BINARY_OR_MULTIPART_TYPES.some((rule) => rule.test(trimmed));
}

export function createDefaultJsonBodyLimit(maxSize = DEFAULT_JSON_BODY_LIMIT_BYTES): MiddlewareHandler {
  const limit = bodyLimit({
    maxSize,
    onError: (c) => c.json({ error: 'Request is too large' }, 413),
  });
  return async (c, next) => {
    if (!shouldApplyDefaultJsonBodyLimit(c.req.method, c.req.path, c.req.header('content-type'))) {
      await next();
      return;
    }
    return limit(c, next);
  };
}

export const defaultJsonBodyLimit = createDefaultJsonBodyLimit();
