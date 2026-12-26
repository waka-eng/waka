/**
 * What leaves the server for an inspiration, named field by field: the
 * module itself is `lib/inspiration-serialization.ts`. It moved there
 * because `lib/` modules read it too and `lib/` must not import a route
 * (`test/import-cycles.test.ts`). The routes keep importing it from here.
 */
export * from "../lib/inspiration-serialization.js";
