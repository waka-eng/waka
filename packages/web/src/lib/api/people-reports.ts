/** Client for `/api/admin/people-reports`: what was reported between people, for the two who read it. Mirrors `packages/api/src/lib/people-reports.ts`. */
import { apiPath, getJson, postJson } from "./http";

export type PeopleReportAct = "nothing" | "ended" | "stopped";
type Said = { by: "reported" | "reporter"; body: string };
export interface ApiPeopleReport {
  id: string;
  reason: "unkind" | "pushing" | "minor" | "scam" | "other";
  at: string;
  late: boolean;
  words: string | null;
  copy: { line?: string; topic?: string; said?: Array<Said & { at: string }>; answers?: Said[] };
  talk: "open" | "over" | "none";
  person: "can" | "already" | "gone";
  /** Its words were cleared before anybody dealt with it. */
  empty: boolean;
}

export const fetchReportsWaiting = (signal?: AbortSignal): Promise<{ waiting: boolean; late: boolean; unreadable: boolean }> =>
  getJson(apiPath("/admin/people-reports/waiting"), "Reports did not load", signal);
export const fetchPeopleReports = (signal?: AbortSignal): Promise<{ reports: ApiPeopleReport[]; more: boolean; unreadable: boolean }> =>
  getJson(apiPath("/admin/people-reports"), "Reports did not load", signal);
export const dealWithPeopleReport = (id: string, act: PeopleReportAct): Promise<{ ok: true }> =>
  postJson(apiPath(`/admin/people-reports/${id}`), { act }, "That was not done");
