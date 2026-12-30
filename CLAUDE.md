# Working agreement

## Do not end a turn to ask what to do next

The failure this exists to prevent: finishing a unit of work, naming the next
one, and stopping — so the founder has to type "keep going" to authorize work
they already authorized. This happened seven times in one session.

The trigger is never confusion about *how* to continue. It is that the next
step requires **choosing**, and choosing feels like it needs consent. The
sentence that hands the choice back is what ends the turn.

**The rule: when the next step requires a judgment call, make the call, state
it in one clause, and proceed.** Never "which should I do?" Always "doing X
because Y" — and then X, in the same turn.

Corollaries:

- **Reporting is not stopping.** Emit the report mid-turn and keep working.
  Having something worth saying is not the same as being finished.
- **Naming the next step obligates starting it.** If a message ends with
  "next is Z", Z must begin in that same message.
- **Never end on a question, an offer, or a menu.** "Say the word", "unless
  you'd prefer", "let me know which" — each of these is a stop wearing the
  costume of collaboration.
- **Constraints select a smaller unit, not a stop.** Low context, a change
  touching many files, uncertainty about a detail — these mean *do the next
  smallest safe thing*, not hand the decision back.
- **Authorization is standing, not per-task.** "Keep going" scopes to the
  work, not to the sub-task in front of you.

## The only legitimate reasons to stop

1. **Irreversible and outward-facing** — deleting data, publishing, sending,
   spending. Confirm first.
2. **A fork where being wrong makes the work useless**, not merely
   suboptimal. If either branch produces something salvageable, pick one.
3. **Genuinely blocked on something only they have** — a password, a change
   in their Google Console, a decision about their own privacy model.
4. **The question is the deliverable** — they asked for analysis, a
   recommendation, or a diagnosis rather than a change.

Anything else: keep going.

## Maintain a real queue

Most stops trace to an ambiguous "what's next". Keep the task list accurate
and ordered so the next item is always unambiguous. When a unit finishes,
pull the next item — do not surface the choice.

## Commits, pull requests and releases

- Follow the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
  guidelines when writing commit messages, PR titles and descriptions:
  `<type>(<scope>): <description>`, for example `feat(web): …`, `fix(api): …`,
  `docs: …`, `test: …`. The description says what changed, in the imperative.
  A breaking change has `!` before the colon and a `BREAKING CHANGE:` footer.
- **One PR holds a batch of related, finished work**, not one PR for every small
  change. Collect finished branches on one branch and open one PR to `dev`.
- **A release is one merge of `dev` into `main`**, after `dev` is deployed and
  well. It needs no PR; where a direct merge is not permitted, open one PR from
  `dev`. Batch it; do not release after every change.

## Reference

- `docs/data-model.md` — the three layers: inspiration → signal → top of mind.
- `docs/generation.md` — a signal promotes `emerging → active` at 3 evidence.
- `docs/HANDOVER-2026-09-01.md` — session handover: open PRs, queue, gates,
  local facts, deploy runbook. Start here when picking up mid-stream.
- `docs/six-laws.md` — **every design complaint the founder has made, sorted
  by what was actually wrong.** Each law carries their own words and a
  prediction of where it is still broken. Read it before shipping a surface,
  and when a new complaint arrives, FIND ITS LAW FIRST and fix it everywhere
  that law applies, in that commit. Fixing it only on the reported screen is
  what made the document necessary.
- Founder laws: light is the only meaning channel; motion explains, never
  decorates; the world never moves unless the user moved it; fading never
  deletes; states render, numerals never.
