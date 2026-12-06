# Post-save follow-up question: whether to ask, and which single question to ask

Scope: how an AI system should decide WHETHER to ask one follow-up question right after a person saves a raw inspiration, and WHICH question, so the answer best reveals why the save moved them. Covers question scoring (expected information gain), abstention, question quality, answer formats, timing, and industry practice, then ends with a concrete algorithm for WAKA.

Method note: arxiv.org could not be fetched from this session (network allowlist), so every arXiv finding below comes from search-result abstracts and snippets, not full-text reading. Effect sizes are authors' own reported numbers unless marked otherwise. Evidence strength tags: **[strong]** = peer-reviewed, replicated, or a large sample; **[moderate]** = a single peer-reviewed study or a large benchmark; **[weak]** = preprint, vendor claim, or review blog.

---

## 1. Scoring candidate questions: expected information gain (EIG) over hypotheses about the person

### Takeaway
The best-supported recipe from 2024–2026 LLM work works like this. The LLM samples a set of hypotheses consistent with what it knows. It proposes candidate questions. For each question it simulates the answer each hypothesis would give, and picks the question whose answers best *split* the hypotheses (maximum EIG). This beats direct prompting by large margins in 20-Questions-style and preference-elicitation tasks. The main pitfalls are how EIG is estimated and keeping hypotheses consistent with the history.

