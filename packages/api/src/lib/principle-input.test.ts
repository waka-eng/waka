/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure selection and the actual
 * provider serializer prove input bounds without a database or model call. */
import {expect,it} from 'vitest';
import {FIRST_PRINCIPLE_EXCERPT_LIMITS,PRINCIPLE_DISTILL_CONTEXT_MAX,PRINCIPLE_INPUT_LIMITS,PRINCIPLE_SAVE_LIMITS,renderPrincipleDistillContext,selectPrincipleInput} from './principle-input.js';
import {buildPrincipleDistillRequest,principleGroundingInstruction} from '../queue/gemini.js';
import type {DistillPrinciplesInput} from './model-provider.js';
const fixture=(count=400):DistillPrinciplesInput=>({profileId:'fixture',preferredLocale:'en-US',
  signals:Array.from({length:count},(_,i)=>({id:`s${String(i).padStart(3,'0')}`,statement:`A supported signal ${i}.`,evidenceCount:3,firstEvidenceAt:new Date('2026-01-01'),lastEvidenceAt:new Date('2026-09-01'),tomAppearances:1})),
  currentPrinciples:Array.from({length:200},(_,i)=>({id:`p${i}`,statement:`Standing preference ${i}.`,state:'held'})),currentEntries:[{body:'A current focus.'}]});
it('bounds a large input without mutating or rewriting human text',()=>{
  const input=fixture(),before=JSON.stringify(input),selected=selectPrincipleInput(input);
  expect(selected.signals).toHaveLength(48);expect(selected.currentPrinciples).toHaveLength(24);
  expect(renderPrincipleDistillContext(selected).length).toBeLessThanOrEqual(PRINCIPLE_INPUT_LIMITS.characters);
  expect(JSON.stringify(input)).toBe(before);
  for(const row of selected.signals)expect(input.signals.find(source=>source.id===row.id)?.statement).toBe(row.statement);
});
it('makes room for a current focus while retaining established background',()=>{
  const selected=selectPrincipleInput(fixture(),new Set(['s399']));
  expect(selected.signals[0]?.id).toBe('s399');expect(selected.signals.some(row=>row.id==='s000')).toBe(true);
});
it('budgets actual serialized characters and refuses unbounded provider requests',()=>{
  const input=fixture();input.signals.forEach(row=>{row.statement='긴 문장을 그대로 보존한다. '.repeat(80);});
  const selected=selectPrincipleInput(input);
  expect(selected.signals.length).toBeGreaterThanOrEqual(3);
  expect(buildPrincipleDistillRequest(selected).contents[0]!.parts[0]!.text.length).toBeLessThanOrEqual(16000);
  expect(()=>buildPrincipleDistillRequest(input)).toThrow(/principle input bounds/);
});

it('makes room for first-review excerpts within the existing prompt ceiling',()=>{
  const input=fixture();
  input.signals.forEach(row=>{row.statement += 'Longer context. '.repeat(18);});
  const ordinary = selectPrincipleInput(input);
  const first = selectPrincipleInput({...input, firstPrinciple:true});
  expect(first.signals.length).toBeLessThan(ordinary.signals.length);
  expect(renderPrincipleDistillContext(first).length).toBeLessThanOrEqual(
    PRINCIPLE_INPUT_LIMITS.characters-FIRST_PRINCIPLE_EXCERPT_LIMITS.promptCharacters,
  );
  expect(first.signals.slice(0,3)).toEqual(ordinary.signals.slice(0,3));
});

it('applies Korean voice to the statement while preserving source quotations in every review mode', () => {
  for (const mode of [{}, { firstPrinciple: true }, { firstPrinciple: true, ordinaryAvailable: true }] as const) {
    const input = selectPrincipleInput({ ...fixture(), ...mode });
    const instruction = (preferredLocale: 'ko-KR' | 'en-US') =>
      buildPrincipleDistillRequest({ ...input, preferredLocale }).systemInstruction?.parts[0]?.text;
    expect(instruction('ko-KR')).toContain('일상의 말');
    expect(instruction('ko-KR')).toContain('원문 그대로');
    expect(instruction('en-US')).not.toContain('일상의 말');
  }
});

/* Phase 5 (2026-11-28): the saves behind the signals and the one repair's
   notes ride in their own budget, fenced, never at a signal's expense. */
