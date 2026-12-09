# Evaluating whether an agent "decides like me": digital-twin fidelity research and n=1 evaluation protocols

Method note: arxiv.org could not be fetched directly from this session (network allowlist), so the arXiv figures below come from search-engine extracts of the papers, not from reading full PDFs. Numbers are cited to the primary paper URL, but they should be checked against the full text before anyone quotes them externally. Several of the most relevant 2026 papers are unreviewed preprints. Evidence strength is marked [strong], [moderate] or [weak].

## Q1. Which representation of a person gives the most faithful simulation? (Park 2024, Twin-2K-500, mega-studies, regression to the mean)

### Takeaway
Rich, first-person data about a person beats demographics and short persona blurbs. But compressing that data into a summary costs little: interview to bullet summary was 0.85 to 0.83 in Park et al. Survey to summary was 71.7% to 68.0% in Twin-2K-500. Newer 2026 work finds that *structured* profiles organized around how the person decides can beat raw transcripts by about 1-2 points. The main failure of all twins is regression to the stereotype: individual detail barely moves individual-level accuracy. And interviews capture traits, not decision policies.

### Cited Findings
**Park et al. 2024, "Generative Agent Simulations of 1,000 People" (later retitled "AI Simulations Grounded in Rich Self-Reports Increase Accuracy and Reduce Distortion")** [strong; large N, preregistered-style design, Stanford/DeepMind]
- 1,052 people each gave a 2-hour interview. Each agent's answers were scored against that person's own two-week test-retest consistency. On the GSS, the interview agents' raw accuracy was 68.85% (SD 6.01). Participants' own replication accuracy was 81.25% (SD 8.11), which gives a normalized accuracy of 0.85 — [arXiv 2411.10109](https://arxiv.org/pdf/2411.10109v1)
- Ablations, normalized GSS accuracy: demographic-only agents 0.71 (SD 0.11) and short persona-paragraph agents 0.70 (SD 0.11), against 0.85 for interviews — [arXiv 2411.10109](https://arxiv.org/pdf/2411.10109v1)
- A **summary ablation**: GPT-4o turned each transcript into bullet-pointed summaries of key response pairs, keeping the factual content and dropping the person's own language. These agents scored 0.83 (SD 0.12) against 0.85 for the raw transcript, a small loss. In short, most of the signal is in the content, not the wording — [arXiv 2411.10109](https://arxiv.org/pdf/2411.10109v1)
- Removing 80% of the interview utterances at random dropped accuracy only from 0.85 to 0.79. That is still above the demographic and persona agents — [arXiv 2411.10109](https://arxiv.org/pdf/2411.10109v1)
- "Maximal" agents (survey + experiments + interview) scored 0.85, no better than interview alone. The revised version reports interview-only 83%, survey-only 82%, combined 86% and demographics-only 74% of test-retest — [arXiv 2411.10109 (revised)](https://arxiv.org/pdf/2411.10109); [bytez mirror](https://bytez.com/docs/arxiv/2411.10109/paper)
- Policy summary of the same work — [Stanford HAI brief](https://hai.stanford.edu/assets/files/hai-policy-brief-simulating-human-behavior-with-ai-agents.pdf)

**Twin-2K-500 (Toubia et al. 2025, Marketing Science 44(6))** [strong dataset; moderate on the format comparison]
- 2,058 US participants each answered about 500 questions over 4 waves (about 2.42 hours per person). Wave 4 repeats earlier items to give a test-retest ceiling — [arXiv 2505.17479](https://arxiv.org/pdf/2505.17479); [Columbia DAP Lab benchmark](https://daplab.cs.columbia.edu/benchmarks/twin-2k-500/)
- Persona format comparison on GPT-4.1-mini: a **full text persona (raw answers) scored 71.72%, a persona summary 68.02%**, and a JSON persona about 71% — [arXiv 2505.17479](https://arxiv.org/pdf/2505.17479)
- The best twin, at 71.72%, is set against a human test-retest of 81.72% on the same instrument, or about 87.7% of the human ceiling (as restated by a later paper) — [arXiv 2605.28969](https://arxiv.org/pdf/2605.28969)
- The authors find twins capture *relative heterogeneity* but struggle with precise individual prediction. They also find a "blue-shift": richer persona descriptions skew simulated answers more progressive — [arXiv 2505.17479](https://arxiv.org/pdf/2505.17479)

**Mega-study: "Digital Twins are Funhouse Mirrors" (Peng, Gui, Toubia et al.; Science Advances 2026)** [strong; 19 preregistered studies]
- Individual-level accuracy averaged about 75%, but the twin-human correlation was only about r = 0.20, and twins were only modestly better than the un-personalized base LLM — [arXiv 2509.19088](https://arxiv.org/html/2509.19088v4); [Science Advances](https://www.science.org/doi/abs/10.1126/sciadv.aeh8260)
- **Full persona vs demographics only: 0.748 vs 0.746 (P = 0.37), not significant.** In one example the figures were 0.907 vs 0.892 — [arXiv 2509.19088](https://arxiv.org/html/2509.19088v5)
- The five distortions are: insufficient individuation (answers under-dispersed), stereotyping (twins lean on demographics), representation bias, ideological bias (twins come out both "pro-human" and "pro-technology") and hyper-rationality (twins answer as more knowledgeable and rational than people) — [Science Advances](https://www.science.org/doi/abs/10.1126/sciadv.aeh8260); [Columbia Business School](https://business.columbia.edu/faculty/research/digital-twins-are-funhouse-mirrors-five-systematic-distortions)

**Structured / decision-procedure profiles beat raw data (2026)** [moderate; unreviewed preprints, effects of about 1-2 pp]
- BDE profile (Background, Decision procedure, Evaluation). In a paired test on 100 respondents, a fully inferred BDE profile beat the raw survey transcript by +1.27 pp (gpt-5.4-nano, p<0.01) and +1.19 pp (gpt-5.4-mini, p<0.001). Adding the "Evaluation" component on top of Background plus Decision procedure gave +1.44 pp and +1.22 pp (p<0.001). Letting the extractor infer more deeply gave *no* significant gain. The authors attribute the gain to *profile composition*, not compression or length — [arXiv 2611.08730](https://arxiv.org/abs/2611.08730v1)
- "Beyond Raw Transcripts" (Ye, Deng, Candogan; Chicago Booth): fixed BDE beats raw transcripts by +1.91 pp on Twin-2K-500. On more heterogeneous tasks, though, the fixed schema is statistically indistinguishable from raw. An LLM pipeline that *auto-discovers* task-specific persona structure gives +1.91 pp over raw, +2.22 pp over BDE and **+1.40 pp over unstructured summaries**, with no significant losses — [arXiv 2608.20344](https://arxiv.org/html/2608.20344v1); [Chicago Booth CAAI](https://www.chicagobooth.edu/research/center-for-applied-artificial-intelligence/research/our-faculty-research/2026/beyond-raw-transcripts-structured-persona-extraction-for-llm-based-digital-twins). (Secondary summaries may conflate the two +1.91 figures; verify.)
- "Beyond Recall: Behavioral Specification as an Interpretive Layer". This is a preprint by a vendor (Base Layer), with 14 autobiographical subjects scored by a 5-LLM judge panel. A correct behavioral specification raised accuracy +0.35 over no context, and a *wrong person's* specification lowered it −0.25. The specification recovers most of what the full corpus gives at about 25x less context. The lift is largest on interpretation questions, and the specification **can hurt on recall questions**. Layered over Mem0, Letta, Supermemory and Zep, it gave a positive mean Δ on 3 of the 4 — [arXiv 2605.28969](https://arxiv.org/html/2605.28969v2); [GitHub](https://github.com/agulaya24/beyond-recall) [weak-moderate: vendor-authored, LLM-judged, small n]

**Interviews capture traits, not decision policies** [moderate; preprint]
- A one-hour LLM-led interview (adaptive or fixed) did *not* predict a person's value-laden decisions better than a no-information model or the majority answer. The same transcripts did improve recovery of the person's MBTI type. For 85% of errors, an auditor found nothing in the transcript that told the person's choice apart from the alternatives (a "diagnosticity gap"). A preregistered comparison found adaptive AI interviews no better than static questionnaires — [arXiv 2605.29458](https://arxiv.org/html/2605.29458)

**Other persona-fidelity signals** [moderate-weak]
- Making personas more specific does not reliably improve behavioral fidelity. Self-reported dispositions fail to predict revealed behavioral rankings across 25 LLMs. Simulations collapse to an "average persona" — summarized in search results across [arXiv 2602.04000](https://arxiv.org/html/2602.04000), [arXiv 2606.18263](https://arxiv.org/pdf/2606.18263) and [arXiv 2509.10127](https://arxiv.org/pdf/2509.10127). Not verified individually.
- PersonaGym (EMNLP 2025 Findings) covers 10 LLMs, 200 personas and 10,000 questions. Its PersonaScore is an LLM-judge metric reported as "strongly aligned" with human judgment. Model scale did not buy persona fidelity: GPT-4.1 had the same PersonaScore as LLaMA-3-8B. It measures consistency *with a written persona*, not fidelity to a real person — [arXiv 2407.18416](https://arxiv.org/html/2407.18416v4); [ACL Anthology](https://aclanthology.org/2025.findings-emnlp.368)

### Inferences
- The founder's belief ("principles > raw inspirations") is **partly supported and partly challenged**:
  - Supported: abstraction is cheap in fidelity terms (summary costs 2-4 points), and *decision-procedure-shaped* structure (BDE's "how they reason/evaluate") is the one representation type with replicated gains over raw data. WAKA "principles" ("context-free directives about how they choose") are close to the D+E parts of BDE.
  - Challenged: (1) The gains are small (1-2 pp), and they vanish on heterogeneous tasks when the schema is fixed. (2) Principles derived from *what someone saves* are aspirational inputs. The literature warns that stated dispositions predict revealed behavior poorly, and that interviews elicit traits rather than decision policies. Principles distilled from inspirations may be *who the founder wants to be*, not how they decide. (3) Specification-style layers can *hurt* on recall or specific-fact questions. That points to **principles + retrieved raw items** as the likely best combination, not principles alone.
- The biggest risk is not "raw vs principles" but **genericness**. Full-persona twins barely beat demographics. A principle set that reads as wise and universal ("prefer depth over breadth") is the WAKA analogue of the demographic stereotype, and it will pass a gut "that's me" check through the Barnum effect (see Q3). Any evaluation therefore needs a decoy or base-LLM baseline.
- The ceiling is the person's own test-retest consistency, about 81% on survey items. An n=1 eval should measure the founder's self-agreement (repeat a few probes weeks apart) so that "agent is 75% me" can be read against "I am 80% me".

### Gaps
- No study found that directly compares "principles/values directives" against "raw saved artifacts (bookmarks, inspirations)" as the input. All the twin work uses survey or interview data, not curated inspiration corpora.
- Full ablation tables for Park et al. and the Twin-2K-500 format comparison could not be read directly (arxiv.org blocked). The figures are from search extracts.
- No source found that reports fidelity on *open-ended creative or taste decisions* (WAKA's domain), as opposed to survey items or economic games.

## Q2. Do summarized/abstracted profiles beat raw history for personalization? (LaMP, LongLaMP, summary vs retrieval)

### Takeaway
It depends on the task. Summaries/profiles win or tie on classification and rating tasks, which are the choice-like ones. Raw or retrieved history wins on generation tasks scored by surface overlap. Selecting the *relevant* items matters more than including everything. That supports principles for "decide" tasks and raw retrieval for "sound like / recall" tasks.

### Cited Findings
- LaMP (7 personalization tasks): "incorporating any information from the user profile into the input is not sufficient," and selecting the most relevant and/or recent items is crucial — [LaMP, arXiv 2304.11406](https://arxiv.org/pdf/2304.11406) [strong benchmark]
- Offline LLM summary plus runtime retrieval, using 75% less retrieved user data, is on par with or better than pure retrieval augmentation on most LaMP tasks (FlanT5-base downstream) — [arXiv 2310.20081](https://arxiv.org/pdf/2310.20081); [Amazon Science](https://assets.amazon.science/2e/c9/53f2570d413eba5a5ca95c812c67/integrating-summarization-and-retrieval-for-enhanced-personalization-via-large-language-models.pdf) [moderate]
- Self-supervised profile generation (2026): on the 3 ROUGE-scored generation tasks, raw history is best on every row. On the classification and rating tasks (LaMP-1, LaMP-2, LaMP-3 MAE), the learned profile beats raw history. The authors attribute raw history's win to ROUGE rewarding n-gram overlap — [arXiv 2606.05336](https://arxiv.org/html/2606.05336) [moderate, preprint]
- Hypernetwork ablation on LaMP: the summary alone nearly matches the full model (0.562 vs 0.581 classification accuracy). Retrieved history alone is much worse on rating prediction (MAE rises 56%, from 0.258 to 0.405) — [arXiv 2510.16282](https://arxiv.org/html/2510.16282v1) [moderate]
- Separately, users judged their post-edited LLM text "just as representative of their personal style" as their own writing, even though it remained measurably closer to LLM style. So self-judgment of "sounds like me" is lenient — [arXiv 2604.24444](https://arxiv.org/pdf/2604.24444) [moderate]

### Inferences
- For WAKA's actual claim ("decides more like me"), the closest benchmark analogues are the classification and rating tasks, and there abstracted profiles win or tie. This is moderate support for the founder.
- For outputs judged on voice or specificity, raw items win. A principles-only agent will likely produce decisions that are *directionally right but textured generically*, which is the stereotyping failure again.
- The best-supported architecture across sources is hybrid: an abstract profile plus targeted retrieval of a few raw items. That is the arm WAKA should include in any comparison.

### Gaps
- LaMP-style tasks are about users' text and ratings, not about acting as an agent on someone's behalf. No benchmark found that measures "agent's choices on new decisions" from a curated inspiration library.
- No public memory-summary-vs-retrieval evaluation from OpenAI or Anthropic memory features was found (see Q4).

## Q3. Small-n evaluation methods for one person's gut verdict

### Takeaway
A gut "that's me" rating is not a valid measure on its own. People accept generic and flattering descriptions as personal (Barnum/Forer, now shown for LLM output). They also over-own AI text in their own style. To make the verdict discriminating, use **blind forced choice** with **decoys**, **held-out real decisions**, randomized order and a tie option. Then count trials: a single person needs about 20-40 pairwise judgments to detect a large preference and about 70+ for a moderate one.

### Cited Findings
**Barnum / validation biases** [strong for classic effect; moderate for AI-specific]
- Classic Barnum/Forer: people rate vague, general personality feedback as highly accurate and uniquely true of them — [Barnum effect overview](https://en.wikipedia.org/wiki/Barnum_effect); [Barnum Effect Revisited](https://www.researchgate.net/publication/232505347_The_Barnum_Effect_Revisited_Cognitive_and_Motivational_Factors_in_the_Acceptance_of_Personality_Descriptions)
- LLM-specific (CHI 2026): positive AI-generated predictions are rated significantly more valid, personalized, reliable and useful than negative ones, even when the predictions are fictitious — [Personal Validation Effect in LLMs, ACM](https://dl.acm.org/doi/full/10.1145/3772318.3791851)
- "Specially For You" (CHI 2023) on personalization framing — [ACM DL](https://dl.acm.org/doi/10.1145/3544548.3580656) (snippet only; details unread)
- Self-style leniency: participants rated post-edited LLM text as just as "their style" as their own writing, though it measured closer to LLM style — [arXiv 2604.24444](https://arxiv.org/pdf/2604.24444)
- The AI Ghostwriter Effect: ownership and declared authorship of personalized AI text diverge — [ACM TOCHI](https://dl.acm.org/doi/10.1145/3637875)

**Discrimination / self-recognition** [moderate]
- Humans told LLM-written from human-written self-descriptions apart above chance, about 71% correct on LLM text. Length was a cue, since LLM self-descriptions are longer — [Scientific Reports 2026](https://www.nature.com/articles/s41598-026-75546-5)
- LLMs struggle to imitate the implicit writing style of everyday authors from their prior writing — [arXiv 2509.14543](https://arxiv.org/pdf/2509.14543)
- A wrong person's specification lowered accuracy below no context (−0.25), while the correct one raised it (+0.35). This is a decoy-profile control used as a validity check — [arXiv 2605.28969](https://arxiv.org/html/2605.28969v2)

**Blind pairwise protocols** [moderate]
- Example protocol: the annotator sees the profile, the query and two responses in randomized order, with a tie option and hidden rubric scores. Result: 120 wins / 36 losses / 48 ties, or 77% of decisive comparisons — [COPE, arXiv 2609.26853](https://arxiv.org/pdf/2609.26853)
- A "Blind Test" pairwise evaluation of long-horizon preference following, where the preference is never restated — [arXiv 2603.04191](https://arxiv.org/pdf/2603.04191)
- Model rankings change substantially when computed per individual rather than in aggregate. That argues for n=1 evaluation over population evaluation — [Personalized Benchmarking, arXiv 2604.18943](https://arxiv.org/pdf/2604.18943)
- Single LLM judges are unreliable (mean pairwise kappa about 0.16 among judges in one study), and LLM judges favor their own generations. LLM-as-judge is not a substitute for the founder — [MLflow judge calibration](https://mlflow.org/articles/llm-judge-calibration/); [arXiv 2404.13076](https://arxiv.org/pdf/2404.13076)

**n-of-1 trial methodology** [strong for the clinical framework]
- CENT 2015 (the CONSORT extension for N-of-1 trials): multiple crossovers raise confidence in the result. RCT safeguards that carry over are randomizing the sequence and blinding the participant, assessor and analyst — [BMJ CENT 2015](https://www.bmj.com/content/350/bmj.h1793)
- In a methodological review of randomized n-of-1 trials, 77% used blinding and 43% used washout periods — [PMC11020886](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11020886/)
- Causal inference framework for n-of-1 — [arXiv 2406.10360](https://arxiv.org/pdf/2406.10360)

**Experience sampling for in-situ decision probes** [moderate]
- ESM's main cost is participant burden, which leads to attrition and low compliance. Giving feedback raised compliance by 23% in an exploratory study — [Hsieh et al., UbiComp 2008](https://faculty.washington.edu/garyhs/docs/hsieh_ubicomp2008-ESM.pdf)
- Burden is the main disadvantage named in a review of ESM tools. Trigger design (for example on phone unlock) and context-aware scheduling affect response rates and compliance bias — [Gross & Malzhacker, EICS 2023](https://cml.hci.uni-bamberg.de/~gross/publ/eics2023_gross_malzhacker_esm_and_tools.pdf); [UbiComp 2013](https://www.cl.cam.ac.uk/%7Ecm542/papers/ubicomp2013.pdf)

**How many judgments** (my own calculation, exact one-sided binomial test, α=0.05, power 0.8; not from a cited source)
- Pairwise "which is more me" (chance 50%). True win rate 80%: about 18 decisive trials (win at least 13). 75%: about 23 (at least 16). 70%: about 37 (at least 24). 65%: about 69. 60%: about 158.
- 95% CI half-width on a win rate: ±0.31 at n=10, ±0.22 at n=20, ±0.18 at n=30, ±0.16 at n=40, ±0.13 at n=60.
- 4-way decoy identification (the real profile plus 3 decoys, chance 25%). True hit rate 70%: about 8 trials. 60%: about 14. 50%: about 26.

### Inferences
- Bradley-Terry/Elo over K representations: with only 3-5 arms (raw, themes, principles, principles+raw, base-LLM), Bradley-Terry fitted to all pairwise outcomes is simple and more stable than online Elo, which is order-dependent and noisy at small n. Over 4-6 weeks, about 10 judgments per arm-pair is the minimum for a rough ranking (my inference; no specific source).
- Ties should be allowed and logged. Count only decisive trials for the binomial test, and track the tie rate as its own signal: a high tie rate means the representations are not distinguishable to the founder.
- **Validity checks matter more than sample size.** If the founder cannot pick their own profile or agent out of decoys, then a "that's me" rating carries no information, whatever the n.
- Held-out decision probes (the agent predicts a choice the founder already made but the agent never saw) are an objective counterpart to the gut verdict, and they are immune to Barnum. The ceiling is the founder's own test-retest rate on re-asked probes.

### Gaps
- No published study found that specifically tests the Barnum effect on *LLM-generated personality or value profiles of the user* (a 2026 blog post noted the same absence; not cited, as it is secondary).
- No validated "stable verdict" count specific to self-judgment of personalization was found. The numbers above are standard binomial power, assuming independent trials.

## Q4. Industry practice for personal-AI evaluation

### Takeaway
Little is public. No public protocol from OpenAI, Anthropic or Character.ai for evaluating "decides like me" or memory fidelity with end users was found. The published practice is benchmark-based: LaMP and LongLaMP, PersonaGym, and memory-system comparisons like those layered in Beyond Recall.

### Cited Findings
- PersonaGym-style automated persona-consistency scoring (LLM judges calibrated with rubric exemplars) is the closest openly documented "product-like" eval — [arXiv 2407.18416](https://arxiv.org/html/2407.18416v4)
- Commercial memory systems (Mem0, Letta, Supermemory, Zep) were evaluated with and without a behavioral-specification layer, positive on 3 of 4 — [arXiv 2605.28969](https://arxiv.org/html/2605.28969v2)
- A "vibe-testing" study formalizes how users informally evaluate LLMs by feel, relevant to turning the founder's gut check into a protocol — [arXiv 2604.14137](https://arxiv.org/pdf/2604.14137) (snippet only)

### Inferences
- In the absence of industry standards, the defensible approach is to borrow the twin-fidelity design: held-out items, a test-retest ceiling, and demographic or base-model baselines. Add the clinical n-of-1 design on top: randomized, blinded and repeated crossovers.

### Gaps
- OpenAI and Anthropic memory evaluation methodology: no public documentation found. LongLaMP specifics (long-form generation results) were not retrieved in detail.

## Implications for WAKA (synthesis; inferences built on the findings above)

**What the evidence predicts:**
1. Principles alone will beat a no-context base model, but they will look suspiciously close to a generic "thoughtful founder" baseline (the stereotyping distortion).
2. Principles plus a few retrieved raw inspirations will beat both principles alone and raw alone, by small margins.
3. The founder's gut will over-accept anything flattering and specific-sounding (the Barnum effect).

The protocol has to be built to falsify (3) and measure (1) and (2).

**Arms to compare** (fixed for at least 4 weeks):
- R: all raw inspirations, or retrieval over them
- T: top-of-mind themes
- P: principles
- P+R: principles plus the top-k retrieved raw items
- B: base LLM with only a one-line generic description, the "smart founder" stereotype baseline
- D: decoy, meaning principles generated from *another person's* inspirations, or from a plausible fabricated corpus

**Weekly ~10-minute protocol:**
1. **Probe capture (passive, during the week, about 0 min of session time).** When the founder makes a real choice (what to build, what to cut, which design, which hire or tool), log a one-line probe: the situation, the options and what they chose. ESM-style, triggered by the founder, 2-4 per week. Keep the choice hidden from all agents. Each probe enters the eval pool only after a 7-day delay, so recency doesn't leak in.
2. **Held-out decision prediction (automated, 0 min).** Each arm predicts the choice for every new probe and writes a two-line rationale. Score whether the prediction matches. This gives an objective accuracy per arm, with no gut involved.
3. **Blind pairwise "which is more me" (about 5 min, 8 pairs).** Show a situation and two arms' decision-plus-rationale, labels hidden, left/right randomized, lengths normalized (LLM text is longer and length cues detection). Answer A, B or tie, plus optional one-word reason. Draw pairs so every arm-pair, including B and D, appears regularly.
4. **Decoy discrimination (about 2 min, 2 trials).** Show 4 principle sets, or 4 agents' decisions on one probe: the founder's plus 3 decoys from other people's corpora or synthetic. Ask which one is me. Chance is 25%.
5. **Test-retest anchor (about 1 min, 1 item).** Re-present a probe the founder answered 4+ weeks ago, without showing the old answer, and ask what they would choose. Over time this estimates the founder's self-consistency ceiling, and arm accuracy is reported as a fraction of it, the way Park et al. normalize.
6. **Gut sanity item (optional, 30 s).** Rate one arm's output 1-5 on "that's me" and log it, but never use it alone. Compare its mean for D and B against P to quantify Barnum inflation.

**Logging (one append-only table, e.g. a JSONL or sheet row per judgment):**
- Columns: `date, trial_type (pair|decoy|heldout|retest|gut), probe_id, arm_left, arm_right, position_of_each, choice (L|R|tie|index), latency_s, model_version, principles_version, note`.
- Freeze `principles_version` and `model_version`. When either changes, start a new comparison block rather than pooling.
- Analyze monthly with an exact binomial sign test per arm-pair on decisive trials. Fit Bradley-Terry across all arms. Report the held-out accuracy per arm with a Wilson CI, plus decoy hit rate and tie rate.

**When to trust a difference** (binomial power, α=0.05 one-sided, 80% power; my calculation):
- P vs R pairwise: about 23 decisive judgments to confirm a strong 75/25 preference, about 37 for 70/30 and about 69 for 65/35. At 8 pairs/week spread over 5-6 arm-pairs, a *specific* pair accumulates only 1-2 judgments/week. So concentrate: for the headline question, give P vs R and P vs P+R about 4 of the 8 weekly pairs each, which reaches about 23-37 in 6-9 weeks. Do not read anything into fewer than about 20 decisive trials (CI ±0.22).
- Decoy test: if the founder picks their own set in at least 5 of 8 trials (chance 25%), discrimination is real. If they can't after about 14 trials, the principles are too generic to be "theirs". Fix that before comparing arms.
- **Stop rule for "principles are worse than generic":** if P fails to beat B in pairwise comparisons (win rate under 60% after 30+ decisive trials), or P's held-out accuracy is within the CI of B's, the principles are carrying stereotype, not person. That is the Funhouse-mirror failure.
- Held-out probes: with 2-4 probes/week, 8-12 weeks gives 20-40 probes. Treat arm accuracy differences under about 15 points as noise at that n (Wilson CI on n=30 is roughly ±0.17).

**What would support the founder's thesis:**
1. P (or P+R) beats R in blind pairwise comparison at 65% or more over 30+ trials.
2. P beats R on held-out accuracy.
3. P beats B clearly.
4. The founder identifies their own principles among decoys at 60% or more.

If (1) holds but (2) and (4) fail, the principles are flattering rather than faithful.
