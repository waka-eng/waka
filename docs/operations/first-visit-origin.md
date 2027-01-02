# First visit on a deployed stage: CloudFront edge origin lock

The first visit (`WAKA_FIRST_VISIT=1`, `packages/api/src/lib/first-visit.ts`),
source-IP login throttling (`packages/api/src/lib/login-throttle.ts`), and
per-source OAuth DCR rate limiting (`packages/api/src/routes/oauth.ts`) need an
unforgeable viewer IP address.

## How the API origin is locked (Security PR C, 2027-01-02)

AWS CloudFront Origin Access Control (OAC) with `AWS_IAM` on Lambda Function
URLs rejects unsigned `POST`/`PUT`/`PATCH` request bodies (requiring every
caller — including external OAuth/MCP clients and Sign in with Apple
`form_post` — to send `x-amz-content-sha256`, while Lambda@Edge body hashing is
capped at 1 MiB and would break 4 MiB audio uploads).

Instead, deployed public stages (`development`, `dev`, `production`) lock the
API origin end-to-end across all HTTP methods and payload sizes:

1. **Origin verification header (`x-waka-edge-verify`):** CloudFront injects a
   per-stage 256-bit HMAC-SHA256 token (`infra/edge-origin-token.mjs`, derived
   from `SessionSecret` + stage + public domain) via origin `customHeaders` on
   the `mcp-api` origin, unconditionally overwriting any viewer-supplied header.
2. **Fail-closed API middleware (`WAKA_EDGE_ORIGIN_LOCK=1`):**
   `packages/api/src/lib/edge-origin-lock.ts` verifies `x-waka-edge-verify` in
   constant time before any route executes, returning `403` to direct Lambda
   Function URL calls (and `503` if misconfigured).
3. **Unforgeable viewer IP (`x-waka-viewer-ip`):** Lightweight CloudFront
   Functions (`ApiViewerIp` on `/api*` & `/.well-known/oauth-*`, and
   `McpAuthChallenge` on `/mcp*`) overwrite `x-waka-viewer-ip` with
   `event.viewer.ip`, avoiding `X-Forwarded-For` hop-count ambiguity when
   Lambda Function URL appends the CloudFront edge IP.
4. **Stage-configurable `WAKA_TRUSTED_PROXY_HOPS`:** Defaults to `"1"` on the
   locked API Lambda (never on workers/cleanup). Set
   `WAKA_TRUSTED_PROXY_HOPS_PRODUCTION=off` (or `_DEVELOPMENT=off`) if a
   single-NAT venue Wi-Fi event requires temporarily suspending per-IP login
   failure buckets without disabling `WAKA_EDGE_ORIGIN_LOCK`.

`WAKA_FIRST_VISIT` remains off by default until explicitly enabled.
