import type {DistillPrinciplesInput,PrincipleGroundingInput} from './model-provider.js';
import {fence} from './prompt-fence.js';
import {ANSWER_PROMPT_LINES} from './person-answers.js';

export const PRINCIPLE_INPUT_LIMITS={signals:48,standingContext:24,entries:7,characters:16000} as const;
export const FIRST_PRINCIPLE_EXCERPT_LIMITS={sources:12, excerpts:8, sourceCharacters:280, promptCharacters:2400} as const;
export const FIRST_PRINCIPLE_DIRECT_QUOTE_MIN = 8;
export const PRINCIPLE_COMPARISON_LIMITS={items:20,characters:12000,outputTokens:1600} as const;
export const PRINCIPLE_GROUNDING_LIMITS={items:3,characters:18000,outputTokens:512} as const;
/** The saves behind the offered signals, rendered by `renderSaveMaterial`
 * (insight goal, phase 5). Their own budget beside the signal budget, so
 * showing the saves never pushes a signal out; the repair notes of the one
 * repair call have theirs. */
export const PRINCIPLE_SAVE_LIMITS={saves:12,saveCharacters:300,promptCharacters:4200,repairCharacters:900} as const;
/** The largest distillation context a provider may be sent. */
export const PRINCIPLE_DISTILL_CONTEXT_MAX=PRINCIPLE_INPUT_LIMITS.characters+PRINCIPLE_SAVE_LIMITS.promptCharacters+PRINCIPLE_SAVE_LIMITS.repairCharacters;

export function renderPrincipleGroundingContext(input: PrincipleGroundingInput): string {
  return `Locale: ${input.preferredLocale}\n${fence('grounding data', JSON.stringify(input))}`;
}

/** Shared with the provider builder so the budget measures actual prompt
 * text rather than an optimistic estimate. Human wording is never truncated. */
export function renderPrincipleDistillContext(input:DistillPrinciplesInput){
  const sections=[`Locale: ${input.preferredLocale}.`,"Current supported signals (id · statement · stats). Capture dates are not experience dates:"];
  /* FENCED, AND EACH SECTION CLOSES ITSELF. These three built their own
     delimiters with one shared `<<<end>>>`, so any one of them could close
     any other. It matters most here: `signal.statement` is MODEL OUTPUT that
     is never verified against a source — unlike a quote, which is checked
     verbatim — so attacker-controlled page text can shape a statement that
     carries a delimiter, and this prompt writes the principles. */
  for(const signal of input.signals)sections.push(fence('signal',[`id: ${signal.id}`,`statement: ${signal.statement}`,
    `evidence: ${signal.evidenceCount} captures, first ${signal.firstEvidenceAt?.toISOString().slice(0,10)??'unknown'}, last ${signal.lastEvidenceAt?.toISOString().slice(0,10)??'unknown'}, selected into ${signal.tomAppearances} top-of-mind versions`,
    ...(signal.episodes!==undefined?[`endurance: fed in ${signal.episodes} separate stretches, came back after going quiet ${signal.returns??0} times`]:[])].join('\n')));
  if(input.firstPrinciple && input.firstSaveExcerpts){
    for(const excerpt of input.firstSaveExcerpts)sections.push(fence('source excerpt',JSON.stringify(excerpt)));
  }
  if(input.saves?.length){
    sections.push('Their saves behind these signals (each names the signal ids it supports; say the principle in their nouns):');
    for(const save of input.saves)sections.push(fence('save',`signals: ${save.signalIds.join(', ')}\n${save.material}`));
  }
  /* THEIR ANSWERS TO EARLIER PROPOSALS (founder, 2026-12-26). A proposal they
     refused used to be listed among the principles they hold; it is the
     opposite, and is shown as that. A sentence they rewrote is shown with
     the sentence it replaced, so the next proposal is written the way they
     write. Bounded by `ANSWER_PROMPT_LINES` each; all of it fenced. */
  const held=input.currentPrinciples.filter(row=>!row.refused),refused=input.currentPrinciples.filter(row=>row.refused).slice(0,ANSWER_PROMPT_LINES);
  const rewritten=input.currentPrinciples.filter(row=>!row.refused&&row.was).slice(0,ANSWER_PROMPT_LINES);
  if(held.length){sections.push('Principles the person already holds (do not restate):');for(const row of held)sections.push(fence('principle',row.statement));}
  if(refused.length){sections.push('The person was asked "Is this you?" about these and said no. Never propose one again, and never a paraphrase of one:');
    for(const row of refused)sections.push(fence('they said no',row.statement));}
  if(rewritten.length){sections.push('The person rewrote these proposals in their own words. Write every new candidate in the register of their wording (its length, its nouns, its plainness), never in the register of the sentence it replaced:');
    for(const row of rewritten)sections.push(fence('they rewrote',`you wrote: ${row.was}\nthey wrote: ${row.statement}`));}
  if(input.currentEntries.length){sections.push('Current top-of-mind entries (shared themes are expected; derive a decision constraint from signals, not another summary):');for(const row of input.currentEntries)sections.push(fence('entry',row.body));}
  if(input.repair?.length)sections.push('Your last candidates were refused by these checks. Write them again so they pass:',
    fence('repair notes',input.repair.join('\n')));
  return sections.join('\n\n');
}

/** Recent focus gets half the space; established evidence gets the remainder.
 * Standing context is advisory only: matching must still check the full set. */
export function selectPrincipleInput(input:DistillPrinciplesInput,focusIds:ReadonlySet<string>=new Set()):DistillPrinciplesInput{
  const span=(row:DistillPrinciplesInput['signals'][number])=>Math.max(0,(row.lastEvidenceAt?.getTime()??0)-(row.firstEvidenceAt?.getTime()??0));
  /* ENDURANCE FIRST (founder, 2026-12-06: "each topic as it reaches certain
     x and y … becomes top of mind or principle"): a signal that came back
     after going quiet, in more separate stretches, is the likelier principle;
     surviving the board, span and volume break ties. */
  const ordered=[...input.signals].sort((a,b)=>(b.returns??0)-(a.returns??0)||(b.episodes??0)-(a.episodes??0)||
    b.tomAppearances-a.tomAppearances||span(b)-span(a)||b.evidenceCount-a.evidenceCount||a.id.localeCompare(b.id));
  const focused=ordered.filter(row=>focusIds.has(row.id)),background=ordered.filter(row=>!focusIds.has(row.id));
  const chosen=[...focused.slice(0,24),...background];
  chosen.push(...focused.slice(24));
  const selected:DistillPrinciplesInput={...input,signals:chosen.slice(0,PRINCIPLE_INPUT_LIMITS.signals),
    currentPrinciples:input.currentPrinciples.slice(0,PRINCIPLE_INPUT_LIMITS.standingContext),currentEntries:input.currentEntries.slice(0,PRINCIPLE_INPUT_LIMITS.entries)};
  const limit = PRINCIPLE_INPUT_LIMITS.characters - (input.firstPrinciple ? FIRST_PRINCIPLE_EXCERPT_LIMITS.promptCharacters : 0);
  let size = renderPrincipleDistillContext(selected).length;
  while(size>limit){
    if(selected.signals.length>3)selected.signals.pop();
    else if(selected.currentPrinciples.length)selected.currentPrinciples.pop();
    else if(selected.currentEntries.length)selected.currentEntries.pop();
    else if(size>PRINCIPLE_INPUT_LIMITS.characters)throw new Error('Principle evidence cannot fit the input budget without rewriting its words');
    else break;
    size=renderPrincipleDistillContext(selected).length;
  }
  return selected;
}
