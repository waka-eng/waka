/**
 * Deterministic per-stage CloudFront -> API Lambda origin verification token.
 *
 * AWS Lambda Function URLs with `AuthType: AWS_IAM` + CloudFront OAC reject
 * unsigned POST/PUT/PATCH bodies (requiring every client — including external
 * OAuth/MCP callers and Apple form_post — to send `x-amz-content-sha256`, and
 * Lambda@Edge body hashing is capped at 1 MiB, breaking 4 MiB audio uploads).
 *
 * Instead, CloudFront injects `x-waka-edge-verify` via origin `customHeaders`
 * (unconditionally overwriting any viewer-supplied header), and the API Lambda
 * verifies it in constant time against this one-way HMAC derived from the
 * existing per-stage `SessionSecret`. Knowing the derived token leaks zero bits
 * of `SessionSecret`, and no extra plaintext secret is placed in Lambda env vars.
 */
import { createHmac } from "node:crypto";

export const EDGE_ORIGIN_VERIFY_HEADER = "x-waka-edge-verify";
export const EDGE_VIEWER_IP_HEADER = "x-waka-viewer-ip";

export function deriveEdgeOriginToken(secret, stage, domain) {
  return createHmac("sha256", secret)
    .update(`waka.edge-origin-verify.v1:${stage}:${domain}`)
    .digest("base64url");
}
