/**
 * A LOG LINE CARRIES A SHAPE, NEVER A PERSON'S CONTENT (security review,
 * 2026-12-27).
 *
 * Logs are kept for thirty days, outlive an erasure, and are read by
 * whoever holds the console. So nothing a person saved or said, no address
 * and no credential may be written to one. The usual leak is not a careless
 * `console.log(text)`; it is an error or a validation failure printed whole:
 * a database error's message carries the statement and its values, and a
 * schema failure can repeat what a model wrote with the person's words in
 * front of it.
 *
 * The gate reads every `console.*` call in the API off disk and fails on one
 * that prints an error object, an error's message, raw validation issues, or
 * a field named for content. `safeErrorDiagnostic` and `issueShapes` are the
 * two ways through.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source.
 */
import { relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { issueShapes } from '../src/lib/error-diagnostics.js';
import { listSourceFiles, readListedFile } from './helpers/source-walk.js';

const SRC = fileURLToPath(new URL('../src', import.meta.url));

/** Each console call's own text, opening parenthesis to its match. */
function logCalls(source: string): string[] {
  return [...source.matchAll(/console\.(?:log|warn|error|info|debug)\(/g)].map((match) => {
    let depth = 0;
    let end = match.index + match[0].length - 1;
    for (; end < source.length; end += 1) {
      if (source[end] === '(') depth += 1;
      else if (source[end] === ')' && (depth -= 1) === 0) break;
    }
    return source.slice(match.index, end + 1);
  });
}

const RULES: Array<{ what: string; shape: RegExp }> = [
  { what: 'an error object printed whole', shape: /,\s*(?:error|err|e|cause)\s*\)$/ },
  { what: 'an error message', shape: /\b(?:error|err|e)\.(?:message|stack|detail)\b|String\((?:error|err|e)\)|\$\{(?:error|err|e)\}/ },
  { what: 'raw validation issues', shape: /\.issues\b(?!\s*\))/ },
  { what: 'a field named for content or identity', shape: /\b(?:text|body|content|line|statement|quote|transcript|caption|answer|question|email|password|token|cookie|authorization|apiKey|secret)\b\s*[:,})]/i },
];
const SAFE = /issueShapes\(|safeErrorDiagnostic\(/;

function leaks(call: string): string[] {
  /* The words of the log line itself are the developer's: judge the values only. */
  const values = call.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''").replace(/`(?:[^`\\$]|\\.|\$(?!\{))*`/g, "''");
  return RULES.filter(({ what, shape }) => shape.test(values) && !(what === 'raw validation issues' && SAFE.test(values))).map(({ what }) => what);
}

describe('what the API writes to its logs', () => {
  it('never prints an error whole, raw validation issues, or a content field', () => {
    const found = listSourceFiles(SRC, (path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
      .flatMap((path) => logCalls(readListedFile(path) ?? '').flatMap((call) => leaks(call).map((what) => `${relative(SRC, path)}: ${what}`)));
    expect(found).toEqual([]);
  });

  it('catches each kind (the walk can fail)', () => {
    expect(leaks("console.error('failed', error)")).toEqual(['an error object printed whole']);
    expect(leaks("console.error('failed', error instanceof Error ? error.message : 'x')")).toEqual(['an error message']);
    expect(leaks("console.warn('invalid', { issues: parsed.error.issues })")).toEqual(['raw validation issues']);
    expect(leaks("console.info('saved', { text: save.text })")).toEqual(['a field named for content or identity']);
    expect(leaks("console.info('signed in', { email })")).toEqual(['a field named for content or identity']);
    expect(leaks("console.warn('invalid', { issues: issueShapes(parsed.error.issues) })")).toEqual([]);
    expect(leaks("console.warn('the token was refused', { reason: error instanceof Error ? error.name : 'unknown' })")).toEqual([]);
  });

  it('keeps the shape of a schema failure and none of its words', () => {
    const shapes = issueShapes([
      { code: 'invalid_type', path: ['statements', 2, 'quote'], message: 'PRIVATE' } as never,
      { code: 'unrecognized_keys', path: ['a private sentence the model used as a key'], keys: ['PRIVATE'] } as never,
      { code: 'PRIVATE WORDS', path: [] },
    ]);
    expect(shapes).toEqual([
      { code: 'invalid_type', path: 'statements.2.quote' },
      { code: 'unrecognized_keys', path: '?' },
      { code: 'invalid', path: '' },
    ]);
    expect(JSON.stringify(shapes)).not.toContain('PRIVATE');
    expect(JSON.stringify(shapes)).not.toContain('private');
  });
});
