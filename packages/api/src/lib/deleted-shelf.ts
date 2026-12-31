/**
 * The deleted shelf's one clock. Every place that decides whether a copy has
 * passed its month — the delete that files a copy, the shelf's list and
 * restore, the export, and the worker's daily run — asks here, against the
 * same `now` its route was given, so there is one lapse and not three.
 */
import { and, eq, inArray, isNull, lt } from "drizzle-orm";

import { broadcastItemSaves, conversationMessages, conversations, DELETED_KEEP_DAYS, deletedInspirations, experiences, inspirationConversationOrigins, inspirationNoteOrigins, notes, type DeletedCarried, type Inspiration } from "../db/index.js";
import { sweepAttachmentObjects, type DeleteAttachmentObjects } from './attachment-sweep.js';
import { unreferencedAttachmentKeys } from './conversation-attachments.js';
import type { getDb } from "./db.js";
import { linesOf, NO_LINE, OFF_PAGE } from "./moment-notes.js";

const DAY_MS = 86_400_000;

/** Copies deleted before this moment have passed their month. */
export function deletedShelfCutoff(now: Date): Date {
  return new Date(now.getTime() - DELETED_KEEP_DAYS * DAY_MS);
}

/** When a copy deleted at `deletedAt` goes for good. */
export function deletedShelfGoneAt(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + DELETED_KEEP_DAYS * DAY_MS);
}

/**
 * Everyone's copies past their month, gone. The per-person deletes on the
 * shelf's own routes only reach people who come back; this is what keeps a
 * person who never returns from having their words held past the month they
 * were promised. Run by the worker's daily invocation.
 */
export async function sweepDeletedShelf(db: Pick<ReturnType<typeof getDb>, "delete" | "select">, now: Date, profileId?: string, sweep: DeleteAttachmentObjects = sweepAttachmentObjects): Promise<number> {
  const gone = await db.delete(deletedInspirations).where(and(lt(deletedInspirations.deletedAt, deletedShelfCutoff(now)), profileId ? eq(deletedInspirations.profileId, profileId) : undefined))
    .returning({ attachments: deletedInspirations.attachments });
  await sweep(await unreferencedAttachmentKeys(db, gone.flatMap(row => row.attachments.flatMap(item => item.s3Key ? [item.s3Key] : []))));
  return gone.length;
}

type Reader = Pick<ReturnType<typeof getDb>, "select">;
type Copy = typeof deletedInspirations.$inferSelect;

/**
 * WHAT A SAVE KNEW ABOUT ITSELF, KEPT WITH THE COPY (2026-12-29). A restore
 * brought back the words and lost the rest: that it was left out of memory,
 * the question it answered, the stretch of work it was made in, how it came,
 * their last answer to whether it is still them, the line of their own note it
 * was marked in, the chat it was taken from and the program's line it was. Read before the save goes.
 */
export async function carriedWith(tx: Reader, save: Inspiration): Promise<DeletedCarried> {
  const [note] = await tx.select().from(inspirationNoteOrigins).where(and(eq(inspirationNoteOrigins.profileId, save.profileId), eq(inspirationNoteOrigins.inspirationId, save.id)));
  const [chat] = await tx.select().from(inspirationConversationOrigins).where(and(eq(inspirationConversationOrigins.profileId, save.profileId), eq(inspirationConversationOrigins.inspirationId, save.id)));
  const lines = await tx.select({ id: broadcastItemSaves.itemId }).from(broadcastItemSaves).where(and(eq(broadcastItemSaves.profileId, save.profileId), eq(broadcastItemSaves.inspirationId, save.id)));
  return {
    ...(lines.length ? { programLines: lines.map((line) => line.id) } : {}),
    ...(save.experienceId ? { experienceId: save.experienceId } : {}),
    ...(save.arrivedVia ? { arrivedVia: save.arrivedVia } : {}),
    ...(save.reviewVersion || save.reviewAfter ? { review: { after: save.reviewAfter?.toISOString() ?? null, version: save.reviewVersion, choice: save.reviewChoice } } : {}),
    ...(note ? { noteOrigin: { noteId: note.noteId, markedAt: note.markedAt.toISOString(), lineStart: note.lineStart, lineEnd: note.lineEnd, quote: note.quote, quoteKo: note.quoteKo, clientMarkId: note.clientMarkId } } : {}),
    ...(chat ? { chatOrigin: { conversationId: chat.conversationId, messageId: chat.messageId, authorship: chat.authorship, createdAt: chat.createdAt.toISOString() } } : {}),
  };
}

