/**
 * THE WHOLE JOURNEY'S MODEL-CALL BUDGET, in one place.
 *
 * One table, read twice: `src/lib/whole-pipeline.db.test.ts` walks a person
 * through every step on real rows and holds the calls it counts to these
 * bounds, and `src/lib/generation-doc.test.ts` holds the table in
 * `docs/generation.md` ("The whole journey") to the same rows. Change a
 * number here and the doc must change in the same diff; make the pipeline
 * spend more at a step and the walk fails.
 *
 * Each step names every provider method it may call, with the fewest and
 * the most calls. A method that is not named may not be called at all.
 * The fewest is what the step cannot happen without; the most is the
 * ceiling the code enforces (a retry, a repair, a second judge pass).
 */
export type JourneyCalls = Record<string, readonly [min: number, max: number]>;

/**
 * The pieces of spend the steps are made of, as the doc names them.
 * A piece "if any" may not run at all: the step asks for it, and the code
 * decides whether there is anything to write.
 */
export const JOURNEY_SPENDS = {
  /* Reading one save: the line said back (asked once more when its gate
     refuses the first), and its statements. */
  "one save": { reactToSave: [1, 2], extractSignalCandidates: [1, 1], judgeSignalMatch: [0, 2] },
  /* The reading harness: at most TOP_OF_MIND_MAX_MODEL_CALLS (8) across its
     three methods, and at least one write and one review when it runs. */
  "a reading": { synthesizeTopOfMind: [1, 4], judgeTopOfMindCandidates: [0, 2], reviewTopOfMind: [1, 2] },
  "a reading, if any": { synthesizeTopOfMind: [0, 4], judgeTopOfMindCandidates: [0, 2], reviewTopOfMind: [0, 2] },
  /* The principle run a newly published reading asks for: one distillation
     of at most PRINCIPLE_MAX_CANDIDATES_PER_RUN (3) candidates, one grounding
     check, and a relation judgment per candidate against the standing set. */
  "a principle run, if any": { distillPrinciples: [0, 1], assessPrincipleGrounding: [0, 1], judgePrincipleRelation: [0, 3] },
  "a hunch, if any": { writeHunch: [0, 1] },
  /* What the person might ask next under each of home's lines (OPENING_LINES,
     3), each with one repair, and under a new save's reaction; and once,
     with no repair, under a new early guess (2026-12-28). And under at most
     OPENING_PRINCIPLES_PER_RUN (2) principles they hold, each with one repair. */
  "the next questions, if any": { askNextQuestions: [0, 12] },
  /* An inspiration drawn, once in its life and only when it is first opened;
     asked once more when a check refuses the first (founder, 2026-12-28). */
  "a drawing": { drawSave: [1, 2] },
  "a reply": { answerConversation: [1, 2] },
  /* Whether a new inspiration answers a question asked months ago: one call,
     no repair, once a day at most, and only while WAKA_ASKED_BEFORE=1 (2026-12-29). */
  "a look back, if any": { answerAsked: [0, 1] },
  /* A report they asked for: one call, no repair, only while WAKA_REPORT_WRITER=1
     (2026-12-29). Off, it is made of their own phrases and calls nothing. */
  "a report's words, if any": { writeReport: [0, 1] },
} as const satisfies Record<string, JourneyCalls>;
export type JourneySpend = keyof typeof JOURNEY_SPENDS;

export interface JourneyStep {
  key: string;
  /** The step, as the doc's table names it. */
  step: string;
  /** What it may spend: pieces of `JOURNEY_SPENDS`. None is no model call at all. */
  spends: readonly JourneySpend[];
  /** The code gates that decide what may be shown, as the doc's table names them. */
  gates: string;
}

const READING_AND_AFTER = ["a reading", "the next questions, if any", "a principle run, if any"] as const;
const READING_IF_ANY_AND_AFTER = ["a reading, if any", "the next questions, if any", "a principle run, if any"] as const;

