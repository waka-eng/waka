/** The report about them (`packages/api/src/routes/reports.ts`): their own lines and photos, for their own eyes. */
import type { ReportShown } from "../report-parts";
import { apiPath, getJson, postJson } from "./http";

/** What stands. Makes nothing. */
export const readReport = (signal?: AbortSignal) => getJson<ReportShown>(apiPath("/report"), "The report was not read", signal);
/** They asked: the one that stands, or a new one when they have saved something since. */
export const askForReport = () => postJson<ReportShown>(apiPath("/report"), {}, "The report was not made");