/** The save's own columns, as they were. A stretch of work deleted meanwhile is not named again. */
export async function carriedBack(tx: Reader, copy: Copy) {
  const { experienceId, arrivedVia, review } = copy.carried;
  const [stands] = experienceId ? await tx.select({ id: experiences.id }).from(experiences).where(and(eq(experiences.profileId, copy.profileId), eq(experiences.id, experienceId))) : [];
  return {
    experienceId: stands?.id ?? null,
    arrivedVia: arrivedVia ?? null,
    ...(review ? { reviewAfter: review.after ? new Date(review.after) : null, reviewVersion: review.version, reviewChoice: review.choice } : {}),
  };
}

/** Where it came from, once the save stands again: their note's line while the note is there, the chat while it is. */
export async function originsBack(tx: Reader & Pick<ReturnType<typeof getDb>, "insert" | "update">, copy: Copy): Promise<void> {
  const { noteOrigin, chatOrigin, programLines } = copy.carried, whose = { profileId: copy.profileId, inspirationId: copy.id };
  /* Unless they added the line again meanwhile: then it is that one's. */
  if (programLines?.length) await tx.update(broadcastItemSaves).set({ inspirationId: copy.id })
    .where(and(eq(broadcastItemSaves.profileId, copy.profileId), inArray(broadcastItemSaves.itemId, programLines), isNull(broadcastItemSaves.inspirationId)));
  if (noteOrigin) {
    const [note] = await tx.select({ id: notes.id, text: notes.text }).from(notes).where(and(eq(notes.profileId, copy.profileId), eq(notes.id, noteOrigin.noteId))).for("share");
    /* The note may have been written again meanwhile: what has its number now is not it. Its line is found by its words as the note is read.
       A blank line there now is not it either, unless it had no words. What was never on a line (a voice, a photo) stays on none. */
    const there = note ? linesOf(note.text, noteOrigin.lineStart, noteOrigin.lineEnd) : "", standsYet = noteOrigin.lineStart === NO_LINE || there === copy.text;
    if (note) await tx.insert(inspirationNoteOrigins).values({ ...noteOrigin, ...(standsYet ? {} : { lineStart: OFF_PAGE, lineEnd: OFF_PAGE }), ...whose, markedAt: new Date(noteOrigin.markedAt) }).onConflictDoNothing();
  }
  if (chatOrigin) {
    const [message] = chatOrigin.messageId && chatOrigin.conversationId ? await tx.select({ id: conversationMessages.id }).from(conversationMessages)
      .innerJoin(conversations, and(eq(conversations.profileId, conversationMessages.profileId), eq(conversations.id, conversationMessages.conversationId), isNull(conversations.deletedAt)))
      .where(and(eq(conversationMessages.profileId, copy.profileId), eq(conversationMessages.conversationId, chatOrigin.conversationId), eq(conversationMessages.id, chatOrigin.messageId))) : [];
    await tx.insert(inspirationConversationOrigins).values({ ...whose, authorship: chatOrigin.authorship, createdAt: new Date(chatOrigin.createdAt),
      conversationId: message ? chatOrigin.conversationId : null, messageId: message ? chatOrigin.messageId : null }).onConflictDoNothing();
  }
}
