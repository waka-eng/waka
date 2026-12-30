/**
 * Client for temporary SNU manual & bulk cohort member placement
 * (`/api/admin/cohorts/:groupId/members`).
 *
 * Strictly separate from `/api/admin/analytics`: returns seat identity only
 * (name, email, role, joinedAt, consented) and never reads private inspirations.
 */
import { apiPath, getJson, postJson, requestVoid } from "./http";
import type { ApiAdminCohort } from "./lists";

export const ADMIN_BULK_ADD_MAX_EMAILS = 200;

/** Matches Zod v4's built-in email rule and the API's `ADMIN_MEMBER_EMAIL_RE` exactly. */
const ADMIN_MEMBER_EMAIL_RE =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

export interface ApiAdminCohortMember {
  profileId: string;
  name: string;
  email: string;
  role: "owner" | "member";
  joinedAt: string;
  consented: boolean;
  verified: boolean;
}

export interface ApiAdminCohortMembersResponse {
  cohort: ApiAdminCohort;
  members: ApiAdminCohortMember[];
}

export interface ApiAdminMemberMatch {
  profileId: string;
  email: string;
  name: string;
  verified: boolean;
}

export interface ApiAdminAddMembersResult {
  added: ApiAdminMemberMatch[];
  alreadyIn: ApiAdminMemberMatch[];
  notFound: string[];
  invalid?: string[];
  people: number;
}

export interface ParsedBulkEmails {
  valid: string[];
  invalid: string[];
  duplicatesRemoved: number;
}

const ANGLE_CONTENT_RE = /<([^<>]+)>/g;
const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF\u2060]/g;
/** Single domain-like token without `@` (e.g. `bobsnu.ac.kr`), distinct from titles like `Dr. Kim`. */
const DOMAIN_TYPO_RE = /^[^\s@.]+\.[A-Za-z0-9.-]*[A-Za-z]{2,}$/;

function isValidEmail(candidate: string): boolean {
  return candidate.length <= 320 && ADMIN_MEMBER_EMAIL_RE.test(candidate);
}

