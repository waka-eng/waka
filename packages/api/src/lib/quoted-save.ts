/**
 * ═══ WHAT A SAVE SAYS WHEN IT IS QUOTED (2026-12-28) ═════════════════════
 * A pasted address stood as the person's words wherever a save was quoted: on
 * the page of what a line came from, under a claim and a principle, in a chat.
 * An address is nobody's words. When a save is only a link and what the link
 * calls itself is known, it is quoted by its title; anything the person wrote
 * beside it, one emoji included, and it is quoted as written. Their text is
 * never changed: the save's own page still opens on the address.
 * The web's half, for the saves it already holds: `inspiration-preview.ts`.
 */
import { sql } from 'drizzle-orm';

/* Letters after the address with no space are theirs, unless they follow a
   path mark: people paste "…/wiki/한글" and also "…com좋다". */
const ADDRESS = /(?:https?:\/\/|\bwww\.)[^\s<>"'가-힣]+(?:(?<=[/=_-])[가-힣][^\s<>"']*)?/giu;

/** True when the text is an address and nothing the person said. */
export function onlyAddress(text: string): boolean {
  const beside = text.replace(ADDRESS, '');
  return beside !== text && !/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(beside);
}

export function quotedText(text: string, title: string | null | undefined): string {
  const named = title?.replace(/\s+/g, ' ').trim();
  return named && onlyAddress(text) ? named : text;
}

const SAVE = { inspirations: 'inspirations', i: 'i' } as const;
/** The title of a save's first titled link, beside a read of that save. */
export const linkTitle = (save: keyof typeof SAVE = 'inspirations') => sql<string | null>`(SELECT a.title FROM attachments a
  WHERE a.profile_id=${sql.raw(`"${SAVE[save]}".profile_id`)} AND a.inspiration_id=${sql.raw(`"${SAVE[save]}".id`)} AND a.type='link' AND btrim(coalesce(a.title,''))<>''
  ORDER BY a.created_at,a.id LIMIT 1)`;
