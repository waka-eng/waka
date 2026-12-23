/**
 * Client for the cohort join door — mirrors `packages/api/src/routes/cohorts.ts`
 * (goal `the-week-comes-home`). Everything behind it answers "not available"
 * while `WAKA_COHORTS` is unset on the server.
 */
import { apiPath, getJson, postJson } from "./http";
import type { SupportedLocale } from "../locales";

export interface ApiCohortJoinPreview {
  name: string;
  notice: { version: string; locale: SupportedLocale; paragraphs: string[] };
}

export function getCohortJoinPreview(code: string, locale: SupportedLocale, signal?: AbortSignal) {
  return getJson<ApiCohortJoinPreview>(apiPath(`/groups/join/${encodeURIComponent(code)}?locale=${locale}`), "Could not open this link", signal);
}

/** `locale` is the language the notice was shown in, recorded with the yes. */
export function joinCohort(code: string, noticeVersion: string, locale: SupportedLocale) {
  return postJson<{ cohort: { id: string; name: string }; alreadyMember: boolean }>(apiPath("/groups/join"), { code, noticeVersion, locale }, "Could not join");
}
