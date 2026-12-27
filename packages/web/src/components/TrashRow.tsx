/**
 * ═══ ONE DELETED SAVE, AS THE ROW A SAVE IS (audit TRASH-01, 2026-12-27) ═══
 *
 * "Trash is a ruled table with 12px acts at the far right and four type
 * sizes": hairlines and no cards, Restore and Delete for good as small grey
 * words 600px from the words they act on, a picture named by its file name.
 *
 * It is the thread's own card now (`.waka-thread-row`, in `ThreadDay`, under
 * the day it was deleted), and its two acts are in the row's ⋯, the menu a
 * past chat's Delete is in (`ChatRow`, `.waka-rail-item`, `useDockMenu`):
 * one pattern for a row's acts, not a second one.
 *
 * WHAT IS ITS OWN, because a deleted save cannot be opened: the card's
 * press opens the same menu. A finger has no hover to bring the ⋯ up, and a
 * card that took a press and did nothing would be a dead end.
 *
 * DELETE FOR GOOD STILL ASKS IN PLACE (the ruling this replaces the look
 * of, not the rule: "an unrecoverable act asks in place: the question, then
 * its verb and Cancel"): the menu's row puts the question on a line under
 * the card, in the sheet's one way of saying a line with words to press
 * (`.waka-over-status`).
 *
 * A picture cannot be drawn here: the server's list of deleted saves
 * carries no picture, only that there was one. It is named as what it is,
 * in the reader's language, with the picture mark; never by "IMG_4001.jpg".
 */
import { useEffect, useRef } from "react";

import type { ApiDeletedInspiration } from "../lib/api";
import { attachmentLabel } from "../lib/attachment-label";
import { t, type SupportedLocale } from "../lib/locales";
import { textLang } from "../lib/text-lang";
import { useDockMenu } from "../lib/use-dock-menu";
import { HomeActionIcon } from "./HomeActionIcon";

/** A press that put the menu away is that and nothing more (`ChatRow`). */
const SAME_PRESS_MS = 80;

export function TrashRow({ item, locale, busy, asking, onRestore, onForget, onCancel }: {
  item: ApiDeletedInspiration;
  locale: SupportedLocale;
  busy: boolean;
  /** Delete for good was chosen: the question is up under the card. */
  asking: boolean;
  onRestore: () => void;
  /** Asks first; pressed again from the question, it is done. */
  onForget: () => void;
  onCancel: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const menu = useDockMenu(busy);
  const isOpen = useRef(false), downOpen = useRef(false), downAt = useRef(0), closedAt = useRef(-Infinity);
  useEffect(() => { if (isOpen.current && !menu.open) closedAt.current = performance.now(); isOpen.current = menu.open; }, [menu.open]);
  const words = item.text.trim();
  const kept = words ? null
    : item.hadPhoto ? { kind: "photo" as const, lead: attachmentLabel(locale, "image") }
    : { kind: "file" as const, lead: item.attachmentName?.trim() || say("worldDeletedAttachmentOnly") };
  return (
    <li className="waka-rail-item" data-shelf-row={item.id} data-reached={menu.open ? "" : undefined} data-going={busy ? "" : undefined}>
      <button type="button" className="waka-list-row waka-thread-row" aria-haspopup="menu" aria-expanded={menu.open} disabled={busy}
        onPointerDown={() => { downOpen.current = isOpen.current; downAt.current = performance.now(); }}
        onClick={() => {
          const closedByThisPress = downOpen.current || (downAt.current > 0 && closedAt.current >= downAt.current - SAME_PRESS_MS);
          downOpen.current = false; downAt.current = 0;
          if (closedByThisPress || menu.open) return;
          menu.buttonProps.onClick();
        }}>
        {words ? <span className="waka-list-lead waka-thread-words" lang={textLang(words)}>{words}</span> : null}
        {kept ? (
          <span className="waka-days-kept" data-kept={kept.kind}>
            <HomeActionIcon kind={kept.kind} className="waka-days-kept-mark" />
            <span className="waka-days-kept-words">
              <span className="waka-list-lead waka-thread-words" lang={textLang(kept.lead)}>{kept.lead}</span>
            </span>
          </span>
        ) : null}
        {/* Legacy copies predate attachment retention. */}
        {item.hadPhoto && !item.attachmentCount ? <span className="waka-list-meta">{say("worldDeletedAttachmentsGone")}</span> : null}
      </button>
      <span ref={menu.wrap} className="jar-note-actions waka-row-acts">
        <button {...menu.buttonProps} type="button" className="jar-note-actions-trigger waka-row-more" aria-label={say("worldMoreActions")} disabled={busy}>
          <HomeActionIcon kind="more" />
        </button>
        {menu.open ? (
          <div {...menu.menuProps} className="waka-add-menu jar-draft-menu" aria-label={say("worldMoreActions")}>
            <button type="button" role="menuitem" className="waka-add-row" data-row-restore=""
              onClick={() => { menu.close(false); onRestore(); }}>
              <span>{say("worldDeletedBringBack")}</span>
            </button>
            <button type="button" role="menuitem" className="waka-add-row" data-row-forget=""
              onClick={() => { menu.close(); onForget(); }}>
              <span>{say("worldDeletedForget")}</span>
            </button>
          </div>
        ) : null}
      </span>
      {asking ? (
        <p className="waka-over-status waka-shelf-ask" role="group" aria-label={say("worldDeletedForgetSure")}>
          {say("worldDeletedForgetSure")}{" "}
          <button type="button" data-ask-cancel="" disabled={busy} onClick={onCancel}>{say("worldCancel")}</button>
          <button type="button" data-ask-forget="" disabled={busy} onClick={onForget}>{say("worldDelete")}</button>
        </p>
      ) : null}
    </li>
  );
}
