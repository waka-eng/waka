/**
 * WHAT THIS MOCKS, AND WHY: nothing. `cliSessionMayPass` is exported pure so
 * the loopback CLI session privilege boundary (security review, H7) is tested
 * directly without mocking routes or auth.
 */
import { describe, expect, it } from "vitest";

import { cliSessionMayPass } from "./middleware.js";

describe("cliSessionMayPass (loopback CLI session boundary)", () => {
  it.each([
    ["GET", "/api/auth/me"],
    ["POST", "/api/auth/logout"],
    ["POST", "/api/auth/cli/verify"],
    ["GET", "/api/profiles"],
    ["GET", "/api/inspirations"],
    ["POST", "/api/inspirations"],
    ["GET", "/api/signals"],
    ["GET", "/api/top-of-mind"],
    ["GET", "/api/principles"],
    ["GET", "/api/principles.md"],
    ["GET", "/api/weather"],
    ["POST", "/api/harvest"],
    ["GET", "/api/conversations"],
  ])("allows memory and identity operation %s %s", (method, path) => {
    expect(cliSessionMayPass(method, path)).toBe(true);
  });

  it.each([
    ["DELETE", "/api/auth/me"],
    ["POST", "/api/auth/me/password"],
    ["PATCH", "/api/auth/me/profile"],
    ["GET", "/api/auth/cli/start"],
    ["POST", "/api/auth/cli/consent"],
    ["POST", "/api/auth/passkey/register/options"],
    ["GET", "/api/sessions"],
    ["DELETE", "/api/sessions/11111111-1111-4111-8111-111111111111"],
    ["POST", "/api/keeper-keys"],
    ["POST", "/api/agent-keys"],
    ["GET", "/api/oauth/grants"],
    ["DELETE", "/api/oauth/grants/11111111-1111-4111-8111-111111111111"],
    ["GET", "/api/admin/overview"],
    ["POST", "/api/admin/push/send"],
    ["GET", "/api/export"],
    ["PATCH", "/api/profiles/11111111-1111-4111-8111-111111111111"],
    ["DELETE", "/api/profiles/11111111-1111-4111-8111-111111111111"],
    ["PUT", "/api/devices/push"],
    ["POST", "/api/groups/join"],
    ["GET", "/api/lists"],
    ["GET", "/api/people"],
  ])("blocks high-privilege or account-management operation %s %s", (method, path) => {
    expect(cliSessionMayPass(method, path)).toBe(false);
  });
});
