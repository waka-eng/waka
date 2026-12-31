/**
 * Whether what waits to be sent, of their own just now, says that they need somebody (`help-heard`): heard here, before
 * anything is sent. A FILE OF ITS OWN (2026-12-31): the line of what waits is in the app's first file, on every page, and
 * the lists came with it, 55 KB that the week and an invitation have no use for. They come with home, from the start.
 */
import { helpIn, orHeard, type Help } from "./help-heard";
import type { ProfileStorageScope } from "./profile-storage";
import { wordsWaiting } from "./week-outbox";

const heardIn = new Map<string, Help | null>();
export function outboxHelp(scope: ProfileStorageScope): Help | null {
  let help: Help | null = null;
  for (const text of wordsWaiting(scope)) {
    if (!heardIn.has(text)) { if (heardIn.size > 50) heardIn.clear(); heardIn.set(text, helpIn(text)); }
    help = orHeard(help, heardIn.get(text)!);
  }
  return help;
}
