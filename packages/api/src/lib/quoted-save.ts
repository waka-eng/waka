/**
 * ═══ WHAT A SAVE SAYS WHEN IT IS QUOTED (2026-12-28) ═════════════════════
 * A pasted address stood as the person's words wherever a save was quoted: on
 * the page of what a line came from, under a claim and a principle, in a chat.
 * An address is nobody's words. When a save is only a link and what the link
 * calls itself is known, it is quoted by its title; with anything the person wrote
 * beside it, one emoji included, it is quoted by that (`besideAddress`). Their text is
 * never changed: the save's own page still opens on the address.
 * The web's half, for the saves it already holds: `inspiration-preview.ts`.
 */
import { sql } from 'drizzle-orm';

/* Letters after the address with no space are theirs, unless they follow a
   path mark: people paste "…/wiki/한글" and also "…com좋다". */
const ADDRESS = /(?:https?:\/\/|\bwww\.)[^\s<>"'가-힣]+(?:(?<=[/=_-])[가-힣][^\s<>"']*)?/giu;

const SAYS = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
/** True when the text is an address and nothing the person said. */
export function onlyAddress(text: string): boolean {
  const beside = text.replace(ADDRESS, '');
  return beside !== text && !SAYS.test(beside);
}

/* What an address at the end of a line is still part of: "제일 좋은 곳은 https://…",
   "read this at https://…", "나중에 읽을 것: https://…". */
const LEADS_IN = /(?:[:：→]|[가-힣](?:은|는|을|를|에서)|(?:^|\s)(?:is|are|was|were|at|from|via|see|visit|the|a|an|with|called))\s*$/iu;
/* And what follows one that opens it: "https://… 에서 봤다". */
const FOLLOWS_ON = /^\s*(?:(?:은|는|이|가|을|를|에|에서|의|로|으로|와|과|랑|도|만)(?=\s|$)|(?:is|was|has|says|said|and|or|by)\b|[,;=→])/iu;
/**
 * THEIR WORDS WITHOUT THE ADDRESS PASTED BESIDE THEM (seven months of use,
 * 2026-12-28: WAKA said "…제일 좋았다 https://…"). It goes when it stands
 * apart, on its own line or at either end of one; the link is still there as
 * its own card. In the middle of a sentence, or where the sentence leads into
 * it, it is what the sentence says and stays whole. The same rule, word for
 * word, in `inspiration-preview.ts`.
 */
export function besideAddress(text: string): string {
  if (!new RegExp(ADDRESS.source, 'iu').test(text) || onlyAddress(text)) return text;
  const lines: string[] = [];
  for (const line of text.split('\n')) {
    let rest = line, went = false;
    for (;;) {
      const found = [...rest.matchAll(ADDRESS)], first = found[0], last = found[found.length - 1];
      if (!first || !last) break;
      const before = rest.slice(0, last.index), after = rest.slice(last.index! + last[0].length);
      const opens = rest.slice(0, first.index), follows = rest.slice(first.index! + first[0].length);
      if (!SAYS.test(after) && !LEADS_IN.test(SAYS.test(before) ? before : lines[lines.length - 1] ?? '')) rest = before;
      else if (!SAYS.test(opens) && /^\s/u.test(follows) && !FOLLOWS_ON.test(follows)) rest = follows;
      else break;
      went = true;
    }
    if (went) rest = rest.replace(/[\s(<\[“"'·|–—-]+$/u, '').trimStart();
    if (!went || rest) lines.push(rest);
  }
  return lines.join('\n').trim();
}

export function quotedText(text: string, title: string | null | undefined): string {
  const named = title?.replace(/\s+/g, ' ').trim();
  return onlyAddress(text) ? named || text : besideAddress(text);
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
  if (save.text.trim() && !onlyAddress(save.text)) return besideAddress(save.text);
  const answer = save.answers?.map(row => row.text.trim()).find(Boolean);
  return save.title?.replace(/\s+/g, ' ').trim() || siteOf(save.text) || save.text.trim() || answer
    || [...new Set((save.kinds ?? []).map(kind => KINDS[kind]).filter(Boolean))].join(' · ') || 'Inspiration';
}

const SAVE = { inspirations: 'inspirations', i: 'i' } as const;
/** The kinds of thing a save carries, in the order they were added. */
export const saveKinds = (save: keyof typeof SAVE = 'inspirations') => sql<string[] | null>`(SELECT array_agg(a.type::text ORDER BY a.created_at,a.id) FROM attachments a
  WHERE a.profile_id=${sql.raw(`"${SAVE[save]}".profile_id`)} AND a.inspiration_id=${sql.raw(`"${SAVE[save]}".id`)})`;
/** The first picture of a save with no words of its own: its card is that picture, never the word "Photo". */
export const onlyPhoto = (save: keyof typeof SAVE = 'inspirations') => sql<string | null>`(SELECT a.id::text FROM attachments a
  WHERE a.profile_id=${sql.raw(`"${SAVE[save]}".profile_id`)} AND a.inspiration_id=${sql.raw(`"${SAVE[save]}".id`)} AND a.type='image' AND btrim(${sql.raw(`"${SAVE[save]}".text`)})=''
  ORDER BY a.created_at,a.id LIMIT 1)`;
/** The title of a save's first titled link, beside a read of that save. */
export const linkTitle = (save: keyof typeof SAVE = 'inspirations') => sql<string | null>`(SELECT a.title FROM attachments a
  WHERE a.profile_id=${sql.raw(`"${SAVE[save]}".profile_id`)} AND a.inspiration_id=${sql.raw(`"${SAVE[save]}".id`)} AND a.type='link' AND btrim(coalesce(a.title,''))<>''
  ORDER BY a.created_at,a.id LIMIT 1)`;
