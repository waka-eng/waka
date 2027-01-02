import { resolve } from "node:path";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  deriveEdgeOriginToken,
  EDGE_ORIGIN_VERIFY_HEADER,
  EDGE_VIEWER_IP_HEADER,
  edgeOriginLock,
} from "./edge-origin-lock.js";

const ENV_KEYS = ["WAKA_EDGE_ORIGIN_LOCK", "AUTH_SECRET", "WAKA_STAGE", "PUBLIC_WEB_URL"] as const;
const saved: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function testApp() {
  const app = new Hono();
  app.use("*", edgeOriginLock);
  app.get("/api/health", (c) => c.json({ ok: true }));
  app.post("/api/test", (c) => c.json({ posted: true }));
  return app;
}

describe("edgeOriginLock", () => {
  it("matches infra/edge-origin-token.mjs byte-for-byte", async () => {
    const infra = await import(/* @vite-ignore */ resolve(__dirname, "../../../../infra/edge-origin-token.mjs"));
    expect(EDGE_ORIGIN_VERIFY_HEADER).toBe(infra.EDGE_ORIGIN_VERIFY_HEADER);
    expect(EDGE_VIEWER_IP_HEADER).toBe(infra.EDGE_VIEWER_IP_HEADER);
    expect(deriveEdgeOriginToken("secret-a", "production", "waka.im")).toBe(
      infra.deriveEdgeOriginToken("secret-a", "production", "waka.im"),
    );
    expect(deriveEdgeOriginToken("secret-a", "development", "dev.waka.im")).not.toBe(
      deriveEdgeOriginToken("secret-a", "production", "waka.im"),
    );
  });

  it("is a no-op when WAKA_EDGE_ORIGIN_LOCK is unset", async () => {
    const res = await testApp().request("/api/health");
    expect(res.status).toBe(200);
  });

  it("fails closed with 403 on missing or wrong header when locked", async () => {
    process.env.WAKA_EDGE_ORIGIN_LOCK = "1";
    process.env.AUTH_SECRET = "stage-session-secret";
    process.env.WAKA_STAGE = "production";
    process.env.PUBLIC_WEB_URL = "https://waka.im";

    const missing = await testApp().request("/api/health");
    expect(missing.status).toBe(403);
    expect(missing.headers.get("cache-control")).toBe("no-store, private");

    const wrong = await testApp().request("/api/health", {
      headers: { [EDGE_ORIGIN_VERIFY_HEADER]: "forged-token" },
    });
    expect(wrong.status).toBe(403);
  });

  it("allows GET and POST requests carrying the exact derived CloudFront token", async () => {
    process.env.WAKA_EDGE_ORIGIN_LOCK = "1";
    process.env.AUTH_SECRET = "stage-session-secret";
    process.env.WAKA_STAGE = "production";
    process.env.PUBLIC_WEB_URL = "https://waka.im";

    const token = deriveEdgeOriginToken("stage-session-secret", "production", "waka.im");
    const getRes = await testApp().request("/api/health", {
      headers: { [EDGE_ORIGIN_VERIFY_HEADER]: token },
    });
    expect(getRes.status).toBe(200);

    const postRes = await testApp().request("/api/test", {
      method: "POST",
      headers: { [EDGE_ORIGIN_VERIFY_HEADER]: token, "content-type": "application/json" },
      body: JSON.stringify({ ok: true }),
    });
    expect(postRes.status).toBe(200);
  });

  it("fails closed with 503 if locked without required stage metadata", async () => {
    process.env.WAKA_EDGE_ORIGIN_LOCK = "1";
    const res = await testApp().request("/api/health");
    expect(res.status).toBe(503);
  });
});
