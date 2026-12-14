# From recurring themes to personal decision principles: how to distill a person into directives an agent can act on

Method note: web search worked in this session, but WebFetch could not reach arxiv.org, aclanthology.org, huggingface.co or proceedings.iclr.cc (DNS-blocked by the session's network policy). It could reach anthropic.com. So most paper figures below come from search-result excerpts of the papers' own HTML/PDF pages, not from reading the full text myself. Where a number has only been seen in a snippet, it says "(snippet)". Papers with 2026 arXiv IDs (2601–2610.xxxxx) are recent preprints, and I could not check whether they have been peer-reviewed.

---

## Q1. Principle and constitution induction: do compact principles predict held-out choices as well as raw examples?

### Takeaway
Across every study that measured both, raw examples hold the most information. Well-built natural-language profiles or principles recover most of it, roughly 70% to near parity, and they are scrutable, editable and cheap. Both beat demographics and generic defaults by a wide margin. No study I found shows principles alone beating raw examples on held-out individual prediction. Compression works when the principles are fitted and tested against the person's actual choices, not written freehand.

### Cited Findings
- **Constitutional AI (Bai et al. 2022)** trains harmlessness from a short list of natural-language principles. A model critiques and revises its own outputs against these principles, and an AI preference model uses them to label comparisons. Background knowledge; I did not re-fetch it — [arXiv 2212.08073](https://arxiv.org/abs/2212.08073).
- **Specific vs general principles (Kundu et al., Anthropic 2023).** The largest dialogue models could learn broadly harmless behaviour from one general principle ("do what's best for humanity"). Detailed constitutions still gave finer control over specific harm types, and the authors conclude that both general and specific principles have value — [Anthropic](https://www.anthropic.com/research/specific-versus-general-principles-for-constitutional-ai); [arXiv 2310.13798](https://arxiv.org/abs/2310.13798v1).
- **Collective Constitutional AI (Anthropic + CIP, 2023).**
  - About 1,000 Americans contributed through Polis. The resulting public constitution shared about 50% of its concepts with Anthropic's own.
  - Public principles tended to describe desired behaviour rather than prohibit undesired behaviour.
  - 275 moderated statements were deduplicated down to the length of the 58-principle standard constitution. The team was unsure whether that merging traded away fidelity.
  - Statements that lacked consensus across opinion groups were dropped, for example collective welfare vs individual liberty. Conflict was handled by omission, not by stating a priority.
  - The trained model was about as helpful and harmless as the standard model and showed lower BBQ bias.
  - Translating "the AI should not X" into "choose the response that is more X" required subjective editing, and the team weighed whether a standardized template would work better.
  - [Anthropic](https://www.anthropic.com/research/collective-constitutional-ai-aligning-a-language-model-with-public-input) (fetched).
- **Inverse Constitutional AI (Findeis et al., ICLR 2025)** frames interpreting pairwise preference data as a compression problem: find natural-language principles that let an LLM annotator reconstruct the original choices — [arXiv 2406.06560](https://arxiv.org/abs/2406.06560); [ICLR](https://iclr.cc/virtual/2025/poster/30711).
  - Personal results (snippet). A constitution generated from one Chatbot Arena user's annotations reproduced that user's choices at 93.06% agreement (User A) and 94.44% (User B). The default GPT-4o annotator scored 83.33% on User A. User A's constitution applied to User B scored only 79.63% — [arXiv html v2](https://arxiv.org/html/2406.06560v2).
  - That transfer drop is the relevant point for WAKA: a principle set that is genuinely personal predicts its owner better than someone else's set does. That is a discriminativeness test. The sample sizes per user are small; check the paper.
  - The authors warn that principles may correlate with an individual's annotations, but no causal link to the annotator's reasoning can be proven (snippet) — [arXiv html v2](https://arxiv.org/html/2406.06560v2).
  - ICAI was also applied to PRISM and found that different demographic groups have distinct "constitutions" (snippet) — same source.
- **Limits of ICAI:**
  - **Henneking & Beger 2025 (Cornell):** principles were often heavily tailored to the specific sample they came from. They changed the generation prompt to push for more generalizable principles, and in-context alignment with the principles gave only modest improvements (snippet) — [arXiv 2501.17112](https://arxiv.org/abs/2501.17112v2).
  - **Kostolansky (MIT thesis 2024):** a clustering-based ICAI failed to extract a constitution, because clusters followed the topics in the data, not the preferences (snippet) — [MIT DSpace](https://dspace.mit.edu/entities/publication/4a6a4759-15f3-4f30-a6c7-679bd6ed8cfa).
  - **"Open Problems in Constitutional Preference Reconstruction" (arXiv 2606.30116, June 2026):**
    - A flat list of principles is not yet an executable decision rule, because how principles combine into a verdict is left unstated.
    - With the principles held fixed, an LLM judge and a majority vote over the same principles agree only 73% of the time.
    - Refinement (ICAI+) raises agreement between executors to 78%.
    - Transparent executors (majority vote, priority vote, tree over principle votes) reach LLM-judge-level accuracy, about 66%.
    - Disagreement between executors is read as underspecification of the constitution.
    - (snippet) — [arXiv 2606.30116](https://arxiv.org/abs/2606.30116).
- **Value Profiles (Sorensen et al., EMNLP 2025).** This is the closest analogue to WAKA's Layer 4 — [arXiv 2503.15484](https://arxiv.org/abs/2503.15484); [ACL Anthology](https://aclanthology.org/2025.emnlp-main.106/).
  - Setup: an encoder LLM writes a free-text "value profile" from a few of a rater's ratings, and a steerable decoder predicts that rater's held-out ratings from the profile.
  - Ranking by information, via an extension of V-information on held-out loss: demonstrations > value profiles > demographics.
  - Profiles kept more than 70% of the useful predictive information in the demonstrations.
  - Giving the decoder in-context examples significantly improved held-out accuracy and loss (p<.001) across four datasets.
  - Clustering people by value profile explained rater variation better than the most predictive demographic groupings.
  - The authors argue that profiles are more scrutable, interpretable and steerable.
- **IndieValueCatalog (Jiang, Sorensen, Levine, Choi; ACL 2025).** Frontier LLMs reached only 55–65% accuracy when predicting an individual's value judgments from that person's other stated value statements (929 World Values Survey-derived statements, 93K people). Demographics alone do not approximate individual values — [arXiv 2410.03868](https://arxiv.org/abs/2410.03868v2); [ACL](https://aclanthology.org/2025.acl-long.336).
- **Language-based user profiles for recommendation (Zhou, Dai, Joachims et al. 2024, Cornell).** An LLM condenses MovieLens history into a text profile. Profile-based prediction showed no systematic accuracy loss against prediction from raw history on pairwise tasks, could be more accurate in cold start, and cut latency — [arXiv 2402.15623](https://arxiv.org/pdf/2402.15623); [Cornell PDF](https://www.cs.cornell.edu/people/tj/publications/zhou_etal_24a.pdf).
- **Reproduction with open-weight models (arXiv 2609.19831).** Concise profiles came close to full raw review histories: nDCG@10 0.929 vs 0.926; MAE 0.784 vs 0.763, slightly favouring raw history. The authors call profiles "highly competitive", not superior (snippet) — [arXiv 2609.19831](https://arxiv.org/html/2609.19831).
- **Spotify podcast judging (2025).** A profile distilled from listening history roughly matched raw history: ROC-AUC 0.6442 vs 0.6476. Accuracy rose as more episodes went into the profile — [Spotify Research](https://research.atspotify.com/2025/9/profile-aware-llm-as-a-judge-for-podcasts-a-better-middle-ground-between).
- **Generative Agent Simulations of 1,000 People (Park et al. 2024).**
  - Agents built from 2-hour interviews reached about 0.85 normalized accuracy on the General Social Survey (GSS), relative to people's own two-week test–retest consistency.
  - Persona-description agents scored about 0.70 (secondary sources), with demographic agents in the same range.
  - Agents built from GPT-4o bullet-point summaries of the interviews scored about 0.83, close to full transcripts.
  - Agents with 80% of the interview randomly removed still scored about 0.79.
  - [arXiv 2411.10109](https://arxiv.org/pdf/2411.10109v1); [Stanford HAI brief](https://hai.stanford.edu/assets/files/hai-policy-brief-simulating-human-behavior-with-ai-agents.pdf).
  - One appendix version of the paper gives item-match numbers (68.7% summary vs 69.4% interview vs 60.4% demographic), but the search excerpt contained an anomaly I could not verify, so those figures are excluded.
- **PREDICT (Apple, 2024).** Inferred preferences are refined iteratively: the agent acts on its current preferences, and wherever its trajectory differs from the user's, the LLM revises the preferences to explain the gap. Preferences are decomposed into components and validated across multiple trajectories. Reported gains over baselines: 66.2% in a gridworld and 41.0% on PLUME. The follow-up PROSE (writing preferences) reports 33% over CIPHER — [arXiv 2410.06273](https://arxiv.org/abs/2410.06273v1); [Apple ML](https://machinelearning.apple.com/research/predict); [PROSE](https://machinelearning.apple.com/research/predicting-preferences).
- **POPI (TMLR 2026).** Unoptimized models produce summaries that are verbose and structurally generic across personas. After optimizing the summarizer for downstream personalization, the summaries became compact and persona-specific, and they carry most of the personalization signal (snippet) — [arXiv 2510.17881](https://arxiv.org/pdf/2510.17881).
- **Grounded Constitutional AI (Bell et al., FAccT 2026).**
  - It extends ICAI by using people's stated reasons for their preferences, plus general principles drawn from their value statements. This separates "general" from "contextual" principles.
  - Motivation: a single preference may rest on multiple unrelated or even conflicting reasons.
  - Survey participants judged the resulting constitution more morally grounded, coherent and pluralistic.
  - [arXiv 2601.18760](https://arxiv.org/abs/2601.18760).
- **Personalized Soups (Jang et al. 2023).** Decomposing preferences into a few declared dimensions and merging per-dimension policies after training scales linearly with the number of new preferences and needs no retraining per preference — [arXiv 2310.11564](https://arxiv.org/abs/2310.11564v1).
- I found no search results for PersonalLLM. The OpenAI Model Spec's chain of command also did not come back in search; I know of it from background only and it is not cited here.

### Inferences
- The evidence favours a hybrid over "principles instead of raw inspirations". In every measured setting, demonstrations ≥ profiles > demographics/generic. The founder's belief that principles alone beat raw inspirations is not supported as stated. What is supported:
  - Principles retain most of the signal.
  - Principles beat a generic agent and a persona/demographic sketch.
  - Principles win on cost, latency, editability and robustness to long-context degradation.
  - Principles plus a few retrieved exemplars is the likely best configuration. Value Profiles' decoder, Park's interview agents and PREDICT all condition on examples or near-raw material.
- The methods that produce good compressed principles all share one move: **fit against held-out choices, then revise**.
  - ICAI keeps a principle only if it helps reconstruct preferences.
  - PREDICT revises when the agent's action differs from the person's.
  - POPI optimizes the summary for downstream accuracy.
  - WAKA's current gate, "an LLM grounding check verifies support", checks that a principle is consistent with the evidence. It does not check that it is predictive. Consistency with evidence is exactly what horoscopes satisfy.
- The ICAI cross-user drop (93% own vs 80% someone else's) is a ready-made test for "is this me": score each principle set on the owner's held-out choices and on other people's.

### Gaps
- No study found that tests principles derived from *positive-only saves* (inspirations) rather than pairwise choices or ratings. All the compression results use explicit choice or rating data.
- I could not read the full ICAI or Value Profiles tables, including per-user sample sizes and any few-shot-examples baseline in ICAI.
- No source found that compares "principles only" vs "raw examples only" vs "both" on agent decision fidelity in open-ended tasks, which is WAKA's actual use case.

---

## Q2. Revealed vs stated preferences; IRL and Bayesian inverse planning from sparse, positive-only behaviour

### Takeaway
What someone saves is a revealed but positive-only, cost-free signal. Inverse-planning theory says that preferences are identifiable mainly from choices made *under cost or tradeoff*, which saves usually are not. Recommender-systems practice treats unobserved items as "less preferred", not as "disliked". Stated priorities predict actual choices only weakly. So WAKA should (a) build contrasts by comparing saves against what was seen but not saved, and (b) treat owner-declared principles as hypotheses to test against behaviour, not as ground truth.

### Cited Findings
- **Inverse planning (Baker, Saxe & Tenenbaum 2009; Baker et al. 2017).** Observers infer goals and beliefs by inverting a model of rational planning (an MDP), and do so from sparse, noisy data — [Baker et al. 2017 PDF](https://saxelab.mit.edu/wp-content/uploads/2018/11/Baker.etal_.2017.pdf); [MIT DSpace overview](https://dspace.mit.edu/bitstream/handle/1721.1/113204/CommonsensePsychology_Final.pdf?sequence=1).
- **Naïve Utility Calculus (Jara-Ettinger et al.).** People model an agent as choosing the plan that maximizes reward minus cost. A choice reveals a preference in proportion to the cost the agent paid for it. Preschoolers already make graded evaluations guided by action costs — [Cognitive Psychology 2020](https://compdevlab.yale.edu/docs/2020/cogpsych_NUC.pdf); [TiCS review](https://cscl.yale.edu/docs/Jara-EttingerGweonShulzTenenbaum_TiCS.pdf); [CogSci 2014](https://cscl.yale.edu/docs/JaraEttKim_cogsci2014.pdf).
- **Inverse decision-making.** Preference learning can be modelled as inverting a decision model to infer the preferences behind an observed choice — [PMC5572562](https://pmc.ncbi.nlm.nih.gov/articles/PMC5572562) (authors not confirmed from snippet).
- **One-class / implicit feedback.**
  - Pan et al. 2008 introduced one-class collaborative filtering. With positive-only data, an unobserved item could mean dislike, unawareness, or not yet seen.
  - Rendle et al.'s BPR (UAI 2009) handles this by assuming observed items are preferred over unobserved ones. It trains on (user, observed, unobserved) triplets rather than treating missing items as negatives.
  - [BPR, PMLR](https://proceedings.mlr.press/r7/rendle09a.html); [arXiv 1205.2618](https://arxiv.org/pdf/1205.2618).
- **Stated priorities predict ratings weakly ("Abstract Priorities, Concrete Rewards", arXiv 2610.30763).** In PRISM, participants rated how important seven response attributes were, then rated responses. Stated priorities aligned more with aggregate attribute profiles than with designed proxies. Concrete requests tracked the weight on length. There were stable individual differences but only small predictive gains from personal information. None of four ways of incorporating stated priorities beat its pooled baseline detectably (snippet) — [arXiv 2610.30763](https://arxiv.org/pdf/2610.30763).
- **Want-self vs should-self (Milkman, Rogers & Bazerman 2008/2009).** People predict they will choose "should" options but reveal "want" choices when choices are immediate. In DVD rental data, "should" films sat unwatched longer. The should-self wins more when options are framed at a high level — [HBS Working Knowledge](https://www.library.hbs.edu/working-knowledge/understanding-the-want-vs-should-decision); [Milkman et al. 2009 PDF](https://gwern.net/doc/psychology/cognitive-bias/2009-milkman.pdf).
- **Schwartz values.** Values guide behaviour through tradeoffs among competing values. Self-reported values predict many attitudes and behaviours, but people differ in how much they act on the values they articulate — [Annual Review of Psychology](https://annualreviews.org/doi/abs/10.1146/annurev-psych-020821-125100); [PMC8518993](https://pmc.ncbi.nlm.nih.gov/articles/PMC8518993).

### Inferences
- A save costs nothing, so under Naïve Utility Calculus a single save is weak evidence about what someone will *trade away*. The strongest evidence of a principle is a save or action where the person visibly paid a cost or passed up a tempting alternative. WAKA should weight such evidence more heavily, or ask for it.
- Inspirations reflect, almost by construction, the aspirational, high-construal "should-self". They predict what the person admires more than what they do. An agent acting on inspiration-derived principles may be more aspirational than the person. That suits an "ambition" product, but it should be labelled, not mistaken for fidelity.
- A BPR-style contrast is available inside WAKA: items the person saw or dismissed but did not save act as "less preferred" anchors for contrastive principle checks.

### Gaps
- I found no work applying IRL or inverse planning specifically to bookmark- or save-style aspirational collections.
- No quantitative value–behaviour correlation from a meta-analysis was retrieved. The search pointed to Bardi & Schwartz 2003 but did not return its figures.

---

## Q3. Making principles distinctive: anti-horoscope tests and tradeoff framing

### Takeaway
Horoscope-like principles are a known, measurable failure mode: the Barnum effect in psychology, "generic summaries" in LLM personalization, lack of "individuation" in LLM persona simulation. The fixes in the literature and in practice are all contrastive:
- Does the principle separate this person from a default or population?
- Does it predict their choice against a plausible alternative?
- Does it name what they give up?

### Cited Findings
- **Barnum (Forer) effect.** People rate vague, generally applicable descriptions as highly accurate for themselves. The effect is strongest for positive statements. Genuinely accurate feedback is rated only somewhat more accurate than bogus feedback. So the owner's acceptance ("yes, that's me") is a poor validity signal — [Britannica](https://www.britannica.com/science/Barnum-Effect); [Wikipedia](https://en.wikipedia.org/wiki/Barnum_effect).
- **CoMPosT (Cheng, Piccardi & Yang, EMNLP 2023)** defines caricature in LLM simulations by two measures:
  - Individuation: can the persona's outputs be told apart from the default response for the topic?
  - Exaggeration along a persona–topic semantic axis.
  - General, uncontroversial topics were more prone to caricature.
  - [ACL Anthology](https://aclanthology.org/2023.emnlp-main.669); [arXiv 2310.11501](https://arxiv.org/abs/2310.11501v1).
- **EGISES (iCOPERNICUS).** It measures whether a model can tell user profiles apart and produce outputs whose differences are proportionate to the profile differences — [arXiv 2410.00149](https://arxiv.org/html/2410.00149).
- **BUMP (arXiv 2606.05336).** Generated profiles are scored by retrieval in both directions: profile → the user's held-out interactions, and held-out interaction → the right profile among others. This tests whether a profile is specific enough to identify its owner (snippet) — [arXiv 2606.05336](https://arxiv.org/pdf/2606.05336).
- **POPI.** Unoptimized LLM summaries are "verbose and structurally generic across personas", and become persona-specific only when trained for downstream prediction (snippet) — [arXiv 2510.17881](https://arxiv.org/pdf/2510.17881).
- **ICAI's own-vs-other test (93.06% vs 79.63%).** Distinctiveness shows up as a cross-person drop in prediction — [arXiv html v2](https://arxiv.org/html/2406.06560v2).
- **Amazon tenets.**
  - Tenets carry "unless you know better ones" so they stay revisable.
  - AWS guidance warns against vague statements that apply everywhere and say little.
  - It also says there will be tension between tenets (e.g. agility vs policy enforcement), and that's okay.
  - Tenets are meant as a compass for high-quality, high-velocity decisions.
  - [AWS Enterprise Strategy blog](https://aws.amazon.com/blogs/enterprise-strategy/tenets-supercharging-decision-making); [AWS: from empty values to working principles](https://aws.amazon.com/blogs/enterprise-strategy/from-empty-values-to-working-principles-a-leaders-guide); [Kindel on tenets](https://blog.kindel.com/2020/02/10/tenets/); [bardoloi](https://bardoloi.github.io/blog/2018/12/05/unless-you-know-better-ones/).
- **Dalio, *Principles*.** Principles are explicit decision rules. When people disagree, they first try to agree on which principle should decide the case. Opinions are weighted by believability (track record) — [principles.com](https://principles.com/principles/633d5d13-8610-425f-ad62-cd62347d9165); [opensource.com summary](https://opensource.com/open-organization/18/3/dalio-principles-1).
- **Schwartz circumplex.** Prioritizing one value implies a lower priority on the opposing value. A value only carries information as a *relative* priority against an opposing value — [Wikipedia: theory of basic values](https://en.wikipedia.org/wiki/Theory_of_basic_human_values); [Annual Review](https://annualreviews.org/doi/abs/10.1146/annurev-psych-020821-125100).

### Inferences
- "Frugal mindset" is a horoscope because nearly everyone endorses frugality in the abstract (positive valence, high construal). It becomes a principle when it states the opposing value it beats and roughly where it breaks: "I'll pay in time to save money — DIY / cheaper tool over a paid convenience — except where it buys learning speed." The Schwartz structure and the AWS "tension" guidance both say a value is defined by what it is ranked above.
- Three cheap tests can be automated:
  1. **Population-swap test (ICAI/BUMP-style).** Does the principle predict the owner's held-out signals or choices better than those of other users, or of a synthetic "typical user"? If it predicts everyone equally, it is Barnum.
  2. **Default-agent test (CoMPosT individuation).** Would a generic assistant with no profile already make the decision this principle recommends? If yes, the principle adds no information.
  3. **Alternative-choice probe.** Generate a pair of plausible options that both look good. A principle passes only if it picks a side, and the side matches the person's evidence.
- The owner saying "yes, that's me" must not count as validation (Barnum). An owner-*predicted* choice that the principle gets right should count.

### Gaps
- No peer-reviewed study was found that directly measures the "Barnum-ness" of LLM-generated user principles. EGISES, BUMP and CoMPosT are the nearest operationalizations.
- There is no empirical evidence that the "X even at the cost of Y" phrasing improves agent fidelity. The support is theoretical (Schwartz) and practitioner (AWS, Dalio).

---

## Q4. Granularity, conflict and priority: how many principles, and how they combine

### Takeaway
A list of principles is under-specified until you say how they combine. Even with fixed principles, different executors agree only about 73–78% of the time. Working systems use either an explicit order (Claude's constitution: holistic, not strict), a revisable priority over tensions (Amazon), or consensus-only inclusion (CCAI). A general principle generalizes surprisingly far, and specific principles add control. Preferences decompose into a small number of dimensions.

### Cited Findings
- Composition ambiguity: with principles fixed, LLM-judge and majority-vote executors agree 73%, and 78% after ICAI+ refinement (snippet) — [arXiv 2606.30116](https://arxiv.org/abs/2606.30116).
- **Claude's constitution** lists core values in priority order (broadly safe, then broadly ethical, then the rest) and describes the ordering as holistic rather than strict. It calls itself the final authority on Claude's behaviour — [Anthropic constitution](https://www.anthropic.com/constitution); [announcement](https://www.anthropic.com/news/claude-new-constitution).
- CCAI dropped contested principles that lacked cross-group consensus rather than encoding a priority, and merged 275 statements to the standard constitution's length (58 principles) — [Anthropic CCAI](https://www.anthropic.com/research/collective-constitutional-ai-aligning-a-language-model-with-public-input).
- Specific vs general: one general principle generalizes in large models, and specific principles give fine control — [Anthropic](https://www.anthropic.com/research/specific-versus-general-principles-for-constitutional-ai).
- GCAI separates general principles (from value statements) from contextual principles (from interaction-time preferences and reasons) — [arXiv 2601.18760](https://arxiv.org/abs/2601.18760).
- P-Soups decomposes personal preference into a few declared dimensions and composes them after training — [arXiv 2310.11564](https://arxiv.org/abs/2310.11564v1).
- Amazon: tension between tenets is expected, and tenets are revisable ("unless you know better ones") — [AWS](https://aws.amazon.com/blogs/enterprise-strategy/tenets-supercharging-decision-making).

### Inferences
- WAKA's "rankable" plus "contested" states already cover part of this. What is missing is an explicit **resolution rule** for each contested pair ("when A and B conflict, A, unless C"). Without it, two agents reading the same principle set will act differently about a quarter of the time.
- Size. ICAI-style personal constitutions and Amazon tenet sets are both short lists. The research does not give an optimum count; it gives a test: add principles only while held-out prediction improves.
- The structure should be two-level: a few context-free principles, and context rules compiled from them. This matches GCAI's general/contextual split and WAKA's "frugal → ≤$100 for LLM testing" design.

### Gaps
- No study found that measures the optimal *number* of personal principles for prediction.
- I could not retrieve the OpenAI Model Spec's chain-of-command text in this session.

---

## Q5. Evidence thresholds, stability, and aspiration vs habit

### Takeaway
Most of the predictive signal comes from the first handful of examples: about 5–10 items match 50 in recommendation, and 20% of an interview still gives about 0.79 normalized accuracy. A count threshold (≥3 signals) is therefore defensible for *proposing* a principle, but not for *trusting* one. Trust should come from passing held-out prediction. Adult value hierarchies are fairly stable, but individual value statements predict behaviour imperfectly, so aspiration and habit must be kept as separate types.

### Cited Findings
- **History saturation:**
  - LLM recommenders do about as well with 5–10 history items as with 50, about 88% cheaper (single preprint, snippet) — [arXiv 2601.20316](https://arxiv.org/html/2601.20316v1).
  - PersonaFactor: performance rises quickly with the first few items, then saturates — [arXiv 2610.16372](https://arxiv.org/pdf/2610.16372).
  - MoF: longer history does not consistently help — [arXiv 2610.08330](https://arxiv.org/pdf/2610.08330).
  - LLMs learning from choice data show limited gains from more history — [arXiv 2401.07345](https://arxiv.org/pdf/2401.07345).
  - Contrary: NextQuill reports gains with more history, but tested only two history lengths — [arXiv 2506.02368](https://arxiv.org/pdf/2506.02368).
- Park et al.: 80% of the interview removed still gave about 0.79 GSS normalized accuracy (vs 0.85), degrading roughly linearly — [arXiv 2411.10109](https://arxiv.org/pdf/2411.10109v1).
- Spotify: profile-judge accuracy rose with more episodes in the profile — [Spotify Research](https://research.atspotify.com/2025/9/profile-aware-llm-as-a-judge-for-podcasts-a-better-middle-ground-between).
- **Value stability:**
  - Value hierarchies are described as fairly stable, comparable to personality traits, though evidence from young adulthood onwards is scarce.
  - A 3-year study of adults aged 25–71 found rises in self-transcendence and conservation, a fall in openness to change, and stable hedonism and conformity.
  - [PMC8518993](https://pmc.ncbi.nlm.nih.gov/articles/PMC8518993); [Nature Sci Rep 2022](https://www.nature.com/articles/s41598-022-22862-1.pdf); [Annual Review](https://annualreviews.org/doi/abs/10.1146/annurev-psych-020821-125100).
- Aspiration vs habit: the gap between stated "should" and revealed "want" is systematic, not random noise (Milkman et al.) — [HBS](https://www.library.hbs.edu/working-knowledge/understanding-the-want-vs-should-decision).
- Stated priorities gave small or undetectable gains over pooled baselines in PRISM (snippet) — [arXiv 2610.30763](https://arxiv.org/pdf/2610.30763).

### Inferences
- A threshold of three distinct signals is fine as a gate for *candidacy*. Promotion to "agent may act on this" should require passing a held-out test: hold out the newest k signals or choices and check whether the principle predicts them better than the alternatives and better than other users' principles.
- Stability should be measured, not assumed. A principle that keeps winning predictions as new inspirations arrive is "settled"; one that starts losing is "drifting". This fits the founder law "fading never deletes" and the rule "never finished".
- Each principle should carry a type:
  - **revealed**: supported by costly or acted-on choices;
  - **aspirational**: owner-declared, or supported only by admired saves;
  - **contested**.
- An agent acting for the person should consult revealed principles for "what would they do" and aspirational ones only when asked to "push me".

### Gaps
- No source gives an evidence threshold for inferring a stable *personal* value from aspirational saves specifically.
- No longitudinal study of LLM-inferred personal principles was found.

---

## Implications for WAKA

Ranked by expected impact on the observed "horoscope" failure and on agent fidelity.

1. **Replace the "grounding" gate with a held-out prediction gate.** This is the central change.
   - Today the LLM check asks "does the evidence support this principle?" Vague principles always pass that.
   - Adopt the ICAI/PREDICT/POPI loop instead. Hold out the person's most recent signals or choices. An agent given only the principle must predict them, in pairwise form ("which of these two would they save or choose?"), better than:
     - (a) a no-profile default agent;
     - (b) the same agent given another user's principles, or a synthetic "typical ambitious professional".
   - Keep a principle only if it adds lift. When it fails, revise it to explain the miss (PREDICT).
   - Evidence: ICAI own-user 93–94% vs default 83% vs other-user 80%; PREDICT +41–66%; POPI generic → specific only under downstream optimization.
2. **Mandate the contrastive tradeoff format: "X over Y, even at the cost of Z; except when W."**
   - A principle with no named loser cannot be tested and reads as a virtue.
   - Require the losing value to be something *other people plausibly choose*. Schwartz circumplex: a value is a relative priority. AWS: tension between tenets is expected. Barnum: positive, unopposed statements get accepted regardless of truth.
   - "Frugal mindset" becomes, for example, "spend time before money on experiments; buy speed only once the bet is proven". The "≤$100 for LLM testing" rule then compiles from it naturally.
3. **Add an automated discriminativeness battery to Layer 3→4 promotion.** Reject a principle if any of these fail:
   - **Population swap:** the principle predicts other users', or a synthetic population's, held-out choices about as well as the owner's (BUMP/ICAI).
   - **Default-agent individuation:** a generic assistant would already make the same call (CoMPosT).
   - **Alternative-choice probes:** generate pairs of options that both look good. The principle must pick a side, and the side must match the evidence.
   - **Proper-noun removal stays**, but it is necessary, not sufficient.
4. **Use negatives the product already has.**
   - Saves are positive-only and cost-free, so they reveal admiration more than tradeoffs (Naïve Utility Calculus, Milkman).
   - Treat seen-but-not-saved, dismissed, faded and archived items as BPR-style "less preferred" anchors.
   - Weight signals backed by costly actions (things the person did, paid for or gave up) above admired saves.
5. **Give each contested pair an explicit resolution rule and an executor.**
   - "Rankable" and "contested" are not enough: executors with the same principles disagree about 22–27% of the time when composition is implicit.
   - Store a pairwise priority ("A over B unless C") and use one deterministic composition method. The order can be holistic, Claude-constitution-style, but it must be written down.
6. **Type every principle as revealed, aspirational or contested.**
   - Owner-declared and inspiration-only principles should default to *aspirational*. They describe the should-self.
   - Promote to *revealed* only when costly behaviour or held-out choices confirm them.
   - Agents use revealed principles to "act as me" and aspirational ones to "act as who I'm becoming". Showing the gap between the two is itself a product insight.
7. **Treat "≥3 signals" as candidacy, not trust.** The first 5–10 items carry most of the signal, so three is a reasonable floor for proposing a principle. Trust and agent use should depend on the held-out test, re-run as new signals arrive, with "drifting" as a rendered state rather than deletion.
8. **Keep the set small and earn each addition.** Add a principle only if it improves held-out prediction of the existing set. Compile context rules beneath principles, following the GCAI general/contextual split.
9. **Hand agents principles plus a few retrieved exemplars, not principles alone.**

**On the founder's belief that an agent using principles will decide more like the person than one reading all raw inspirations:**
- **Not supported as stated.** Every head-to-head found shows raw demonstrations at least as informative as compressed profiles:
  - Value Profiles keep more than 70% of the information;
  - recommender profiles are at parity or slightly worse;
  - interview summaries score 0.83 vs 0.85 for full interviews.
- **Supported in weaker forms:**
  - Principles clearly beat no profile, demographics and persona sketches.
  - They match raw history at a fraction of the context. A search summary also mentioned a "RealPref" result that LLM preference following degrades as context grows; I could not locate its source URL, so treat that as unverified.
  - They are the only form the owner can inspect and correct.
  - They can encode tradeoffs and priorities that raw inspirations never state.
- **Where principles could beat raw inspirations:** on *decisions outside the topics of the saved items*. Raw saves are topic-bound, and Kostolansky's finding that clusters follow topics, not preferences, is a warning about this. A tradeoff principle can transfer to new domains. That claim is untested, which makes it the right experiment to run:
  - Build agents of three kinds: principles only, raw inspirations only, and principles plus top-k exemplars.
  - Score them on the owner's held-out real choices, split into same-domain and new-domain decisions.
  - Make the owner's correct-prediction rate, not their approval, the metric (Barnum).
