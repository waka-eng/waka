/**
 * Shared save path for broadcasted inspirations (`ListReader` and `SavesOverlay`).
 *
 * Uses a deterministic idempotency key (`listSaveRequestId`), hands slow or
 * offline saves over to `week-outbox` after 3 seconds, and stores any optional
 * thought with the queued save so neither leaving the page nor a transient
 * reflection failure drops what the person wrote.
 */
import { addInspirationReflection, createInspiration, type ApiInspiration } from "./api/inspirations";
import type { ApiBroadcastItemKind } from "./api/lists";
import {
  buildListItemSavePayload,
  LIST_REFLECTION_QUESTION,
  listSaveRequestId,
} from "./broadcast-lists";
import type { ProfileStorageScope } from "./profile-storage";
import { marksUnread } from "./unread-save";
import { enqueueWeekSaves, mayStillArrive, outboxTryFailed } from "./week-outbox";

const SAVE_HANDOVER_MS = 3_000;

export interface BroadcastSaveCandidate {
  id: string;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText?: string | null;
  attribution?: string | null;
  url?: string | null;
  revision: number;
  saveTimes: number;
}

export type SaveListItemResult =
  | {
      kind: "landed";
      inspiration: ApiInspiration;
      times: number;
      note: string | null;
      thoughtWaiting: boolean;
    }
  | {
      kind: "waiting";
      requestId: string;
      times: number;
      note: string | null;
    };

export async function saveListItem(input: {
  scope: ProfileStorageScope;
  item: BroadcastSaveCandidate;
  note?: string;
}): Promise<SaveListItemResult> {
  const { scope, item } = input;
  const mark = marksUnread(scope);
  const trimmedNote = input.note?.trim() ?? "";
  const times = item.saveTimes + 1;
  const payload = buildListItemSavePayload(item, times);
  const requestId = await listSaveRequestId(item.id, item.revision, times);
  const thought = trimmedNote
    ? { question: LIST_REFLECTION_QUESTION, answer: trimmedNote, requestId: crypto.randomUUID() }
    : undefined;

  const controller = new AbortController();
  let handedOver = false;
  const timer = window.setTimeout(() => {
    handedOver = true;
    controller.abort();
  }, SAVE_HANDOVER_MS);

  try {
    const made = await createInspiration(payload, {
      requestId,
      profile: scope.profileId,
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    /* A save of theirs, made away from home: home answers it first as they come back. Signed out meanwhile, nothing is marked. */
    mark(made.id);

    let thoughtWaiting = false;
    if (thought) {
      const thoughtController = new AbortController();
      let thoughtHandedOver = false;
      const thoughtTimer = window.setTimeout(() => {
        thoughtHandedOver = true;
        thoughtController.abort();
      }, SAVE_HANDOVER_MS);
      try {
        await addInspirationReflection(
          made.id,
          { question: thought.question, answer: thought.answer },
          { requestId: thought.requestId, profile: scope.profileId, signal: thoughtController.signal },
        );
        window.clearTimeout(thoughtTimer);
      } catch (thoughtError) {
        window.clearTimeout(thoughtTimer);
        if (thoughtHandedOver || mayStillArrive(thoughtError)) {
          /* Save already landed, thought did not (or stalled past 3s): queue under
             the saved inspirationId so `week-outbox` delivers only the thought. */
          await enqueueWeekSaves(
            scope,
            [{ text: payload.text, media: [], arrivedVia: "list", sent: { requestId, input: payload }, inspirationId: made.id, thought }],
            null,
          ).catch(() => undefined);
          thoughtWaiting = true;
        }
      }
    }

    return {
      kind: "landed",
      inspiration: made,
      times,
      note: trimmedNote || null,
      thoughtWaiting,
    };
  } catch (error) {
    window.clearTimeout(timer);
    if (handedOver || mayStillArrive(error)) {
      await enqueueWeekSaves(
        scope,
        [
          {
            text: payload.text,
            media: [],
            arrivedVia: "list",
            sent: { requestId, input: payload },
            ...(thought ? { thought } : {}),
          },
        ],
        null,
      );
      if (!handedOver) outboxTryFailed(scope);
      return { kind: "waiting", requestId, times, note: trimmedNote || null };
    }
    throw error;
  }
}
