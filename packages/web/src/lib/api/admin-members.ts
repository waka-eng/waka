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

export interface ApiAdminCohortMember {
  profileId: string;
  name: string;
  email: string;
  role: "owner" | "member";
  joinedAt: string;
  consented: boolean;
}

export interface ApiAdminCohortMembersResponse {
  cohort: ApiAdminCohort;
  members: ApiAdminCohortMember[];
}

export interface ApiAdminMemberMatch {
  profileId: string;
  email: string;
  name: string;
}

export interface ApiAdminAddMembersResult {
  added: ApiAdminMemberMatch[];
  alreadyIn: ApiAdminMemberMatch[];
  notFound: string[];
  people: number;
}

export interface ParsedBulkEmails {
  valid: string[];
  invalid: string[];
  duplicatesRemoved: number;
}

const SIMPLE_EMAIL_RE = /^[^\s@<>,"'()]+@[^\s@<>,"'()]+\.[^\s@<>,"'()]{2,}$/;
const ANGLE_CONTENT_RE = /<([^<>]+)>/g;

/**
 * Parses single or bulk-pasted emails (newlines, commas, semicolons, tabs,
 * `"Name <email>"`, `"Name, email"`, or 2-column `"Name\temail"` spreadsheet rows).
 * Lowercases and deduplicates valid addresses while surfacing typos in `invalid`.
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
    const clean = candidate.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenInvalid.has(key)) return;
    seenInvalid.add(key);
    invalid.push(clean);
  };

  const parseSegment = (rawSeg: string) => {
    const seg = rawSeg.trim();
    if (!seg) return;

    const angleMatches = [...seg.matchAll(ANGLE_CONTENT_RE)];
    if (angleMatches.length > 0) {
      for (const m of angleMatches) {
        const inner = m[1]!.trim();
        if (SIMPLE_EMAIL_RE.test(inner)) pushValid(inner);
        else pushInvalid(inner);
      }
      return;
    }

    const tokens = seg
      .split(/\s+/)
      .map((tok) => tok.replace(/^["'<>()]+|["'<>()]+$/g, "").trim())
      .filter(Boolean);
    const segHasAt = tokens.some((tok) => tok.includes("@"));
    if (!segHasAt) {
      pushInvalid(seg.replace(/^["']+|["']+$/g, "").trim());
      return;
    }
    for (const token of tokens) {
      if (SIMPLE_EMAIL_RE.test(token)) {
        pushValid(token);
      } else if (token.includes("@")) {
        pushInvalid(token);
      }
    }
  };

  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Semicolons always separate distinct entries (never Name;email CSV columns)
    for (const rawSemi of line.split(";")) {
      const semi = rawSemi.trim();
      if (!semi) continue;

      // Tab-separated spreadsheet rows ("Name\temail" or "Dept\tName\temail")
      if (semi.includes("\t")) {
        const cols = semi.split(/\t+/).map((col) => col.trim()).filter(Boolean);
        if (cols.length > 1 && cols.some((col) => col.includes("@"))) {
          for (const col of cols) {
            if (col.includes("@")) parseSegment(col);
          }
          continue;
        }
      }

      // Comma-separated entries: distinguish 1-person CSV row ("Name, email")
      // from a comma-separated email list ("a@x.com, b@x.com, typo")
      const commaParts = semi.split(",").map((part) => part.trim()).filter(Boolean);
      const atCount = commaParts.filter((part) => part.includes("@")).length;
      if (commaParts.length > 1 && atCount === 1) {
        for (const part of commaParts) {
          if (part.includes("@")) parseSegment(part);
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
