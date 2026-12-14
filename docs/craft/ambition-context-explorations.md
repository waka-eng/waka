# Ambition as context: explorations, hypotheses and the next builds

Status: exploration, 2026-12-09. Written overnight from the founder's ask:
"my hypothesis is ambition is something we can quantify and put into data,
and that ambition, used as context for other stuff, is the best personal
context you can give… make this the first place people want to save into…
suggest more, implement the best thing, ask clarifying questions."

It builds on, and does not repeat:
- [ambition-as-data-research.md](ambition-as-data-research.md): the evidence on
  principles vs raw saves, and the held-out test.
- [wow-moments-research.md](wow-moments-research.md): the moments of being
  seen, on the time axis.
- [second-brain-graveyard.md](second-brain-graveyard.md): why capture tools die.
- [agent-memory-wedge.md](agent-memory-wedge.md): where WAKA stands among
  agent-memory products.

## Your answers (2026-12-09)

1. **Who reads the context first: all of them, Talk first.** Talk already
   reads your principles (up to ten, in your rank), top of mind and the
   saves nearest the question on every turn (`conversation-context.ts`), so
   "Talk first" is largely built. The next Talk step is D (deciding with
   WAKA). Export comes after.
2. **Lived vs reached for: don't split them.** One concept. My view agrees:
   a second label would cost more than it tells. The stance stays an
   *internal* weight that only makes principles better. Its uses:
   - which saves a principle quotes first (a save where you did it beats
     one where you admired it);
   - what the principle writer is told;
   - what the held-out test counts as strong evidence.
   No agent, page or document gets a "lived / reaching" label.
3. **Ambition is a principle.** No separate ambition measure, view or word.
   "Quantifying ambition" means the principles themselves get more
   measurable: what they rest on, how long it lasted, and whether they
   predict your next choice.
4. **Where you save today: screenshots, inside AI chats, notes and messages
   to yourself, and app bookmarks** (all four). That ranks E as: save from
   AI chats first, then screenshots, then a share target that catches
   bookmarks, then notes.

## The thesis, sharpened

> Ambition is the gap between who someone is becoming and what they already
> do, and that gap, written as tradeoffs, is the best context a model can
> have about a person.

The research already settled two things, and both shape every build below:

- **Raw saves are at least as predictive as summaries in every direct
  comparison.** Principles win in weaker forms: far less context, the only
  form a person can inspect and correct, and decisions outside the topics
  the person has saved about. So the best context is **principles plus a few
  exemplar saves**, never principles alone (research rank 8).
- **Saves are cost-free admiration.** A principle mined from admired saves
  describes the *should-self*. That is a weakness only if an agent uses it to
  impersonate the person. Labeled honestly, it is the most specific thing
  WAKA can say: "you keep saving mastery you don't yet practice."

So "quantify ambition" has a concrete meaning: for every principle, how much
of its evidence is something the person **did** (a cost paid, a choice made)
and how much is something they **admire** or **mean to do**. The gap is the
ambition.

## Hypotheses, each with its test and its build

### A. Weigh what you did above what you admire  *(built tonight, in shadow, internal only)*

- **Claim.** Every save has a stance by the person's own words: *did* (a
  choice, act or cost of theirs), *means* (what they intend to do) or
  *admires* (anything else). A principle resting on what they did is
  **lived**; one resting on admiration and intention is **reached for**.
- **Test.** Your verdicts. Once a few principles carry a reading, check
  whether "lived / reached for" matches your gut on each. Agreement on at
  least 8 of 10 means it ships as a state on the principle.
- **Built.**
  - The save reaction call (already made on every save, so no new call) also
    names the stance. Code holds it to the person's own words: a bare link,
    picture or one-word save is *admires* whatever the model says.
  - The stance is stored with migration 0108.
  - Each standing principle candidate logs its stance counts and reading
    beside its endurance in the distillation assessment. Nothing shows it
    yet. See [`lib/save-stance.ts`](../../packages/api/src/lib/save-stance.ts).
- **Then (revised by your answers: internal only).**
  1. A principle quotes a save you did first.
  2. The writer is told which evidence was something you did.
  3. The held-out test weighs a *did* save as the strongest evidence.
  Nothing renders a lived/reaching label.

### B. Ambition context beats generic memory as context  *(the thesis test; needs your budget)*

- **Claim.** For deciding like the person, **principles + exemplars** beats
  the raw saves, which beat principles alone, which beat no context. It wins
  most on decisions in topics the person never saved about.
- **Test (four weeks, n=1, you).**
  - Each week WAKA turns ten of your newest saves and real choices into
    pairwise probes: "which of these two would they keep or choose?"
  - Five agents answer each probe: none, principles, raw retrieval,
    principles + exemplars, and the same agent holding a *decoy* person's
    principles.
  - Probes are tagged same-topic or new-topic.
  - The thesis holds if principles + exemplars beats raw retrieval at 65% or
    better over 30 or more blind comparisons, beats the decoy clearly, and
    wins on new-topic probes.
  - The harness pieces exist: the weekly seen report reads verdicts, and the
    lineup test is built.
