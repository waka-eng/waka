# WAKA Agent Notes

## What WAKA is for

Make ambition portable. Where you spend time shapes what you dare to want.
You shouldn't have to stay there to keep it.

The test for any piece of work: does this help someone find their group
without having to move for it? If not, it belongs under "After this
goal", not in the current goal.

The measure: people in a group they did not move for, still active
twelve weeks later.

## The model

WAKA is a memory system built in four layers. Every layer is owned by a
**profile**, and the whole vocabulary is defined in
[`docs/data-model.md`](docs/data-model.md) — that document is the source of
truth, and this section is its summary.

- **account** — the auth identity: one login, one person. Owns profiles, owns
  no memory of its own.
- **profile** — the unit that owns memory. Each account has one **human**
  profile for the person's memory. The application has one WAKA companion,
  using that memory. Existing agent-profile stacks remain isolated and retained;
  new agent-profile creation and product selection/management are retired.
- **inspiration** (layer 1) — a raw capture: text, a link, an image. Editable,
  deletable, and never distilled in place. Private to its account unless its
  owner puts that one save in a group they belong to (`group_inspirations`,
  per save, never automatic; goal `the-week-comes-home`, 2026-12-23). Then
  members of that group see it with the saver's name, and nobody else does.
- **signal** (layer 2) — an evidence-backed pattern WAKA derives, citing
  inspirations as evidence (M:N). A signal's **evidence never crosses an
  account**, whatever its saves' group placement: a shared statement never
  ships the spans behind it.
- **top of mind** (layer 3) — one versioned artifact per profile and per group,
  made of typed entries that cite signals.
- **principle** (layer 4) — a reusable guide derived from supported signals and
  meaningful top-of-mind history, with its sources and human wording preserved.
- **feedback** — a reader's verdict on a signal or an entry. Pin, dismiss, and
  lock are *not* feedback; they are columns on the entry.

Naming follows [`GLOSSARY.md`](GLOSSARY.md): data/API identifiers stay
infrastructure English (no metaphors in the schema), UI strings speak the
world's language with a plain-line explanation, and a metaphor must exist
in the glossary's table before it is used.

Two rules that decide most arguments:

1. **Human edits lock.** A locked signal statement or top-of-mind entry is
   never rewritten by regeneration. Evidence and confidence keep accruing; the
   words are the person's.
2. **One name per concept.** No table has two identifiers, and no alias is
   re-exported for convenience. A concept that needs a new word gets added to
   the canon first.

## How work is chosen

Work comes from **goals** in [`docs/goals/`](docs/goals/), run by
[`.claude/commands/goal.md`](.claude/commands/goal.md).
[`docs/goals/README.md`](docs/goals/README.md) sorts all 37 by status — which
are in flight, which are finished records, which were superseded. Read that
before picking one up. A gate keeps it complete (no goal missing, no row
dangling); the row text is written by hand, so confirm against the goal's own
`Status:` line before acting on one.

A goal is not a task list. It is a body of work with **gates** — points where a
measurement decides whether the next phase is worth doing, or whether the
honest answer is to stop. Halting at a gate with a recorded number is a
success. Sailing past one because continuing was easier is a failure, however
much code it produced.

`progress.txt` is append-only memory across sessions; the goal command writes
to it when a goal completes.

## Verification

Prefer targeted checks:

- API/schema: `pnpm --filter @waka/api typecheck`
- API tests: `pnpm --filter @waka/api test:unit` — no database, ~1s. Add a
  single file with
  `pnpm --filter @waka/api exec vitest run --config vitest.unit.config.ts <path>`.
- Web: `pnpm --filter @waka/web typecheck`, `test`, `build`
- Admin: `pnpm typecheck:admin`
- Migrations: `pnpm db:check`
- Local stack: `pnpm dev:local` (API + web on http://localhost:3010)

> `pnpm --filter @waka/api test` runs the full suite, which needs a live
> Postgres. `test:unit` is the one to reach for by default — it globs
> `src/**/*.test.ts` and `test/**/*.test.ts`, so a new test file runs without
> being registered anywhere.

### End-to-end

`tools/e2e/` holds the scenarios that prove the layers work against a running
stack. They need `pnpm dev:local` up, and the enrichment steps need the
fixture host allowlisted:

```bash
WAKA_ENRICHMENT_ALLOWED_HOSTS="127.0.0.1:8791,localhost:8791" pnpm dev:local
pnpm tsx tools/e2e/organic.ts --fixture-port 8791   # layer 1 + enrichment
pnpm tsx tools/e2e/signals.ts                       # layer 2
pnpm tsx tools/e2e/top-of-mind.ts                   # layer 3
pnpm tsx tools/e2e/groups.ts                        # sharing boundaries
```

`tools/e2e/fixture-server.ts` serves a page whose salient sentence exists only
in its body and an image containing legible text, so enrichment is tested
against known content rather than the live internet.

These scenarios cost model calls (extraction, embedding, synthesis, vision).
A full pass of all four is well under a dollar.

## Things that will bite you

- **Attachment enrichment refuses private addresses.** That is deliberate —
  the fetcher follows user-supplied URLs from inside the network. Loopback
  fixtures need `WAKA_ENRICHMENT_ALLOWED_HOSTS`, which is empty by default and
  set by nothing in the deployed configuration.
- **An env filename does not establish database isolation.** `.env.local`
  has also pointed at shared Neon data. Verify the actual host before any
  mutation; explicitly set `DB_CONNECTION_URL` to a disposable local database
  for tests instead of trusting an env-file default.
- **Composite foreign keys carry the tenant.** Child rows reference
  `(profile_id, parent_id)`, so a cross-profile link is refused by Postgres
  rather than by a query someone remembered to scope.


## Agent team

The owner approved an ongoing Main + Dev engineering team, separate from the
single WAKA companion in the application. Read [docs/agent-team.md](docs/agent-team.md)
for roles, routing, file ownership and review. Reuse established sessions; optional
local session/queue files are ignored and not required for a clean clone. No
extra agents or recurring wakeups are configured by these instructions.
Engineering changes go through PRs targeting `dev`, with required checks and
Main review before merge. Publishing to `main` or production requires a new
explicit owner instruction; see the linked delivery policy.
