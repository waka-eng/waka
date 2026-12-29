/**
 * `/admin/c/:groupId/people` — Temporary SNU manual & bulk cohort placement.
 *
 * Strictly separate from `/admin/analytics`: lets a verified, seated admin add
 * one or many existing WAKA accounts into a program by email without user
 * confirmation, review unmatched/unverified/nameless accounts, and remove
 * non-owner seats with a distinct 2-tap confirm. Every read of named members
 * writes a line to the read ledger on the server.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";

import {
  addAdminCohortMembers,
  ADMIN_BULK_ADD_MAX_EMAILS,
  fetchAdminCohortMembers,
  parseBulkEmails,
  removeAdminCohortMember,
  type ApiAdminAddMembersResult,
  type ApiAdminCohortMember,
} from "../../lib/api/admin-members";
import { ApiError } from "../../lib/api/http";
import type { ApiAdminCohort } from "../../lib/api/lists";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { Door } from "../Door";
import { SurfaceHeader } from "../SurfaceHeader";

export function AdminProgramPeople({
  groupId,
  locale,
  onBack,
}: {
  groupId: string;
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const [cohort, setCohort] = useState<ApiAdminCohort | null>(null);
  const [members, setMembers] = useState<ApiAdminCohortMember[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "missing" | "seat_required" | "closed" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);

  const [rawEmails, setRawEmails] = useState("");
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [refreshError, setRefreshError] = useState(false);
  const [result, setResult] = useState<ApiAdminAddMembersResult | null>(null);
  const [copiedUnmatched, setCopiedUnmatched] = useState(false);

  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState("");

  const confirmRef = useRef<HTMLDivElement>(null);
  const addButtonRef = useRef<HTMLButtonElement>(null);
  const confirmRemoveBtnRef = useRef<HTMLButtonElement>(null);
  const removeBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const copiedTimerRef = useRef<number | null>(null);

  const classifyAccessError = (error: unknown): "seat_required" | "closed" | "missing" | null => {
    if (!(error instanceof ApiError)) return null;
    if (error.status === 403) return error.code === "seat_required" ? "seat_required" : "closed";
    if (error.status === 404) return "missing";
    return null;
  };

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const data = await fetchAdminCohortMembers(groupId, signal);
        if (signal?.aborted) return;
        setCohort(data.cohort);
        setMembers(data.members);
        setRefreshError(false);
        setPhase("ready");
      } catch (error) {
        if (signal?.aborted) return;
        const access = classifyAccessError(error);
        setPhase(access ?? "unread");
      }
    },
    [groupId],
  );

  const refreshMembers = useCallback(async () => {
    try {
      const data = await fetchAdminCohortMembers(groupId);
      setCohort(data.cohort);
      setMembers(data.members);
      setRefreshError(false);
    } catch (error) {
      const access = classifyAccessError(error);
      if (access) setPhase(access);
      else setRefreshError(true);
    }
  }, [groupId]);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void load(controller.signal);
    return () => controller.abort();
  }, [load, attempt]);

  useEffect(() => {
    if (confirmBulk) confirmRef.current?.focus();
  }, [confirmBulk]);

  useEffect(() => {
    if (confirmRemoveId) confirmRemoveBtnRef.current?.focus();
  }, [confirmRemoveId]);

  useEffect(
    () => () => {
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    },
    [],
  );

  const parsed = useMemo(() => parseBulkEmails(rawEmails), [rawEmails]);
  const overLimit = parsed.valid.length > ADMIN_BULK_ADD_MAX_EMAILS;

  const formatPeople = (count: number) =>
    count === 1 ? say("adminProgramOnePerson") : formatMessage(locale, "adminProgramPeople", { count });

  const personBadges = (opts: { name: string; verified: boolean }) => {
    const tags: string[] = [];
    if (!opts.verified) tags.push(say("adminMembersUnverified"));
    if (!opts.name.trim()) tags.push(say("adminMembersNoName"));
    return tags;
  };

  const commitAdd = async () => {
    if (busy || parsed.valid.length === 0 || overLimit) return;
    setBusy(true);
    setConfirmBulk(false);
    setErrorText("");
    setCopiedUnmatched(false);
    try {
      const response = await addAdminCohortMembers(groupId, parsed.valid);
      setResult(response);
      setRawEmails("");
      setCohort((current) => (current ? { ...current, people: response.people } : current));
      await refreshMembers();
    } catch (error) {
      const access = classifyAccessError(error);
      if (access) setPhase(access);
      else setErrorText(say("adminMembersAddFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleAddClick = () => {
    if (busy || parsed.valid.length === 0 || overLimit) return;
    setErrorText("");
    if (parsed.valid.length === 1) {
      void commitAdd();
    } else {
      setConfirmBulk(true);
    }
  };

  const handleCancelBulkConfirm = () => {
    setConfirmBulk(false);
    window.requestAnimationFrame(() => addButtonRef.current?.focus());
  };

  const handleRemove = async (profileId: string) => {
    if (removingId) return;
    setRemovingId(profileId);
    setRemoveError("");
    try {
      await removeAdminCohortMember(groupId, profileId);
      setConfirmRemoveId(null);
      await refreshMembers();
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        // Already removed elsewhere — treat as removed and refresh the roster
        setConfirmRemoveId(null);
        await refreshMembers();
      } else if (error instanceof ApiError && error.status === 409) {
        setConfirmRemoveId(null);
        setRemoveError(say("adminMembersOwnerProtected"));
      } else {
        const access = classifyAccessError(error);
        if (access) setPhase(access);
        else setRemoveError(say("adminMembersRemoveFailed"));
      }
    } finally {
      setRemovingId(null);
    }
  };

  const handleCancelRemove = (profileId: string) => {
    setConfirmRemoveId(null);
    window.requestAnimationFrame(() => removeBtnRefs.current.get(profileId)?.focus());
  };

  const copyNotFound = async (emails: readonly string[]) => {
    try {
      await navigator.clipboard.writeText(emails.join("\n"));
      setCopiedUnmatched(true);
      if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedUnmatched(false), 3000);
    } catch {
      setCopiedUnmatched(false);
    }
  };

  if (phase === "closed") {
    return (
      <Door
        lang={locale === "ko-KR" ? "ko" : "en"}
        say={{ key: "admin-closed", line: say("adminHubClosed") }}
        act={
          <Link to="/" className="onb-peb onb-peb--lit" data-act="go-home">
            {say("cohortJoinContinue")}
          </Link>
        }
      />
    );
  }

  if (phase === "seat_required") {
    return (
      <main className="waka-page waka-console" data-admin-people data-seat-required data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}/people`} />
        <h1 className="waka-console-title">{say("adminMembersTitle")}</h1>
        <p className="waka-cohort-saver" role="status">
          {say("adminMembersSeatRequired")}
        </p>
        <Link to={`/admin/c/${groupId}`} className="waka-bc-link-button" data-act="open-program">
          {say("adminMembersBackToProgram")}
        </Link>
      </main>
    );
  }

  if (phase === "missing") {
    return (
      <main className="waka-page waka-console" data-admin-people data-people-missing data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}/people`} />
        <h1 className="waka-console-title">{say("adminMembersTitle")}</h1>
        <p className="waka-cohort-saver">{say("adminMembersMissing")}</p>
        <Link to="/admin/programs" className="waka-bc-link-button">
          {say("adminDoorPrograms")}
        </Link>
      </main>
    );
  }

  if (phase === "unread") {
    return (
      <main className="waka-page waka-console" data-admin-people data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}/people`} />
        <h1 className="waka-console-title">{say("adminMembersTitle")}</h1>
        <p className="waka-cohort-saver" role="status">
          {say("notReached")}
        </p>
        <button type="button" className="waka-console-button" onClick={() => setAttempt((n) => n + 1)}>
          {say("worldRetry")}
        </button>
      </main>
    );
  }

  if (!cohort) {
    return (
      <main className="waka-page waka-console" data-admin-people data-held-scroller>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${groupId}/people`} />
        <h1 className="waka-console-title">{say("adminMembersTitle")}</h1>
      </main>
    );
  }

  return (
    <main className="waka-page waka-console" data-admin-people={cohort.id} data-held-scroller>
      <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={`/admin/c/${cohort.id}/people`} />
      <div>
        <h1 className="waka-console-title" lang={textLang(cohort.name)}>
          {cohort.name}
        </h1>
        <p className="waka-cohort-saver">
          {say("adminMembersTitle")} · {formatPeople(cohort.people)}
        </p>
      </div>

      <p className="waka-cohort-saver" data-members-direct-note>
        {say("adminMembersDirectNote")}
      </p>

      {result ? (
        <section className="waka-console-part" role="status" data-add-result>
          <div className="waka-bc-card waka-add-summary">
            <p className="waka-bc-card-title">
              {formatMessage(locale, "adminMembersResultSummary", {
                added: result.added.length,
                already: result.alreadyIn.length,
                missing: result.notFound.length,
              })}
            </p>

            {result.added.length > 0 ? (
              <div className="waka-add-group" data-result-added>
                <p className="waka-cohort-saver">{say("adminMembersResultAdded")}</p>
                <ul className="waka-send-confirm-list">
                  {result.added.map((person) => {
                    const tags = personBadges(person);
                    return (
                      <li key={person.profileId}>
                        {person.name ? <span lang={textLang(person.name)}>{person.name} · </span> : null}
                        <span>{person.email}</span>
                        {tags.length > 0 ? ` · ${tags.join(" · ")}` : ""}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {result.alreadyIn.length > 0 ? (
              <div className="waka-add-group" data-result-already>
                <p className="waka-cohort-saver">{say("adminMembersResultAlready")}</p>
                <ul className="waka-send-confirm-list">
                  {result.alreadyIn.map((person) => {
                    const tags = personBadges(person);
                    return (
                      <li key={person.profileId}>
                        {person.name ? <span lang={textLang(person.name)}>{person.name} · </span> : null}
                        <span>{person.email}</span>
                        {tags.length > 0 ? ` · ${tags.join(" · ")}` : ""}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}

            {result.notFound.length > 0 ? (
              <div className="waka-add-group" data-result-not-found>
                <p className="waka-bc-error">{say("adminMembersResultMissing")}</p>
                <ul className="waka-send-confirm-list">
                  {result.notFound.map((email) => (
                    <li key={email}>{email}</li>
                  ))}
                </ul>
                <div className="waka-bc-acts">
                  <button
                    type="button"
                    className="waka-console-button"
                    data-act="copy-not-found"
                    onClick={() => void copyNotFound(result.notFound)}
                  >
                    {copiedUnmatched ? say("adminMembersCopiedMissing") : say("adminMembersCopyMissing")}
                  </button>
                </div>
              </div>
            ) : null}

            {result.invalid && result.invalid.length > 0 ? (
              <div className="waka-add-group" data-result-invalid>
                <p className="waka-bc-error">{say("adminMembersResultInvalid")}</p>
                <ul className="waka-send-confirm-list">
                  {result.invalid.map((entry) => (
                    <li key={entry}>{entry}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="waka-console-part" data-add-people>
        <h2 className="waka-became-what">{say("adminMembersAddHeading")}</h2>
        <div className="waka-bc-editor">
          <textarea
            className="waka-bc-textarea"
            rows={5}
            disabled={busy}
            value={rawEmails}
            aria-label={say("adminMembersInputLabel")}
            placeholder={say("adminMembersInputPlaceholder")}
            onChange={(event) => {
              setRawEmails(event.target.value);
              setConfirmBulk(false);
              setErrorText("");
            }}
          />

          {rawEmails.trim() ? (
            <p className="waka-cohort-saver" data-parsed-preview>
              {formatMessage(locale, "adminMembersParsedCount", { count: parsed.valid.length })}
              {parsed.duplicatesRemoved > 0
                ? ` · ${formatMessage(locale, "adminMembersDuplicates", { count: parsed.duplicatesRemoved })}`
                : ""}
            </p>
          ) : null}

          {parsed.invalid.length > 0 ? (
            <p className="waka-bc-error" data-invalid-emails>
              {formatMessage(locale, "adminMembersInvalidList", {
                count: parsed.invalid.length,
                sample: parsed.invalid.slice(0, 5).join(", "),
              })}
            </p>
          ) : null}

          {overLimit ? (
            <p className="waka-bc-error" data-over-limit>
              {formatMessage(locale, "adminMembersOverLimit", { limit: ADMIN_BULK_ADD_MAX_EMAILS })}
            </p>
          ) : null}

          {errorText ? (
            <p className="waka-bc-error" role="alert" data-add-error>
              {errorText}
            </p>
          ) : null}

          {confirmBulk ? (
            <div
              ref={confirmRef}
              tabIndex={-1}
              className="waka-bc-confirm"
              role="group"
              aria-labelledby="add-members-confirm-msg"
              data-add-confirm
            >
              <p id="add-members-confirm-msg" className="waka-bc-error">
                {formatMessage(locale, "adminMembersConfirmBulk", {
                  count: parsed.valid.length,
                  program: cohort.name,
                })}
              </p>
              <div className="waka-bc-acts">
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="confirm-add-members"
                  disabled={busy}
                  onClick={() => void commitAdd()}
                >
                  {busy ? say("adminMembersAdding") : say("adminMembersConfirmAction")}
                </button>
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="cancel-add-members"
                  disabled={busy}
                  onClick={handleCancelBulkConfirm}
                >
                  {say("broadcastCancelEdit")}
                </button>
              </div>
            </div>
          ) : (
            <div className="waka-bc-acts">
              <button
                ref={addButtonRef}
                type="button"
                className="waka-console-button"
                data-act="add-members"
                disabled={busy || parsed.valid.length === 0 || overLimit}
                onClick={handleAddClick}
              >
                {busy
                  ? say("adminMembersAdding")
                  : parsed.valid.length > 0
                    ? formatMessage(locale, "adminMembersAddButtonCount", { count: parsed.valid.length })
                    : say("adminMembersAddButton")}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="waka-console-part" data-program-members>
        <h2 className="waka-became-what">{say("adminMembersCurrentHeading")}</h2>
        {refreshError ? (
          <div className="waka-bc-confirm" role="alert" data-refresh-error>
            <p className="waka-bc-error">{say("adminMembersRefreshFailed")}</p>
            <div className="waka-bc-acts">
              <button type="button" className="waka-console-button" data-act="retry-refresh" onClick={() => void refreshMembers()}>
                {say("worldRetry")}
              </button>
            </div>
          </div>
        ) : null}
        {removeError ? (
          <p className="waka-bc-error" role="alert" data-remove-error>
            {removeError}
          </p>
        ) : null}
        {members.length === 0 ? (
          <p className="waka-cohort-saver">{say("consolePeopleNone")}</p>
        ) : (
          <ul className="waka-send-programs" data-member-list>
            {members.map((member) => {
              const confirming = confirmRemoveId === member.profileId;
              const removing = removingId === member.profileId;
              const displayName = member.name.trim() || member.email;
              const metaParts = [member.email];
              if (member.role === "owner") metaParts.push(say("adminMembersOwnerBadge"));
              else if (!member.consented) metaParts.push(say("adminMembersAddedDirect"));
              if (!member.verified) metaParts.push(say("adminMembersUnverified"));
              if (!member.name.trim()) metaParts.push(say("adminMembersNoName"));
              return (
                <li key={member.profileId} className="waka-member-row" data-member-row={member.profileId}>
                  <div className="waka-member-meta">
                    <span className="waka-member-name" lang={textLang(displayName)}>
                      {displayName}
                    </span>
                    <span className="waka-member-email">{metaParts.join(" · ")}</span>
                  </div>
                  {member.role !== "owner" ? (
                    <div className="waka-bc-acts">
                      {confirming ? (
                        <>
                          <button
                            ref={confirmRemoveBtnRef}
                            type="button"
                            className="waka-console-button"
                            data-act="confirm-remove-member"
                            aria-label={formatMessage(locale, "adminMembersConfirmRemovePersonLabel", { person: displayName })}
                            disabled={removing}
                            onClick={() => void handleRemove(member.profileId)}
                          >
                            {say("adminMembersConfirmRemove")}
                          </button>
                          <button
                            type="button"
                            className="waka-console-button"
                            data-act="cancel-remove-member"
                            disabled={removing}
                            onClick={() => handleCancelRemove(member.profileId)}
                          >
                            {say("broadcastCancelEdit")}
                          </button>
                        </>
                      ) : (
                        <button
                          ref={(node) => {
                            if (node) removeBtnRefs.current.set(member.profileId, node);
                            else removeBtnRefs.current.delete(member.profileId);
                          }}
                          type="button"
                          className="waka-console-button"
                          data-act="remove-member"
                          aria-label={formatMessage(locale, "adminMembersRemovePersonLabel", { person: displayName })}
                          disabled={Boolean(removingId)}
                          onClick={() => {
                            setRemoveError("");
                            setConfirmRemoveId(member.profileId);
                          }}
                        >
                          {say("adminMembersRemove")}
                        </button>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
