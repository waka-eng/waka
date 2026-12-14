/**
 * Whether a profile belongs to a first visit not yet kept
 * (`accounts.guest_expires_at`). Database only, so the queue and the hunch
 * writer can ask without importing the first visit's request code. Hunches
 * and other insight work never run for one: a guest saves, hears the line
 * back, and keeps; nothing else of the product spends on it.
 */
import { sql } from 'drizzle-orm';
import type { getDb } from './db.js';

export async function profileIsGuest(db: Pick<ReturnType<typeof getDb>, 'execute'>, profileId: string): Promise<boolean> {
  const [row] = await db.execute<{ guest: boolean }>(sql`SELECT EXISTS (SELECT 1 FROM profiles p JOIN accounts a ON a.id = p.account_id
    WHERE p.id = ${profileId}::uuid AND a.guest_expires_at IS NOT NULL) AS guest`);
  return row?.guest === true;
}
