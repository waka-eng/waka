/** The most characters one save's own words, or one reflection answer, may
 * hold. A leaf module: the request schemas (`routes/inspirations-validation.ts`,
 * which re-exports it) and `lib/` writers both read it, and `lib/` must not
 * import a route (`test/import-cycles.test.ts`). */
export const MAX_TEXT_CHARS = 8192;
