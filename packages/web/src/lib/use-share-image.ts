/**
 * SAVING OR SENDING ONE RENDERED CARD.
 *
 * The two share surfaces (`ShareSheet` for a save, `PrincipleShare`
 * for principles) each carried their own copy of this:
 * a download through a throwaway link, the system share sheet when the
 * browser can take a file, and the one-line notice either leaves behind.
 * One copy here, so a fix to one is a fix to both.
 *
 * The file is built once per rendered card, not per render: typing in a
 * card's words would otherwise rebuild it and re-ask the browser on every
 * keystroke.
 *
 * `fallback: "copy"` (the save sheet) keeps Share pressable
 * where the browser has no share sheet: the image goes on the clipboard,
 * and with no clipboard either, the file is saved. Without it, Share is
 * only offered where it works (`canShare`).
 */
import { useCallback, useMemo, useState } from "react";
import { isMobileBuild, platformServices } from "./platform";

/**
 * A file saved through a throwaway link: the one copy of this, for the share
 * cards and for a saved picture's original (`lib/picture-download.ts`).
 * True when the browser was handed the file.
 */
export function saveBlob(blob: Blob, filename: string): boolean {
  let url: string | undefined;
  let link: HTMLAnchorElement | undefined;
  try {
    url = URL.createObjectURL(blob);
    link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    return true;
  } catch {
    return false;
  } finally {
    link?.remove();
    if (url) {
      const release = url;
      window.setTimeout(() => URL.revokeObjectURL(release), 1000);
    }
  }
}

/** How one press of Share ended: the phone took it, they closed the sheet, or it never opened (and what was said). */
export type HowItWent = "handed" | "closed" | `refused: ${string}`;
export type ShareNotice = "download" | "downloadFailed" | "shared" | "copied" | "unavailable";

export function useShareImage(blob: Blob | null, names: { download: string; share: string }, options: { fallback?: "copy"; went?: (how: HowItWent) => void } = {}) {
  const copyFallback = options.fallback === "copy", went = options.went;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<ShareNotice | null>(null);

  const { file, canShare } = useMemo(() => {
    const made = blob && typeof File === "function" ? new File([blob], names.share, { type: blob.type || "image/png" }) : null;
    let shareable = isMobileBuild && Boolean(made);
    if (!isMobileBuild) try {
      shareable = Boolean(made && typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [made] }));
    } catch {
      /* Saving the image stays available. */
    }
    return { file: made, canShare: shareable };
  }, [blob, names.share]);

  const download = useCallback(() => {
    if (!blob || busy) return;
    setNotice(saveBlob(blob, names.download) ? "download" : "downloadFailed");
  }, [blob, busy, names.download]);

  const canCopy = typeof navigator !== "undefined" && typeof navigator.clipboard?.write === "function" && typeof ClipboardItem === "function";

  /* A clipboard that refuses (no permission, an unfocused page, a type it will
     not take) still leaves the person with the picture: saved. */
  const copy = useCallback(async () => {
    if (!blob || busy) return;
    if (!canCopy) { download(); return; }
    setBusy(true);
    setNotice(null);
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNotice("copied");
    } catch {
      download();
    } finally {
      setBusy(false);
    }
  }, [blob, busy, canCopy, download]);

  const share = useCallback(async () => {
    if (!blob || busy) return;
    if (!canShare || !file) {
      if (copyFallback) await copy();
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      /* Files only. No title, no text, no URL: what leaves is the picture
         the person is looking at, and nothing they did not see. */
      const how = isMobileBuild ? await (await platformServices()).handFile(file, names.share) : (await navigator.share({ files: [file] }), "handed" as const);
      if (how === "handed") setNotice("shared");
      went?.(how);
    } catch (error) {
      went?.((error as { name?: string }).name === "AbortError" ? "closed" : `refused: ${String(error)}`);
      if ((error as { name?: string }).name !== "AbortError") setNotice(isMobileBuild ? "downloadFailed" : "unavailable");
    } finally {
      setBusy(false);
    }
  }, [blob, file, canShare, busy, copyFallback, copy, names.share, went]);

  /* THE APP HAS ONE WAY OUT: a web view downloads nothing and said it had
     (2026-12-29). The phone's sheet saves too, so there it is only Share. */
  return { busy, notice, setNotice, canShare, canCopy, canDownload: !isMobileBuild, download, copy, share };
}

/** The catalogue line for a notice, the same on every share surface. */
export const SHARE_NOTICE_KEY = {
  download: "worldShareDownloadStarted",
  downloadFailed: "worldShareDownloadFailed",
  shared: "worldShareSheetClosed",
  copied: "worldShareCopied",
  unavailable: "worldShareUnavailable",
} as const;
