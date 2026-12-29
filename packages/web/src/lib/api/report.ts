/** Their own lines, for the film they pick them for (`packages/api/src/routes/reports.ts`). Asking stores nothing. */
import type { FilmLines } from "../report-parts";
import { apiPath, getJson } from "./http";

export const readFilmLines = (signal?: AbortSignal) => getJson<FilmLines>(apiPath("/report/lines"), "The lines were not read", signal);