function cleanEmailCandidate(raw: string): string {
  let s = raw.replace(ZERO_WIDTH_RE, "").replace(/\u00A0/g, " ").trim();
  // Strip outer quotes, brackets, and angle wrappers repeatedly (e.g. `"[alice@snu.ac.kr]"`)
  for (let i = 0; i < 3; i += 1) {
    const next = s.replace(/^["'`<>[\]()]+|["'`<>[\]()]+$/g, "").trim();
    if (next === s) break;
    s = next;
  }
  // Strip common pasted prefixes like `mailto:` or `Email:`
  s = s.replace(/^(?:mailto|e-?mail)\s*:\s*/i, "").trim();
  // Strip trailing punctuation like a sentence period or stray colon (`alice@snu.ac.kr.`)
  s = s.replace(/[.,:;!?]+$/g, "").trim();
  // Re-strip inner brackets if prefix wrapped brackets (`mailto:[alice@snu.ac.kr]`)
  s = s.replace(/^["'`<>[\]()]+|["'`<>[\]()]+$/g, "").trim();
  return s;
}

function looksLikeBrokenEmail(token: string): boolean {
  const cleaned = cleanEmailCandidate(token);
  if (!cleaned) return false;
  return cleaned.includes("@") || DOMAIN_TYPO_RE.test(cleaned);
}

/**
 * Parses single or bulk-pasted emails (newlines, commas, semicolons, full-width
 * punctuation `，；、`, tabs, `"Name <email>"`, `"Name, email"`, or spreadsheet rows).
 * Cleans zero-width characters, `mailto:`/`Email:` prefixes, brackets, and trailing
 * punctuation, lowercases and deduplicates valid addresses matching the server's
 * exact rule, and surfaces typos in `invalid`.
 */
export function parseBulkEmails(raw: string): ParsedBulkEmails {
  const valid: string[] = [];
  const seen = new Set<string>();
  const invalid: string[] = [];
  const seenInvalid = new Set<string>();
  let duplicatesRemoved = 0;

  const pushValid = (candidate: string) => {
    const normalized = candidate.trim().toLowerCase();
    if (!normalized) return;
    if (seen.has(normalized)) {
      duplicatesRemoved += 1;
      return;
    }
    seen.add(normalized);
    valid.push(normalized);
  };

  const pushInvalid = (candidate: string) => {
    const clean = candidate.replace(ZERO_WIDTH_RE, "").trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenInvalid.has(key)) return;
    seenInvalid.add(key);
    invalid.push(clean);
  };

  const parseSegment = (rawSeg: string) => {
    const seg = rawSeg.replace(ZERO_WIDTH_RE, "").replace(/\u00A0/g, " ").trim();
    if (!seg) return;

    let remainder = seg;
    const angleMatches = [...seg.matchAll(ANGLE_CONTENT_RE)];
    if (angleMatches.length > 0) {
      for (const m of angleMatches) {
        const inner = cleanEmailCandidate(m[1]!);
        if (isValidEmail(inner)) pushValid(inner);
        else if (inner) pushInvalid(inner);
      }
      remainder = seg.replace(ANGLE_CONTENT_RE, " ").trim();
      if (!remainder) return;
    }

    const tokens = remainder.split(/\s+/).filter(Boolean);
    const hasEmailLike = tokens.some((tok) => looksLikeBrokenEmail(tok));
    if (!hasEmailLike) {
      // Only flag plain text when it was NOT the display name beside an angle-bracketed email
      if (angleMatches.length === 0) {
        const stripped = remainder.replace(/^["']+|["']+$/g, "").trim();
        if (stripped) pushInvalid(stripped);
      }
      return;
    }

    for (const token of tokens) {
      const cleaned = cleanEmailCandidate(token);
      if (!cleaned) continue;
      if (isValidEmail(cleaned)) {
        pushValid(cleaned);
      } else if (looksLikeBrokenEmail(token)) {
        pushInvalid(cleaned);
      }
    }
  };

  const normalizedRaw = raw.replace(ZERO_WIDTH_RE, "").replace(/\u00A0/g, " ").replace(/\r\n?/g, "\n");
  for (const rawLine of normalizedRaw.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    // Semicolons and full-width semicolons/ideographic commas separate distinct entries
    for (const rawSemi of line.split(/[;；、]/)) {
      const semi = rawSemi.trim();
      if (!semi) continue;

      // Tab-separated spreadsheet rows ("Name\temail" or "Dept\tName\temail")
      if (semi.includes("\t")) {
        const cols = semi.split(/\t+/).map((col) => col.trim()).filter(Boolean);
        if (cols.length > 1 && cols.some((col) => col.includes("@"))) {
          for (const col of cols) {
            if (col.includes("@") || DOMAIN_TYPO_RE.test(cleanEmailCandidate(col))) {
              parseSegment(col);
            }
          }
          continue;
        }
      }

      // Comma-separated entries (ASCII `,` or full-width `，`):
      // distinguish 1-person CSV row ("Alice Kim, alice@snu.ac.kr") from an email list
      // ("alice@snu.ac.kr, bobsnu.ac.kr") by checking whether other cells look like typos.
      const commaParts = semi.split(/[,，]/).map((part) => part.trim()).filter(Boolean);
      const atCount = commaParts.filter((part) => part.includes("@")).length;
      if (commaParts.length > 1 && atCount === 1) {
        for (const part of commaParts) {
          if (part.includes("@") || DOMAIN_TYPO_RE.test(cleanEmailCandidate(part))) {
            parseSegment(part);
          }
        }
        continue;
      }

      for (const part of commaParts) {
        parseSegment(part);
      }
    }
  }

  return { valid, invalid, duplicatesRemoved };
}

export type ApiAdminDirectoryFilter = "not_in_cohort" | "unassigned" | "all" | "recent" | "unverified";

export interface ApiAdminDirectoryUser {
  profileId: string;
  name: string;
  email: string;
  verified: boolean;
  createdAt: string;
  cohorts: Array<{ id: string; name: string; role: "owner" | "member" }>;
}

export interface ApiAdminDirectoryPage {
  users: ApiAdminDirectoryUser[];
  nextCursor: string | null;
  totalMatching: number;
}

export async function fetchAdminUsersDirectory(
  params: {
    q?: string;
    filter?: ApiAdminDirectoryFilter;
    cohortId?: string | null;
    limit?: number;
    cursor?: string | null;
  },
  signal?: AbortSignal,
): Promise<ApiAdminDirectoryPage> {
  const query = new URLSearchParams();
  if (params.q && params.q.trim()) query.set("q", params.q.trim());
  if (params.filter) query.set("filter", params.filter);
  if (params.cohortId) query.set("cohortId", params.cohortId);
  if (params.limit) query.set("limit", String(params.limit));
  if (params.cursor) query.set("cursor", params.cursor);
  const qs = query.toString();
  return getJson<ApiAdminDirectoryPage>(
    apiPath(`/admin/users${qs ? `?${qs}` : ""}`),
    "Couldn't load WAKA users",
    signal,
  );
}

export async function fetchAdminCohortMembers(
  groupId: string,
  signal?: AbortSignal,
): Promise<ApiAdminCohortMembersResponse> {
  return getJson<ApiAdminCohortMembersResponse>(
    apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/members`),
    "Couldn't load program people",
    signal,
  );
}

export async function addAdminCohortMembers(
  groupId: string,
  emails: readonly string[],
): Promise<ApiAdminAddMembersResult> {
  return postJson<ApiAdminAddMembersResult>(
    apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/members`),
    { emails },
    "Couldn't add people to this program",
  );
}

export async function addAdminCohortMembersByProfileIds(
  groupId: string,
  profileIds: readonly string[],
): Promise<ApiAdminAddMembersResult> {
  return postJson<ApiAdminAddMembersResult>(
    apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/members`),
    { profileIds },
    "Couldn't add people to this program",
  );
}

export async function removeAdminCohortMember(
  groupId: string,
  profileId: string,
): Promise<void> {
  return requestVoid(
    apiPath(`/admin/cohorts/${encodeURIComponent(groupId)}/members/${encodeURIComponent(profileId)}`),
    "DELETE",
    undefined,
    "Couldn't remove person from this program",
  );
}
