/**
 * `From a talk` extraction panel for `/admin/send` (rendered inside Step 2
 * when `studioMode` is active; `BroadcastComposer` stays unaffected).
 *
 * Raw talk text and uploaded file contents stay strictly in memory-only React
 * state and are NEVER persisted to `localStorage` or merged into `bulkRaw`.
 */
import { useEffect, useRef, useState } from "react";

import { ApiError } from "../../lib/api/http";
import {
  extractAdminBroadcastCards,
  type ApiBroadcastExtractionLanguage,
  type ApiBroadcastExtractionResult,
} from "../../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { lettersOf, TRANSCRIPT_ACCEPT } from "../../lib/talk-transcript";

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_LIST_ITEMS = 50;

const LANGUAGES: Array<{ value: ApiBroadcastExtractionLanguage; key: Parameters<typeof t>[1] }> = [
  { value: "source", key: "adminExtractLangSource" },
  { value: "ko", key: "adminExtractLangKo" },
  { value: "en", key: "adminExtractLangEn" },
  { value: "en_ko", key: "adminExtractLangEnKo" },
];

export function TalkToCards({
  locale,
  disabled = false,
  hasExistingCards,
  existingCardCount,
  isActiveTab,
  tiroSlot = null,
  onReplaceCards,
  onAppendCards,
  onAuthError,
}: {
  locale: SupportedLocale;
  disabled?: boolean;
  hasExistingCards: boolean;
  existingCardCount: number;
  isActiveTab: boolean;
  tiroSlot?: JSX.Element | null;
  onReplaceCards: (result: ApiBroadcastExtractionResult) => void;
  onAppendCards: (result: ApiBroadcastExtractionResult) => void;
  onAuthError?: (status: number) => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const [sourceText, setSourceText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [speaker, setSpeaker] = useState("");
  const [language, setLanguage] = useState<ApiBroadcastExtractionLanguage>("source");
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [pendingResult, setPendingResult] = useState<ApiBroadcastExtractionResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const activeTabRef = useRef(isActiveTab);
  const hasExistingRef = useRef(hasExistingCards);
  activeTabRef.current = isActiveTab;
  hasExistingRef.current = hasExistingCards;

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  const mapError = (error: unknown): string => {
    if (error instanceof ApiError) {
      if (error.status === 403 || error.status === 404) {
        onAuthError?.(error.status);
      }
      switch (error.code) {
        case "source_too_short":
          return say("adminExtractTooShort");
        case "source_too_long":
          return say("adminExtractTooLong");
        case "source_unreadable":
          return say("adminExtractUnreadable");
        case "nothing_found":
          return say("adminExtractNothingFound");
        case "extract_busy":
          return say("adminExtractBusy");
        case "extract_rate_limited":
          return say("adminExtractRateLimited");
        case "monthly_limit":
          return say("adminExtractMonthlyLimit");
        case "extract_timed_out":
          return say("adminExtractTimedOut");
        default:
          return say("adminExtractFailed");
      }
    }
    return say("adminExtractFailed");
  };

  const handleFilePicked = async (file: File | null) => {
    if (!file) return;
    setErrorText("");
    setPendingResult(null);
    if (file.size > MAX_UPLOAD_BYTES) {
      setErrorText(say("adminExtractTooLong"));
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const decoded = lettersOf(bytes);
      if (decoded.includes("\0")) {
        setErrorText(say("adminExtractUnreadable"));
        return;
      }
      setSourceText(decoded);
      setFileName(file.name);
    } catch {
      setErrorText(say("adminExtractUnreadable"));
    }
  };

  const runExtraction = async () => {
    if (busy || disabled || !sourceText.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setErrorText("");
    setPendingResult(null);

    try {
      const extracted = await extractAdminBroadcastCards(
        {
          source: {
            kind: "text",
            text: sourceText,
            ...(fileName ? { fileName } : {}),
          },
          language,
          ...(speaker.trim() ? { speaker: speaker.trim() } : {}),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (!hasExistingRef.current && activeTabRef.current) {
        onReplaceCards(extracted);
      } else {
        setPendingResult(extracted);
      }
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
        return;
      }
      setErrorText(mapError(error));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setBusy(false);
    }
  };

  const cancelExtraction = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  };

  const appendExceedsCap = pendingResult
    ? existingCardCount + pendingResult.items.length > MAX_LIST_ITEMS
    : false;

  return (
    <div className="waka-adm-extract" data-talk-extract>
      <div className="waka-adm-extract-tools">
        <input
          ref={fileInputRef}
          type="file"
          accept={TRANSCRIPT_ACCEPT}
          hidden
          data-extract-file-input
          onChange={(event) => {
            const picked = event.target.files?.[0] ?? null;
            event.target.value = "";
            void handleFilePicked(picked);
          }}
        />
        <button
          type="button"
          className="waka-adm-btn waka-adm-btn--sm"
          data-act="extract-choose-file"
          disabled={disabled || busy}
          onClick={() => fileInputRef.current?.click()}
        >
          {say("adminExtractChooseFile")}
        </button>
        {tiroSlot}
        {fileName ? (
          <span className="waka-adm-pill waka-adm-pill--blue" data-extract-filename>
            <span>{fileName}</span>
            <button
              type="button"
              className="waka-adm-extract-clear"
              aria-label={say("adminExtractClearFile")}
              disabled={disabled || busy}
              onClick={() => {
                setFileName(null);
                setSourceText("");
                setErrorText("");
                setPendingResult(null);
              }}
            >
              ×
            </button>
          </span>
        ) : null}
      </div>

      <textarea
        className="waka-adm-textarea"
        rows={6}
        disabled={disabled || busy}
        value={sourceText}
        aria-label={say("adminExtractTab")}
        placeholder={say("adminExtractPlaceholder")}
        data-talk-extract-input
        onChange={(event) => {
          setSourceText(event.target.value);
          setErrorText("");
          setPendingResult(null);
        }}
      />

      <div className="waka-adm-extract-opts">
        <div className="waka-adm-field">
          <span className="waka-adm-field-label">{say("adminExtractLangLabel")}</span>
          <div className="waka-adm-chips" role="radiogroup" aria-label={say("adminExtractLangLabel")}>
            {LANGUAGES.map((opt) => {
              const selected = language === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-extract-lang={opt.value}
                  className={selected ? "waka-adm-chip waka-adm-chip--active waka-adm-chip--blue" : "waka-adm-chip"}
                  disabled={disabled || busy}
                  onClick={() => setLanguage(opt.value)}
                >
                  {say(opt.key)}
                </button>
              );
            })}
          </div>
        </div>

        <label className="waka-adm-field">
          <span className="waka-adm-field-label">{say("adminExtractSpeakerLabel")}</span>
          <input
            className="waka-adm-input"
            maxLength={120}
            disabled={disabled || busy}
            value={speaker}
            aria-label={say("adminExtractSpeakerLabel")}
            placeholder={say("adminExtractSpeakerPlaceholder")}
            onChange={(event) => setSpeaker(event.target.value)}
          />
        </label>
      </div>

      <div className="waka-adm-actions">
        <button
          type="button"
          className="waka-adm-btn waka-adm-btn--primary"
          data-act="extract-run"
          disabled={disabled || busy || !sourceText.trim()}
          onClick={() => void runExtraction()}
        >
          {say("adminExtractMakeCards")}
        </button>
        {busy ? (
          <>
            <span className="waka-adm-card-meta" role="status" data-extract-loading>
              {say("adminExtractWorking")}
            </span>
            <button
              type="button"
              className="waka-adm-btn waka-adm-btn--sm"
              data-act="extract-cancel"
              onClick={cancelExtraction}
            >
              {say("broadcastCancelEdit")}
            </button>
          </>
        ) : null}
      </div>

      {errorText ? (
        <p className="waka-adm-extract-error" role="alert" data-extract-error>
          {errorText}
        </p>
      ) : null}

      {pendingResult ? (
        <div className="waka-adm-extract-ready" role="status" data-extract-ready>
          <p className="waka-adm-send-confirm-title">
            {formatMessage(locale, "adminExtractReady", { count: pendingResult.items.length })}
          </p>
          {appendExceedsCap ? (
            <p className="waka-adm-card-meta">{say("adminExtractAppendLimit")}</p>
          ) : null}
          <div className="waka-adm-actions">
            <button
              type="button"
              className="waka-adm-btn waka-adm-btn--primary waka-adm-btn--sm"
              data-act="extract-replace"
              disabled={disabled}
              onClick={() => {
                const ready = pendingResult;
                setPendingResult(null);
                onReplaceCards(ready);
              }}
            >
              {say("adminExtractReplace")}
            </button>
            <button
              type="button"
              className="waka-adm-btn waka-adm-btn--sm"
              data-act="extract-append"
              disabled={disabled || appendExceedsCap}
              onClick={() => {
                const ready = pendingResult;
                setPendingResult(null);
                onAppendCards(ready);
              }}
            >
              {say("adminExtractAppend")}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