export const JOURNEY_STEPS: readonly JourneyStep[] = [
  { key: "first_save", step: "The first save", spends: ["one save", "the next questions, if any", "a hunch, if any"],
    gates: "`gateSaveReaction`; the outcome is `first_of_kind`, written to `save_moments`" },
  { key: "second_save", step: "The second save, days later: the first top of mind", spends: ["one save", ...READING_IF_ANY_AND_AFTER, "a hunch, if any"],
    gates: "the reading harness and `reviewTopOfMind`; a lead needs a qualifying pair" },
  { key: "later_save", step: "Each later save while a top of mind stands", spends: ["one save", "the next questions, if any"],
    gates: "match or mint; `emerging` to `active` at `SIGNAL_PROMOTION_MIN_EVIDENCE` (3)" },
  { key: "linking_save", step: "A save that links back to an earlier one", spends: ["one save", "the next questions, if any"],
    gates: "`judgeSaveLink` (never a newer save, itself, or the same sitting); the promise is kept once" },
  { key: "open_save", step: "Opening an inspiration for the first time", spends: ["a drawing"],
    gates: "`judgeDrawing`, then the layout; `save_drawings` holds what came of it, so it is never asked for again; it goes when anything it shows does" },
  { key: "asked_before", step: "A save really close to a question asked at least a month before", spends: ["a look back, if any"],
    gates: "`nearestQuestion` picks the pair by stored vectors; `judgeAskedAnswer` holds the answer to words in the save; `asked_before` keeps the pair, so it is never read twice; off unless `WAKA_ASKED_BEFORE=1`" },
  { key: "report", step: "Asking for a report about themselves", spends: ["a report's words, if any"],
    gates: "made at once of their own phrases, by `settleReport`; the call only gives it other titles and pages, held to the same rules; once for what it is made from, `REPORT_CALLS_PER_DAY` (2) a day; off unless `WAKA_REPORT_WRITER=1`" },
  { key: "refresh", step: "A top of mind refresh the person asks for", spends: READING_AND_AFTER,
    gates: "`findLeadCollision` offers a pair; the writer names the saves (`leadSaveIds`), code checks them and stores `ground_save_ids`; `lineBarIssue` and `LINE_FLOOR` (3)" },
  { key: "not_quite", step: "\"Not quite\", with their own words", spends: READING_AND_AFTER,
    gates: "`loadPersonAnswers`: the pair is shown to the writer as you wrote / they answered" },
  { key: "dismiss", step: "Dismissing the line on the home screen", spends: READING_AND_AFTER,
    gates: "the line is kept and marked, and the next one is asked for now; selection weights lowered; a paraphrase of it is refused in code (`paraphrasesRefusedLine`)" },
  { key: "lead_yes", step: "Yes to the line on the home screen", spends: [],
    gates: "`acceptedLeadHold`: the line holds for up to `ACCEPTED_LEAD_HOLD_MAX_DAYS` (14) days; the yes joins the day's refresh" },
  { key: "refresh_held", step: "A refresh the person asks for while their yes holds the line", spends: READING_AND_AFTER,
    gates: "the held line stands, first, over the saves stored with it; only the entries under it are written" },
  { key: "principle_answer", step: "Yes or no to a proposed principle", spends: [],
    gates: "`principleProposed`: served only under `?proposed=1` to the person's own session until answered; no reading is asked for" },
  { key: "principle_edit", step: "Rewriting a proposed principle", spends: [],
    gates: "their wording is locked and held from that moment" },
  { key: "chat_open", step: "Opening a chat from the top of mind line", spends: [],
    gates: "the line itself opens it; `gateOpeningAsks` held its next questions when they were written" },
  { key: "chat_message", step: "Each message in the chat", spends: ["a reply"],
    gates: "`judgeConversationReply`, then one repair: quotes and citations must be in the sources; an off-topic ask is declined" },
  { key: "chat_picture", step: "Asking to see a reply as a picture", spends: ["a drawing"],
    gates: "`worthDrawing` decides in code whether it is offered; `judgeDrawing`, then the layout; `conversation_drawings` holds what came of it; it goes with the chat and with anything it was made from" },
  { key: "chat_save", step: "Saving their own message from the chat", spends: ["one save", "the next questions, if any"],
    gates: "the idempotency key: a second send is the same save" },
  { key: "exclude_save", step: "Leaving out of memory (or deleting) a save the home line was written from", spends: READING_AND_AFTER,
    gates: "its evidence is removed; links, ground saves and the next reply stop reading it; the line is rewritten now (`liveLeadStandsOn`) and a yes no longer holds it" },
  { key: "delete_save", step: "Deleting (or leaving out) any other save", spends: READING_IF_ANY_AND_AFTER,
    gates: "every place that pointed at it lets go; it joins the day's refresh" },
  { key: "erase", step: "Erasing the account", spends: [],
    gates: "no row is left in any table" },
];

export function journeyStep(key: string): JourneyStep {
  const step = JOURNEY_STEPS.find((row) => row.key === key);
  if (!step) throw new Error(`No journey step named ${key}`);
  return step;
}

/** Every method the step may call, with its fewest and most calls. */
export function journeyCalls(step: JourneyStep): JourneyCalls {
  return Object.assign({}, ...step.spends.map((spend) => JOURNEY_SPENDS[spend])) as JourneyCalls;
}

/** `reactToSave` 1 to 2, `extractSignalCandidates` 1. */
export function journeyCallsText(calls: JourneyCalls): string {
  return Object.entries(calls).map(([method, [min, max]]) => `\`${method}\` ${min === max ? String(min) : `${min} to ${max}`}`).join(", ");
}

/** A spend's row in the doc's first table, exactly. */
export function journeySpendRow(spend: JourneySpend): string {
  return `| ${spend} | ${journeyCallsText(JOURNEY_SPENDS[spend])} |`;
}

/** A step's row in the doc's second table, exactly. */
export function journeyRow(step: JourneyStep): string {
  return `| ${step.step} | ${step.spends.length ? step.spends.join("; ") : "none"} | ${step.gates} |`;
}

/** What is wrong with the calls a step made, or nothing. */
export function journeyCallProblems(key: string, made: readonly string[]): string[] {
  const calls = journeyCalls(journeyStep(key));
  const counts = new Map<string, number>();
  for (const method of made) counts.set(method, (counts.get(method) ?? 0) + 1);
  const problems: string[] = [];
  for (const [method, count] of counts) {
    const bound = calls[method];
    if (!bound) problems.push(`${method} was called ${count} time(s) and the step does not name it`);
    else if (count > bound[1]) problems.push(`${method} was called ${count} time(s), over its ${bound[1]}`);
  }
  for (const [method, [min]] of Object.entries(calls)) {
    if ((counts.get(method) ?? 0) < min) problems.push(`${method} was called ${counts.get(method) ?? 0} time(s), under its ${min}`);
  }
  return problems;
}
