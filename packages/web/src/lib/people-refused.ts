/** Words that were not taken, in the page's own words for why. Null: it was something else. Where help is comes beside it (`ApiError.help`), and the page shows both. */
import { ApiError } from "./api/http";
import type { PeopleWord } from "./people-words";

const WHY: Record<string, PeopleWord> = { words_held: "heldWords", link_held: "heldLink", slow_down: "slowDown", over: "over", too_many_today: "tooMany" };
export const wordFor = (code: string): PeopleWord | null => WHY[code] ?? null;
export const refusedAs = (error: unknown): { word: PeopleWord | null; help: string | null } => (error instanceof ApiError ? { word: wordFor(error.code ?? ""), help: error.help ?? null } : { word: null, help: null });
