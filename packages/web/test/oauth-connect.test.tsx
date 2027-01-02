// @vitest-environment jsdom
/**
 * Everyday OAuth 2.1 consent screen (`/connect/authorize`) and redesigned
 * `Settings → Connect AI tools` (`ConnectTools` / `ConnectPanel`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the HTTP boundary, answers the
 * OAuth request/decision/grant, profile, keeper-key, and mcp-reads routes from
 * per-test fixtures so the real consent screen, real Connect UI, real API
 * clients, and real English/Korean catalogs run without a server. `lib/auth-context`
 * supplies the signed-in human profile's locale to `OAuthAuthorize` without
 * mounting the full session hydration provider. Nothing else is replaced.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConnectPanel } from "../src/components/SettingsPanel";
import OAuthAuthorize, { isSafeOAuthRedirect } from "../src/pages/OAuthAuthorize";
import { cursorInstallHref, remoteMcpUrl } from "../src/components/ConnectTools";

const authState = vi.hoisted(() => ({
  preferredLocale: "en-US" as "en-US" | "ko-KR",
}));

vi.mock("../src/lib/auth-context", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isLoading: false,
    account: { id: "acc-1", email: "user@example.test", isAdmin: false },
    profile: { id: "prof-1", accountId: "acc-1", type: "human", name: "Minji", preferredLocale: authState.preferredLocale },
  }),
}));

let host: HTMLDivElement;
let root: Root;
let copied: string[];
const clipboardDesc = Object.getOwnPropertyDescriptor(navigator, "clipboard");

const settle = async (turns = 6) => {
  for (let i = 0; i < turns; i += 1) {
    await act(async () => { await Promise.resolve(); });
  }
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  authState.preferredLocale = "en-US";
  copied = [];
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => { copied.push(text); } },
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  if (clipboardDesc) Object.defineProperty(navigator, "clipboard", clipboardDesc);
  else Reflect.deleteProperty(navigator, "clipboard");
});

describe("OAuthAuthorize (/connect/authorize)", () => {
  it("validates safe redirect schemes before navigating away", () => {
    expect(isSafeOAuthRedirect("https://claude.ai/api/mcp/auth_callback?code=1")).toBe(true);
    expect(isSafeOAuthRedirect("http://127.0.0.1:4321/cb?code=1")).toBe(true);
    expect(isSafeOAuthRedirect("cursor://anysphere.cursor-mcp/oauth/callback?code=1")).toBe(true);
    expect(isSafeOAuthRedirect("antigravity://oauth/callback?code=1")).toBe(true);
    expect(isSafeOAuthRedirect("windsurf://oauth/callback?code=1")).toBe(false);
    expect(isSafeOAuthRedirect("javascript:alert(1)")).toBe(false);
    expect(isSafeOAuthRedirect("http://evil.example/cb")).toBe(false);
  });

  it("defaults to read_only, allows opt-in read_capture, and redirects on Allow", async () => {
    const decisions: unknown[] = [];
    const redirected: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/oauth/authorize/request/")) {
        return Response.json({
          request: {
            id: "11111111-1111-4111-8111-111111111111",
            clientName: "Claude",
            clientHost: "claude.ai",
            requestedAccess: "read_capture",
            expiresAt: "2099-01-01T00:00:00Z",
          },
        });
      }
      if (url.endsWith("/oauth/authorize/decision")) {
        decisions.push(JSON.parse(String(init?.body)));
        return Response.json({ redirectTo: "https://claude.ai/api/mcp/auth_callback?code=abc&state=s1" });
      }
      throw new Error(`Unexpected ${url}`);
    }));

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/connect/authorize?request=11111111-1111-4111-8111-111111111111"]}>
          <Routes>
            <Route path="/connect/authorize" element={<OAuthAuthorize onRedirect={(url) => redirected.push(url)} />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await settle();

    expect(host.textContent).toContain("Let Claude know you?");
    expect(host.textContent).toContain("claude.ai");
    expect(host.textContent).not.toMatch(/OAuth|PKCE|DCR/);

    // Safest default: unchecked (read_only) even if the client requested read_capture.
    const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(checkbox.checked).toBe(false);

    await act(async () => host.querySelector<HTMLButtonElement>('[data-act="allow"]')!.click());
    await settle();

    expect(decisions).toEqual([
      { requestId: "11111111-1111-4111-8111-111111111111", allow: true, access: "read_only" },
    ]);
    expect(redirected).toEqual(["https://claude.ai/api/mcp/auth_callback?code=abc&state=s1"]);
    expect(host.textContent).toContain("Returning to Claude…");
  });

  it("sends read_capture when the checkbox is ticked, and handles Not now decline in Korean", async () => {
    authState.preferredLocale = "ko-KR";
    const decisions: unknown[] = [];
    const redirected: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/oauth/authorize/request/")) {
        return Response.json({
          request: {
            id: "22222222-2222-4222-8222-222222222222",
            clientName: "ChatGPT",
            clientHost: "chatgpt.com",
            requestedAccess: "read_only",
            expiresAt: "2099-01-01T00:00:00Z",
          },
        });
      }
      if (url.endsWith("/oauth/authorize/decision")) {
        const body = JSON.parse(String(init?.body)) as { allow: boolean };
        decisions.push(body);
        return Response.json({
          redirectTo: body.allow
            ? "https://chatgpt.com/connector_platform_oauth_redirect?code=ok"
            : "https://chatgpt.com/connector_platform_oauth_redirect?error=access_denied",
        });
      }
      throw new Error(`Unexpected ${url}`);
    }));

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/connect/authorize?request=22222222-2222-4222-8222-222222222222"]}>
          <Routes>
            <Route path="/connect/authorize" element={<OAuthAuthorize onRedirect={(url) => redirected.push(url)} />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await settle();

    expect(host.textContent).toContain("ChatGPT에 내 WAKA를 연결할까요?");
    const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    await act(async () => checkbox.click());
    expect(checkbox.checked).toBe(true);
    await act(async () => host.querySelector<HTMLButtonElement>('[data-act="allow"]')!.click());
    await settle();

    expect(decisions[0]).toEqual({
      requestId: "22222222-2222-4222-8222-222222222222",
      allow: true,
      access: "read_capture",
    });

    // Re-mount and click Not now (나중에)
    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/connect/authorize?request=22222222-2222-4222-8222-222222222222"]}>
          <Routes>
            <Route path="/connect/authorize" element={<OAuthAuthorize onRedirect={(url) => redirected.push(url)} />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await settle();
    await act(async () => host.querySelector<HTMLButtonElement>('[data-act="deny"]')!.click());
    await settle();

    expect(decisions[1]).toEqual({ requestId: "22222222-2222-4222-8222-222222222222", allow: false });
    expect(redirected[1]).toContain("error=access_denied");
  });

  it("shows a clean expired screen for missing or 404 requests and an inline alert on 409 limit", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "expired" }, { status: 404 })));

    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/connect/authorize"]}>
          <Routes>
            <Route path="/connect/authorize" element={<OAuthAuthorize onRedirect={vi.fn()} />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await settle();
    expect(host.textContent).toContain("This connection link expired.");
    expect(host.querySelector('a[href="/"]')?.textContent).toBe("Go to WAKA");

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes("/authorize/request/")) {
        return Response.json({
          request: {
            id: "33333333-3333-4333-8333-333333333333",
            clientName: "Cursor",
            clientHost: "cursor",
            requestedAccess: "read_only",
            expiresAt: "2099-01-01T00:00:00Z",
          },
        });
      }
      return Response.json({ error: "Too many connections" }, { status: 409 });
    }));

    await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={["/connect/authorize?request=33333333-3333-4333-8333-333333333333"]}>
          <Routes>
            <Route path="/connect/authorize" element={<OAuthAuthorize onRedirect={vi.fn()} />} />
          </Routes>
        </MemoryRouter>,
      );
    });
    await settle();
    await act(async () => host.querySelector<HTMLButtonElement>('[data-act="allow"]')!.click());
    await settle();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Disconnect one in Settings first");
  });
});

describe("ConnectTools remote OAuth + everyday setup", () => {
  const personal = { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", accountId: "acc-1", type: "human", name: "Minji" };

  it("shows guided remote setup for Claude, ChatGPT, Claude Code, Cursor, Codex, and copies the exact remote URL/commands", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/profiles")) return Response.json({ profiles: [personal] });
      if (url.endsWith("/keeper-keys")) return Response.json({ keys: [] });
      if (url.endsWith("/oauth/grants")) return Response.json({ grants: [] });
      if (url.includes("/mcp-reads")) return Response.json({ reads: [] });
      throw new Error(`Unexpected ${url}`);
    }));

    await act(async () => root.render(<ConnectPanel locale="en-US" onClose={vi.fn()} />));
    await settle();

    const expectedUrl = remoteMcpUrl();
    expect(expectedUrl.endsWith("/mcp")).toBe(true);

    // Claude card: copy link
    const card = (name: string) => host.querySelector<HTMLElement>(`section.waka-connect-tool[aria-label="${name}"]`)!;
    await act(async () => card("Claude").querySelector<HTMLButtonElement>(".waka-connect-tool-head")!.click());
    await act(async () => [...card("Claude").querySelectorAll("button")].find((b) => b.textContent === "Copy link")!.click());
    expect(copied.at(-1)).toBe(expectedUrl);

    // Claude Code card: global --scope user command
    await act(async () => card("Claude Code").querySelector<HTMLButtonElement>(".waka-connect-tool-head")!.click());
    await act(async () => [...card("Claude Code").querySelectorAll("button")].find((b) => b.textContent === "Copy command")!.click());
    expect(copied.at(-1)).toBe(`claude mcp add --transport http --scope user waka ${expectedUrl}`);

    // Cursor card: one-click deep link
    await act(async () => card("Cursor").querySelector<HTMLButtonElement>(".waka-connect-tool-head")!.click());
    const deepLink = card("Cursor").querySelector<HTMLAnchorElement>("a.waka-connect-link")!;
    expect(deepLink.getAttribute("href")).toBe(cursorInstallHref(expectedUrl));

    // Codex card: codex mcp add command
    await act(async () => card("Codex").querySelector<HTMLButtonElement>(".waka-connect-tool-head")!.click());
    await act(async () => [...card("Codex").querySelectorAll("button")].find((b) => b.textContent === "Copy command")!.click());
    expect(copied.at(-1)).toBe(`codex mcp add waka --url ${expectedUrl}`);
  });

  it("lights connected OAuth grants, shows context reads, keeps extra grants visible, and revokes via DELETE /api/oauth/grants/:id", async () => {
    let grants = [
      {
        id: "grant-claude",
        clientName: "Claude",
        clientHost: "claude.ai",
        access: "read_only" as const,
        createdAt: "2027-01-01T10:00:00Z",
        lastUsedAt: "2027-01-02T01:00:00Z",
        revokedAt: null,
      },
      {
        id: "grant-windsurf",
        clientName: "Windsurf",
        clientHost: "windsurf",
        access: "read_capture" as const,
        createdAt: "2027-01-01T11:00:00Z",
        lastUsedAt: null,
        revokedAt: null,
      },
    ];
    const deleted: string[] = [];

    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url.endsWith("/profiles")) return Response.json({ profiles: [personal] });
      if (url.endsWith("/keeper-keys")) return Response.json({ keys: [] });
      if (url.endsWith("/oauth/grants") && method === "GET") return Response.json({ grants });
      if (url.includes("/oauth/grants/") && method === "DELETE") {
        const id = url.split("/").pop()!;
        deleted.push(id);
        grants = grants.filter((g) => g.id !== id);
        return Response.json({ ok: true });
      }
      if (url.includes("/mcp-reads")) {
        return Response.json({
          reads: [
            {
              id: "r1",
              tool: "context",
              detail: "small tools",
              readAt: "2027-01-02T01:00:00Z",
              key: { kind: "oauth", label: "Claude", prefix: null, revoked: false },
            },
            {
              id: "r2",
              tool: "context",
              detail: null,
              readAt: "2027-01-02T00:30:00Z",
              key: { kind: "oauth", label: "Claude", prefix: null, revoked: false },
            },
          ],
        });
      }
      throw new Error(`Unexpected ${method} ${url}`);
    }));

    await act(async () => root.render(<ConnectPanel locale="en-US" onClose={vi.fn()} />));
    await settle();

    const card = (name: string) => host.querySelector<HTMLElement>(`section.waka-connect-tool[aria-label="${name}"]`)!;
    expect(card("Claude").classList.contains("waka-connect-tool--on")).toBe(true);
    expect(card("Windsurf").classList.contains("waka-connect-tool--on")).toBe(true);

    // Open Claude to verify access badge, "What it read" context rows, and two-step Disconnect
    await act(async () => card("Claude").querySelector<HTMLButtonElement>(".waka-connect-tool-head")!.click());
    expect(card("Claude").textContent).toContain("claude.ai · Read only");
    expect(card("Claude").textContent).toContain("Read your WAKA overview for “small tools”");
    expect(card("Claude").textContent).toContain("Read your WAKA overview");

    await act(async () => [...card("Claude").querySelectorAll("button")].find((b) => b.textContent === "Disconnect")!.click());
    expect(deleted).toEqual([]);
    await act(async () => [...card("Claude").querySelectorAll("button")].find((b) => b.textContent === "Disconnect")!.click());
    await settle();

    expect(deleted).toEqual(["grant-claude"]);
    expect(card("Claude").classList.contains("waka-connect-tool--on")).toBe(false);
    expect(card("Windsurf").classList.contains("waka-connect-tool--on")).toBe(true);
  });
});
