/**
 * `/cohort-console/c/:groupId/pods` — Three-step pod workflow:
 *   1. Propose (disabled below 4 waiting students; explains what proposing does)
 *   2. Review (read-first cards with Change / Approve / Reject; Approve disabled outside 2..8)
 *   3. Something to make together (shown once a pod is approved; explains no-preview delivery)
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { useAgainByItself } from "../../lib/again-by-itself";
import {
  decidePodProposal,
  proposePods,
  readPodReview,
  writePodSteps,
  type ApiPodPerson,
  type ApiPodProposal,
  type ApiPodReview,
} from "../../lib/api/cohorts";
import { formatMessage, t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { useConsoleBase } from "./console-base";
import { ConsoleFrame } from "./ConsoleFrame";

const MIN_WAITING_TO_PROPOSE = 4;
const MIN_POD_MEMBERS = 2;
const MAX_POD_MEMBERS = 8;

function ProposalCard({
  proposal,
  waiting,
  locale,
  onDecide,
}: {
  proposal: ApiPodProposal;
  waiting: ApiPodPerson[];
  locale: SupportedLocale;
  onDecide: (decision: { approve: boolean; line?: string | null; members?: string[] }) => Promise<void>;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [editing, setEditing] = useState(false);
  const [members, setMembers] = useState<ApiPodPerson[]>(proposal.members);
  const [line, setLine] = useState(proposal.line ?? "");
  const [pickId, setPickId] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const readMap = new Map(proposal.trace.members.map((m) => [m.profileId, m]));
  const addable = waiting.filter((person) => !members.some((m) => m.profileId === person.profileId));
  const selectedId = addable.some((p) => p.profileId === pickId) ? pickId : addable[0]?.profileId ?? "";
  const canApprove = members.length >= MIN_POD_MEMBERS && members.length <= MAX_POD_MEMBERS;

  const submit = async (decision: { approve: boolean; line?: string | null; members?: string[] }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await onDecide(decision);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <li className="waka-bc-card waka-console-pod" data-proposal={proposal.id} data-status={proposal.status}>
      {!editing ? (
        <p className="waka-console-pod-names" data-proposal-names>
          {members.map((person, index) => (
            <span key={person.profileId}>
              {index > 0 ? ", " : ""}
              <span lang={textLang(person.name)}>{person.name}</span>
            </span>
          ))}
        </p>
      ) : (
        <div className="waka-console-part" data-proposal-edit>
          <ul className="waka-console-list">
            {members.map((person) => (
              <li key={person.profileId} className="waka-console-row">
                <span lang={textLang(person.name)}>{person.name}</span>
                {person.city ? (
                  <span className="waka-cohort-saver" lang={textLang(person.city)}>
                    {person.city}
                  </span>
                ) : null}
                <span className="waka-cohort-saver" data-read>
                  {say("consoleRead")} {readMap.get(person.profileId)?.cohortSaves.length ?? 0}
                </span>
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="take-member-out"
                  disabled={busy}
                  onClick={() => setMembers((now) => now.filter((m) => m.profileId !== person.profileId))}
                >
                  {say("consoleRemoveMember")}
                </button>
              </li>
            ))}
          </ul>

          {addable.length > 0 ? (
            <div className="waka-console-row">
              <select
                className="field-input"
                aria-label={say("consoleAddMember")}
                data-act="add-member-select"
                value={selectedId}
                onChange={(event) => setPickId(event.target.value)}
              >
                {addable.map((person) => (
                  <option key={person.profileId} value={person.profileId}>
                    {person.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="waka-console-button"
                data-act="add-member"
                disabled={busy || !selectedId}
                onClick={() => {
                  const chosen = addable.find((person) => person.profileId === selectedId);
                  if (chosen) setMembers((now) => [...now, chosen]);
                }}
              >
                {say("consoleAddMember")}
              </button>
            </div>
          ) : null}

          <label className="waka-console-field">
            <span>{say("consoleLine")}</span>
            <input
              className="field-input"
              value={line}
              maxLength={200}
              placeholder={say("consoleLine")}
              lang={textLang(line)}
              onChange={(event) => setLine(event.target.value)}
            />
          </label>
        </div>
      )}

      {proposal.why?.words.length ? (
        <div className="waka-console-why" data-why>
          <span className="waka-became-what">{say("consoleWhy")}</span>
          <p className="waka-cohort-saver" data-why-words>
            {proposal.why.words.map((word) => (
              <span key={word} lang={textLang(word)}>
                {word}
              </span>
            ))}
          </p>
          <ul className="waka-console-list">
            {proposal.why.saves.map((row) => (
              <li key={row.inspirationId} data-why-save lang={textLang(row.text)}>
                {row.text}
                <span className="waka-cohort-saver">
                  {" "}
                  · {proposal.members.find((m) => m.profileId === row.profileId)?.name ?? ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="waka-console-row">
        <button
          type="button"
          className="waka-console-button"
          data-act="approve"
          aria-busy={busy || undefined}
          disabled={busy || !canApprove}
          onClick={() =>
            void submit({
              approve: true,
              line: line.trim() || null,
              members: members.map((m) => m.profileId),
            })
          }
        >
          {say("consoleApprove")}
        </button>
        <button
          type="button"
          className="waka-console-button"
          data-act="edit-proposal"
          disabled={busy}
          onClick={() => setEditing((was) => !was)}
        >
          {say(editing ? "consolePodDoneEditing" : "consolePodChange")}
        </button>
        <button
          type="button"
          className="waka-console-button"
          data-act="reject"
          aria-busy={busy || undefined}
          disabled={busy}
          onClick={() => void submit({ approve: false })}
        >
          {say("consoleReject")}
        </button>
      </div>
    </li>
  );
}

export function ConsolePods({
  cohortId,
  programName,
  locale,
  onBack,
}: {
  cohortId: string;
  programName: string;
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { base } = useConsoleBase(cohortId);
  const [review, setReview] = useState<ApiPodReview | null>(null);
  const [unread, setUnread] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [podSaid, setPodSaid] = useState(false);
  const [stepSaid, setStepSaid] = useState<"" | "asked" | "none" | "failed">("");

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const read = await readPodReview(cohortId, signal);
        if (signal?.aborted) return;
        setReview(read);
        setUnread(false);
      } catch {
        if (!signal?.aborted) setUnread(true);
      }
    },
    [cohortId],
  );

  useEffect(() => {
    const controller = new AbortController();
    setReview(null);
    setUnread(false);
    setPodSaid(false);
    setStepSaid("");
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useAgainByItself(unread, () => load());

  const undecided = review ? review.proposals.filter((p) => p.status === "proposed") : [];
  const approved = review ? review.proposals.filter((p) => p.status === "approved") : [];
  const waiting = review?.waiting ?? [];

  /* Students who want a pod and aren't in an approved one yet (waiting + undecided drafts). */
  const poolCount = new Set([
    ...waiting.map((p) => p.profileId),
    ...undecided.flatMap((p) => p.members.map((m) => m.profileId)),
  ]).size;
  const canPropose = poolCount >= MIN_WAITING_TO_PROPOSE;

  const handlePropose = async () => {
    if (busyRef.current || !canPropose) return;
    busyRef.current = true;
    setBusy(true);
    setPodSaid(false);
    try {
      setReview(await proposePods(cohortId));
    } catch {
      setPodSaid(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleDecide = async (
    proposalId: string,
    decision: { approve: boolean; line?: string | null; members?: string[] },
  ) => {
    setPodSaid(false);
    try {
      setReview(await decidePodProposal(cohortId, proposalId, decision));
    } catch {
      setPodSaid(true);
    }
  };

  const handleWriteSteps = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setStepSaid("");
    try {
      const result = await writePodSteps(cohortId);
      setStepSaid(result.asked > 0 ? "asked" : "none");
    } catch {
      setStepSaid("failed");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <ConsoleFrame
      locale={locale}
      programName={programName}
      back={{ kind: "back", onBack }}
      gesture={`${base}/pods`}
    >
      <h1 className="waka-console-title">{say("consolePods")}</h1>
      <p className="waka-cohort-saver">{say("consolePodsIntro")}</p>

      {unread ? (
        <p className="waka-cohort-saver" role="status">
          {say("worldReadsItself")}
        </p>
      ) : !review ? null : (
        <>
          <section className="waka-console-part" data-pod-step="1">
            <h2 className="waka-became-what">{say("consolePodsStep1Title")}</h2>
            {canPropose ? (
              <p className="waka-cohort-saver">
                {formatMessage(locale, "consolePodsPoolCount", { count: poolCount })}
              </p>
            ) : (
              <p className="waka-cohort-saver" data-pods-too-few>
                {formatMessage(locale, "consolePodsTooFew", { count: poolCount })}
              </p>
            )}
            <p className="waka-cohort-saver">
              {undecided.length > 0
                ? formatMessage(locale, "consolePodsProposeAgain", { count: undecided.length })
                : say("consolePodsStep1Explain")}
            </p>
            <div className="waka-console-row">
              <button
                type="button"
                className="waka-console-button"
                data-act="propose"
                aria-busy={busy || undefined}
                disabled={busy || !canPropose}
                onClick={() => void handlePropose()}
              >
                {say("consolePropose")}
              </button>
            </div>
          </section>

          {undecided.length > 0 ? (
            <section className="waka-console-part" data-pod-step="2">
              <div className="waka-bc-head">
                <h2 className="waka-became-what">{say("consolePodsStep2Title")}</h2>
                <span className="waka-cohort-saver">
                  {formatMessage(locale, "consolePodsToDecide", { count: undecided.length })}
                </span>
              </div>
              <ul className="waka-bc-list">
                {undecided.map((proposal) => (
                  <ProposalCard
                    key={proposal.id}
                    proposal={proposal}
                    waiting={waiting}
                    locale={locale}
                    onDecide={(decision) => handleDecide(proposal.id, decision)}
                  />
                ))}
              </ul>
              <p className="waka-cohort-saver">{say("consolePodsStep2Explain")}</p>
            </section>
          ) : null}

          {podSaid ? (
            <p className="waka-bc-error" role="alert" data-pod-said>
              {say("consolePodNotChanged")}
            </p>
          ) : null}

          {approved.length > 0 ? (
            <section className="waka-console-part" data-pod-step="3">
              <h2 className="waka-became-what">{say("consolePodsStep3Title")}</h2>
              <p className="waka-cohort-saver">{say("consolePodsStep3Explain")}</p>
              <div className="waka-console-row">
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="write-steps"
                  aria-busy={busy || undefined}
                  disabled={busy}
                  onClick={() => void handleWriteSteps()}
                >
                  {say("consoleStepsWrite")}
                </button>
              </div>
              {stepSaid ? (
                <p className="waka-cohort-saver" role="status" data-steps-said>
                  {say(
                    stepSaid === "asked"
                      ? "consoleStepsAsked"
                      : stepSaid === "failed"
                        ? "consoleStepsFailed"
                        : "consoleStepsNone",
                  )}
                </p>
              ) : null}
            </section>
          ) : null}

          {approved.length > 0 ? (
            <section className="waka-console-part" data-approved-pods>
              <h2 className="waka-became-what">
                {formatMessage(locale, "consolePodsApprovedHeading", { count: approved.length })}
              </h2>
              <ul className="waka-console-list">
                {approved.map((pod) => (
                  <li key={pod.id} className="waka-console-part" data-approved-pod={pod.id}>
                    <span className="waka-console-pod-names">
                      {pod.members.map((m) => m.name).join(", ")}
                    </span>
                    {pod.line ? (
                      <span className="waka-cohort-saver" data-decided lang={textLang(pod.line)}>
                        {say("consoleApproved")} · {pod.line}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {waiting.length > 0 ? (
            <section className="waka-console-part" data-waiting>
              <h2 className="waka-became-what">
                {formatMessage(locale, "consolePodsWaitingHeading", { count: waiting.length })}
              </h2>
              <ul className="waka-console-list">
                {waiting.map((person) => (
                  <li key={person.profileId} className="waka-console-row">
                    <span lang={textLang(person.name)}>{person.name}</span>
                    {person.city ? (
                      <span className="waka-cohort-saver" lang={textLang(person.city)}>
                        {person.city}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </ConsoleFrame>
  );
}
