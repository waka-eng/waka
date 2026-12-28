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

/** Whole addresses in the text, first first. */
const siteOf = (text: string) => { const [first] = text.match(ADDRESS) ?? [];
  try { return first ? new URL(/^www\./iu.test(first) ? `https://${first}` : first).hostname.replace(/^www\./iu, '') : ''; } catch { return ''; } };
/* The names the web stores for a save with no words, and says in the reader's
   language where it draws them (`shownPreview`). */
const KINDS: Record<string, string> = { image: 'Photo', audio: 'Recording', link: 'Link', file: 'File' };

/**
 * WHAT A SAVE IS CALLED ON A CARD (2026-12-28). The card under a reply was cut
 * from the text prepared for the model, so a Korean chat said "Saved text:
 * http://… Link content: …". A card never reads that text: it is their own
 * words, else what its link calls itself, else the site, else what they
 * answered about it, else what kind of thing it is.
 */
export function savedAs(save: { text: string; title?: string | null; answers?: readonly { text: string }[]; kinds?: readonly string[] | null }): string {
  if (save.text.trim() && !onlyAddress(save.text)) return save.text;
  const answer = save.answers?.map(row => row.text.trim()).find(Boolean);
  return save.title?.replace(/\s+/g, ' ').trim() || siteOf(save.text) || save.text.trim() || answer
    || [...new Set((save.kinds ?? []).map(kind => KINDS[kind]).filter(Boolean))].join(' · ') || 'Inspiration';
}

const SAVE = { inspirations: 'inspirations', i: 'i' } as const;
/** The kinds of thing a save carries, in the order they were added. */
export const saveKinds = (save: keyof typeof SAVE = 'inspirations') => sql<string[] | null>`(SELECT array_agg(a.type::text ORDER BY a.created_at,a.id) FROM attachments a
  WHERE a.profile_id=${sql.raw(`"${SAVE[save]}".profile_id`)} AND a.inspiration_id=${sql.raw(`"${SAVE[save]}".id`)})`;
/** The title of a save's first titled link, beside a read of that save. */
export const linkTitle = (save: keyof typeof SAVE = 'inspirations') => sql<string | null>`(SELECT a.title FROM attachments a
  WHERE a.profile_id=${sql.raw(`"${SAVE[save]}".profile_id`)} AND a.inspiration_id=${sql.raw(`"${SAVE[save]}".id`)} AND a.type='link' AND btrim(coalesce(a.title,''))<>''
  ORDER BY a.created_at,a.id LIMIT 1)`;
