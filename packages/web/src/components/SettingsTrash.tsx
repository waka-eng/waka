/**
 * ═══ TRASH, IN SETTINGS' OWN FRAME (founder, 2026-12-28) ══════════════════
 *
 * Trash was the one row that left Settings: it closed the page and raised
 * the saves sheet, on another ground, its title 33px lower and its rows a
 * thread of cards. It is a page of the same frame now. The saves list keeps
 * its own word Trash at its end, where a thing just deleted is looked for
 * (2026-12-27), and that one is still the sheet's.
 *
 * A ROW IS THE SAVE. Pressing it opens it in its own place: the whole of
 * what was written, Restore as the act and Delete for good as the quiet
 * word, which asks once more. Nothing here deletes on one press.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { forgetDeletedInspiration, listDeletedInspirations, restoreInspiration, type ApiDeletedInspiration } from "../lib/api";
import { useRestoredClips } from "../lib/archive-recorder";
import { t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { textLang } from "../lib/text-lang";
import { attachmentLabel } from "../lib/attachment-label";
import { SettingsAsk, SettingsGroup, SettingsWait } from "./SettingsFrame";

/** Read when Settings opens, so the row can say it is empty and the page is drawn whole. */
export function useTrash(profileId: string | undefined) {
  const [items, setItems] = useState<ApiDeletedInspiration[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!profileId) return;
    setFailed(false);
    try { const rows = await listDeletedInspirations({ profile: profileId }, signal); if (!signal?.aborted) setItems(rows); }
    catch { if (!signal?.aborted) setFailed(true); }
  }, [profileId]);
  useEffect(() => {
    setItems(null);
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  return { items, failed, load, drop: (id: string) => setItems(rows => rows?.filter(row => row.id !== id) ?? null) };
}

export function TrashGroups({ locale, profileId, trash, onRestored }: {
  locale: SupportedLocale; profileId: string; trash: ReturnType<typeof useTrash>; onRestored?: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const clips = useRestoredClips();
  const [asked, setAsked] = useState<string | null>(null);
  const [forGood, setForGood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<MessageKey | null>(null);
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (forGood) question.current?.focus({ preventScroll: true }); }, [forGood]);

  const act = async (id: string, work: () => Promise<void>, failed: MessageKey) => {
    if (busy) return;
    setBusy(true); setTrouble(null);
    try { await work(); setAsked(null); setForGood(false); trash.drop(id); }
    catch { setTrouble(failed); }
    finally { setBusy(false); }
  };
  if (!trash.items) return trash.failed
    ? <section className="waka-settings-section"><p className="waka-account-failed" role="alert">{say("worldDeletedLoadFailed")}{" "}
      <button type="button" className="waka-over-clear" onClick={() => void trash.load()}>{say("worldRetry")}</button></p></section>
    : <SettingsWait words={say("worldInspirationsLoad")} />;
  return (
    <SettingsGroup label={say("worldDeletedShelf")} busy={busy}
      after={trouble ? <p className="waka-account-failed" role="alert">{say(trouble)}</p> : null}>
      {trash.items.length ? null : <div className="waka-settings-row waka-settings-still"><span className="waka-settings-state">{say("settingsTrashEmpty")}</span></div>}
      {trash.items.map((item) => {
        /* A picture is named as what it is, never by its file's name (TRASH-01, 2026-12-27). */
        const words = item.text.trim() || (item.hadPhoto ? attachmentLabel(locale, "image") : item.attachmentName?.trim() || say("worldDeletedAttachmentOnly"));
        const open = asked === item.id;
        if (open && forGood) return (
          <SettingsAsk key={item.id} refQuestion={question} busy={busy} question={say("worldDeletedForgetSure")}
            quiet={say("worldCancel")} onQuiet={() => setForGood(false)}
            act={say("worldDelete")} onAct={() => void act(item.id, async () => {
              await forgetDeletedInspiration(item.id, { profile: profileId });
              clips.drop(item.id, profileId);
            }, "worldDeleteFailed")} />
        );
        return (
          <div key={item.id} className="waka-settings-opens">
            {/* The row shows the first of the words; opened, all of them. A second press puts it back. */}
            <button type="button" className="waka-settings-row" data-trash-row={item.id} aria-expanded={open} disabled={busy}
              onClick={() => { setAsked(open ? null : item.id); setForGood(false); setTrouble(null); }}>
              <span className={open ? "waka-settings-whole" : "waka-settings-one-line"} lang={textLang(words)}>{words}</span>
            </button>
            {open ? <>
              {/* Legacy copies predate attachment retention. */}
              {item.hadPhoto && !item.attachmentCount ? <p className="waka-settings-note waka-settings-small">{say("worldDeletedAttachmentsGone")}</p> : null}
              <div className="waka-settings-row waka-settings-pair">
                <button type="button" className="waka-over-clear waka-settings-cancel" data-trash-forget disabled={busy} onClick={() => setForGood(true)}>{say("worldDeletedForget")}</button>
                <button type="button" className="waka-over-clear" data-trash-restore disabled={busy} onClick={() => void act(item.id, async () => {
                  await restoreInspiration(item.id, { profile: profileId });
                  clips.unforget(item.id, profileId);
                  onRestored?.();
                }, "worldDeletedBackFailed")}>{say("worldDeletedBringBack")}</button>
              </div>
            </> : null}
          </div>
        );
      })}
    </SettingsGroup>
  );
}
