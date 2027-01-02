/**
 * Vite config for the WAKA web frontend.
 *
 * Two responsibilities worth calling out:
 *   1. `@vitejs/plugin-react` enables Fast Refresh + the automatic JSX
 *      runtime so we never have to import React in every component.
 *   2. The `/api` path is proxied to the local Hono Lambda during
 *      `pnpm dev` / `sst dev`. This lets the React app call same-origin
 *      URLs (e.g. `fetch("/api/auth/signup")`) without CORS.
 */

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

import { hoverForAPointer } from "./hover-for-a-pointer";
import { pagesAhead } from "./pages-ahead";

// In `sst dev` the Hono Function is exposed via a Function URL whose value
// is injected as VITE_API_URL by SST. Falling back to localhost keeps
// `pnpm --filter @waka/web dev` usable in isolation.
const API_TARGET = process.env.VITE_API_URL ?? "http://localhost:3010";
/* The film of a season, the page that tries it on a phone, WAKA as a card, and WAKA's secret. Said here so that where they
   are not asked for they are the empty word at build, and what they guard is left out of the files. */
const asked = Object.fromEntries(['VITE_SEASON_FILM', 'VITE_FILM_TRY', 'VITE_WAKA_CARD', 'VITE_WAKA_SECRET'].map(key => [`import.meta.env.${key}`, JSON.stringify(process.env[key] === '1' ? '1' : '')]));
const mobile = process.env.WAKA_BUILD_TARGET === 'mobile';
const mobileValues = mobile ? Object.fromEntries([
  'VITE_BUILD_TARGET', 'VITE_API_URL', 'VITE_PUBLIC_WEB_URL',
  'VITE_APP_ENVIRONMENT', 'VITE_APP_ID', 'VITE_MOBILE_DIAGNOSTICS', 'VITE_PUSH_PLATFORMS',
].map(key => [`import.meta.env.${key}`, JSON.stringify(process.env[key] ?? '')])) : {};

export default defineConfig({
  // The typeface is bundled for the web and the phone alike
  // (`src/styles/fonts.css`), under one family name, so no font link is left
  // in `index.html`; this still strips any that returns, because a phone
  // build must not reach another host for a face.
  plugins: [react(), ...(mobile ? [] : [pagesAhead()]), ...(mobile ? [{
    name: 'waka-mobile-fonts', enforce: 'pre' as const,
    transformIndexHtml(html: string) {
      return html.replace(/<link\b[^>]*href="https:\/\/(?:fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net)[^"]*"[^>]*>/gs, '')
        .replace('content="width=device-width,initial-scale=1"', 'content="width=device-width,initial-scale=1,viewport-fit=cover"');
    },
  }] : [])],
  css: { postcss: { plugins: [hoverForAPointer() as never] } },
  // Mobile builds expose only the explicit public configuration passed by
  // their build script; workstation .env files must not enter an app binary.
  ...(mobile ? { envDir: false as const, envPrefix: [] } : {}),
  define: { ...asked, ...mobileValues },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: true, secure: false },
      "/mcp": { target: API_TARGET, changeOrigin: true, secure: false },
      "/.well-known": { target: API_TARGET, changeOrigin: true, secure: false },
    },
  },
});
