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
