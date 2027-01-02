/** Deployment preflight only; never connects or prints credentials. Endpoint
 * comparison cannot prove that separately named aliases aren't the same DB.
 *
 * Accepts either a non-secret SHA-256 fingerprint (`PRODUCTION_DB_TARGET_SHA256`,
 * preferred so dev workflows never hold production credentials) or the full
 * `PRODUCTION_DB_CONNECTION_URL` as backwards-compatible fallback. */
import { createHash } from 'node:crypto';

function target(value, label) {
  if (!value) throw new Error(`${label} database URL is missing`);
  let url;
  try { url = new URL(value); } catch { throw new Error(`${label} database URL is invalid`); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.pathname.slice(1)) {
    throw new Error(`${label} database URL must name a Postgres host and database`);
  }
  for (const key of url.searchParams.keys()) {
    if (['host', 'hostaddr', 'port', 'dbname', 'database', 'service', 'options'].includes(key.toLowerCase())) throw new Error(`${label} database URL has an unsupported target override`);
  }
  let database;
  try { database = decodeURIComponent(url.pathname.slice(1)); } catch { throw new Error(`${label} database name is invalid`); }
  return [url.hostname.replace(/-pooler(?=\.)/, ''), url.port || '5432', database].join('|');
}

function targetFingerprint(normalizedTarget) {
  return createHash('sha256').update(normalizedTarget).digest('hex');
}

try {
  const development = target(process.env.DB_CONNECTION_URL, 'Development');
  const devHash = targetFingerprint(development);
  const rawProdHash = (process.env.PRODUCTION_DB_TARGET_SHA256 ?? '').trim().toLowerCase();
  if (rawProdHash) {
    if (!/^[0-9a-f]{64}$/.test(rawProdHash)) {
      throw new Error('PRODUCTION_DB_TARGET_SHA256 must be a 64-character hex SHA-256 fingerprint');
    }
    if (devHash === rawProdHash) throw new Error('Development and production database targets must be different');
    console.log('Configured development and production database endpoints differ (verified by target fingerprint). No credentials were logged.');
  } else {
    const production = target(process.env.PRODUCTION_DB_CONNECTION_URL, 'Production');
    const prodHash = targetFingerprint(production);
    if (development === production) throw new Error('Development and production database targets must be different');
    console.log('Configured development and production database endpoints differ. No credentials were logged.');
    if (process.env.PRINT_PRODUCTION_DB_TARGET_SHA256 === '1') {
      console.log(`Production database target SHA-256: ${prodHash}`);
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Database target validation failed');
  process.exitCode = 1;
}
