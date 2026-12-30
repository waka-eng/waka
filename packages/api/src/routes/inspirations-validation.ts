/**
 * What a caller may put into layer 1, and what the server refuses.
 *
 * Every schema the inspiration routes check a request against lives here. One
 * file rather than one-per-handler because the question a reviewer actually
 * asks is "what can a client write into a capture row" — and answering it by
 * searching eight handlers is how a field gets accepted somewhere nobody
 * looked. Kept together, the whole accepted surface is one screen.
 *
 * These schemas decide only whether a payload is well-formed. They never
 * decide *whose* memory it lands in, or whether this session may write there —
 * that is `inspirations-tenancy.ts`, deliberately a separate question, because
 * a perfectly valid payload can still be one this session is not allowed to
 * send. Anything that reads as an authorization rule does not belong in this
 * file.
 */

import { z } from "zod";
import { inspirationAttachmentInputSchema, MAX_INSPIRATION_ATTACHMENTS } from '../lib/inspiration-attachment-input.js';
import { MAX_TEXT_CHARS } from '../lib/inspiration-limits.js';

import {
  inspirationArrivalValues,
  inspirationKindValues,
  inspirationSourceValues,
  inspirationVisibilityValues,
} from "../db/index.js";

export { MAX_TEXT_CHARS };
const MAX_REFLECTIONS_PER_INSPIRATION = 3;

export const reflectionInputSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, "Reflection question is required")
    .max(4096, "Reflection question is too long"),
  answer: z
    .string()
    .trim()
    .max(MAX_TEXT_CHARS, "Reflection answer is too long")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  /** A question offered and declined, which differs from never being asked. */
  skipped: z.boolean().optional(),
}).strict();

/**
 * Capture payload.
 *
 * Absent by design: `profileId` (the server decides the owner), `id` and the
 * timestamps (generated), and anything belonging to layer 2 — a client cannot
 * hand itself a signal.
 */
export const createInspirationSchema = z.object({
  fromConversation: z.object({
    conversationId:z.string().uuid(),messageId:z.string().uuid(),
    selectedText:z.string().trim().min(1).max(4000),adopted:z.boolean(),
  }).strict().optional(),
  fromList: z.object({
    itemId: z.string().uuid(),
    revision: z.number().int().min(1),
    times: z.number().int().min(1),
    /** The words of the line that reached them. */
    pressed: z.string().trim().min(1).max(2000).optional(),
  }).strict().optional(),
  /** The talk whose page it was taken from: it stays with that talk, for them alone (`tieToTalk`). */
  fromMoment: z.string().uuid().optional(),
  text: z
    .string()
    .trim()
    .max(MAX_TEXT_CHARS, "Inspiration text is too long")
    .default(''),
  attachments: z.array(inspirationAttachmentInputSchema).min(1).max(MAX_INSPIRATION_ATTACHMENTS).optional(),
  /** The question this save answers, when WAKA asked one (onboarding). Context
      for the readings, never the save's own words. */
  prompt: z.string().trim().min(1).max(300, "prompt must be <= 300 characters").optional(),
  kind: z.preprocess(
    (v) => (typeof v === "string" ? v.trim() || undefined : v),
    z
      .enum(inspirationKindValues, {
        error: "kind must be note, link, image, mixed, or decision",
      })
      .optional(),
  ),
  /**
   * The principles a decision leaned on — meaningful only with
   * kind=decision (a note does not consult). The route stores these
   * through composite FKs, so an id that is not a principle of the
   * capturing profile is refused by the schema itself.
   */
  citedPrincipleIds: z
    .array(z.string().uuid("citedPrincipleIds must be principle uuids"))
    .max(20, "a decision cites at most 20 principles")
    .optional(),
  /**
   * The experience this memory was kept during (meeting, 2026-08-17: the
   * unit is an EXPERIENCE, not a project). A name, not an id, because that
   * is how the keeper says it — "this was during the NixOS PR" — and the
   * capture route finds-or-creates it under the capturing profile. Absent
   * means the memory belongs to no named stretch of work, which is most of
   * a person's captures and none the worse for it.
   */
  experience: z
    .string()
    .trim()
    .min(1, "experience cannot be empty")
    .max(80, "experience must be <= 80 characters")
    .optional(),
  /** The door it came through (share sheet, import, AI chat); omitted when typed in WAKA. */
  arrivedVia: z.enum(inspirationArrivalValues).optional(),
  /** Brought in with others behind it (`lib/brought-together.ts`): the last of them speaks for all. Only an import has it. */
  oneOfMany: z.literal(true).optional(),
  /** Honored only for an agent session — see the provenance note in `inspirations.ts`. */
  source: z
    .enum(inspirationSourceValues, {
      error: "source must be app or agent",
    })
    .optional(),
  /**
   * Whether this capture may appear in the fields of rooms this account is in.
   * Optional, and its absence means `private` — the column default does the
   * work, so a client that has not been updated cannot accidentally publish
   * anything by omission.
   *
   * Accepting the field here is not the same as honoring it. Whether a
   * *requested* visibility is applied depends on who the capture is being
   * written for, which is `visibilityForCapture` in `inspirations-capture.ts`.
   */
  visibility: z
    .enum(inspirationVisibilityValues, {
      error: "visibility must be private or public",
    })
    .optional(),
  reflections: z
    .array(reflectionInputSchema)
    .max(MAX_REFLECTIONS_PER_INSPIRATION, "Too many reflections for one capture")
    .optional(),
})
  /* STRICT, BECAUSE AN IGNORED FIELD IS A LIE THAT PARSES. `profile` in this
     body was silently dropped twice in live use — the capture landed in the
     session's own stack while the caller believed it had targeted another —
     because the real parameter is the `?profile=` query. An unknown key is
     now a 400 that names itself. */
  .strict()
  .superRefine((input, context) => {
    if(input.fromConversation&&(!input.text||input.attachments?.length||input.reflections?.length||input.visibility==='public'||input.kind&&input.kind!=='note'))
      context.addIssue({code:'custom',path:['fromConversation'],message:'Save a private text thought from this conversation.'});
    if (input.fromList && input.fromConversation) {
      context.addIssue({ code: 'custom', path: ['fromList'], message: 'A save may come from a list or a conversation, not both.' });
    }
    if (input.fromList && (input.visibility === 'public' || input.reflections?.length)) {
      context.addIssue({ code: 'custom', path: ['fromList'], message: 'List saves start private.' });
    }
    if (input.oneOfMany && input.arrivedVia !== 'import') context.addIssue({ code: 'custom', path: ['oneOfMany'], message: 'Only what is brought in comes with others' });
    if (!input.text && !input.attachments?.length) context.addIssue({ code: 'custom', path: ['text'], message: 'Add text or an attachment' });
    const keys = (input.attachments ?? []).map((item) => item.type === 'link' ? item.url : item.key);
    if (new Set(keys).size !== keys.length) context.addIssue({ code: 'custom', path: ['attachments'], message: 'An attachment is included twice' });
  });

