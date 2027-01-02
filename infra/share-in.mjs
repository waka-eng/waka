/**
 * A PICTURE SHARED WHILE THE SHARE WORKER IS NOT THERE.
 *
 * Android sends a shared picture as a form POST to `/share/in`. The worker
 * (`packages/web/public/share-worker.js`) answers it on the phone. When there
 * is none (its storage was cleared, or it was turned off), the POST leaves the
 * phone and would reach the file store, which answers a POST with an XML error
 * page. The edge answers instead: go to `/share`, which says it did not come
 * and offers the photo button. Nothing of the picture is read or passed on.
 *
 * Runs first in the router's CloudFront Function (JavaScript runtime 2.0).
 */
export const SHARE_IN_INJECTION = `
  if (event.request.method === "POST" && event.request.uri === "/share/in") {
    return {
      statusCode: 303,
      statusDescription: "See Other",
      headers: { location: { value: "/share?missed=1" }, "cache-control": { value: "no-store" } },
    };
  }
`;

/**
 * RFC 9728 OAUTH DISCOVERY CHALLENGE FOR UNAUTHENTICATED `/mcp` REQUESTS.
 *
 * AWS Lambda Function URL remaps `WWW-Authenticate` to
 * `x-amzn-remapped-www-authenticate`, and CloudFront does NOT invoke
 * `viewer-response` CloudFront Functions when an origin returns HTTP >= 400.
 * SST's Router viewerRequest function is also already near AWS's 10,240-byte
 * CloudFront Function limit (~10,083 bytes with `SHARE_IN_INJECTION`).
 *
 * Putting this in a dedicated `aws.cloudfront.Function` attached to `/mcp`
 * and `/mcp/*` ordered cache behaviors keeps both functions tiny, emits the
 * exact RFC 9728 `401` + `WWW-Authenticate` challenge at the edge (<1ms)
 * without waking Lambda, and forwards authenticated `Bearer` requests and
 * CORS `OPTIONS` preflights directly to the API Lambda origin.
 */
export function mcpAuthChallengeCode(publicDomain) {
  const safeDomain = String(publicDomain).replace(/[^a-zA-Z0-9.-]/g, "");
  const headerValue = `Bearer resource_metadata="https://${safeDomain}/.well-known/oauth-protected-resource/mcp", scope="memory:read memory:capture"`;
  return `function handler(event) {
  var req = event.request;
  if (req.method !== "OPTIONS") {
    var auth = req.headers && req.headers["authorization"];
    if (!auth || !auth.value || !/^Bearer\\s+\\S+/i.test(auth.value)) {
      return {
        statusCode: 401,
        statusDescription: "Unauthorized",
        headers: {
          "content-type": { value: "application/json" },
          "cache-control": { value: "no-store, private" },
          "vary": { value: "Authorization, Origin" },
          "access-control-allow-origin": { value: "*" },
          "access-control-expose-headers": { value: "WWW-Authenticate, MCP-Protocol-Version, Retry-After" },
          "www-authenticate": { value: ${JSON.stringify(headerValue)} }
        },
        body: { encoding: "text", data: '{"error":"Authentication required"}' }
      };
    }
  }
  if (req.headers && req.headers.host) {
    req.headers["x-forwarded-host"] = req.headers.host;
  }
  if (event.viewer && event.viewer.ip) {
    req.headers["x-waka-viewer-ip"] = { value: event.viewer.ip };
  }
  return req;
}
`;
}

/**
 * Stamps the CloudFront-attested viewer IP (`event.viewer.ip`) onto API and
 * OAuth discovery requests, unconditionally overwriting any header a caller
 * sent. Combined with the CloudFront origin verification header
 * (`x-waka-edge-verify`), this gives the API an unforgeable client IP free of
 * Lambda Function URL `X-Forwarded-For` hop-count ambiguity.
 */
export function apiViewerIpCode() {
  return `function handler(event) {
  var req = event.request;
  if (event.viewer && event.viewer.ip) {
    req.headers["x-waka-viewer-ip"] = { value: event.viewer.ip };
  }
  return req;
}
`;
}

/**
 * How long each file may be reused. The first two are the site component's own
 * defaults (sst 3.19.3, `static-site.ts`), repeated because naming any replaces
 * them all; the last matching one wins. The worker and the manifests keep their
 * names when they change, so the year that suits a fingerprinted script, font or
 * icon would hold an old worker on a phone, or an old answer to what WAKA takes.
 */
export const WEB_FILE_OPTIONS = [
  { files: "**", cacheControl: "max-age=31536000,public,immutable" },
  { files: "**/*.html", cacheControl: "max-age=0,no-cache,no-store,must-revalidate" },
  { files: ["share-worker.js", "*.webmanifest"], cacheControl: "max-age=0,no-cache,no-store,must-revalidate" },
];
