/** Whether a question of months ago may come back (`asked-before.ts`). OFF unless `WAKA_ASKED_BEFORE=1`; off, nothing reads or writes `asked_before` but the person's own export. */
export function askedBeforeAvailable(env: Record<string, string | undefined> = process.env): boolean {
  return env.WAKA_ASKED_BEFORE === '1';
}
