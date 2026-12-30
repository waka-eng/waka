/**
 * `From a talk` extraction panel for `/admin/send` (rendered inside Step 2
 * when `studioMode` is active; `BroadcastComposer` stays unaffected).
 *
 * When Tiro is connected (`GET /broadcast/sources` returns `{ tiro: true }`),
 * presents two distinct sources:
 *   1. `Import from Tiro` (default): automatically fetches and lists available
 *      Tiro talks ready to import with 1 click.
 *   2. `Upload file or paste`: upload a local transcript file or paste text.
 *
 * Raw talk text, uploaded file contents, and Tiro picker selections stay
 * strictly in memory-only React state and are NEVER persisted to `localStorage`
 * or merged into `bulkRaw`.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { ApiError } from "../../lib/api/http";
import {
  extractAdminBroadcastCards,
  fetchAdminBroadcastSources,
  fetchTiroRecordings,
  fetchTiroWorkspaces,
  type ApiBroadcastExtractionLanguage,
  type ApiBroadcastExtractionResult,
  type ApiTiroRecording,
  type ApiTiroWorkspace,
} from "../../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { lettersOf, TRANSCRIPT_ACCEPT } from "../../lib/talk-transcript";
import { textLang } from "../../lib/text-lang";
import { dateWords } from "../../lib/words";

const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_LIST_ITEMS = 50;

const LANGUAGES: Array<{ value: ApiBroadcastExtractionLanguage; key: Parameters<typeof t>[1] }> = [
  { value: "source", key: "adminExtractLangSource" },
  { value: "ko", key: "adminExtractLangKo" },
  { value: "en", key: "adminExtractLangEn" },
  { value: "en_ko", key: "adminExtractLangEnKo" },
];

function formatRecordingDate(iso: string | null, locale: SupportedLocale): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  return dateWords(ms, Date.now(), locale);
}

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

  const [sourceMode, setSourceMode] = useState<"file" | "tiro">("file");
  const [sourceText, setSourceText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [selectedTiro, setSelectedTiro] = useState<{ id: string; title: string } | null>(null);
  const [speaker, setSpeaker] = useState("");
  const [language, setLanguage] = useState<ApiBroadcastExtractionLanguage>("source");
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [pendingResult, setPendingResult] = useState<ApiBroadcastExtractionResult | null>(null);

  // Optional Tiro API state (only active when GET /broadcast/sources returns { tiro: true })
  const [tiroAvailable, setTiroAvailable] = useState(false);
  const [tiroLoading, setTiroLoading] = useState(false);
  const [tiroLoadingMore, setTiroLoadingMore] = useState(false);
  const [tiroError, setTiroError] = useState("");
  const [tiroWorkspaces, setTiroWorkspaces] = useState<ApiTiroWorkspace[]>([]);
  const [tiroWorkspaceId, setTiroWorkspaceId] = useState("");
  const [tiroRecordings, setTiroRecordings] = useState<ApiTiroRecording[]>([]);
  const [tiroNextCursor, setTiroNextCursor] = useState<string | null>(null);
  const [tiroFilter, setTiroFilter] = useState("");
  const [tiroLoadedOnce, setTiroLoadedOnce] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const tiroAbortRef = useRef<AbortController | null>(null);
  const activeTabRef = useRef(isActiveTab);
  const hasExistingRef = useRef(hasExistingCards);
  const userTouchedFileRef = useRef(false);
  activeTabRef.current = isActiveTab;
  hasExistingRef.current = hasExistingCards;

  useEffect(() => {
    const controller = new AbortController();
    void fetchAdminBroadcastSources(controller.signal).then((sources) => {
      if (controller.signal.aborted) return;
      setTiroAvailable(sources.tiro);
      if (sources.tiro && !userTouchedFileRef.current) {
        setSourceMode("tiro");
      }
    });
    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => () => {
    abortRef.current?.abort();
    tiroAbortRef.current?.abort();
  }, []);

  const mapError = (error: unknown, fromTiro = false): string => {
    if (error instanceof ApiError) {
      if (error.status === 403 || (error.status === 404 && !error.code?.startsWith("tiro_"))) {
        onAuthError?.(error.status);
      }
      switch (error.code) {
        case "source_too_short":
          return fromTiro ? say("adminExtractTiroTooShort") : say("adminExtractTooShort");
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
        case "tiro_key_refused":
          return say("adminExtractTiroKeyRefused");
        case "tiro_not_found":
          return say("adminExtractTiroNotFound");
        case "tiro_unavailable":
        case "tiro_not_configured":
          return say("adminExtractTiroUnavailable");
        default:
          return say("adminExtractFailed");
      }
    }
    return say("adminExtractFailed");
  };

  const loadTiroPicker = async (workspaceIdOverride?: string, forceRefresh = false) => {
    tiroAbortRef.current?.abort();
    const controller = new AbortController();
    tiroAbortRef.current = controller;
    setTiroLoading(true);
    setTiroError("");
    try {
      let workspaces = forceRefresh ? [] : tiroWorkspaces;
      if (workspaces.length === 0) {
        workspaces = await fetchTiroWorkspaces(controller.signal);
        if (controller.signal.aborted) return;
        setTiroWorkspaces(workspaces);
      }
      const targetWs = workspaceIdOverride ?? (tiroWorkspaceId || workspaces[0]?.id || "");
      if (!targetWs) {
        setTiroWorkspaceId("");
        setTiroRecordings([]);
        setTiroNextCursor(null);
        setTiroLoadedOnce(true);
        return;
      }
      setTiroWorkspaceId(targetWs);
      const page = await fetchTiroRecordings({ workspace: targetWs }, controller.signal);
      if (controller.signal.aborted) return;
      setTiroWorkspaceId(page.workspaceId || targetWs);
      setTiroRecordings(page.recordings);
      setTiroNextCursor(page.nextCursor);
      setTiroLoadedOnce(true);
    } catch (error) {
      if (controller.signal.aborted) return;
      setTiroError(mapError(error));
    } finally {
      if (tiroAbortRef.current === controller) tiroAbortRef.current = null;
      setTiroLoading(false);
    }
  };

  // Automatically load the list of available Tiro talks as soon as the user opens `From a talk` in Tiro mode
  useEffect(() => {
    if (isActiveTab && tiroAvailable && sourceMode === "tiro" && !tiroLoadedOnce && !tiroLoading) {
      void loadTiroPicker();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on first open
  }, [isActiveTab, tiroAvailable, sourceMode, tiroLoadedOnce]);

  const loadMoreTiro = async () => {
    if (!tiroNextCursor || tiroLoadingMore || tiroLoading) return;
    tiroAbortRef.current?.abort();
    const controller = new AbortController();
    tiroAbortRef.current = controller;
    setTiroLoadingMore(true);
    setTiroError("");
    try {
      const page = await fetchTiroRecordings(
        { workspace: tiroWorkspaceId || undefined, cursor: tiroNextCursor },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setTiroRecordings((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...page.recordings.filter((r) => !seen.has(r.id))];
      });
      setTiroNextCursor(page.nextCursor);
    } catch (error) {
      if (controller.signal.aborted) return;
      setTiroError(mapError(error));
    } finally {
      if (tiroAbortRef.current === controller) tiroAbortRef.current = null;
      setTiroLoadingMore(false);
    }
  };

  const handleFilePicked = async (file: File | null) => {
    if (!file) return;
    userTouchedFileRef.current = true;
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
      setSelectedTiro(null);
      setSourceMode("file");
      setSourceText(decoded);
      setFileName(file.name);
    } catch {
      setErrorText(say("adminExtractUnreadable"));
    }
  };

  const runExtractionWithSource = async (
    source: { kind: "text"; text: string; fileName?: string } | { kind: "tiro"; id: string; title?: string },
  ) => {
    if (busy || disabled) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setErrorText("");
    setPendingResult(null);

    try {
      const extracted = await extractAdminBroadcastCards(
        {
          source,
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
      setErrorText(mapError(error, source.kind === "tiro"));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setBusy(false);
    }
  };

  const runExtraction = () => {
    if (sourceMode === "tiro" && selectedTiro) {
      void runExtractionWithSource({ kind: "tiro", id: selectedTiro.id, title: selectedTiro.title });
      return;
    }
    if (!sourceText.trim()) return;
    void runExtractionWithSource({
      kind: "text",
      text: sourceText,
      ...(fileName ? { fileName } : {}),
    });
  };

  const pickTiroRecording = (rec: ApiTiroRecording) => {
    setSelectedTiro({ id: rec.id, title: rec.title });
    void runExtractionWithSource({ kind: "tiro", id: rec.id, title: rec.title });
  };

  const cancelExtraction = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
  };

  const filteredRecordings = useMemo(() => {
    const q = tiroFilter.trim().toLowerCase();
    if (!q) return tiroRecordings;
    return tiroRecordings.filter((rec) => rec.title.toLowerCase().includes(q));
  }, [tiroRecordings, tiroFilter]);

  const activeWorkspaceName = useMemo(
    () => tiroWorkspaces.find((ws) => ws.id === tiroWorkspaceId)?.name ?? tiroWorkspaces[0]?.name ?? "",
    [tiroWorkspaces, tiroWorkspaceId],
  );

  const appendExceedsCap = pendingResult
    ? existingCardCount + pendingResult.items.length > MAX_LIST_ITEMS
    : false;

  const isTiroView = tiroAvailable && sourceMode === "tiro";
  const canRun = !disabled && !busy && (isTiroView ? Boolean(selectedTiro) : Boolean(sourceText.trim()));

  return (
    <div className="waka-adm-extract" data-talk-extract>
      {tiroAvailable ? (
        <div className="waka-adm-extract-sources" role="tablist" aria-label={say("adminExtractTab")}>
          <button
            type="button"
            role="tab"
            aria-selected={isTiroView}
            data-act="extract-source-tiro"
            className={
              isTiroView
                ? "waka-adm-extract-source-btn waka-adm-extract-source-btn--tiro"
                : "waka-adm-extract-source-btn"
            }
            disabled={disabled || busy}
            onClick={() => {
              setSourceMode("tiro");
              setErrorText("");
            }}
          >
            <span>{say("adminExtractSourceTiro")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isTiroView}
            data-act="extract-source-file"
            className={
              !isTiroView
                ? "waka-adm-extract-source-btn waka-adm-extract-source-btn--file"
                : "waka-adm-extract-source-btn"
            }
            disabled={disabled || busy}
            onClick={() => {
              userTouchedFileRef.current = true;
              setSourceMode("file");
              setErrorText("");
            }}
          >
            <span>{say("adminExtractSourceFile")}</span>
          </button>
        </div>
      ) : null}

      {isTiroView ? (
        <div className="waka-adm-tiro-panel" data-tiro-picker>
          <div className="waka-adm-tiro-top">
            <p className="waka-adm-card-meta">{say("adminExtractTiroHint")}</p>
            <div className="waka-adm-tiro-top-right">
              {tiroWorkspaces.length === 1 && activeWorkspaceName ? (
                <span className="waka-adm-pill waka-adm-pill--violet" lang={textLang(activeWorkspaceName)}>
                  {activeWorkspaceName}
                </span>
              ) : null}
              <button
                type="button"
                className="waka-adm-btn waka-adm-btn--sm"
                data-act="tiro-refresh"
                disabled={disabled || busy || tiroLoading}
                onClick={() => void loadTiroPicker(tiroWorkspaceId || undefined, true)}
              >
                {say("adminExtractTiroRefresh")}
              </button>
            </div>
          </div>

          <div className="waka-adm-tiro-head">
            {tiroWorkspaces.length > 1 ? (
              <select
                className="waka-adm-input waka-adm-tiro-ws"
                aria-label={say("adminExtractTiroWorkspace")}
                data-tiro-workspace-select
                disabled={tiroLoading || busy}
                value={tiroWorkspaceId}
                onChange={(event) => void loadTiroPicker(event.target.value)}
              >
                {tiroWorkspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name}
                  </option>
                ))}
              </select>
            ) : null}
            <input
              type="search"
              className="waka-adm-input"
              aria-label={say("adminExtractTiroFilter")}
              placeholder={say("adminExtractTiroFilter")}
              data-tiro-filter
              value={tiroFilter}
              onChange={(event) => setTiroFilter(event.target.value)}
            />
          </div>

          {tiroLoading ? (
            <p className="waka-adm-card-meta" role="status" data-tiro-loading>
              {say("adminExtractTiroLoading")}
            </p>
          ) : tiroError ? (
            <div className="waka-adm-tiro-err" role="alert" data-tiro-error>
              <p className="waka-adm-extract-error">{tiroError}</p>
              <button
                type="button"
                className="waka-adm-btn waka-adm-btn--sm"
                data-act="tiro-retry"
                onClick={() => void loadTiroPicker(tiroWorkspaceId || undefined, true)}
              >
                {say("adminExtractTiroRetry")}
              </button>
            </div>
          ) : filteredRecordings.length === 0 ? (
            <div className="waka-adm-tiro-empty" data-tiro-empty>
              <p className="waka-adm-card-meta">{say("adminExtractTiroEmpty")}</p>
              {tiroRecordings.length === 0 ? (
                <p className="waka-adm-card-meta">{say("adminExtractTiroEmptyHint")}</p>
              ) : null}
            </div>
          ) : (
            <ul className="waka-adm-tiro-list" data-tiro-list>
              {filteredRecordings.map((rec) => {
                const dateLabel = formatRecordingDate(rec.recordedAt, locale);
                const mins = rec.seconds && rec.seconds >= 60 ? Math.round(rec.seconds / 60) : null;
                const durLabel = mins ? formatMessage(locale, "adminExtractTiroDurationMin", { count: mins }) : null;
                const meta = [dateLabel, durLabel].filter(Boolean).join(" · ");
                const isSelected = selectedTiro?.id === rec.id;
                return (
                  <li key={rec.id}>
                    <button
                      type="button"
                      className={isSelected ? "waka-adm-tiro-row waka-adm-tiro-row--selected" : "waka-adm-tiro-row"}
                      data-tiro-recording={rec.id}
                      disabled={disabled || busy}
                      onClick={() => pickTiroRecording(rec)}
                    >
                      <span className="waka-adm-tiro-row-title" lang={textLang(rec.title)}>
                        {rec.title}
                      </span>
                      <span className="waka-adm-tiro-row-right">
                        {meta ? <span className="waka-adm-tiro-row-meta">{meta}</span> : null}
                        <span className="waka-adm-pill waka-adm-pill--violet">{say("adminExtractTiroImport")}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {tiroNextCursor && !tiroLoading ? (
            <div className="waka-adm-actions">
              <button
                type="button"
                className="waka-adm-btn waka-adm-btn--sm"
                data-act="tiro-load-more"
                disabled={tiroLoadingMore}
                onClick={() => void loadMoreTiro()}
              >
                {say("adminExtractTiroLoadMore")}
              </button>
            </div>
          ) : null}

          {selectedTiro ? (
            <div className="waka-adm-extract-tools">
              <span className="waka-adm-pill waka-adm-pill--violet" data-extract-tiro-selected>
                <span lang={textLang(selectedTiro.title)}>Tiro · {selectedTiro.title}</span>
                <button
                  type="button"
                  className="waka-adm-extract-clear"
                  aria-label={say("adminExtractClearFile")}
                  disabled={disabled || busy}
                  onClick={() => {
                    setSelectedTiro(null);
                    setErrorText("");
                    setPendingResult(null);
                  }}
                >
                  ×
                </button>
              </span>
            </div>
          ) : null}
        </div>
      ) : (
        <>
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
              userTouchedFileRef.current = true;
              setSelectedTiro(null);
              setSourceText(event.target.value);
              setErrorText("");
              setPendingResult(null);
            }}
          />
        </>
      )}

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

      {!isTiroView || selectedTiro || busy ? (
        <div className="waka-adm-actions">
          {!isTiroView || selectedTiro ? (
            <button
              type="button"
              className="waka-adm-btn waka-adm-btn--primary"
              data-act="extract-run"
              disabled={!canRun}
              onClick={runExtraction}
            >
              {say("adminExtractMakeCards")}
            </button>
          ) : null}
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
      ) : null}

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
