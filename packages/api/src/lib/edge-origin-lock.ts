/**
 * Rejects direct hits to the raw AWS Lambda Function URL when deployed behind
 * CloudFront (`WAKA_EDGE_ORIGIN_LOCK=1`).
 *
 * CloudFront injects `x-waka-edge-verify` via origin `customHeaders` (always
 * overwriting any viewer-supplied header of the same name) and derives the
 * token via the identical HMAC-SHA256 formula in `infra/edge-origin-token.mjs`.
 *
 * When `WAKA_EDGE_ORIGIN_LOCK !== "1"` (local dev, unit/DB tests, ephemeral
 * sandboxes without a CloudFront Router), this middleware is a no-op.
 * When `WAKA_EDGE_ORIGIN_LOCK === "1"`, missing/invalid runtime metadata fails
 * closed (503) and missing/wrong headers fail closed (403).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { MiddlewareHandler } from "hono";

export const EDGE_ORIGIN_VERIFY_HEADER = "x-waka-edge-verify";
export const EDGE_VIEWER_IP_HEADER = "x-waka-viewer-ip";

export function deriveEdgeOriginToken(secret: string, stage: string, domain: string): string {
  return createHmac("sha256", secret)
    .update(`waka.edge-origin-verify.v1:${stage}:${domain}`)
    .digest("base64url");
}

function expectedEdgeOriginToken(env: Record<string, string | undefined>): string | null {
  const secret = env.AUTH_SECRET;
  const stage = env.WAKA_STAGE;
  const rawOrigin = env.PUBLIC_WEB_URL;
  if (!secret || !stage || !rawOrigin) return null;
  let hostname: string;
  try {
    hostname = new URL(rawOrigin).hostname;
  } catch {
    return null;
  }
  if (!hostname) return null;
  return deriveEdgeOriginToken(secret, stage, hostname);
}

export function verifyEdgeOriginHeader(
  presented: string | undefined | null,
  expected: string,
): boolean {
  if (!presented) return false;
  const a = Buffer.from(presented, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export const edgeOriginLock: MiddlewareHandler = async (c, next) => {
  if (process.env.WAKA_EDGE_ORIGIN_LOCK !== "1") {
    await next();
    return;
  }
  const expected = expectedEdgeOriginToken(process.env);
  if (!expected) {
    c.header("Cache-Control", "no-store, private");
    c.header("X-Content-Type-Options", "nosniff");
    return c.json({ error: "Origin verification misconfigured" }, 503);
  }
  if (!verifyEdgeOriginHeader(c.req.header(EDGE_ORIGIN_VERIFY_HEADER), expected)) {
    c.header("Cache-Control", "no-store, private");
    c.header("X-Content-Type-Options", "nosniff");
    return c.json({ error: "Direct origin access is not permitted" }, 403);
  }
  await next();
};