- **Build after approval.** A `scripts/context-fidelity.ts` that writes the
  probes and the five answers to a file you label blind, then the report
  grades it. About 60 calls a week.

### C. The context pack: ambition, portable  *(mostly shipped; one gap)*

- **What exists.**
  - `GET /api/principles.md` already renders one deterministic document an
    AI can take as standing context: the principles in the owner's rank,
    "X over Y" read as a choice, states (held, aspirational, contested), and
    under each up to four saves "in the person's own saved words".
  - The MCP client reads it, and every read is recorded as a consultation.
    That is the research's rank-8 form, principles plus exemplars, already
    built (founder, 2026-11-26).
- **The gaps.**
  1. **The app has no way to take it with you.** There's no "Copy my
     context" anywhere a person looks; only the MCP reads it. That's a
     visible control on a page you've kept deliberately bare, so it waits
     for your yes. The proposal: one quiet word under the three principles,
     shown only when one is held. It shows the block before copying, so
     nothing leaves WAKA unseen.
  2. **"Held" means demonstrated by saves, and saves are admiration.**
     The document should list a *did* save first under each principle, the
     strongest reason an agent can be given. No new label (your answer 2).
  3. **No "lately".** Top of mind isn't in the document. One short section
     ("lately, not standing rules") would give an agent what is hot now,
     typed apart from what has lasted.

### D. A decision is the best save there is

- **Claim.** A save costs nothing, but a decision costs something, so a
  decision is the strongest evidence. The research's top missing input is
  "real choices". WAKA can ask for them where they are already happening.
- **Build.**
  - **Decide with WAKA:** in Talk, "I'm choosing between A and B." WAKA
    answers with the principles that bear on it, and their X over Y, then
    asks one question.
  - Whatever the person then picks is kept as a *did* save. Two later
    returns ("I went with A") make it a pair for the held-out test.
  - Every decision both uses the ambition context (C) and feeds the
    ambition measure (A).

### E. The first place you save

The graveyard research is blunt: capture tools die when saving costs more
than one step from where the person already is. What to build, ranked by
reach divided by work (check each against the shipped app before building;
some may exist in part):

1. **Save from any AI chat.** An MCP tool that saves (the MCP client
   already ships; check whether its write tools already cover this) so "save this" inside Claude or ChatGPT lands in WAKA with
   the chat's words as the person's own. Closes the loop with C: the same
   place reads your context and writes your saves.
2. **Screenshot inbox.** On phones, people save by screenshot. A share of a
   screenshot is already one press (the 12-06 build). Next: on a desk, a
   watched folder or drop target, and on a phone a "screenshots since your
   last visit" offer, opt-in and never automatic.
3. **Email-in address.** Forward a newsletter or a receipt of a decision;
   it lands as a save. Low build, broad reach. (Needs a mail provider; the
   first-visit work removed email links until one exists.)
4. **Browser extension.** Save the page with a highlight. Heavier build;
   worth it once the desk becomes a real saving surface.
5. **Voice from the lock screen** (a widget). Voice is the fastest way to
   say why, and the why is the scarcest signal.

### F. Use the no's

- Declined proposals, dismissed signals, `not_true` verdicts and principles
  marked no longer true are all *less preferred than what was kept*. They
  are free pairwise evidence for the held-out test (research rank 4) and
  need no model call to collect.
- Build: one read that pairs each "no" with what was kept that week, for B.

### G. The held-out gate  *(research rank 1; the backbone)*

- A principle is kept because it *predicts* the person's newest choices
  better than a sibling theme, a decoy person and a generic founder, not
  because its evidence is consistent with it.
- It needs B's harness and budget first. Build it in shadow, beside the
  grounding gate, then compare.

## UX, beyond the algorithm

What I'd change, in the laws' terms:

- **Copy my context** sits on the principles page, where the ambition is.
  It copies the existing `principles.md`, shows the block before it copies
  (no surprises about what leaves WAKA), and appears only when a principle
  is held.
- **Talk opens with the decision.** Today Talk opens on "What's on your
  mind?". For someone with principles, offer "Deciding something?" as one
  of the openers (D).
- **First run teaches one thing:** that the save is the signal. The first
  three saves should each get a line back fast. The 12-06 queue work made
  the first read jump the line; next is measuring days to the first true
  read (the weekly report counts it) and cutting it.

## What I'd build, in order

| Order | Build | Needs you? | Why this order |
|---|---|---|---|
| 1 | A: stance and the lived/reached-for reading, in shadow | no | Done tonight. It's the data the rest stand on. |
| 2 | C: "Copy my context" in the app, and "lately" in principles.md | a design yes | The read exists; this puts it in your hands. |
| 3 | F: the no's as pairs | no | Free evidence for B and G. |
| 4 | B: the context-fidelity test | budget (Q5) | Proves or breaks the thesis on you. |
| 5 | D: decide with WAKA | a design yes | Turns use of the context into the best evidence. |
| 6 | E1: save from any AI chat | no | The first-place-to-save build with the most reach. |
| 7 | G: the held-out gate | B's results | Replaces "consistent with" with "predicts". |
