import { apiPath, getJson, postJson, requestVoid } from "./http";

export type ApiOAuthAccess = "read_only" | "read_capture";

export interface ApiOAuthRequest {
  id: string;
  clientName: string;
  clientHost: string;
  requestedAccess: ApiOAuthAccess;
  expiresAt: string;
}

export interface ApiOAuthGrant {
  id: string;
  clientName: string;
  clientHost: string;
  access: ApiOAuthAccess;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export async function fetchOAuthRequest(requestId: string, signal?: AbortSignal): Promise<ApiOAuthRequest> {
  const { request } = await getJson<{ request: ApiOAuthRequest }>(
    apiPath(`/oauth/authorize/request/${encodeURIComponent(requestId)}`),
    "Could not load connection request",
    signal,
  );
  return request;
}

export async function decideOAuthRequest(input: {
  requestId: string;
  allow: boolean;
  access?: ApiOAuthAccess;
}): Promise<{ redirectTo: string }> {
  return postJson<{ redirectTo: string }>(
    apiPath("/oauth/authorize/decision"),
    input,
    "Could not complete connection",
  );
}

export async function fetchOAuthGrants(signal?: AbortSignal): Promise<ApiOAuthGrant[]> {
  const { grants } = await getJson<{ grants: ApiOAuthGrant[] }>(
    apiPath("/oauth/grants"),
    "Could not load connected tools",
    signal,
  );
  return grants.filter((grant) => !grant.revokedAt);
}

export function revokeOAuthGrant(grantId: string): Promise<void> {
  return requestVoid(
    apiPath(`/oauth/grants/${encodeURIComponent(grantId)}`),
    "DELETE",
    undefined,
    "Could not disconnect tool",
  );
}
