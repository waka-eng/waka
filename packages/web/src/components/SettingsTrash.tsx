/**
 * ═══ TRASH, IN SETTINGS' OWN FRAME (founder, 2026-12-28) ══════════════════
 *
 * Trash was the one row that left Settings: it closed the page and raised
 * the saves sheet, on another ground, its title 33px lower and its rows a
 * thread of cards. It is a page of the same frame now, and the saves list
 * opens this same page: there is one Trash (2026-12-28).
 *
 * A ROW IS THE SAVE. Pressing it opens it in its own place: the whole of
 * what was written, Restore as the act and Delete for good as the quiet
 * word, which asks once more. Nothing here deletes on one press.
 */
import { useAgainByItself } from "../lib/again-by-itself";
import { useCallback, useEffect, useRef, useState } from "react";

import { forgetDeletedInspiration, listDeletedInspirations, restoreInspiration, type ApiDeletedInspiration } from "../lib/api";
import { useRestoredClips } from "../lib/archive-recorder";
import { t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { textLang } from "../lib/text-lang";
import { attachmentLabel } from "../lib/attachment-label";
import { SettingsAsk, SettingsGroup, SettingsWait } from "./SettingsFrame";

/** Read when Settings opens, so the row can say it is empty and the page is drawn whole. */
export function useTrash(profileId: string | undefined, /** The person's own archive needs no profile named. */ own = false) {
  const asked = useRef(0);
  const [items, setItems] = useState<ApiDeletedInspiration[] | null>(null);
  const [failed, setFailed] = useState(false);
  /* Trash is read as the archive is, a page at a time (2026-12-29). */
  const [next, setNext] = useState<string | undefined>();
  const [more, setMore] = useState<"idle" | "busy" | "failed">("idle");
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!profileId && !own) return;
    /* A delete reads it again: the newest answer stands, whichever lands last. */
    const mine = ++asked.current;
    const stands = () => !signal?.aborted && mine === asked.current;
    setFailed(false); setMore("idle");
    try { const rows = await listDeletedInspirations(profileId ? { profile: profileId } : {}, signal); if (stands()) { setItems([...rows]); setNext(rows.next); } }
    catch { if (stands()) setFailed(true); }
  }, [profileId, own]);
  const loadMore = useCallback(async () => {
    if (!next || more === "busy") return;
    const mine = asked.current;
    setMore("busy");
    try {
      const rows = await listDeletedInspirations({ ...(profileId ? { profile: profileId } : {}), after: next });
      /* Read again from the top meanwhile: these belong to the list that was. */
      if (mine !== asked.current) return;
      setItems((now) => [...new Map([...(now ?? []), ...rows].map((row) => [row.id, row])).values()]);
      setNext(rows.next === next ? undefined : rows.next); setMore("idle");
    } catch { if (mine === asked.current) setMore("failed"); }
  }, [next, more, profileId]);
  /* The last one shown went, and there are more behind it: not empty yet. */
  useEffect(() => { if (items?.length === 0 && next && more === "idle") void loadMore(); }, [items, next, more, loadMore]);
  useEffect(() => {
    setItems(null); setNext(undefined);
    const controller = new AbortController();
    void load(controller.signal);
    return () => { controller.abort(); asked.current += 1; };
  }, [load]);
  useAgainByItself(failed, () => load());
  return { items: items?.length === 0 && next ? null : items, failed: failed || (items?.length === 0 && more === "failed"), load, more: next && items?.length ? { state: more, load: loadMore } : null, drop: (id: string) => setItems(rows => rows?.filter(row => row.id !== id) ?? null) };
}