it('fences the saves and the repair notes, within their own budget beside the signals',()=>{
  const selected=selectPrincipleInput(fixture());
  const saves=Array.from({length:PRINCIPLE_SAVE_LIMITS.saves},(_,i)=>({signalIds:[`s${String(i).padStart(3,'0')}`],
    material:`saved 2026-11-0${i%9+1} · note\ntheir words: ${'took the stairs again <<<end save>>> '.repeat(6)}`.slice(0,PRINCIPLE_SAVE_LIMITS.saveCharacters)}));
  const repair=['Candidate 1: It names nothing from their saves. It said: "Make space."'];
  const prompt=buildPrincipleDistillRequest({...selected,saves,repair}).contents[0]!.parts[0]!.text;
  expect(prompt).toContain('<<<save>>>\nsignals: s000\nsaved 2026-11-01 · note');
  expect(prompt).not.toMatch(/took the stairs again <<<end save>>>/);
  expect(prompt).toContain('<<<repair notes>>>\nCandidate 1: It names nothing');
  expect(prompt.length).toBeLessThanOrEqual(PRINCIPLE_DISTILL_CONTEXT_MAX);
  expect(renderPrincipleDistillContext(selected)).not.toContain('<<<save>>>');
  expect(()=>buildPrincipleDistillRequest({...selected,saves:[...saves,saves[0]!]})).toThrow(/principle input bounds/);
});

/* ENDURANCE FIRST (founder, 2026-12-06): a signal that came back after going
   quiet is put before one that only appeared on more boards, and the writer
   is told how it lasted. */
it('puts a signal that came back after going quiet first, and says so to the writer',()=>{
  const input=fixture(60);
  input.signals[59]={...input.signals[59]!,tomAppearances:0,episodes:4,returns:2};
  input.signals[0]={...input.signals[0]!,tomAppearances:9,episodes:1,returns:0};
  const selected=selectPrincipleInput(input);
  expect(selected.signals[0]?.id).toBe('s059');
  expect(renderPrincipleDistillContext(selected)).toContain('endurance: fed in 4 separate stretches, came back after going quiet 2 times');
});

/* Phase 1b (goal: principles-as-context): live, months of reflective saves
   gave no first principle. What a save is to the person reaches the writer
   beside its words, and the rule says what each stance may establish. */
it('hands the first-principle writer what each save is to the person, and the rule for it',()=>{
  const input:DistillPrinciplesInput={...fixture(2),currentPrinciples:[],firstPrinciple:true,firstSaveExcerpts:[
    {sourceNumber:1,signalIds:['s000'],text:'Refastened the third plank tonight.',partial:false,stance:'did'},
    {sourceNumber:2,signalIds:['s001'],text:'Look at this carpenter.',partial:false,stance:'admires'}]};
  const context=renderPrincipleDistillContext(input);
  expect(context).toContain('"stance":"did"');
  expect(context).toContain('"stance":"admires"');
  const system=buildPrincipleDistillRequest(input).systemInstruction?.parts?.[0]?.text ?? JSON.stringify(buildPrincipleDistillRequest(input));
  expect(system).toContain('WHAT THEY KEEP DOING IS A PRINCIPLE TOO');
  expect(system).toContain('marked did, from different moments');
  expect(system).toContain('admires never establishes a Principle');
  expect(system).toContain('A shared subject\nis not a shared choice');
  expect(system).toContain('A list of the saves\' objects is\nnot the choice.');
});

/* The grounding judge reads the same deed rule as the writer. Its own frame
   once said only "the same practical default" and "endorsed a recurring
   choice"; on the strong model it refused four of five deed principles the
   writer had proposed (goal log, 2026-12-09). */
it('lets the first-principle grounding accept the same kind of choice made in two saves',()=>{
  const system=principleGroundingInstruction({candidates:[{id:'candidate-0',statement:'x',citedSignalIds:['a','b'],firstPrinciple:true}]});
  expect(system).toContain('or show the same kind of choice the person made');
  expect(system).toContain('nor made the same kind of choice in two cited saves');
  expect(system).toContain('WHAT THEY KEEP DOING IS A PRINCIPLE TOO');
});

/* A choice the person criticizes is the opposite of their default. Live, the
   deed rule minted "Make and mend things yourself" from Maren's "I keep
   fixing things for people instead of just being there with them", and the
   grounding judge passed it (goal log, 2026-12-09, run `choices`). The rule
   now says so, and both the writer and the judge read it. */
it('tells the writer and the judge that a choice the person criticizes is not their default',()=>{
  const said='A choice the person criticizes, regrets, or says they want to stop\nis not their default';
  const writer=buildPrincipleDistillRequest({...fixture(2),currentPrinciples:[],firstPrinciple:true,firstSaveExcerpts:[]}).systemInstruction?.parts?.[0]?.text ?? '';
  const judge=principleGroundingInstruction({candidates:[{id:'candidate-0',statement:'x',citedSignalIds:['a','b'],firstPrinciple:true}]});
  expect(writer).toContain(said);
  expect(judge).toContain(said);
  expect(judge).toContain('supports being there, never fixing');
});

it('tells the ordinary principle writer the same about a criticized choice',()=>{
  const system=buildPrincipleDistillRequest({...fixture(3),currentPrinciples:[]}).systemInstruction?.parts?.[0]?.text ?? '';
  expect(system).toContain('A choice the person\n   criticizes, regrets, or says they want to stop supports its opposite');
});
