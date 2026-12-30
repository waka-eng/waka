/**
 * Shared paste-first broadcast list editor, live preview, and item-detail
 * controls extracted from `BroadcastComposer.tsx` (goal `admin-console`).
 *
 * Used by BOTH `BroadcastComposer` (single-program list manager) and
 * `AdminSend` (write once, share with 1+ programs).
 */
import type { RefObject } from "react";

import type {
  ApiAuthoredBroadcastList,
  ApiBroadcastCardCheck,
  ApiBroadcastItemInput,
  ApiBroadcastItemKind,
} from "../lib/api/lists";
import { parseBulkPaste } from "../lib/broadcast-lists";
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";

interface DraftItemRow {
  key: string;
  id?: string;
  kind: ApiBroadcastItemKind;
  body: string;
  secondaryText: string;
  attribution: string;
  url: string;
  /** What WAKA could not settle about a card it made from a talk, until somebody has looked. */
  look?: ApiBroadcastCardCheck["look"];
}

export interface BroadcastEditorState {
  id: string | null;
  status: "draft" | "published";
  revision: number;
  title: string;
  intro: string;
  groupMomentId: string;
  items: DraftItemRow[];
}

const MAX_ITEMS = 50;
const MAX_BODY_LEN = 2000;

let rowSeq = 0;
export function nextDraftRowKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `row-${crypto.randomUUID()}`;
  }
  return `row-${Date.now().toString(36)}-${(++rowSeq).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Re-keys restored draft rows so newly added rows can never collide with persisted keys. */
export function rekeyBroadcastEditor(state: BroadcastEditorState): BroadcastEditorState {
  return {
    ...state,
    items: (state.items ?? []).map((row) => ({ ...row, key: nextDraftRowKey() })),
  };
}

export function blankBroadcastEditor(): BroadcastEditorState {
  return {
    id: null,
    status: "draft",
    revision: 1,
    title: "",
    intro: "",
    groupMomentId: "",
    items: [],
  };
}

export function editorFromAuthoredList(list: ApiAuthoredBroadcastList): BroadcastEditorState {
  return {
    id: list.id,
    status: list.status === "published" ? "published" : "draft",
    revision: list.revision,
    title: list.title,
    intro: list.intro ?? "",
    groupMomentId: list.groupMomentId ?? "",
    items: list.items.map((item) => ({
      key: nextDraftRowKey(),
      id: item.id,
      kind: item.kind,
      body: item.body,
      secondaryText: item.secondaryText ?? "",
      attribution: item.attribution ?? "",
      url: item.url ?? "",
    })),
  };
}

export function isBroadcastRowBlank(row: DraftItemRow): boolean {
  return !row.body.trim() && !row.url.trim() && !row.secondaryText.trim() && !row.attribution.trim();
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

function linkHost(url: string): string {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function mergeBroadcastRowsWithBulk(rows: DraftItemRow[], bulkRaw: string): DraftItemRow[] {
  const parsed = parseBulkPaste(bulkRaw);
  if (!parsed.length) return rows;
  const kept = rows.filter((row) => !isBroadcastRowBlank(row));
  const added: DraftItemRow[] = parsed.map((item) => ({
    key: nextDraftRowKey(),
    kind: item.kind,
    body: item.body,
    secondaryText: "",
    attribution: item.attribution ?? "",
    url: item.url ?? "",
  }));
  return [...kept, ...added];
}

export function validateBroadcastItems(
  rows: DraftItemRow[],
  requireAtLeastOne: boolean,
  locale: SupportedLocale,
): { ok: true; items: ApiBroadcastItemInput[] } | { ok: false; message: string } {
  const active = rows.filter((row) => !isBroadcastRowBlank(row));
  if (active.length > MAX_ITEMS) {
    return { ok: false, message: t(locale, "broadcastTooManyItems") };
  }
  if (requireAtLeastOne && active.length === 0) {
    return { ok: false, message: t(locale, "broadcastNeedItems") };
  }
  const out: ApiBroadcastItemInput[] = [];
  for (let i = 0; i < active.length; i++) {
    const row = active[i]!;
    const index = i + 1;
    const body = row.body.trim();
    const url = row.url.trim();
    if (!body) {
      return { ok: false, message: formatMessage(locale, "broadcastEmptyBody", { index }) };
    }
    if (body.length > MAX_BODY_LEN) {
      return { ok: false, message: formatMessage(locale, "broadcastItemTooLong", { index }) };
    }
    if (row.kind === "link") {
      if (!url || !isValidHttpUrl(url)) {
        return { ok: false, message: formatMessage(locale, "broadcastInvalidUrl", { index }) };
      }
      out.push({
        ...(row.id ? { id: row.id } : {}),
        kind: "link",
        body,
        secondaryText: row.secondaryText.trim() || null,
        attribution: row.attribution.trim() || null,
        url,
      });
    } else {
      out.push({
        ...(row.id ? { id: row.id } : {}),
        kind: "text",
        body,
        secondaryText: row.secondaryText.trim() || null,
        attribution: row.attribution.trim() || null,
        url: null,
      });
    }
  }
  return { ok: true, items: out };
}

const LOOK_AT = {
  number: "adminCardLookNumber", speaker: "adminCardLookSpeaker", name: "adminCardLookName", alone: "adminCardLookAlone",
} as const satisfies Record<ApiBroadcastCardCheck["look"][number], MessageKey>;

/** Under a card made from a talk: the line it came from, and what to look at before sharing it. */
function CardOrigin({ locale, origin, look, disabled, onLooked }: {
  locale: SupportedLocale;
  origin?: Pick<ApiBroadcastCardCheck, "quote" | "speaker">;
  look: ApiBroadcastCardCheck["look"];
  disabled: boolean;
  onLooked: () => void;
}): JSX.Element {
  return (
    <div className={look.length > 0 ? "waka-adm-origin waka-adm-origin--look" : "waka-adm-origin"} data-card-origin>
      {origin ? (
        <p className="waka-adm-origin-said">
          <span className="waka-adm-origin-who">{origin.speaker ? <span lang={textLang(origin.speaker)}>{origin.speaker}</span> : t(locale, "adminCardFromTalk")}</span>
          <q lang={textLang(origin.quote)}>{origin.quote}</q>
        </p>
      ) : null}
      {look.length > 0 ? (
        <div className="waka-adm-origin-look">
          <span>{look.map((one) => t(locale, LOOK_AT[one])).join(" ")}</span>
          <button type="button" className="waka-adm-btn waka-adm-btn--sm" data-act="card-looked" disabled={disabled} onClick={onLooked}>
            {t(locale, "adminCardLooked")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function BroadcastEditor({
  locale,
  editor,
  bulkRaw,
  bulkOpen,
  detailsOpen,
  extractOpen = false,
  disabled = false,
  studioMode = false,
  hideInlinePreview = false,
  hideTalkPicker = false,
  moments,
  pasteFieldRef,
  extractPanel = null,
  origins,
  onChangeEditor,
  onChangeBulkRaw,
  onToggleBulk,
  onToggleDetails,
  onToggleExtract,
  onApplyBulk,
}: {
  locale: SupportedLocale;
  editor: BroadcastEditorState;
  bulkRaw: string;
  bulkOpen: boolean;
  detailsOpen: boolean;
  extractOpen?: boolean;
  disabled?: boolean;
  studioMode?: boolean;
  hideInlinePreview?: boolean;
  hideTalkPicker?: boolean;
  moments?: Array<{ id: string; title: string }>;
  pasteFieldRef?: RefObject<HTMLTextAreaElement>;
  extractPanel?: JSX.Element | null;
  /** The line of the talk each card was made from, by row. Held in memory only. */
  origins?: ReadonlyMap<string, Pick<ApiBroadcastCardCheck, "quote" | "speaker">>;
  onChangeEditor: (next: BroadcastEditorState) => void;
  onChangeBulkRaw: (next: string) => void;
  onToggleBulk: () => void;
  onToggleDetails: () => void;
  onToggleExtract?: () => void;
  onApplyBulk: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const bulkPreview = parseBulkPaste(bulkRaw);
  const existingItemCount = editor.items.filter((row) => !isBroadcastRowBlank(row)).length;
  const combinedPreview = mergeBroadcastRowsWithBulk(editor.items, bulkRaw).filter((row) => !isBroadcastRowBlank(row));

  const updateItem = (key: string, patch: Partial<DraftItemRow>) => {
    onChangeEditor({
      ...editor,
      items: editor.items.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    });
  };

  const moveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= editor.items.length) return;
    const copy = [...editor.items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved!);
    onChangeEditor({ ...editor, items: copy });
  };

  const titleField = (
    <input
      className={studioMode ? "waka-adm-input" : "field-input"}
      value={editor.title}
      maxLength={160}
      disabled={disabled}
      aria-label={say("broadcastTitle")}
      placeholder={say("broadcastTitle")}
      lang={textLang(editor.title)}
      onChange={(event) => onChangeEditor({ ...editor, title: event.target.value })}
    />
  );

  const introField = (
    <input
      className={studioMode ? "waka-adm-input" : "field-input"}
      value={editor.intro}
      maxLength={400}
      disabled={disabled}
      aria-label={say("broadcastIntro")}
      placeholder={say("broadcastIntro")}
      lang={textLang(editor.intro)}
      onChange={(event) => onChangeEditor({ ...editor, intro: event.target.value })}
    />
  );

  const cardRowsSection = (
    <div className="waka-bc-items" data-item-details>
      {editor.items.map((row, idx) => (
        <div key={row.key} className={studioMode ? "waka-adm-send-card-row" : "waka-bc-item-row"} data-draft-item={idx}>
          <div className="waka-bc-item-bar">
            {studioMode ? <span className="waka-adm-send-card-num">#{idx + 1}</span> : null}
            <select
              className={studioMode ? "waka-adm-input waka-adm-send-kind-select" : "field-input"}
              disabled={disabled}
              aria-label={say("broadcastKindText")}
              value={row.kind}
              onChange={(event) =>
                updateItem(row.key, {
                  kind: event.target.value as ApiBroadcastItemKind,
                  ...(event.target.value === "text" ? { url: "" } : {}),
                })
              }
            >
              <option value="text">{say("broadcastKindText")}</option>
              <option value="link">{say("broadcastKindLink")}</option>
            </select>
            <div className="waka-adm-send-row-acts">
              <button
                type="button"
                className={studioMode ? "waka-adm-btn waka-adm-btn--sm" : "waka-console-button"}
                disabled={disabled || idx === 0}
                onClick={() => moveItem(idx, -1)}
              >
                {say("broadcastMoveUp")}
              </button>
              <button
                type="button"
                className={studioMode ? "waka-adm-btn waka-adm-btn--sm" : "waka-console-button"}
                disabled={disabled || idx === editor.items.length - 1}
                onClick={() => moveItem(idx, 1)}
              >
                {say("broadcastMoveDown")}
              </button>
              <button
                type="button"
                className={studioMode ? "waka-adm-btn waka-adm-btn--sm waka-adm-btn--ghost" : "waka-console-button"}
                data-act="remove-item"
                disabled={disabled}
                onClick={() =>
                  onChangeEditor({
                    ...editor,
                    items: editor.items.filter((item) => item.key !== row.key),
                  })
                }
              >
                {say("broadcastRemoveItem")}
              </button>
            </div>
          </div>
          <textarea
            className={studioMode ? "waka-adm-textarea" : "waka-bc-textarea"}
            rows={2}
            disabled={disabled}
            value={row.body}
            aria-label={say("broadcastItemBody")}
            placeholder={say("broadcastItemBody")}
            lang={textLang(row.body)}
            onChange={(event) => updateItem(row.key, { body: event.target.value })}
          />
          {origins?.has(row.key) || row.look?.length ? (
            <CardOrigin locale={locale} origin={origins?.get(row.key)} look={row.look ?? []} disabled={disabled} onLooked={() => updateItem(row.key, { look: undefined })} />
          ) : null}
          {row.kind === "link" ? (
            <input
              className={studioMode ? "waka-adm-input" : "field-input"}
              type="url"
              disabled={disabled}
              value={row.url}
              aria-label={say("broadcastItemUrl")}
              placeholder="https://"
              onChange={(event) => updateItem(row.key, { url: event.target.value })}
            />
          ) : null}
          <div className={studioMode ? "waka-adm-grid-2" : "waka-bc-item-meta-fields"}>
            <input
              className={studioMode ? "waka-adm-input" : "field-input"}
              disabled={disabled}
              value={row.secondaryText}
              aria-label={say("broadcastItemSecondary")}
              placeholder={say("broadcastItemSecondary")}
              lang={textLang(row.secondaryText)}
              onChange={(event) => updateItem(row.key, { secondaryText: event.target.value })}
            />
            <input
              className={studioMode ? "waka-adm-input" : "field-input"}
              disabled={disabled}
              value={row.attribution}
              maxLength={160}
              aria-label={say("broadcastItemAttribution")}
              placeholder={say("broadcastItemAttribution")}
              lang={textLang(row.attribution)}
              onChange={(event) => updateItem(row.key, { attribution: event.target.value })}
            />
          </div>
        </div>
      ))}
      <div className="waka-bc-acts">
        <button
          type="button"
          className={studioMode ? "waka-adm-btn" : "waka-console-button"}
          data-act="add-item"
          disabled={disabled}
          onClick={() =>
            onChangeEditor({
              ...editor,
              items: [
                ...editor.items,
                { key: nextDraftRowKey(), kind: "text", body: "", secondaryText: "", attribution: "", url: "" },
              ],
            })
          }
        >
          + {say("broadcastAddItem")}
        </button>
      </div>
    </div>
  );

  if (studioMode) {
    return (
      <div className="waka-adm-send-fields">
        <div className="waka-adm-grid-2">
          <label className="waka-adm-field">
            <span className="waka-adm-field-label">{say("broadcastTitle")}</span>
            {titleField}
          </label>
          <label className="waka-adm-field">
            <span className="waka-adm-field-label">{say("broadcastIntro")}</span>
            {introField}
          </label>
        </div>

        <div className="waka-adm-send-items-block">
          <div className="waka-adm-send-mode-bar">
            <span className="waka-adm-field-label">{say("adminSendItemsLabel")}</span>
            <div className="waka-adm-chips" role="tablist" aria-label={say("adminSendItemsLabel")}>
              {extractPanel && onToggleExtract ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={extractOpen}
                  className={extractOpen ? "waka-adm-chip waka-adm-chip--active waka-adm-chip--violet" : "waka-adm-chip"}
                  data-act="toggle-extract"
                  disabled={disabled}
                  onClick={() => {
                    if (!extractOpen) onToggleExtract();
                  }}
                >
                  {say("adminExtractTab")}
                </button>
              ) : null}
              <button
                type="button"
                role="tab"
                aria-selected={!extractOpen && bulkOpen}
                className={!extractOpen && bulkOpen ? "waka-adm-chip waka-adm-chip--active waka-adm-chip--blue" : "waka-adm-chip"}
                data-act="toggle-bulk"
                disabled={disabled}
                onClick={() => {
                  if (extractOpen || !bulkOpen) onToggleBulk();
                }}
              >
                {say("adminSendModePaste")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={!extractOpen && detailsOpen && !bulkOpen}
                className={!extractOpen && detailsOpen && !bulkOpen ? "waka-adm-chip waka-adm-chip--active waka-adm-chip--amber" : "waka-adm-chip"}
                data-act="toggle-details"
                disabled={disabled}
                onClick={() => {
                  if (extractOpen || bulkOpen || !detailsOpen) onToggleDetails();
                }}
              >
                {formatMessage(locale, "adminSendModeCards", { count: combinedPreview.length })}
              </button>
            </div>
          </div>

          {extractPanel ? <div hidden={!extractOpen}>{extractPanel}</div> : null}

          {extractOpen ? null : bulkOpen ? (
            <div className="waka-bc-paste" data-bulk-paste>
              {existingItemCount > 0 ? (
                <p className="waka-adm-card-meta">
                  {formatMessage(locale, "adminSendPasteAppendHint", { count: existingItemCount })}
                </p>
              ) : null}
              <textarea
                ref={pasteFieldRef}
                className="waka-adm-textarea"
                rows={6}
                disabled={disabled}
                value={bulkRaw}
                aria-label={say("broadcastBulkToggle")}
                placeholder={say("broadcastBulkPlaceholder")}
                onChange={(event) => onChangeBulkRaw(event.target.value)}
              />
              <div className="waka-adm-send-paste-foot">
                {bulkPreview.length > 0 ? (
                  <span className="waka-adm-send-detected" data-paste-detected>
                    <span className="waka-adm-dot waka-adm-dot--emerald" aria-hidden="true" />
                    {formatMessage(locale, "adminSendPasteReady", { count: bulkPreview.length })}
                  </span>
                ) : (
                  <p className="waka-adm-card-meta">{say("adminSendPasteHint")}</p>
                )}
              </div>
            </div>
          ) : (
            cardRowsSection
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {titleField}
      {introField}
      {!hideTalkPicker && moments && moments.length > 0 ? (
        <select
          className="field-input"
          disabled={disabled}
          aria-label={say("broadcastTalk")}
          value={editor.groupMomentId}
          onChange={(event) => onChangeEditor({ ...editor, groupMomentId: event.target.value })}
        >
          <option value="">{say("broadcastTalkNone")}</option>
          {moments.map((moment) => (
            <option key={moment.id} value={moment.id}>
              {moment.title}
            </option>
          ))}
        </select>
      ) : null}

      {editor.status === "published" ? (
        <p className="waka-cohort-saver">{say("broadcastPublishedEditHint")}</p>
      ) : null}

      {bulkOpen ? (
        <div className="waka-bc-paste" data-bulk-paste>
          <textarea
            ref={pasteFieldRef}
            className="waka-bc-textarea"
            rows={5}
            disabled={disabled}
            value={bulkRaw}
            aria-label={say("broadcastBulkToggle")}
            placeholder={say("broadcastBulkPlaceholder")}
            onChange={(event) => onChangeBulkRaw(event.target.value)}
          />
          {bulkPreview.length > 0 ? (
            <div className="waka-bc-acts">
              <button
                type="button"
                className="waka-console-button"
                data-act="apply-bulk"
                disabled={disabled}
                onClick={onApplyBulk}
              >
                {say("broadcastBulkAdd")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {!hideInlinePreview && combinedPreview.length > 0 ? (
        <div className="waka-bc-preview" data-bulk-preview>
          <div className="waka-bc-preview-head">
            <span className="waka-became-what">{say("broadcastPreviewHeading")}</span>
            <span className="waka-cohort-saver">
              {formatMessage(locale, "broadcastPreviewCount", { count: combinedPreview.length })}
            </span>
          </div>
          <ul className="waka-bc-preview-list">
            {combinedPreview.map((item) => (
              <li key={item.key} className="waka-bc-preview-row">
                <p className="waka-bc-preview-quote" lang={textLang(item.body)}>
                  {item.body}
                </p>
                {item.secondaryText ? (
                  <p className="waka-bc-preview-meta" lang={textLang(item.secondaryText)}>
                    {item.secondaryText}
                  </p>
                ) : null}
                {item.attribution || (item.kind === "link" && item.url) ? (
                  <p className="waka-bc-preview-meta">
                    {item.attribution ? item.attribution : null}
                    {item.attribution && item.kind === "link" && item.url ? " · " : null}
                    {item.kind === "link" && item.url ? linkHost(item.url) : null}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="waka-bc-acts">
        <button
          type="button"
          className="waka-console-button"
          data-act="toggle-details"
          disabled={disabled}
          onClick={onToggleDetails}
        >
          {say("broadcastEditDetails")}
        </button>
        <button
          type="button"
          className="waka-console-button"
          data-act="toggle-bulk"
          disabled={disabled}
          onClick={onToggleBulk}
        >
          {say("broadcastBulkToggle")}
        </button>
      </div>

      {detailsOpen ? cardRowsSection : null}
    </>
  );
}
