/**
 * ═══ BRINGING SAVES IN, FINISHED WHERE IT BEGINS (founder, 2026-12-28) ════
 *
 * "Some of these are dead ends, such as like bring from a different app."
 *
 * WHY IT WAS ONE. The row closed Settings and asked home's creature to ask
 * for the saves in its bubble. The bubble draws a reading, a first guess or
 * a forming pattern BEFORE it draws that ask, so for anybody who has a top
 * of mind, which is everybody who has used the app for a week, the press
 * closed Settings and nothing else happened. And the words promised an app
 * connection that does not exist.
 *
 * WHAT A PHONE CAN REALLY HAND OVER, and so what is here: pictures already
 * captured, many at once; the words or the link a person copied, with what
 * to press in the two apps they are most likely in; a file. Each goes in by
 * the door it always had (`day-one-import.ts`), and the page says it is
 * done and gives the way to see it.
 *
 * WAKA IN THE IPHONE'S SHARE SHEET is a row here once the Shortcut that puts it
 * there exists (`lib/share-shortcut.ts`; empty until then, and so is the row). It
 * is not shown on Android, whose share sheet has WAKA by itself. The same row is
 * the way back to end it, from any computer too if the phone is gone.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { helpIn, orHeard, type Help } from "../lib/help-heard";
import { KEEP_WORDS_LIMIT } from "../lib/keep-ready";
import { readBrought } from "../lib/many-notes";
import { SHARE_SHORTCUT_URL } from "../lib/share-shortcut";
import type { NotesToBring } from "./BringNotes";
import { t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { HelpHere } from "./HelpHere";
import { RowState, SettingsGroup } from "./SettingsFrame";

export interface BringIn {
  /** What the files that were picked are doing now. */
  state: "idle" | "bringing" | "landed";
  /** What did not come in, when something did not. */
  trouble: MessageKey[];
  onPhotos: () => void;
  onFiles: () => void;
  /** Saves what was pasted as one save; rejects when it did not. */
  onWords: (words: string) => Promise<void>;
  /** What this person is called, to know their own chat by. */
  myName?: string;
  /** What was pasted is plainly several: they are shown before any is saved (`BringNotes`). */
  onSeveral: (found: NotesToBring) => void;
  /** Where the iPhone's share button is connected, and disconnected. */
  onShareButton?: () => void;
  /** The saves, to see what came in. */
  onSaves: () => void;
}

/** The words being pasted live with Settings, not the page, so stepping back and in again loses nothing. */
export function useBringIn(bringIn: BringIn | undefined) {
  const [words, setWords] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Heard in what was brought in from here, on this visit (`HelpHere`). */
  const [help, setHelp] = useState<Help | null>(null);
  const busy = useRef(false);
  /* Only what was brought in from here is said to be done here: a pick made
     from home's bubble last week is not this page's news. */
  const state = bringIn?.state ?? "idle";
  const [picked, setPicked] = useState(false);
  useEffect(() => { if (state === "bringing") { setPicked(true); setSaved(false); } }, [state]);
  /* SEVERAL NOTES IN ONE PASTE (2026-12-29) are offered as several, and a chat
     with somebody's words in it is not taken at all. */
  const found = useMemo(() => readBrought(words, bringIn?.myName), [words, bringIn?.myName]);
  const several = found.kind === "many" && found.notes.length ? found : null;
  const refused: MessageKey | null = found.kind === "others" ? "bringOthers" : found.kind === "many" && !several ? "bringNothing" : null;
  /* A longer paste was cut at the limit without a word (2026-12-29). */
  const long = !several && !refused && words.trim().length > KEEP_WORDS_LIMIT;
  /* What a file did not bring in is last press's news once something is pasted.
     The next file's is news again, in the same words or not. */
  const [heard, setHeard] = useState<MessageKey[]>();
  const trouble = bringIn && bringIn.trouble !== heard ? bringIn.trouble : [];
  const save = async () => {
    if (!bringIn || busy.current || long || refused || !words.trim()) return;
    if (several) { bringIn.onSeveral({ ...several, ...(several.chat ? {} : { whole: words.trim() }) }); return; }
    busy.current = true; setSaving(true); setFailed(false); setSaved(false);
    try { await bringIn.onWords(words); setHelp(was => orHeard(was, helpIn(words))); setWords(""); setSaved(true); }
    catch { setFailed(true); }
    finally { busy.current = false; setSaving(false); }
  };
  const phase = saving || state === "bringing" ? "bringing" as const : saved || (picked && state === "landed") ? "landed" as const : "idle" as const;
  return { words, setWords: (next: string) => { setWords(next); setFailed(false); setHeard(bringIn?.trouble); }, save, saving, long, several: Boolean(several), refused, failed, trouble, phase, help };
}

