/**
 * `/admin/push` — Admin Push Notification Studio.
 *
 * Calm, guided 3-step studio matching `/admin/send`:
 * 1. Choose audience (1+ programs with live reachable phone breakdown, or all
 *    registered mobile users) + optional linked schedule talk/visit context.
 * 2. Write the notification (contextual quick templates, title/body with live
 *    character counters, tap destination, and nothing that turns the night off).
 * 3. Preview on a realistic lock-screen notification card, optionally send a
 *    safe test to your own registered phone, confirm exact reach, and send
 *    idempotently via `POST /api/admin/push/send`.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import {
  fetchAdminPushOverview,
  previewAdminPushAudience,
  sendAdminPush,
  sendAdminSelfTestPush,
  type ApiAdminPushAudience,
  type ApiAdminPushOverview,
  type ApiAdminPushPreview,
  type ApiAdminPushSendRecord,
} from "../../lib/api/admin-push";
import { ApiError } from "../../lib/api/http";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { dateStamp, timeOf } from "../../lib/words";
import { AdminShell } from "./AdminShell";

const MAX_TITLE = 120;
const MAX_BODY = 300;

function makeRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatShortTime(iso: string, locale: SupportedLocale): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const day = dateStamp(ms, locale);
  const clock = timeOf(ms, locale);
  return day && clock ? `${day} · ${clock}` : day || clock || iso;
}

type DestinationKind = "home" | "program" | "talk" | "lists" | "saves";

export function AdminPush({
  locale,
}: {
  locale: SupportedLocale;
  onBack?: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* A number that is held back is never put into a sentence: the sentence without it is said. */
  const phones = (n: { devices: number | null; ios: number | null; android: number | null }) =>
    n.devices === null ? null
      : formatMessage(locale, "adminPushDevicesCount", { count: n.devices })
        + (n.ios === null || n.android === null ? "" : formatMessage(locale, "adminPushByKind", { ios: n.ios, android: n.android }));
  const notSent = (n: number | null) => (n === null ? say("adminPushNotSentHeld") : formatMessage(locale, "adminPushNotSent", { count: n }));
  const wentLine = (one: ApiAdminPushSendRecord) =>
    one.state === "unfinished" ? say("adminPushUnfinished")
      : one.state === "none" ? say("adminPushNone")
        : say("adminPushSent");
  /** The server's own words are for the console, and in English. */
  const whyNot = (error: unknown, otherwise: Parameters<typeof t>[1]) => {
    const code = error instanceof ApiError ? error.code : undefined;
    if (code === "too_few_people") return say("adminPushTooFew");
    if (code === "no_devices") return say("adminPushNoPhones");
    if (code === "platform_unconfigured") return say("adminPushSetupHeading");
    return say(error instanceof ApiError && error.status >= 400 && error.status < 500 ? otherwise : "adminPushNoAnswer");
  };

  const [overview, setOverview] = useState<ApiAdminPushOverview | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "off" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);

  const [audience, setAudience] = useState<ApiAdminPushAudience>("cohorts");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [momentId, setMomentId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [destKind, setDestKind] = useState<DestinationKind>("home");
  /* One request is these words to these people: pressed again after no answer it is the same one, and changed it is another. */
  const request = useRef({ id: "", of: "" });

  const [preview, setPreview] = useState<ApiAdminPushPreview | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [testNotice, setTestNotice] = useState("");
  const [lastSend, setLastSend] = useState<{ duplicate: boolean; record: ApiAdminPushSendRecord } | null>(null);
  const confirmRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const testBusyRef = useRef(false);

  function markDraftEdited() {
    setConfirmOpen(false);
    setErrorText("");
  }

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchAdminPushOverview(controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setOverview(data);
        if (!data.cohortsOn) {
          setAudience("all");
        } else if (data.cohorts.length === 1) {
          setSelectedIds((prev) => (prev.length ? prev : [data.cohorts[0]!.id]));
        }
        setPhase("ready");
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) setPhase("off");
        else if (error instanceof ApiError && (error.status === 401 || error.status === 403)) setPhase("closed");
        else setPhase("unread");
      });
    return () => controller.abort();
  }, [attempt]);

  const singleCohort = useMemo(() => {
    if (!overview || audience !== "cohorts" || selectedIds.length !== 1) return null;
    return overview.cohorts.find((c) => c.id === selectedIds[0]) ?? null;
  }, [overview, audience, selectedIds]);

  const selectedTalk = useMemo(() => {
    if (!singleCohort || !momentId) return null;
    return singleCohort.talks.find((talk) => talk.id === momentId) ?? null;
  }, [singleCohort, momentId]);

  // Clear linked talk if audience changes away from its single cohort.
  useEffect(() => {
    if (!singleCohort) {
      if (momentId) setMomentId("");
      if (destKind === "program" || destKind === "talk") setDestKind("home");
    } else if (momentId && !singleCohort.talks.some((talk) => talk.id === momentId)) {
      setMomentId("");
      if (destKind === "talk") setDestKind("program");
    }
  }, [singleCohort, momentId, destKind]);

  // Live deduplicated reach preview whenever the selection changes.
  useEffect(() => {
    if (phase !== "ready" || !overview) return;
    if (audience === "cohorts" && selectedIds.length === 0) {
      setPreview(null);
      return;
    }
    const controller = new AbortController();
    setPreviewBusy(true);
    setPreviewError(false);
    void previewAdminPushAudience(
      {
        audience,
        ...(audience === "cohorts" ? { groupIds: selectedIds } : {}),
      },
      controller.signal,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setPreview(res);
          setPreviewBusy(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPreview(null);
          setPreviewError(true);
          setPreviewBusy(false);
        }
      });
    return () => controller.abort();
  }, [phase, overview, audience, selectedIds]);

  const deepLinkPath = useMemo(() => {
    if (destKind === "talk" && singleCohort && selectedTalk) {
      return `/together/c/${singleCohort.id}/t/${selectedTalk.id}`;
    }
    if (destKind === "program" && singleCohort) {
      return `/together/c/${singleCohort.id}`;
    }
    if (destKind === "lists") return "/lists/waiting";
    if (destKind === "saves") return "/?open=saves";
    return "/";
  }, [destKind, singleCohort, selectedTalk]);

  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  const audienceReady = audience === "all" || selectedIds.length > 0;
  const messageReady = trimmedTitle.length > 0 && trimmedTitle.length <= MAX_TITLE && trimmedBody.length > 0 && trimmedBody.length <= MAX_BODY;
  const nobodyNow = Boolean(preview?.nobodyNow);
  const canOpenConfirm = audienceReady && messageReady && !sending && !previewBusy && !previewError && Boolean(preview) && !preview?.tooFew && !nobodyNow;

  function toggleCohort(id: string) {
    markDraftEdited();
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((one) => one !== id) : [...prev, id]));
  }

  function applyPreset(kind: "talk" | "list" | "reflect") {
    markDraftEdited();
    if (kind === "talk") {
      if (selectedTalk) {
        setTitle(
          locale === "ko-KR"
            ? `${selectedTalk.title} 곧 시작해요`
            : `${selectedTalk.title} starts soon`,
        );
        setBody(
          locale === "ko-KR"
            ? "들으면서 떠오른 생각이나 질문을 바로 저장해 보세요."
            : "Save any thought or question that catches your ear during the session.",
        );
        setDestKind("talk");
      } else {
        setTitle(locale === "ko-KR" ? "다음 일정이 곧 시작해요" : "Next session starts soon");
        setBody(
          locale === "ko-KR"
            ? "오늘 들은 이야기에서 기억하고 싶은 한 줄을 WAKA에 저장해 보세요."
            : "Open WAKA to save one line from today's session.",
        );
        setDestKind(singleCohort ? "program" : "home");
      }
      return;
    }
    if (kind === "list") {
      setTitle(locale === "ko-KR" ? "새 공유 모음이 도착했어요" : "A new shared list is ready");
      setBody(
        locale === "ko-KR"
          ? "하나씩 살펴보고 마음에 남는 것만 내 공간에 저장해 보세요."
          : "Look through the new cards and save the ones that stay with you.",
      );
      setDestKind("lists");
      return;
    }
    setTitle(locale === "ko-KR" ? "오늘 가장 오래 남은 순간은?" : "What stayed with you today?");
    setBody(
      locale === "ko-KR"
        ? "지나가기 전에 한 문장으로 WAKA에 적어 두세요."
        : "Save one quick sentence in WAKA before the day fades.",
    );
    setDestKind("home");
  }

  function openConfirm() {
    setErrorText("");
    setConfirmOpen(true);
    setTimeout(() => confirmRef.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" }), 20);
  }

  async function handleSend() {
    if (!canOpenConfirm || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setErrorText("");
    try {
      const what = {
        audience,
        ...(audience === "cohorts" ? { groupIds: selectedIds } : {}),
        ...(selectedTalk ? { groupMomentId: selectedTalk.id } : {}),
        title: trimmedTitle,
        body: trimmedBody,
        deepLinkPath,
      };
      const of = JSON.stringify(what);
      if (request.current.of !== of) request.current = { id: makeRequestId(), of };
      const res = await sendAdminPush({ requestId: request.current.id, ...what });
      setLastSend({ duplicate: res.duplicate, record: res.send });
      setConfirmOpen(false);
      request.current = { id: "", of: "" };
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              recent: [res.send, ...prev.recent.filter((r) => r.id !== res.send.id)].slice(0, 25),
            }
          : prev,
      );
    } catch (error) {
      setErrorText(whyNot(error, "adminPushSendError"));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  async function handleSelfTest() {
    if (testBusyRef.current) return;
    testBusyRef.current = true;
    setTestBusy(true);
    setTestNotice("");
    setErrorText("");
    try {
      const res = await sendAdminSelfTestPush({
        ...(trimmedTitle ? { title: trimmedTitle } : {}),
        ...(trimmedBody ? { body: trimmedBody } : {}),
        deepLinkPath,
      });
      setTestNotice(
        formatMessage(locale, "adminPushSelfTestDone", {
          delivered: res.deliveredDevices,
          total: res.targetedDevices,
        }),
      );
    } catch (error) {
      const why = whyNot(error, "adminPushSelfTestError");
      setErrorText(why === say("adminPushNoAnswer") ? say("adminPushSelfTestError") : why);
    } finally {
      testBusyRef.current = false;
      setTestBusy(false);
    }
  }

  function resetComposer() {
    setTitle("");
    setBody("");
    setLastSend(null);
    setConfirmOpen(false);
    setErrorText("");
    setTestNotice("");
    request.current = { id: "", of: "" };
  }

  const iosReady = Boolean(overview?.delivery.ios.configured);
  const androidReady = Boolean(overview?.delivery.android.configured);

  return (
    <AdminShell
      locale={locale}
      activeNav="push"
      cohortsOn={overview?.cohortsOn}
      dataAttr={{ "data-admin-push": true }}
    >
      {phase === "loading" ? (
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminPushTitle")}</h1>
          <p className="waka-adm-sub">{say("loading")}</p>
        </div>
      ) : phase === "off" || phase === "closed" ? (
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminPushTitle")}</h1>
          <p className="waka-adm-sub">{say("adminHubClosed")}</p>
        </div>
      ) : phase === "unread" || !overview ? (
        <div className="waka-adm-card">
          <h1 className="waka-adm-title">{say("adminPushTitle")}</h1>
          <p className="waka-adm-sub">{say("adminPushLoadError")}</p>
          <div className="waka-adm-actions">
            <button type="button" className="waka-adm-btn" onClick={() => setAttempt((n) => n + 1)}>
              {say("adminPushRetry")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="waka-adm-topbar">
            <div>
              <h1 className="waka-adm-title">{say("adminPushTitle")}</h1>
              <p className="waka-adm-sub">{say("adminPushSubtitle")}</p>
            </div>
            <div className="waka-adm-push-status-pills" data-push-delivery-status>
              <span
                className={`waka-adm-fresh-pill ${iosReady ? "waka-adm-push-pill--ready" : "waka-adm-push-pill--setup"}`}
                data-platform-status="ios"
              >
                <span className={`waka-adm-dot ${iosReady ? "waka-adm-dot--emerald" : "waka-adm-dot--amber"}`} aria-hidden="true" />
                {iosReady
                  ? overview.delivery.ios.sandbox
                    ? say("adminPushIosSandbox")
                    : say("adminPushIosReady")
                  : say("adminPushIosSetup")}
              </span>
              <span
                className={`waka-adm-fresh-pill ${androidReady ? "waka-adm-push-pill--ready" : "waka-adm-push-pill--setup"}`}
                data-platform-status="android"
              >
                <span className={`waka-adm-dot ${androidReady ? "waka-adm-dot--emerald" : "waka-adm-dot--amber"}`} aria-hidden="true" />
                {androidReady ? say("adminPushAndroidReady") : say("adminPushAndroidSetup")}
              </span>
              {overview.totals.totalDevices === null ? null : (
                <span className="waka-adm-fresh-pill" data-push-total-devices>
                  {phones({ devices: overview.totals.totalDevices, ios: overview.totals.iosDevices, android: overview.totals.androidDevices })}
                </span>
              )}
            </div>
          </div>

          {!iosReady && !androidReady ? (
            <div className="waka-adm-card waka-adm-card--amber" role="status" data-push-setup-banner>
              <p className="waka-adm-card-title">{say("adminPushSetupHeading")}</p>
              <p className="waka-adm-card-meta">{say("adminPushSetupHint")}</p>
            </div>
          ) : null}

          {lastSend ? (
            <section className={`waka-adm-card ${lastSend.record.state === "sent" ? "waka-adm-card--emerald" : "waka-adm-card--amber"}`} role="status" data-push-sent-banner>
              <div className="waka-adm-step-head">
                <div className="waka-adm-step-title-group">
                  {lastSend.record.state === "sent" ? <span className="waka-adm-step-badge waka-adm-step-badge--done" aria-hidden="true">✓</span> : null}
                  <div>
                    <p className="waka-adm-step-title">
                      {wentLine(lastSend.record)}
                    </p>
                    <p className="waka-adm-card-meta">
                      {lastSend.record.title}
                      {lastSend.record.state === "unfinished" ? "" : ` · ${notSent(lastSend.record.notSentNow)}`}
                    </p>
                  </div>
                </div>
                <button type="button" className="waka-adm-btn waka-adm-btn--sm" onClick={resetComposer}>
                  {say("adminPushSendAnother")}
                </button>
              </div>
            </section>
          ) : null}

          <div className="waka-adm-bc-split">
            <div className="waka-adm-stack">
              {/* Step 1: Audience */}
              <section className="waka-adm-card" data-push-step="audience">
                <div className="waka-adm-step-head">
                  <div className="waka-adm-step-title-group">
                    <span className={`waka-adm-step-badge${audienceReady ? " waka-adm-step-badge--done" : ""}`}>
                      {audienceReady ? "✓" : "1"}
                    </span>
                    <div>
                      <h2 className="waka-adm-step-title">{say("adminPushStepAudience")}</h2>
                      <p className="waka-adm-card-meta">{say("adminPushStepAudienceHint")}</p>
                    </div>
                  </div>
                  {overview.cohortsOn ? (
                    <div className="waka-adm-chips" role="tablist" aria-label={say("adminPushStepAudience")}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={audience === "cohorts"}
                        className={`waka-adm-chip${audience === "cohorts" ? " waka-adm-chip--active" : ""}`}
                        data-audience-mode="cohorts"
                        onClick={() => {
                          setAudience("cohorts");
                          markDraftEdited();
                        }}
                      >
                        {say("adminPushAudiencePrograms")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={audience === "all"}
                        className={`waka-adm-chip${audience === "all" ? " waka-adm-chip--active" : ""}`}
                        data-audience-mode="all"
                        onClick={() => {
                          setAudience("all");
                          markDraftEdited();
                        }}
                      >
                        {say("adminPushAudienceAll")}
                      </button>
                    </div>
                  ) : null}
                </div>

                {audience === "cohorts" ? (
                  overview.cohorts.length === 0 ? (
                    <p className="waka-adm-card-meta">{say("adminProgramNone")}</p>
                  ) : (
                    <>
                      <ul className="waka-adm-send-cohorts" data-push-cohorts>
                        {overview.cohorts.map((cohort) => {
                          const checked = selectedIds.includes(cohort.id);
                          return (
                            <li key={cohort.id}>
                              <label
                                className={`waka-adm-send-cohort${checked ? " waka-adm-send-cohort--on" : ""}`}
                                data-push-cohort={cohort.id}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleCohort(cohort.id)}
                                />
                                <span className="waka-adm-push-cohort-body">
                                  <span className="waka-adm-push-cohort-name" lang={textLang(cohort.name)}>
                                    {cohort.name}
                                  </span>
                                  <span className="waka-adm-card-meta">
                                    {[
                                      cohort.people === null ? null : formatMessage(locale, "adminPushCohortPeople", { people: cohort.people }),
                                      phones({ devices: cohort.totalDevices, ios: null, android: null }) ?? say("adminPushFewReached"),
                                    ].filter(Boolean).join(" · ")}
                                  </span>
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>

                      {singleCohort && singleCohort.talks.length > 0 ? (
                        <div className="waka-adm-send-talk-row waka-adm-field">
                          <label className="waka-adm-field-label" htmlFor="push-moment-select">
                            {say("adminPushLinkTalk")}
                          </label>
                          <select
                            id="push-moment-select"
                            className="waka-adm-select"
                            value={momentId}
                            onChange={(e) => {
                              const next = e.target.value;
                              setMomentId(next);
                              if (next) setDestKind("talk");
                              else if (destKind === "talk") setDestKind("program");
                              markDraftEdited();
                            }}
                          >
                            <option value="">{say("adminPushNoTalk")}</option>
                            {singleCohort.talks.map((talk) => (
                              <option key={talk.id} value={talk.id}>
                                {talk.title}
                                {talk.speaker ? ` · ${talk.speaker}` : ""} ({formatShortTime(talk.startsAt, locale)})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </>
                  )
                ) : (
                  <p className="waka-adm-card-meta">
                    {overview.totals.reachablePeople === null ? say("adminPushReachEverybody") : formatMessage(locale, "adminPushAudienceAllNote", { people: overview.totals.reachablePeople })}
                  </p>
                )}
              </section>

              {/* Step 2: Message & Context */}
              <section className="waka-adm-card" data-push-step="message">
                <div className="waka-adm-step-head">
                  <div className="waka-adm-step-title-group">
                    <span className={`waka-adm-step-badge${messageReady ? " waka-adm-step-badge--done" : ""}`}>
                      {messageReady ? "✓" : "2"}
                    </span>
                    <div>
                      <h2 className="waka-adm-step-title">{say("adminPushStepMessage")}</h2>
                      <p className="waka-adm-card-meta">{say("adminPushStepMessageHint")}</p>
                    </div>
                  </div>
                </div>

                <div className="waka-adm-chips" aria-label={say("adminPushPresetsLabel")}>
                  <button
                    type="button"
                    className="waka-adm-chip"
                    data-push-preset="talk"
                    onClick={() => applyPreset("talk")}
                  >
                    {say("adminPushPresetTalk")}
                  </button>
                  <button
                    type="button"
                    className="waka-adm-chip"
                    data-push-preset="list"
                    onClick={() => applyPreset("list")}
                  >
                    {say("adminPushPresetList")}
                  </button>
                  <button
                    type="button"
                    className="waka-adm-chip"
                    data-push-preset="reflect"
                    onClick={() => applyPreset("reflect")}
                  >
                    {say("adminPushPresetReflect")}
                  </button>
                </div>

                <div className="waka-adm-send-fields">
                  <div className="waka-adm-field">
                    <div className="waka-adm-push-label-row">
                      <label className="waka-adm-field-label" htmlFor="push-title-input">
                        {say("adminPushFieldTitle")}
                      </label>
                      <span className="waka-adm-push-counter" aria-live="polite">
                        {trimmedTitle.length}/{MAX_TITLE}
                      </span>
                    </div>
                    <input
                      id="push-title-input"
                      name="pushTitle"
                      type="text"
                      autoComplete="off"
                      className="waka-adm-input"
                      maxLength={MAX_TITLE}
                      value={title}
                      placeholder={say("adminPushTitlePlaceholder")}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        markDraftEdited();
                      }}
                    />
                  </div>

                  <div className="waka-adm-field">
                    <div className="waka-adm-push-label-row">
                      <label className="waka-adm-field-label" htmlFor="push-body-input">
                        {say("adminPushFieldBody")}
                      </label>
                      <span className="waka-adm-push-counter" aria-live="polite">
                        {trimmedBody.length}/{MAX_BODY}
                      </span>
                    </div>
                    <textarea
                      id="push-body-input"
                      name="pushBody"
                      autoComplete="off"
                      className="waka-adm-input waka-adm-push-textarea"
                      rows={3}
                      maxLength={MAX_BODY}
                      value={body}
                      placeholder={say("adminPushBodyPlaceholder")}
                      onChange={(e) => {
                        setBody(e.target.value);
                        markDraftEdited();
                      }}
                    />
                  </div>

                  <div className="waka-adm-field">
                    <label className="waka-adm-field-label" htmlFor="push-dest-select">
                      {say("adminPushDestinationLabel")}
                    </label>
                    <select
                      id="push-dest-select"
                      className="waka-adm-select"
                      value={destKind}
                      onChange={(e) => {
                        setDestKind(e.target.value as DestinationKind);
                        markDraftEdited();
                      }}
                    >
                      <option value="home">{say("adminPushDestHome")}</option>
                      {singleCohort ? (
                        <option value="program">{say("adminPushDestProgram")}</option>
                      ) : null}
                      {singleCohort && selectedTalk ? (
                        <option value="talk">{say("adminPushDestTalk")}</option>
                      ) : null}
                      <option value="lists">{say("adminPushDestLists")}</option>
                      <option value="saves">{say("adminPushDestSaves")}</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* Step 3: Test & Send */}
              <section className="waka-adm-card" data-push-step="send">
                <div className="waka-adm-step-head">
                  <div className="waka-adm-step-title-group">
                    <span className="waka-adm-step-badge">3</span>
                    <div>
                      <h2 className="waka-adm-step-title">{say("adminPushStepSend")}</h2>
                      <p className="waka-adm-card-meta" data-push-reach-line aria-live="polite">
                        {previewBusy
                          ? say("loading")
                          : previewError
                            ? say("adminPushLoadError")
                          : preview?.tooFew
                            ? say("adminPushTooFew")
                            : nobodyNow
                              ? say("adminPushNobodyNow")
                              : preview?.targetedProfiles
                                ? [
                                    formatMessage(locale, "adminPushReachSummary", { people: preview.targetedProfiles }),
                                    phones({ devices: preview.targetedDevices, ios: preview.iosDevices, android: preview.androidDevices }),
                                    notSent(preview.notSentNow),
                                  ].filter(Boolean).join(" · ")
                                : preview
                                  ? say(audience === "all" ? "adminPushReachEverybody" : "adminPushReachChosen")
                                  : ""}
                      </p>
                      <p className="waka-adm-card-meta">{say("adminPushHeldNote")}</p>
                    </div>
                  </div>
                </div>

                {errorText ? (
                  <p className="waka-adm-inline-alert" role="alert" data-push-error>
                    {errorText}
                  </p>
                ) : null}

                {testNotice ? (
                  <p className="waka-adm-push-test-ok" role="status" data-push-test-ok>
                    {testNotice}
                  </p>
                ) : null}

                {confirmOpen ? (
                  <div ref={confirmRef} className="waka-adm-push-confirm" data-push-confirm>
                    <p className="waka-adm-step-title">
                      {preview?.targetedProfiles ? formatMessage(locale, "adminPushConfirmPrompt", { people: preview.targetedProfiles }) : say("adminPushConfirmPlain")}
                    </p>
                    <p className="waka-adm-card-meta">{say("adminPushConfirmHint")}</p>
                    <div className="waka-adm-actions">
                      <button
                        type="button"
                        className="waka-adm-btn waka-adm-btn--primary"
                        data-act="confirm-send-push"
                        disabled={sending}
                        onClick={() => void handleSend()}
                      >
                        {sending ? say("adminPushSending") : say("adminPushConfirmAction")}
                      </button>
                      <button
                        type="button"
                        className="waka-adm-btn waka-adm-btn--ghost"
                        disabled={sending}
                        onClick={() => setConfirmOpen(false)}
                      >
                        {say("listAddLineCancel")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="waka-adm-actions">
                    <button
                      type="button"
                      className="waka-adm-btn waka-adm-btn--primary"
                      data-act="review-send-push"
                      disabled={!canOpenConfirm}
                      onClick={openConfirm}
                    >
                      {say("adminPushReviewButton")}
                    </button>
                    <button
                      type="button"
                      className="waka-adm-btn"
                      data-act="self-test-push"
                      disabled={testBusy || overview.myDevices.total === 0}
                      onClick={() => void handleSelfTest()}
                    >
                      {testBusy
                        ? say("adminPushSending")
                        : overview.myDevices.total > 0
                          ? formatMessage(locale, "adminPushSelfTestButton", {
                              count: overview.myDevices.total,
                            })
                          : say("adminPushSelfTestNoDevice")}
                    </button>
                  </div>
                )}
              </section>
            </div>

            {/* Right Rail: Live Lock-Screen Preview & Recent Sends */}
            <aside className="waka-adm-stack waka-adm-phone-wrap">
              <section className="waka-adm-card" data-push-preview>
                <div className="waka-adm-card-head">
                  <h2 className="waka-adm-card-title">{say("adminPushPreviewHeading")}</h2>
                  <span className="waka-adm-badge">{deepLinkPath}</span>
                </div>
                <div className="waka-adm-push-lockscreen" aria-label={say("adminPushPreviewHeading")}>
                  <div className="waka-adm-push-banner">
                    <div className="waka-adm-push-banner-head">
                      <span className="waka-adm-push-app-icon" aria-hidden="true" />
                      <span className="waka-adm-push-app-name" translate="no">WAKA</span>
                      <span className="waka-adm-push-banner-time">{say("adminPushPreviewNow")}</span>
                    </div>
                    <p
                      className="waka-adm-push-banner-title"
                      lang={trimmedTitle ? textLang(trimmedTitle) : undefined}
                    >
                      {trimmedTitle || say("adminPushTitlePlaceholder")}
                    </p>
                    <p
                      className="waka-adm-push-banner-body"
                      lang={trimmedBody ? textLang(trimmedBody) : undefined}
                    >
                      {trimmedBody || say("adminPushBodyPlaceholder")}
                    </p>
                  </div>
                </div>
              </section>

              <section className="waka-adm-card" data-push-history>
                <div className="waka-adm-card-head">
                  <h2 className="waka-adm-card-title">{say("adminPushHistoryHeading")}</h2>
                  <span className="waka-adm-badge">{overview.recent.length}</span>
                </div>
                {overview.recent.length === 0 ? (
                  <p className="waka-adm-card-meta">{say("adminPushHistoryEmpty")}</p>
                ) : (
                  <ul className="waka-adm-push-history-list">
                    {overview.recent.map((item) => (
                      <li key={item.id} className="waka-adm-push-history-item" data-push-history-item={item.id}>
                        <div className="waka-adm-push-history-top">
                          <strong className="waka-adm-push-history-title" lang={textLang(item.title)}>
                            {item.title}
                          </strong>
                          <span className="waka-adm-card-meta">{formatShortTime(item.createdAt, locale)}</span>
                        </div>
                        <p className="waka-adm-push-history-body" lang={textLang(item.body)}>
                          {item.body}
                        </p>
                        <div className="waka-adm-push-history-meta">
                          <span className="waka-adm-badge">
                            {item.audience === "all"
                              ? say("adminPushAudienceAll")
                              : item.cohortNames.join(", ")}
                          </span>
                          {item.momentTitle ? (
                            <span className="waka-adm-badge">{item.momentTitle}</span>
                          ) : null}
                          <span className="waka-adm-card-meta">
                            {wentLine(item)}{item.state === "unfinished" ? "" : ` ${notSent(item.notSentNow)}`}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </aside>
          </div>
        </>
      )}
    </AdminShell>
  );
}
