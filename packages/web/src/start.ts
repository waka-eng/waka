/**
 * WHAT THE DOCUMENT RUNS FIRST (2026-12-29).
 *
 * A newcomer on a hall's shared line waited nine seconds before the hello could
 * be pressed: everything the app is came first. The document knows whether this
 * is somebody nobody has ever signed in as here (`pages-ahead.ts`). They get the
 * hello alone, and the rest while they read it (`first-hello.tsx`). Everybody
 * else gets the app, and so does everybody in development and in the phone app,
 * where there is no such line of script.
 */
if (window.__wakaHello) void import("./first-hello").catch(() => { delete window.__wakaHello; return import("./main"); });
else void import("./main");