### Cited Findings
- **GATE (Li, Tamkin, Goodman, Andreas; arXiv 2310.11589; ICLR 2025).** In "Generative Active Task Elicitation", an LM interviews the user in free-form language to infer their preferences. Domains: email validation, content recommendation, moral reasoning. In preregistered experiments, LM-driven elicitation was often *more informative* than user-written prompts or labels, and users reported it took *less effort* than writing prompts or labeling examples. It significantly outperformed baselines in content recommendation and email validation, and matched them in moral reasoning. **[moderate]** — [arXiv](https://arxiv.org/abs/2310.11589), [ICLR 2025](https://proceedings.iclr.cc/paper_files/paper/2025/hash/c9867d5a22653ce98b02595061e40f12-Abstract-Conference.html)
- **Uncertainty of Thoughts (UoT) (Hu et al.; NeurIPS 2024).** The LLM proposes candidate questions, simulates possible future answers for each, and scores each question by an information-gain reward (expected reduction in uncertainty over a hypothesis set). Reward propagation then picks the question with the highest expected reward. Answers are bucketed into a few categories (e.g. yes/no) so uncertainty can be computed. Reported result: a +38.1% average gain in task success over direct prompting across several LLMs (medical diagnosis, troubleshooting, 20 Questions), with *fewer* questions. **[moderate; self-reported]** — [arXiv](https://arxiv.org/abs/2402.03271v2), [NeurIPS poster](https://neurips.cc/virtual/2024/poster/96142)
- **BED-LLM (Choudhury, Williamson, Rainforth et al.; arXiv 2508.21184; ICLR 2026).** Frames interactive information gathering as sequential Bayesian experimental design. Each turn, it picks the query with maximum EIG about the target, then updates beliefs from the response. The authors stress that performance depends on three design choices: (a) how EIG is estimated, (b) how candidate queries are generated, and (c) filtering hypotheses for consistency with the history so far. Reported results: +37.4 percentage points average success on 20 Questions over direct prompting, a 5.8x gain for Llama-3.1-8B on celebrity guessing, and gains on movie recommendation and active preference elicitation. **[moderate; self-reported]** — [arXiv v3](https://arxiv.org/html/2508.21184v3), [ICLR 2026](https://proceedings.iclr.cc/paper_files/paper/2026/hash/87eb265e8898a7e245d61f01cea4d906-Abstract-Conference.html)
- **Follow-up work in 2026 amortizes BED into the model** (training reasoning LLMs with an information-gain reward, so questions come out in one pass instead of an expensive search at inference time). **[weak; preprints]** — [arXiv 2610.20832](https://arxiv.org/pdf/2610.20832), [arXiv 2607.03426](https://arxiv.org/pdf/2607.03426)
- **STaR-GATE (Andukuri, Fränken, Gerstenberg, Goodman; COLM 2024).** Uses 25,500 synthetic persona-task prompts. A Questioner talks to a Roleplayer whose preferences are hidden, and is fine-tuned on the questions that led to good final answers (judged by an Oracle that sees the hidden preferences). After two self-improvement iterations, its responses were preferred over the base model's on 72% of tasks. Underlying premise: base models "often struggle to ask good questions." **[moderate]** — [arXiv](https://arxiv.org/abs/2403.19154), [Stanford CICL](https://cicl.stanford.edu/publication/andukuri2024stargate/)
- **Clarifying questions in conversational search (Aliannejadi, Zamani, Crestani, Croft; SIGIR 2019; Qulac dataset).** In oracle experiments, asking *one* good clarifying question gave a relative improvement of over 150% in P@1/nDCG@1. Gains were largest for short, ambiguous queries. The follow-up dataset is ClariQ. **[strong for the "one good question is worth a lot" claim; oracle upper bound]** — [arXiv](https://arxiv.org/pdf/1907.06554), [Qulac GitHub](https://www.github.com/aliannejadi/qulac), [ClariQ](https://arxiv.org/pdf/2109.05794)

### Inferences
- A save in WAKA is the same kind of problem as 20 Questions: there is a latent "why" (e.g. aesthetic, a skill they want, an identity or aspiration, a person it reminds them of, a problem it solves, novelty), and the pipeline already holds a prior (existing signals, top of mind). EIG over "which why-hypothesis is true" is a natural fit.
- The Aliannejadi result suggests that one *good* question carries most of the value, and that the value is concentrated where ambiguity is highest. This supports a one-question budget that is spent only when ambiguity is high.
- The cheap EIG approximation follows UoT/BED-LLM. Sample K hypotheses (5–8) with weights. For each candidate question, have the LLM predict each hypothesis's answer, bucketed into a few categories. EIG ≈ entropy of the predicted answer distribution, minus the expected within-bucket entropy of the hypotheses. In practice: prefer questions whose answers split the weighted hypotheses into roughly even, distinct buckets. A question every hypothesis answers the same way has EIG ≈ 0.
- The "filter hypotheses for consistency" point from BED-LLM maps onto WAKA's prior. Hypotheses should be conditioned on the person's existing signals, not generated from the item alone.

### Gaps
- No study found applies EIG question selection to *self-reflection about why content moved a person*, as opposed to recovering a target entity or task preference. Transfer is inferred, not shown.
- Full-text details of BED-LLM's EIG estimator (sample counts, likelihood estimation, cost) could not be read because arxiv.org was blocked.

---

## 2. Abstention: when NOT to ask

### Takeaway
Research treats "should I ask?" as a separate skill from "what should I ask?". Default LLMs are poorly calibrated at it: they recognize ambiguity but rarely act on it, and benchmarks show both asking and abstaining are weak without explicit design. Interruption research shows receptivity depends on context and moment. A product therefore needs an explicit, measured gate rather than relying on the model's own judgment.

### Cited Findings
- **"Knowing but Not Showing" (2026 preprint).** LLMs often *identify* ambiguity when explicitly asked to judge it, but seldom *act* on it by asking a clarifying question. Recognition and behavior come apart. **[weak; preprint]** — [arXiv 2605.25284](https://arxiv.org/pdf/2605.25284)
- **CLAMBER (2024).** A benchmark for identifying and clarifying ambiguous information needs. Current LLMs write weak clarifying questions, attributed to a lack of conflict resolution and inaccurate use of the model's own knowledge. **[moderate]** — [arXiv 2405.12063](https://arxiv.org/abs/2405.12063)
- **AbstentionBench (2025).** 20 datasets, including underspecified and subjective-interpretation cases. Frontier LLMs struggle in every abstention scenario except unknown-answer questions. **[moderate]** — [arXiv 2506.09038](https://arxiv.org/html/2506.09038)
- **ClarifyMT-Bench (late 2025).** 6,120 multi-turn dialogues built to test when to ask versus when to answer. **[weak-moderate]** — [arXiv 2512.21120](https://arxiv.org/html/2512.21120v1)
- **A belief-state preprint (2026)** reports that six LLMs "by default rarely clarify or abstain," and that separating when to clarify from when to abstain "remains challenging". The same search surfaced a 2026 preprint on how rewarding efficient reasoning improves abstention on underspecified tasks. **[weak]** — [arXiv 2605.25831](https://arxiv.org/html/2605.25831), [arXiv 2609.20846](https://arxiv.org/pdf/2609.20846)
- **Interruption cost.** Mehrotra & Pejovic (CHI 2016; >10,000 notifications, 20 users): response to notifications depends on the sender relationship, priority, and the type and complexity of the ongoing task. Delivery at activity *breakpoints* has been reported to lower response time by up to 49% (exact source paper not verified). A systematic review/meta-analysis found that context-aware notification management *raises response rates*, with little evidence that it cuts response time. **[moderate]** — [Mehrotra et al. CHI'16](https://discovery.ucl.ac.uk/1502364/1/CHI16.pdf), [Intelligent Notification Systems survey](https://arxiv.org/pdf/1711.10171), [CNMS meta-analysis (ETH)](https://www.research-collection.ethz.ch/bitstream/handle/20.500.11850/218431/Efficacy_of_Mobile_Context-aware_Notification_Management_Systems_A_Systematic_Literature_Review_and_Meta-Analysis.pdf?sequence=1)
- **Burden accumulates.** In ESM, the number of daily self-evaluations correlated significantly with *perceived burden* (Vachon et al. 2019 meta-analysis, severe mental disorders). Compliance was higher with fewer evaluations and longer intervals between prompts. **[moderate]** — [JMIR 2019](https://jmir.org/2019/12/e14475)

### Inferences
- The "ask nothing" gate should be an explicit decision step with its own thresholds and logging. Prompting the model to "ask only if useful" is not enough, given the evidence that models don't act on their own ambiguity judgments.
- A decision-theoretic gate: ask only if EIG × value-of-the-answer-to-the-pipeline > interruption cost, where cost rises with recent question frequency (ESM burden) and with signals that the person is mid-task (e.g. rapid multi-save sessions, share-sheet saves from another app).
- Because the moment right after a save is a natural breakpoint (the person just finished an action), it is a relatively good moment to ask. But the founder constraint that "saving ends the experience" means the question must be dismissible without any action at all.

### Gaps
- No study found measures annoyance or abandonment caused by a *single* post-action reflective question in consumer apps.
- The breakpoint "49%" figure could not be traced to its original paper.

---

## 3. Question quality: insightful vs. intrusive or generic

### Takeaway
High-quality reflective questions are open (or offer meaningful choices), specific to the person's own material, and evoke the person's own reasons. In motivational interviewing (MI), open questions and *complex reflections* reliably precede the client's own reason-talk. Personalized, context-aware LLM prompts are well received in journaling studies, but agency and relevance concerns recur, and some users find AI follow-ups annoying. A further caution: people's stated reasons can be confabulated after the fact, so answers are evidence, not ground truth.

### Cited Findings
- **MI process research.** Open questions, simple reflections, and complex reflections all reliably *precede* client change-talk in sequential analyses. Complex reflections are associated with stronger commitment language. Affirmations were the one behavior that both increased change talk and reduced sustain talk. A meta-analysis found MI-consistent skills raised *both* change talk and sustain talk (they explore both sides), and outcome links were mixed. Most of these studies are observational. **[moderate]** — [PMC6250061](https://pmc.ncbi.nlm.nih.gov/articles/PMC6250061), [PubMed 29659707](https://pubmed.ncbi.nlm.nih.gov/29659707/)
- **The reflection-to-question ratio** shows up only as a fidelity measure (MISC coding). No evidence was found that a specific ratio predicts outcomes. **[weak]** — [PMC6250061](https://pmc.ncbi.nlm.nih.gov/articles/PMC6250061)
- **LLM journaling and reflection systems (HCI):**
  - MindScape (IMWUT 2024): sensing-informed, context-aware LLM journaling prompts. In an 8-week study with 20 students, participants particularly valued the *tailored* prompts. **[moderate; small N]** — [arXiv 2404.00487](https://export.arxiv.org/pdf/2404.00487), [PMC11634059](https://pmc.ncbi.nlm.nih.gov/articles/PMC11634059)
  - MindfulDiary (CHI 2024): conversational LLM journaling for psychiatric patients. It helped patients keep daily records more consistently. **[moderate]** — [arXiv 2310.05231](https://arxiv.org/pdf/2310.05231v2.pdf)
  - ExploreSelf (2024): generates follow-up questions from themes in the user's own narrative. The authors argue existing systems limit how users steer their own reflection, and design for user control. **[weak-moderate]** — [arXiv 2409.09662](https://arxiv.org/abs/2409.09662)
  - Actor's Note (CHI 2026): LLM suggests questions tied to the actor's role, script, and rehearsal stage. 14-day randomized crossover, N=29. **[moderate]** — [arXiv 2603.01314](https://arxiv.org/pdf/2603.01314)
  - Reflective nudges for deliberation (2024): of five LLM nudge types, persona, storytelling, and temporal prompts performed best. **[weak-moderate]** — [arXiv 2401.10820](https://www.arxiv.org/pdf/2401.10820)
- **AI follow-up questions: engagement vs. annoyance.** In a document-generation study, participants felt the AI was more engaged with their problem when it asked follow-up questions, but some found the questions *annoying*. **[weak-moderate; snippet only]** — [arXiv 2407.12017](https://arxiv.org/abs/2407.12017?context=cs)
- **Introspective reasons are partly reconstructed.** In choice-blindness studies (Johansson et al. 2006), people readily gave reasons for choices they did *not* make, and those reasons barely differed from reasons for their real choices. This revisits Nisbett & Wilson (1977), "Telling more than we can know." Later work finds confabulated reports can carry *higher* confidence. Commentators note the paradigm mostly involves unimportant choices. **[strong for the existence of confabulation; scope debated]** — [Johansson et al. 2006](https://www.lucs.lu.se/fileadmin/user_upload/lucs/2011/01/Johansson-et-al.-2006-How-Something-Can-Be-Said-About-Telling-More-Than-We-Can-Know.pdf), [PubMed 17049881](https://www.pubmed.gov/17049881/), [PMC7959213](https://pmc.ncbi.nlm.nih.gov/articles/PMC7959213/), [Nisbett & Wilson 1977](https://www3.nd.edu/~ghaeffel/Nisbett&Wilson(1977).pdf)

### Inferences
- What makes a question feel *insightful*: (1) it names something concrete in the saved item (MindScape/Actor's Note show tailoring is the valued property); (2) it is phrased like a complex reflection, a tentative guess about meaning ("Looks like it's the restraint in the palette, not the subject?"), rather than an interrogation; (3) it connects to the person's existing patterns (ExploreSelf builds on themes from the user's own narrative).
- What makes a question feel *intrusive or generic*: "Why did you save this?" (high effort, generic, invites confabulation); questions that presume sensitive motives; questions that reveal heavy inference about the person ("Is this because you're unhappy at work?"). The MI tradition of affirming without presuming points to tentative, choice-giving wording.
- Because stated reasons can be confabulated, a single answer should count as *weak* evidence. WAKA's rule that a signal needs three pieces of evidence (generation.md) is the right protection: an answer should add one evidence row, never promote a signal by itself.
- Asking about *what in the item* caught them (perceptual and concrete) is likely less prone to confabulation than asking for abstract life reasons. This is an inference from the choice-blindness literature, not tested directly.

### Gaps
- No direct experiment found comparing reflective-question phrasings (why / what / contrastive) on answer informativeness in a save or bookmark context.
- No primary source on cognitive interviewing (think-aloud and probing) was retrieved in this pass.

---

## 4. Formats: laddering vs. contrastive vs. forced choice and one-tap best-guess options

### Takeaway
Survey evidence is strong that closed or choice formats get far higher response than open text: about 1–2% item nonresponse versus about 18% for open-ended questions, and nonresponse rises with expected answer length and cognitive burden. That favors one-tap options generated from the hypotheses. The risk is anchoring and acquiescence: people (and LLMs) favor presented options. Options therefore need an escape hatch ("something else" or free text) and should be treated as lower-weight evidence.

### Cited Findings
- **Pew American Trends Panel (2021).** Average item nonresponse is about 1–2% for closed-ended questions versus about 18% on average for open-ended. Open-ended questions asking for multiple sentences: 18% median nonresponse, versus 13% for one-word or one-phrase answers. Nonresponse is 2–3x higher for medium- and high-burden questions than for low-burden ones. The same pattern holds on mobile, where about 60% of respondents answer. **[strong; large panel]** — [Pew Decoded](https://www.pewresearch.org/decoded/2021/10/14/why-do-some-open-ended-survey-questions-result-in-higher-item-nonresponse-rates-than-others/)
- **ESM questionnaire length (Eisele et al., Assessment 2020/2022).** N=163 students got 30- vs. 60-item questionnaires 3/6/9 times a day for 14 days. Longer questionnaires raised burden and lowered the quantity and quality of data; higher sampling frequency did not. A 2025 reanalysis found sampling *frequency*, not length, drove careless or insufficient-effort responding. The two papers partly conflict. **[moderate]** — [Eisele et al.](https://research.tilburguniversity.edu/en/publications/the-effects-of-sampling-frequency-and-questionnaire-length-on-per/), [Viechtbauer et al. 2025](https://cris.maastrichtuniversity.nl/ws/files/262214670/Viechtbauer-2025-Investigating-the-effect-of-experience-sampling.pdf)
- **GATE** reports that answering LM-generated questions felt *less effortful* than writing prompts or labeling examples. This supports "the model does the articulation work, the human confirms." **[moderate]** — [arXiv 2310.11589](https://arxiv.org/abs/2310.11589)
- **UoT** buckets answers into a few categories to make information gain computable. Choice-style answers are what make EIG scoring tractable. **[moderate]** — [arXiv 2402.03271](https://arxiv.org/abs/2402.03271v2)
- **Option-order and anchoring effects (in LLMs; a proxy for the known human survey effects).** LLMs show response-order and recency bias (the last option favored up to 20x in one WVS study), acquiescence, and anchoring. No study was found measuring humans adopting AI-*suggested* reasons. **[moderate for LLMs; human analogue not verified here]** — [arXiv 2507.07188](https://arxiv.org/html/2507.07188v1), [Acquiescence in LLMs 2509.08480](https://arxiv.org/pdf/2509.08480), [Anchoring in LLMs 2412.06593](https://arxiv.org/pdf/2412.06593)
- **Choice blindness** shows people will defend reasons attached to an option they did not choose. That is a direct risk for "confirm the model's best guess" formats. **[strong]** — [Johansson et al. 2006](https://www.lucs.lu.se/fileadmin/user_upload/lucs/2011/01/Johansson-et-al.-2006-How-Something-Can-Be-Said-About-Telling-More-Than-We-Can-Know.pdf)

### Inferences
- **Recommended default format: a contrastive forced choice with 2–3 model-generated options plus an escape.** For example: "What pulled you in: the *color restraint* · the *idea of working with your hands* · something else". Each option should be one of the top EIG-splitting hypotheses, so a tap maximally separates the hypotheses.
- *Laddering* ("why does that matter to you?" repeated) is the classical way to climb from attributes to values. It is multi-turn and high-burden, so it conflicts with the one-question budget. Better approach: spread the ladder across saves. Once a signal becomes `active`, an occasional question can climb one rung ("You keep saving handmade things. Is it the making, or owning something made?"). (Laddering literature, e.g. Reynolds & Gutman 1988, was not retrieved in this pass; this is background knowledge.)
- Free text should stay optional and secondary (voice or a typed note *instead of* tapping). Pew's data suggest offering it as the primary ask would cost roughly 10x the nonresponse.
- To counter anchoring and choice blindness: shuffle option order, always include "something else" and "skip", weight a tap on a model-proposed option lower than a free-text reason, and never show the guess as an assertion ("You saved this because…").

### Gaps
- No A/B evidence was found comparing contrastive vs. "why" vs. one-tap formats for informativeness in personal-knowledge apps.
- No human study was found on acceptance rates of LLM-proposed self-descriptions or reasons.

---

## 5. Timing: in the moment vs. later, and decay of the "why"

### Takeaway
ESM exists because in-the-moment reports reduce recall bias. Introspective reasons are partly reconstructed even immediately, and likely become more so over time. Asking right after the save captures the freshest affective trace, while delayed asks (e.g. in a review) can use more context (several related saves) at lower interruption cost. The literature found here supports in-the-moment asking for *what caught you*, and suggests deferring *pattern-level* questions.

### Cited Findings
- ESM/EMA compliance is defined as prompts answered relative to prompts scheduled. A large cross-field meta-analysis (k=477 articles, N≈677,536) found most studies show no compliance difference by prompts per day, partly because longer studies use fewer prompts per day to manage burden. **[strong; pooled rate not extracted]** — [PMC9999286](https://pmc.ncbi.nlm.nih.gov/articles/PMC9999286)
- Youth EMA: higher prompt frequency *raised* compliance in clinical groups but *lowered* it in nonclinical groups. Burden effects depend on the population. **[moderate]** — [PMC12079076](https://pmc.ncbi.nlm.nih.gov/articles/PMC12079076)
- Introspective reports can be confabulated even right after a choice (choice blindness: manipulated and real trials yield nearly the same reasons). **[strong]** — [Johansson et al. 2006](https://www.lucs.lu.se/fileadmin/user_upload/lucs/2011/01/Johansson-et-al.-2006-How-Something-Can-Be-Said-About-Telling-More-Than-We-Can-Know.pdf)
- Activity breakpoints are favorable moments to interrupt (see §2). **[moderate]** — [Intelligent Notification Systems survey](https://arxiv.org/pdf/1711.10171)

### Inferences
- The post-save moment is both a breakpoint and the point of freshest recall. That makes it the right slot for a *perceptual or contrastive* one-tap question.
- Low-EIG saves should *never* trigger a delayed question either. Instead, they can be grouped: when three saves share an ambiguous hypothesis, one later question can resolve all three at once (higher EIG per interruption).

### Gaps
- No quantitative source was found on how fast the felt reason for saving content decays (minutes vs. days). This is a real gap; WAKA could measure it with its own data (answer informativeness vs. delay).

---

## 6. Industry practice: after-save follow-ups

### Takeaway
Mainstream save tools mostly avoid post-save questions: mymind auto-tags with "no folders, no categories" and offers optional tags only. AI journaling (Rosebud) uses a single pointed follow-up question as an *opt-in* "dig deeper" action, and reviewers say users value it because it is context-aware rather than generic. No public engagement numbers were found for any of these.

### Cited Findings
- **mymind:** "no folders, no categories, no time wasted organizing." AI auto-tags each save. Manual tags are optional, offered in the save dropdown (extension) or via "Add tags" on the mobile save-confirmation window. **[vendor docs]** — [mymind](https://mymind.com/), [mymind help: tagging](https://mymind.helpscoutdocs.com/article/51-how-to-use-tagging-in-mymind), [How mymind works](https://mymind.helpscoutdocs.com/article/68-how-mymind-works)
- **Rosebud:** "Dig deeper" adds a perspective plus "a single pointed follow-up question". A summary describes AI-generated follow-up questions on daily-prompt answers. A 2026 third-party review says "Go Deeper" is the feature users mention most and calls the questions contextually aware rather than generic. The CEO claims targeted follow-up surfaces what's going on faster than open-ended reflection. **[weak; vendor and review]** — [Rosebud help: dig deeper](https://help.rosebud.app/tools-for-growth/dig-deeper), [Fast Company](https://www.fastcompany.com/91167593/rosebud-ai-journaling-app-writing-partner), [Dataconomy](https://dataconomy.com/?p=103166), [Macaron review](https://macaron.im/he/blog/rosebud-ai-journaling-app-review-2026)
- **Pinterest board suggestions after saving:** not confirmed by any source found in this pass. **[none]**

### Inferences
- The industry default is zero friction with optional enrichment. Products that ask (Rosebud) do it *one question at a time* and mostly *on demand*. WAKA's proactive single question is less common, which raises the quality bar.

### Gaps
- No sources were retrieved for Are.na, Readwise, Notion AI, Rewind/Limitless, Replika, or Pi post-capture questioning, and no public response-rate data for any product's follow-up questions.

---

## Implications for WAKA

### Takeaway
Treat the post-save question as a Bayesian experiment with a hard abstain gate. Generate hypotheses about the person's "why", conditioned on their existing signals. Generate a few candidate questions and score them by how well predicted answers split the hypotheses. Pass the best one through a quality gate. Ask only if expected value clearly beats a burden-adjusted cost. Default to asking nothing.

### Proposed algorithm (runs after enrichment and extraction, before or in parallel with match-or-mint)
1. **Context.** Gather the saved item (enriched text, image caption, any note), the top-N nearest existing signals by cosine (generation.md: match-or-mint bands, 0.86 attach / <0.7 mint), the current top-of-mind themes, and the question-burden state (questions asked in the last 24h and 7d, recent skip streak).
2. **Hypotheses (K = 5–8, weighted).** The LLM proposes mutually exclusive "why" hypotheses at the *signal level*: e.g. "evidence for existing signal S12 (craft and making)", "evidence for S4 (quiet palettes)", "new: interest in the author/person", "new: practical problem it solves", "aesthetic only, no deeper why". Weights come from a prior (cosine to signals × signal confidence) blended with the LLM's own likelihoods. Filter out hypotheses inconsistent with prior answers (BED-LLM consistency filtering).
3. **Early abstain checks (no LLM needed):**
   - Prior entropy is low: the top hypothesis has weight ≥ ~0.7, or cosine ≥ 0.86 to one signal, so the pipeline already knows. **Do not ask.**
   - Burden cap reached: e.g. ≥1 question in the last N saves or the last X hours, or ≥3 consecutive skips (then back off exponentially). **Do not ask.**
   - Bulk or rapid-save session (several saves within a minute) or a share-sheet save from another app (mid-task). **Do not ask now.** Optionally queue for a batched later question.
4. **Candidates (M = 3–5)** in three formats: (a) contrastive one-tap, 2–3 options drawn from the top-weighted hypotheses plus "something else"; (b) best-guess confirm/correct ("The hand-stitched texture?" [yes] [no, it's…]); (c) open micro-prompt for voice/text, used only when hypotheses are too diffuse for options.
5. **EIG scoring.** For each candidate, the LLM predicts each hypothesis's answer (bucketed to option IDs or "other"). EIG = H(answer) − Σ_h w_h · H(answer | h). With deterministic buckets this reduces to the entropy of the weighted answer distribution. Multiply by **pipeline value**: higher if the top hypotheses sit in the ambiguous match band (0.7–0.86, where a judge would otherwise guess), or if the answer could add the 3rd evidence row that promotes an `emerging` signal. Subtract **burden cost** by format (one-tap < confirm < open text, per Pew nonresponse ratios).
6. **Quality gate.** Hard checks, done by an LLM judge or rules:
   - names a concrete element of *this* item;
   - ≤ ~12 words;
   - no generic phrasing ("why did you save this", "tell me more", "saved!");
   - no presumption of sensitive motives (health, relationships, money, identity);
   - options are mutually distinct and include an escape;
   - phrased as a tentative guess, not an assertion.
   Fail → abstain. Do not fall back to a weaker question.
7. **Decision.** Ask only if score ≥ τ, with τ tuned so asks are rare (start at about 1 in 4–5 saves and adjust using metrics). Otherwise show nothing beyond the save confirmation.
8. **Ingest.**
   - A tap on a model option counts as *weak* evidence (anchoring and choice-blindness risk).
   - Free-text or voice answers are stronger and quotable.
   - Skip or dismiss writes nothing, with no penalty and no re-asking of the same item.
   - An answer can add at most one evidence row. It never promotes a signal alone; the 3-evidence rule stands.

### Question formats (ranked by default preference)
- **Contrastive one-tap:** "What caught you — *the empty space* · *the hand-made feel* · *something else*?" Highest response rate (closed format) and highest EIG per tap when options are the split hypotheses.
- **Best-guess confirm/correct:** "The way it uses negative space?" [Yes] [Not quite]. Best when one hypothesis dominates but sits in the ambiguous band. Weight confirmations lower.
- **Pattern-link (only for an existing signal):** "Another one for your *quiet interiors*?" [Yes] [Different thing]. Resolves match-or-mint ambiguity directly.
- **Open micro-prompt (rare):** "One word for what this does to you?" Voice or text, only when hypotheses are diffuse and the item is high-signal (e.g. a long personal note).
- **Avoid:** "Why did you save this?"; multi-turn laddering in the save moment; any question with no skip-by-default.

### Metrics to monitor
- **Ask rate** (asks / saves) and **abstain reasons** (low entropy, burden cap, failed quality gate, below threshold).
- **Answer rate** by format, with **time-to-answer**, and **skip/dismiss rate**. Track the per-user trend (falling answer rate after repeated asks = burden).
- **Informativeness:** realized information gain (posterior entropy drop over hypotheses after the answer); **"something else" rate** (high rate = hypotheses miss the person); share of answers that change the match-or-mint outcome or add a promoting evidence row; downstream survival (did signals fed by answers stay active, or get edited or rejected by the person?).
- **Annoyance and harm:** save-flow abandonment or save-rate drop after an ask vs. matched no-ask saves (run a holdout where a random ~10% of eligible saves never get asked); explicit "stop asking" toggles; session ends right after an ask.
- **Calibration of the gate:** in the holdout, measure how often the no-question pipeline's guess was later contradicted. This estimates the value of asking, which is what τ should be tuned on.
- **Anchoring check:** periodically show a free-text variant instead of options for the same hypothesis mix, and compare the distributions. If option taps diverge strongly from free-text reasons, down-weight taps further.

### Gaps
- Every threshold above (K, M, τ, the 0.7 prior cutoff, 1-in-4–5 ask rate, burden caps) is a design starting point, not evidence-derived. It must be tuned with WAKA's own holdout data.
- No research found validates EIG question selection for self-reflective "why" elicitation specifically. WAKA's holdout metrics are the test.