export function BringInGroups({ locale, bringIn, here }: { locale: SupportedLocale; bringIn: BringIn; here: ReturnType<typeof useBringIn> }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const bringing = bringIn.state === "bringing";
  return (
    <>
      {/* First: last, on the smallest phone it stood under the page's edge. */}
      {SHARE_SHORTCUT_URL && bringIn.onShareButton && !/Android/i.test(navigator.userAgent) ? <SettingsGroup>
        <button type="button" className="waka-settings-row" data-bring="share-button" onClick={bringIn.onShareButton}><span>{say("shareSetupRow")}</span></button>
      </SettingsGroup> : null}
      <SettingsGroup label={say("settingsBringFromPhone")}>
        {/* THE PICKER OPENS INSIDE THE PRESS: a file input may only be clicked from a person's own gesture. */}
        <button type="button" className="waka-settings-row" data-bring="photos" disabled={bringing} onClick={bringIn.onPhotos}>
          <span>{say("settingsBringPhotos")}</span><RowState>{say("settingsBringPhotosFrom")}</RowState>
        </button>
        <button type="button" className="waka-settings-row" data-bring="files" disabled={bringing} onClick={bringIn.onFiles}>
          <span>{say("settingsBringFiles")}</span><RowState>{say("settingsBringFilesFrom")}</RowState>
        </button>
      </SettingsGroup>
      <SettingsGroup label={say("settingsBringCopied")}>
        <p className="waka-settings-note">{say("settingsBringHow")}</p>
        <label className="waka-account-field waka-settings-field">
          <span>{say("settingsBringPaste")}</span>
          <textarea rows={3} dir="auto" value={here.words} readOnly={here.saving} onChange={event => here.setWords(event.currentTarget.value)} />
        </label>
        <button type="button" className="waka-settings-row" data-settings-commit disabled={here.saving || here.long || Boolean(here.refused) || !here.words.trim()} onClick={() => void here.save()}>
          {say(here.several ? "bringApart" : "worldKeepSend")}
        </button>
        {here.help ? <HelpHere help={here.help} locale={locale} /> : null}
      </SettingsGroup>
    </>
  );
}

/** The page's quiet line: what is happening to what was just handed over, and
    the way to see it. A trouble is said here too, so nothing on the page moves. */
export function BringInLine({ locale, here, onSee }: { locale: SupportedLocale; here: ReturnType<typeof useBringIn>; onSee: () => void }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const trouble = here.refused ? say(here.refused) : here.long ? say("worldComposerTooLong") : here.failed ? say("settingsBringFailed") : here.phase !== "bringing" && here.trouble.length ? here.trouble.map(say).join(" ") : null;
  return trouble ? <span role="alert">{trouble}</span> : (
    <span role="status">{here.phase === "bringing" ? say("worldImportBringing") : here.phase === "landed" ? <>
      {say("settingsBringSaved")} <button type="button" className="waka-over-clear" data-bring-see onClick={onSee}>{say("settingsBringSee")}</button>
    </> : null}</span>
  );
}