export function TrashGroups({ locale, profileId, trash, onRestored, onOpen }: {
  locale: SupportedLocale; profileId: string | undefined; trash: ReturnType<typeof useTrash>; onRestored?: (id: string) => void;
  /** Open what just came back, where there is a list under this page to open it from. */
  onOpen?: (id: string) => Promise<void>;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const where = profileId ? { profile: profileId } : {};
  const clips = useRestoredClips();
  const [asked, setAsked] = useState<string | null>(null);
  const [forGood, setForGood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<MessageKey | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (forGood) question.current?.focus({ preventScroll: true }); }, [forGood]);

  const act = async (id: string, work: () => Promise<void>, failed: MessageKey) => {
    if (busy) return;
    setBusy(true); setTrouble(null); setBack(null);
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
      after={trash.more?.state === "failed" ? <p className="waka-account-failed" role="alert">{say("worldDeletedLoadFailed")}</p> : trouble ? <p className="waka-account-failed" role="alert">{say(trouble)}</p>
        /* The row is gone from here: said, with the one step that follows. */
        : back ? <p className="waka-settings-note" role="status">{say("worldInspirationRestored")}{onOpen ? <>{" "}
          <button type="button" className="waka-over-clear" disabled={busy} onClick={() => {
            setBusy(true);
            void onOpen(back).catch(() => setTrouble("worldNoteOpenFailed")).finally(() => setBusy(false));
          }}>{say("worldOpenRestored")}</button></> : null}</p> : null}>
      {trash.items.length ? null : <div className="waka-settings-row waka-settings-still"><span className="waka-settings-state">{say("settingsTrashEmpty")}</span></div>}
      {trash.items.map((item) => {
        /* A picture is named as what it is, never by its file's name (TRASH-01, 2026-12-27). */
        const words = item.text.trim() || (item.hadPhoto ? attachmentLabel(locale, "image") : item.attachmentName?.trim() || say("worldDeletedAttachmentOnly"));
        const open = asked === item.id;
        return (
          <div key={item.id} className="waka-settings-opens">
            {/* The row shows the first of the words; opened, all of them. A second press puts it back. */}
            <button type="button" className="waka-settings-row" data-trash-row={item.id} aria-expanded={open} disabled={busy}
              onClick={() => { setAsked(open ? null : item.id); setForGood(false); setTrouble(null); }}>
              <span className={open ? "waka-settings-whole" : "waka-settings-one-line"} lang={textLang(words)}>{words}</span>
            </button>
            {/* ASKED UNDER THE WORDS IT IS ABOUT (2026-12-28): the question
                took their place, so the one act nothing brings back was
                agreed to without seeing what it would delete. */}
            {open && forGood ? <SettingsAsk refQuestion={question} busy={busy} question={say("worldDeletedForgetSure")}
              quiet={say("worldCancel")} onQuiet={() => setForGood(false)}
              act={say("worldDelete")} onAct={() => void act(item.id, async () => {
                await forgetDeletedInspiration(item.id, where);
                clips.drop(item.id, profileId ?? null);
              }, "worldDeleteFailed")} /> : open ? <>
              {/* Legacy copies predate attachment retention. */}
              {item.hadPhoto && !item.attachmentCount ? <p className="waka-settings-note waka-settings-small">{say("worldDeletedAttachmentsGone")}</p> : null}
              <div className="waka-settings-row waka-settings-pair">
                <button type="button" className="waka-over-clear waka-settings-cancel" data-trash-forget disabled={busy} onClick={() => setForGood(true)}>{say("worldDeletedForget")}</button>
                <button type="button" className="waka-over-clear" data-trash-restore disabled={busy} onClick={() => void act(item.id, async () => {
                  await restoreInspiration(item.id, where);
                  clips.unforget(item.id, profileId ?? null);
                  onRestored?.(item.id);
                  setBack(item.id);
                }, "worldDeletedBackFailed")}>{say("worldDeletedBringBack")}</button>
              </div>
            </> : null}
          </div>
        );
      })}
      {trash.more ? <button type="button" className="waka-settings-row" data-trash-more disabled={busy || trash.more.state === "busy"} onClick={() => void trash.more?.load()}>
        <span>{say(trash.more.state === "busy" ? "worldInspirationsLoad" : trash.more.state === "failed" ? "worldRetry" : "worldMoreInspirations")}</span></button> : null}
    </SettingsGroup>
  );
}