export type CreateInspirationInput = z.infer<typeof createInspirationSchema>;

export const updateInspirationSchema = z
  .object({
    /* EMPTY IS ALLOWED HERE AND DECIDED IN THE ROUTE (2026-10-17). A save
       may be created with no words when it carries an attachment, so clearing
       the words of such a save is a real edit — refusing it in the schema
       made the editor drop it silently. Whether "" is acceptable depends on
       the row (does it still hold an attachment?), which only the handler
       can see; it answers the same "Inspiration text is required" when not. */
    text: z
      .string()
      .trim()
      .max(MAX_TEXT_CHARS, "Inspiration text is too long")
      .optional(),
    /* THE WORDS THE EDIT BEGAN FROM (2026-12-29). With it, an edit made over
       words another device has changed since is refused and writes nothing;
       without it (an older app) the last write stands, as before. */
    was: z.string().trim().max(MAX_TEXT_CHARS).optional(),
    // Nullable so a caller can clear a value it previously set; omitting the
    // key leaves it alone.
    kind: z
      .union([
        z.preprocess(
          (v) => (typeof v === "string" ? v.trim() || null : v),
          z.enum(inspirationKindValues, {
            error: "kind must be note, link, image, or mixed",
          }),
        ),
        z.null(),
      ])
      .optional(),
    /* CHANGING YOUR MIND IS THE POINT. A decision made in the second after
       writing something down is the worst moment to make it permanently, so
       visibility is editable in both directions for as long as the capture
       exists. Closing one again removes it from every room field at once —
       there is no copy anywhere else to chase. */
    visibility: z
      .enum(inspirationVisibilityValues, {
        error: "visibility must be private or public",
      })
      .optional(),
  })
  .strict()
  // A payload naming no editable field would silently bump `updated_at` for a
  // no-op, which misleads anything sorting by it.
  .refine(
    (v) => v.text !== undefined || v.kind !== undefined || v.visibility !== undefined,
    {
      message: "At least one of text, kind or visibility must be provided",
      path: ["text"],
    },
  );

export const DEFAULT_LIST_LIMIT = 80;
const MAX_LIST_LIMIT = 200;

/**
 * Strict on purpose: a mistyped parameter is a silently wrong answer. A caller
 * that asks for `?search=` and receives the unfiltered archive has been told
 * something false about its own memory.
 */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

export const listQuerySchema = z
  .object({
    q: z.string().trim().max(200, "q is too long").optional(),
    /** The stretches of time `q` names ("8월", "last summer"), worked out on the
        reader's own clock: `from/to` instants, comma between. What is left of
        `q` beside them is `beside`. */
    when: z.string().max(600, "when is too long").transform((raw, context) => {
      const times = raw.split(",").map((part) => { const [from, to, more] = part.split("/"); return { from: from ?? "", to: to ?? "", more }; });
      if (times.length > 8 || times.some(({ from, to, more }) => more !== undefined || !INSTANT.test(from) || !INSTANT.test(to) || !(Date.parse(from) < Date.parse(to)))) {
        context.addIssue({ code: "custom", message: "when must be stretches of time" });
        return z.NEVER;
      }
      return times.map(({ from, to }) => ({ from, to }));
    }).optional(),
    beside: z.string().trim().max(200, "beside is too long").optional(),
    category: z.string().trim().min(1).max(80).optional(),
    includeCategories: z.literal("true").optional(),
    /** Only the memories kept during this named experience. */
    experience: z.string().trim().min(1).max(80, "experience is too long").optional(),
    limit: z
      .string()
      .regex(/^\d+$/, "limit must be a whole number")
      .transform((v) => Number.parseInt(v, 10))
      .refine(
        (v) => v >= 1 && v <= MAX_LIST_LIMIT,
        `limit must be between 1 and ${MAX_LIST_LIMIT}`,
      )
      .optional(),
    cursor: z.string().min(1).max(200, "cursor is too long").optional(),
    profile: z.string().uuid("profile must be a uuid").optional(),
  })
  .strict();

export const profileQuerySchema = z
  .object({ profile: z.string().uuid("profile must be a uuid").optional() })
  .strict();

export const uuidSchema = z.string().uuid();
