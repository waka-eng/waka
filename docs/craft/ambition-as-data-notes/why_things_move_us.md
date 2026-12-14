# Why Things Move Us: The Psychology Behind a Reaction, and How to Get From a Saved Object to the Value Behind It

Scope: (a) theories that explain what in a stimulus triggers a "heart reaction" and what that reveals about the person's goals and values; (b) methods for getting from a concrete object to the abstract value behind it, and how an LLM reading one saved item could run them with zero questions or one.

Source notes:
- arxiv.org and pubmed.ncbi.nlm.nih.gov could not be reached from this session (DNS blocked by the session's network policy). Claims about papers hosted there come from search-engine abstracts and snippets, not full text.
- Entries marked **[DOI, prior knowledge]** are canonical papers cited by DOI from background knowledge. None of them were fetched in this session. The citation is reliable, but read the paper before quoting exact numbers from it.

---

## 1. Appraisal theory: which appraisal dimensions separate interest, awe, being moved, admiration/envy and confusion, and what each implies about goals and values

### Takeaway
Appraisal theory says an emotion is defined by how a person evaluates a stimulus, not by the stimulus itself. The evaluations are novelty, goal relevance, coping potential, and compatibility with norms or the self. So the *type* of reaction to a saved item encodes how the item relates to the person's goals. For aesthetic and knowledge reactions, two appraisals do most of the work:
- **novelty-complexity** combined with **coping potential**. High coping potential gives interest; low coping potential gives confusion.
- Adding **goal relevance** and **normative significance** improves the account of interest across cultures.

### Cited Findings
- **Component process model (Scherer).** Emotions arise from a sequence of "stimulus evaluation checks": relevance (novelty, intrinsic pleasantness, goal relevance), implications (goal conduciveness, causal attribution, urgency), coping potential (control, power, adjustment), and normative significance (compatibility with internal standards, i.e. self-ideal, and external norms). — Scherer 2009, *Cognition & Emotion*, "The dynamic architecture of emotion" [DOI, prior knowledge](https://doi.org/10.1080/02699930902928969)
- **Smith & Ellsworth's dimensions.** Their study separated 15 emotions using roughly six to eight appraisal dimensions, among them pleasantness, anticipated effort, certainty, attentional activity, self/other responsibility, and situational control. — Smith & Ellsworth 1985, *JPSP* [DOI, prior knowledge](https://doi.org/10.1037/0022-3514.48.4.813)
- **Silvia's model of interest.** Interest can be captured by as few as two appraisals:
  - novelty-complexity;
  - coping potential, defined as "the estimation of having the skills, knowledge, and resources to deal with an event".

  — summarized in [Silvia & Kashdan 2009, *Social and Personality Psychology Compass*](https://mason.gmu.edu/~tkashdan/publications/silvia%20kashdan%20compass%202009.pdf) and the [knowledge-emotions chapter](https://pressbooks.pub/principalsofpsychf24/?p=104); primary source Silvia 2005, *Review of General Psychology*, "What is interesting?" [DOI, prior knowledge](https://doi.org/10.1037/1089-2680.9.4.342)
- **Interest vs. confusion.** Confusion shares the novelty-complexity appraisal with interest. It differs because the event is appraised as hard to understand, which is low coping potential. In Silvia's appraisal space, the coping-potential appraisal comes after surprise and leads to either interest or confusion. — [knowledge-emotions chapter](https://pressbooks.pub/principalsofpsychf24/?p=104); Silvia 2009, "Looking past pleasure: anger, confusion, disgust, pride, surprise, and other unusual aesthetic emotions" ([PDF](https://typeset.io/pdf/looking-past-pleasure-anger-confusion-disgust-pride-surprise-dxiycorcg6.pdf))
- **Interest vs. pleasure.** For visual art, interest correlates positively with complexity while pleasure correlates negatively with it. Interest and pleasure are therefore different appraisal outcomes, not two degrees of liking. — [Silvia & Kashdan 2009](https://mason.gmu.edu/~tkashdan/publications/silvia%20kashdan%20compass%202009.pdf)
- **Applied to product design.** High coping potential was necessary for interest. When coping potential was low, participants reported annoyance instead. — [International Journal of Design article](https://ijdesign.org/index.php/IJDesign/article/download/1037/465)
- **Cross-national test (2024).** Interest was best captured by coping potential, goal relevance, and normative significance. This broadens Silvia's two-factor account to include whether the item matters for the person's goals and fits their standards. — [Dukes et al. 2024, *Scientific Reports*](https://unige.ch/fapse/e3lab/files/5417/2513/0101/dukes_2024_scirep.pdf)
- **Curiosity (2025).** When relevance is high but coping potential is low, the knowledge gap tends to produce anxiety and information avoidance rather than curiosity. — [*Affective Science* 2025](https://link.springer.com/article/10.1007/s42761-025-00328-7)
- **Awe.** Keltner & Haidt propose two central appraisals present in all clear cases of awe:
  - *perceived vastness*, which may be physical, social, conceptual, or in ability;
  - *need for accommodation*, meaning the experience forces an update to existing mental structures.

  Most later awe research adopts these two as prototypical. — [Keltner & Haidt 2003, *Cognition & Emotion*](https://pubmed.ncbi.nlm.nih.gov/29715721/) (record; [DOI, prior knowledge](https://doi.org/10.1080/02699930302297)); [GGSC awe white paper](https://ggsc.berkeley.edu/images/uploads/GGSC-JTF_White_Paper-Awe_FINAL.pdf); [APS Observer](https://www.psychologicalscience.org/observer/all-about-awe)
- **Measuring aesthetic emotions.** AESTHEMOS is a validated self-report scale with 21 subscales of aesthetic emotions. They cover prototypical aesthetic emotions (feeling of beauty, being moved, fascination, awe), pleasing emotions, epistemic emotions (interest, insight), and negative ones (confusion, boredom, ugliness). — Schindler et al. 2017, *PLoS ONE* [DOI, prior knowledge](https://doi.org/10.1371/journal.pone.0178899)

### Inferences
- An LLM can classify each save into a reaction family that maps onto appraisal profiles:

  | Reaction | Appraisal profile | What it implies about the person |
  |---|---|---|
  | Interest | Novel/complex, plus "I can get this" | A learning frontier in a domain the person is already partly competent in |
  | Confusion that was saved anyway | Novel/complex, plus "I can't get this yet" | A gap they want to close |
  | Awe | Vast, plus "this breaks my frame" | A frame shift or a scale they aspire to |
  | Pleasure/beauty | Fluent, pleasing | Taste, i.e. preference rather than goal |
  | Being moved | Values affirmed | See section 2 |
  | Admiration/envy | Someone else's standard exceeds mine | See section 2 |

- Of these appraisals, **goal relevance** and **norm/self-compatibility** carry the "why". Novelty and coping potential describe how the person relates to the item; goal relevance and norm-compatibility describe what the person wants. Extraction should therefore always try to fill "relevant to which goal" and "consistent with which standard".
- Telling *pleasure* apart from *interest* is directly useful against generic themes. Pleasure-saves (beautiful, fluent) reveal taste. Interest-saves (complex, slightly beyond reach) reveal growth direction. Merging the two produces themes like "you like design".

### Gaps
- I did not fetch Silvia's primary papers, so effect sizes for the novelty × coping potential interaction are not reported here.
- I found no study that infers appraisal profiles from a saved artifact alone, without the person's self-report. All appraisal evidence comes from self-ratings collected at the moment of experience.

---

## 2. Being moved (kama muta), awe, elevation, admiration for skill vs. virtue, envy: what a save that evokes each one tells you

### Takeaway
"Other-praising" and "self-transcendent" emotions differ in their **trigger** (whose excellence, of what kind) and in the **action tendency** they produce. That makes each one a pointer to a specific kind of value or goal:
- **Kama muta / being moved:** communal bonds suddenly intensify, so the person values connection, devotion, or belonging.
- **Elevation:** moral excellence, so the person wants to be good to others.
- **Admiration:** non-moral skill, so the person wants to improve in that domain.
- **Gratitude:** a benefactor.
- **Awe:** vastness, so the person is shifting frame or making themselves smaller relative to something bigger.

### Cited Findings
- **Kama muta, the core claim.** Kama muta is the emotion evoked when a communal sharing relationship *suddenly intensifies*. It is recognized by five facets:
  - an appraisal (sudden intensification of communal sharing);
  - lexical labels such as "moved" or "touched";
  - positive valence;
  - bodily sensations: warmth in the chest, moist eyes or tears, chills or piloerection;
  - a motivation to devote oneself to communal bonds.

  — [Kama muta overview](https://www.wikipedia.org/wiki/Kama_muta); [University of Oslo news](https://www.sv.uio.no/psi/english/research/news-and-events/news/2018/moved-by-love.html); Fiske, Seibt & Schubert 2019, *Emotion Review*, "The sudden devotion emotion" [DOI, prior knowledge](https://doi.org/10.1177/1754073917723167)
- **Kama muta across cultures.** A 19-nation, 15-language study (KAVIAR) found kama muta experiences largely consistent across cultures, while the intensity of the five facets varied. — [Zickfeld et al. 2018 KAVIAR](https://www.openu.ac.il/Lists/MediaServer_Documents/PersonalSites/DrRavitNussinson/Zickfeld%20et%20al.%20(2018)%20KAVIAR%20Project.pdf)
- **Triggers of kama muta.** These include romantic, parental, patriotic, and team-based relationships, plus acts that make people physically alike, such as synchrony or ritual. Fiske et al. argue that cultures evolved practices, narratives, arts, and artifacts whose core function is to evoke kama muta. — [UCLA Health release](https://www.uclahealth.org/news/release/what-does-it-mean-to-be-moved-by-love); [ISCTE chapter](https://repositorio-iul.iscte.pt/bitstream/10071/16225/5/kama_muta_in_culture_website.pdf)
- **Being moved more broadly.** Menninghaus et al. found being moved is linked to significant relationship and life events (death, birth, reunion, separation) and often mixes joy and sadness. — Menninghaus et al. 2015, *PLoS ONE* [DOI, prior knowledge](https://doi.org/10.1371/journal.pone.0128451). A rival philosophical account (Cova & Deonna 2014) holds that being moved is the response to a *core positive value* standing out. This is the strongest theoretical support for reading "moved" saves as value signals. [prior knowledge; no URL verified]
- **Other-praising emotions.** Algoe & Haidt (2009, *Journal of Positive Psychology*, "Witnessing excellence in action") treat elevation, gratitude, and admiration as distinct responses to someone else's exemplary conduct. Across recall, video induction, event-contingent diary, and letter-writing studies:
  - elevation motivates prosocial and affiliative action;
  - gratitude motivates strengthening the relationship with the benefactor;
  - admiration motivates self-improvement.

  — [PMC full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC2689844); [Haidt elevation page](https://pages.stern.nyu.edu/~jhaidt/elevation.html)
- **Admiration vs. elevation.** Algoe & Haidt restrict *admiration* to non-moral excellence (skill or talent); *elevation* responds to moral excellence (virtue). Later commentators call the admiration definition narrow. — [Elevation (emotion)](https://www.wikipedia.org/wiki/Elevation_(emotion)); [Frontiers 2024](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2024.1392331/epub)
- **Admiration and self-improvement.** Later work cites this finding: witnessing admirable acts increases motivation for self-improvement *in the domain of the witnessed excellence*. — [Exeter repository](https://ore.exeter.ac.uk/rest/bitstreams/98459/retrieve)
- **Benign envy.** Van de Ven, Zeelenberg & Pieters (2011, *PSPB*, "Why envy outperforms admiration") report that benign envy led to more self-improvement motivation and effort than admiration did. Admiration, in their account, is more passive. — [DOI, prior knowledge](https://doi.org/10.1177/0146167211400421). My search did not return this paper, so treat the direction of the effect as recalled rather than verified.

### Inferences
- From a single save, an LLM can estimate the **locus of excellence** (a person, a group, nature/cosmos, an idea, an object) and its **kind** (moral, skill, relational, scale). Those two variables almost determine the reaction family:

  | Locus and kind of excellence | Likely reaction | What it implies |
  |---|---|---|
  | A person's skill | Admiration or benign envy | "I want to be able to do this": an aspiration, i.e. a possible self in that domain |
  | A person's virtue or kindness | Elevation | "I want to be this kind of person to others": a self-transcendence or benevolence value |
  | A bond or reunion | Kama muta | "Belonging and devotion matter to me": a connection value |
  | Vastness or frame-breaking | Awe | Openness and a need for meaning |

- Under these theories, the useful signal is the **action tendency**, not the topic. Two saves about running (a marathoner's form; a stranger helping a fallen runner) have the same topic but opposite whys. Themes built on topic produce exactly the "generic theme" failure.
- Envy versus admiration is the clearest current-self versus aspirational-self marker (see section 6). Envy implies the standard feels attainable and self-relevant. Admiration can be distant appreciation.

### Gaps
- No source here infers these emotions from the artifact alone. All of the studies induce or recall the emotion and measure it by self-report.
- Kama muta reliability in text-only coding: the KAVIAR scale exists, but I found no automated detector.

---

## 3. Means-end chains and laddering: attributes → consequences → values; hard vs. soft laddering; number of rungs; pitfalls; LLM laddering (2023–2026)

### Takeaway
Laddering is the established method for going from a concrete object to the abstract value behind it. The interviewer repeatedly asks "why is that important to you?", moving from attributes to functional and psychosocial consequences to terminal or instrumental values. The method's quality depends on staying **personal** and **soft** (free-flowing) rather than forcing a predetermined sequence. LLM interviewers for laddering appeared in 2025–2026 (LadderChat, LadderTeam, an ICIS 2026 study). Their evidence so far is simulation-heavy or narrow in domain.

### Cited Findings
- **Means-end chain theory.** Products, and by extension stimuli, are linked to the self through chains running from attributes to consequences to values. — Gutman 1982, *Journal of Marketing*, "A means-end chain model based on consumer categorization processes" [DOI, prior knowledge](https://doi.org/10.1177/002224298204600207); [Penn State course notes](https://courses.ems.psu.edu/ba850/book/export/html/647); [Ladder interview](https://www.wikipedia.org/wiki/Ladder_interview)
- **Laddering method.** Reynolds & Gutman (1988, *Journal of Advertising Research*) define laddering as "an in-depth, one-on-one interviewing technique used to develop an understanding of how consumers translate the attributes of products into meaningful associations with respect to self". It runs in three steps: elicit distinctions, build ladders through repeated "why is that important?", then analyze with a summary implication matrix and a hierarchical value map. — [Laddering theory, original paper PDF](https://is.muni.cz/el/1456/jaro2013/MPH_MVPS/39278324/LadderingTheoy_original.pdf); [laddering PDF](https://is.muni.cz/el/econ/jaro2013/MPH_MVPS/39278324/-laddering_1_.pdf)
- **Soft vs. hard laddering (Grunert & Grunert 1995).**
  - *Soft* laddering is semi-structured, one-on-one, and restricts the respondent's speech flow as little as possible.
  - *Hard* laddering forces respondents to produce ladders in a predetermined sequence, for example in paper or computer questionnaires.

  Hard laddering is cheaper but is believed not to produce "rich, qualitative, and personally meaningful ladders". — [*Journal of Targeting, Measurement and Analysis for Marketing* (Springer)](https://link.springer.com/article/10.1057/jt.2010.20)
- **Phillips & Reynolds (2009), "A hard look at hard laddering".** Means-end results are more interpretable and less ambiguous when the method's basic assumptions hold. Hard-laddering shortcuts tend to violate them. — [bepress record](https://works.bepress.com/joan-phillips/11)
- **LadderChat (Hanschmann et al., 2025).** An earlier LLM-as-laddering-interviewer system, cited as prior work by LadderTeam. — [Hugging Face paper page](https://huggingface.co/papers/2608.17029)
- **LadderTeam (2026).** A dual-agent framework: an interviewer LLM plus a background "judge" LLM that monitors topic drift and decides when a chain has converged. In 216 *simulated* interviews it reported 99.1% chain convergence and 81.0% match with ground-truth responses. The domain is software usability feedback, and the participants are scripted. — [arXiv 2608.17029](https://arxiv.org/pdf/2608.17029); [HF summary](https://huggingface.co/papers/2608.17029.md)
- **ICIS 2026 conversational-agent laddering study.** A hybrid voice-and-text agent produced the most complete means-end chains of the three modality conditions tested. — [AIS eLibrary, ICIS 2026](https://aisel.aisnet.org/icis2026/res_methods/res_methods/4/)

### Inferences
- **The WAKA fit is close.** A saved item is the "attribute" end. The pattern and theme layers try to climb to consequences, and the principle layer is the "value" end. The current failure ("records WHAT, misses WHY") is in effect **a ladder with only the bottom rung**.
- **Zero-question laddering.** An LLM can propose a *hypothesized* ladder per save, from attribute to consequence to value, and mark each rung's confidence. Agreement across many saves then substitutes for the interviewer's probing. This is "hard laddering by inference". The Grunert/Phillips critique predicts the risk: generic, socially desirable values (e.g. "self-fulfilment"). Mitigation: score rungs on *specificity* and reject value-level rungs that would fit most people.
- **One-question laddering.** If only one question is allowed, the most diagnostic one is the **consequence-level** question. Ask "what would having/doing this give you?", not "why do you like it?". Value-level answers are easy to infer once the consequence is known. The attribute is already in the save.
- **The LadderTeam "judge" pattern carries over.** A second pass checks whether a proposed chain has drifted away from the saved item or collapsed into a cliché.

### Gaps
- I could not verify an empirically recommended number of rungs. Classic practice is attribute → consequence → value, often split into concrete/abstract attributes, functional/psychosocial consequences, and instrumental/terminal values (up to six levels). I found no source in this session that pins down a number.
- I could not open the Grunert & Grunert 1995 or Reynolds & Gutman 1988 originals in full, so their listed pitfalls are not enumerated here. Pitfalls commonly attributed to them in secondary literature are respondent fatigue, looping, and socially desirable "value" answers; these come from prior knowledge and are unverified.
- No LLM laddering study validates against real people's independently measured values. LadderTeam is simulation-only.

---

## 4. Personal construct psychology and the repertory grid: can triads of a person's own saves reveal their constructs? Is there automated work?

### Takeaway
Kelly's repertory grid elicits a person's *own* bipolar constructs, the dimensions they use to tell things apart. The interviewer presents triads of elements and asks how two are alike and differ from the third. This suits a person's own saves directly. Software for computerized grids has existed for decades. I found **no published work using LLMs to elicit or infer constructs from a person's own artifacts**.

### Cited Findings
- **Origin.** The repertory grid technique is based on George Kelly's Personal Construct Theory (1955). Elements are presented, and the person's constructs about those elements are elicited and rated. Elicitation repeats until no new constructs appear. — [EduTech Wiki](https://edutechwiki.unige.ch/en/Repertory_grid_technique); [Repertory grid](https://www.wikipedia.org/wiki/Repertory_grid)
- **Elicitation formats.** Kelly's original method is the triad. Dyadic and single-element variants also exist. Using a construct to reach a more abstract or more concrete construct is called laddering, so laddering is native to the grid interview. — [EduTech Wiki](https://edutechwiki.unige.ch/en/Repertory_grid_technique)
- **Software and automation.** Computer tools include PEGASUS, FLEXIGRID, REPGRID and G-PACK. A patent describes users completing triad tasks to show how they perceive a group of products. Keyword or linguistic matching can help users reuse existing constructs. — [EduTech Wiki](https://edutechwiki.unige.ch/en/Repertory_grid_technique); [USPTO patent 7827183](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/7827183); [review of knowledge-acquisition methods, arXiv 1802.09669](https://arxiv.org/pdf/1802.09669)
- **Use in aesthetics.** The repertory grid technique has been used in HCI to map the design space of aesthetics from users' own constructs. — [arXiv 2008.07862](https://arxiv.org/pdf/2008.07862)
- **Analysis caveat.** The quantitative analysis of grids (for example, principal components over small grids) has drawn methodological concerns. — [arXiv 0909.3158](https://arxiv.org/pdf/0909.3158)

### Inferences
- **Triad mining over saves** is a direct port of the method. The system samples three saves (e.g. two that the embeddings place close together and one that is far away, or three from the same cluster) and has an LLM state: "A and B share ___, which C lacks; the opposite pole is ___."
  - Constructs that recur across many triads are the person's *personal* dimensions.
  - These are less generic than Schwartz categories because they are relative to *this person's own corpus*: they say what separates their saves from each other, not what separates them from everyone else.
- **A zero-question variant.** Let the LLM propose constructs. The bipolar contrast ("raw vs. polished", "solitary vs. communal") is the important part, because principles are directional choices between poles.
- **A one-question variant.** Show the person a triad occasionally and ask "which one is the odd one out?". This is a one-tap gesture, not a text question, and it validates or falsifies a candidate construct. It respects "no extra gestures at save" because it happens later, away from the save.
- **Bipolarity guards against generic themes.** A theme without an opposite pole ("you value creativity") is not a construct. Requiring an explicit contrast pole forces specificity.

### Gaps
- I found no LLM-based repertory grid work (2023–2026), whether interview-style or artifact-inferred. This looks like open territory. It may also simply have been missed by a single search.
- No evidence was found on whether constructs inferred from artifacts match constructs the person would elicit themselves.

---

## 5. Schwartz values as a scaffold; inferring values from text (ValueEval/Touché, LLM value inference 2023–2026)

### Takeaway
Schwartz's circumplex (10 basic values, refined to 19) is a well-validated *scaffold* for checking coverage and opposition, since adjacent values are compatible and opposing ones conflict. As an *output vocabulary* it is coarse and produces generic labels. NLP value detection performs moderately on argument text (Touché23-ValueEval). The most important 2025–2026 finding is that **people disagree about which values a given text expresses, and LLM labels agree poorly with the author's own reading**. Personalized, "perspectivist" models do better.

### Cited Findings
- **Refined theory.** Schwartz et al. (2012, *JPSP*) refined the 10 basic values into 19 more narrowly defined values on the same motivational continuum. It is measured by the PVQ-RR. — [DOI, prior knowledge](https://doi.org/10.1037/a0029393)
- **Touché23-ValueEval dataset.** 9,324 arguments from six sources, each annotated by three crowdworkers for 54 human values grouped into 20 value categories. The task: given an argument, classify which value categories it draws on. — [Mirzakhmedova et al., arXiv 2301.13771](https://arxiv.org/pdf/2301.13771); [LREC-COLING 2024](https://aclanthology.org/2024.lrec-main.1402); [HF dataset README](https://huggingface.co/datasets/webis/Touche23-ValueEval/raw/main/README.md)
- **ValueEval at SemEval-2023, Task 4.** Teams beat the BERT baseline by a large margin on all dataset parts for all 20 categories. An ensemble of transformers was state of the art. A fine-tuned Llama-2-7B later reached comparable results. — [SemEval-2023 Task 4 overview, ACL Anthology](https://aclanthology.org/2023.semeval-1.313.pdf); [LREC-COLING 2024](https://aclanthology.org/2024.lrec-main.1402.pdf). I recall the top macro-F1 as roughly 0.5–0.56, but did not verify it; treat it as unconfirmed.
- **Subjectivity (2025).** On value-laden arguments, directly identifying subjectivity greatly improved performance. Value annotations carry inherent subjectivity. — [arXiv 2509.06704](https://arxiv.org/html/2509.06704v1)
- **"Whose Values?" (arXiv 2511.08453, 2025–26).** 32,370 value-expression annotations from N=1,079 people on 5,211 social media posts found:
  - low agreement *between people* about which Schwartz values a post expresses;
  - low agreement *between human raters and LLM methods*;
  - a personalized (perspectivist) approach predicts an individual's judgments better than other humans' labels or few-shot LLM outputs do.

  — [arXiv HTML v3](https://arxiv.org/html/2511.08453v3)
- **Generative Psychometrics for Values (GPV, AAAI-25).** An LLM-based, data-driven value measurement paradigm grounded in "text-revealed selective perceptions". It aims to recover personal values without explicit self-report. The authors argue that self-report-based tools inherit self-report limitations. — [AAAI-25 proceedings](https://ojs.aaai.org/index.php/AAAI/article/view/34839/36994)
- **Other recent work.** EAVIT (2025) does efficient LLM-based value identification from text: [arXiv 2505.12792](https://arxiv.org/pdf/2505.12792). LLM annotation of Schwartz values in non-English social media (2026): [arXiv 2603.18822](https://arxiv.org/pdf/2603.18822). Value alignment of social-media ranking using Schwartz values: [arXiv 2509.14434](https://arxiv.org/pdf/2509.14434).
- **Earlier text-based values.** Boyd et al. (2015) reconstructed individual values from free-response text and compared them with survey instruments. This is cited in "Whose Values?". — [arXiv 2511.08453](https://arxiv.org/html/2511.08453v3)

### Inferences
- **Use Schwartz as a hidden coordinate system, not as user-facing language.** It helps detect *tension*: a person who saves both "Stimulation" items and "Security" items has a real conflict, and naming that conflict is non-generic. It also helps detect *coverage*. Emitting "You value Self-Direction" is exactly the generic-theme failure.
- **"Whose Values?" says the author's own reading is the ground truth, and outside readers (human or LLM) are unreliable.** So WAKA should learn a *per-person* mapping from items to values, updated whenever the user accepts or rejects a derived statement, rather than trusting zero-shot LLM value labels.
- **Saves are not arguments.** ValueEval models are trained on argumentative text, where values are explicit. Bare links and images carry values only *in relation to the saver*. That makes item-level value detection a different and harder problem than ValueEval.

### Gaps
- No study I found measures value inference from a person's *collection of saved third-party content* (as opposed to their own writing), validated against PVQ.
- Accuracy of LLM value inference on images: not found.

---

## 6. Possible selves, self-concept clarity, ideal vs. actual self: is a save aspiration or current self, and how do you tell?

### Takeaway
Self-discrepancy and possible-selves theory give a principled distinction between saves that mirror the **actual self** ("this is me"), the **ideal self** ("who I hope to be"), the **ought self** ("who I should be") and the **feared self**. Emotion type is the best available marker in a single save. Recognition and resonance suggest actual self. Admiration, benign envy, or longing suggest ideal or possible selves. Guilt-tinged "should" saves suggest the ought self.

### Cited Findings
- **Possible selves.** Markus & Nurius (1986, *American Psychologist*) define possible selves as representations of what one might become, would like to become, or is afraid of becoming. They act as incentives and as standards for evaluating the current self. — [DOI, prior knowledge](https://doi.org/10.1037/0003-066X.41.9.954)
- **Self-discrepancy theory.** Higgins (1987, *Psychological Review*) distinguishes actual, ideal, and ought self-guides. Actual–ideal discrepancies produce dejection-related emotions (disappointment, dissatisfaction). Actual–ought discrepancies produce agitation-related emotions (anxiety, guilt). — [DOI, prior knowledge](https://doi.org/10.1037/0033-295X.94.3.319)
- **Self-concept clarity.** Campbell (1990, *JPSP*) defines it as the extent to which self-beliefs are clearly and confidently defined, internally consistent, and temporally stable. — [DOI, prior knowledge](https://doi.org/10.1037/0022-3514.59.3.538)
- **Domain-specific admiration.** Witnessing admirable skill raises self-improvement motivation *in that domain*, so admiration-type saves point to a possible self in a specific domain. — [Exeter repository](https://ore.exeter.ac.uk/rest/bitstreams/98459/retrieve); [Algoe & Haidt 2009, PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC2689844)

### Inferences
- **Markers of the actual self in a save:**
  - the item matches the user's existing activities, skills, or voice;
  - the reaction is recognition or pleasure;
  - the item appears repeatedly with high coping potential.
- **Markers of the ideal or possible self:**
  - the item shows a person or outcome *beyond* the user's current state;
  - the reaction is admiration, benign envy, or longing;
  - the item clusters with low coping potential but high goal relevance.
- **Markers of the ought self:** obligation language in voice or text notes ("I should…"), and health, discipline, or productivity content saved with guilt.
- **Markers of the feared self:** cautionary tales and "don't become this" content.
- **WAKA's "principles" layer should mostly be built from actual-self and ideal-self signals, kept separate.** "How you choose" (actual) and "how you want to choose" (ideal) are different directives. Merging them produces bland principles.
- **The gap is itself a signal.** The *distance* between actual-self saves and ideal-self saves in a domain is a Higgins-style discrepancy, and a non-generic theme ("you keep saving mastery you don't yet practice").
- **Low self-concept clarity is a plausible reason people save "without knowing why".** The product may be serving people whose self-beliefs are still forming. Reflecting the why back to them is then the core value, not a nicety. This is an inference, not tested.

### Gaps
- I found no empirical work on distinguishing aspirational from self-descriptive content in what people save or bookmark (Pinterest-style boards, read-later queues). This would need primary research.
- I did not fetch the Markus & Nurius, Higgins, or Campbell papers in this session. The descriptions are standard summaries.

---

## 7. Implicit vs. explicit motives: does what people react to reveal motives they don't articulate?

### Takeaway
Yes, and this is the strongest empirical support for WAKA's premise. Implicit motives (achievement, affiliation, power) are coded from people's imaginative responses to pictures (TAT/PSE). They barely correlate with self-reported motives (meta-analytic ρ ≈ .13) and predict different behaviors. Implicit motives predict spontaneous, long-term behavioral trends; explicit ones predict deliberate choices. Automated coding of implicit motives from text now roughly matches human coders.

### Cited Findings
- **Low convergence with self-report.** Köllner & Schultheiss (2014) pooled 49 papers, 56 samples, 6,151 participants and 167 correlations:

  | Motive | Implicit–explicit correlation |
  |---|---|
  | Overall | ≈ .13 |
  | Affiliation | ≈ .12 |
  | Achievement | ≈ .14 |
  | Power | ρ = .038, 95% CI −.055 to .131 |

  — [Frontiers in Psychology 5:826](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2014.00826/pdf)
- **Two motive systems.** McClelland, Koestner & Weinberger (1989, *Psychological Review*), "How do self-attributed and implicit motives differ?", argue that implicit motives are built from early affective experience and respond to *activity incentives*, i.e. natural pleasures in the activity itself. Self-attributed motives respond to *social incentives* and predict immediate, deliberate choices. — [DOI, prior knowledge](https://doi.org/10.1037/0033-295X.96.4.690)
- **Automated coding, first study.** Pang & Ring (2020, *Motivation and Emotion*) tested 11 ML algorithms with tenfold nested cross-validation to automate PSE motive coding. — [record](https://www.bohrium.com/paper-details/automated-coding-of-implicit-motives-a-machine-learning-approach/812641301731213312-8988)
- **Automated coding, 2025.** A 2025 paper titled "Automatic implicit motive codings are at least as accurate as humans' and 99% faster" (JPSP) uses RoBERTa-based models per motive. It reports accuracy at least on par with trained human coders and a >99% cut in coding time. The models are distributed in the R package `text`. — [PubMed record 40208739](https://pubmed.ncbi.nlm.nih.gov/40208739/); [APA supplement](https://supp.apa.org/psycarticles/supplemental/pspp0000544/pspp0000544.docx)
- **Automated Motive Coder (2025).** A transformer-based tool for coding PSE narratives. — [NLPSI 2025, ACL Anthology](https://aclanthology.org/2025.nlpsi-1.3/). A 2026 comparison of automated implicit-motive coders is in [Hiram Ring's blog post](https://hiramring.com/blog/2026-04-08-Comparing_implicit_motive_coders.html).

### Inferences
- **The PSE logic maps onto WAKA.** The PSE shows an ambiguous picture and codes the *imagery the person projects onto it*. WAKA's saves are self-selected stimuli. The analogous signal is not the item but **what the person attends to in it**. That is visible only if they add a word, a voice note, or a highlight, or across many saves. The low implicit–explicit correlation says that asking people "why" at save time (explicit) and reading their saves (implicit) will yield *different* motive profiles. Both are real, and neither is noise.
- **Achievement / affiliation / power is a compact, validated, non-generic scaffold for the *motivational* layer of the why:**
  - achievement: doing something better than before, by a standard of excellence;
  - affiliation: establishing or keeping warm relationships;
  - power: having impact on others.

  It maps cleanly onto section 2: admiration and envy lean achievement, kama muta leans affiliation, and awe at influence or charisma leans power.
- **The automated coders run on narratives people write, not on saved third-party content.** Applying them to a voice note or a one-line caption is a plausible transfer, not a validated one.

### Gaps
- No study found tests whether the content people *choose to save or bookmark* reveals implicit motives in line with PSE scores.
- Full-text accuracy numbers for the 2025 automated coder (correlations with human coders) were not retrieved, because PubMed was blocked in this session.

---

## Implications for WAKA

### Takeaway
"Misses the why" happens because the pipeline stores the **attribute rung** (the object) and jumps straight to themes. It skips the reaction type, the appraisal, the consequence, and the person-relative contrast. "Generic themes" happen because the themes are written in a population-level vocabulary (topics, Schwartz labels) instead of person-relative constructs with poles. The literature supports four concrete mechanisms.

### Mechanisms (inferences grounded in the findings above)

**1. Per-save "reaction + appraisal" extraction schema.** Zero questions; the LLM fills this at save time.

```yaml
reaction_family:   # interest | confusion-kept | awe | beauty/pleasure | moved (kama muta) |
                   # elevation | admiration-skill | benign-envy | gratitude | recognition (actual self) |
                   # longing (ideal self) | ought | feared
excellence_locus:  # person | group/bond | nature/scale | idea | object/craft | none
excellence_kind:   # moral | skill | relational | scale | aesthetic | none
appraisals:
  novelty_complexity: low|med|high
  coping_potential:   high (can do/understand) | low (beyond me)
  goal_relevance:     <hypothesized goal, free text, specific>
  norm_self_fit:      <which standard it affirms or violates>
self_guide:        actual | ideal | ought | feared | unclear
motive_lean:       achievement | affiliation | power | none
ladder:
  attribute:   <what in the item, concrete>
  consequence: <what having/doing/being this would give>
  value:       <terminal value, ONLY if specific>
confidence:        per field
evidence_quotes:   <exact phrases or regions of the item supporting each field>
```

Grounding for the schema:
- Reaction families and appraisals come from Scherer, Silvia, Keltner & Haidt, and Fiske et al. (sections 1 and 2).
- `self_guide` comes from Higgins and Markus & Nurius (section 6).
- `motive_lean` comes from McClelland's achievement/affiliation/power motives (section 7).
- `ladder` comes from Gutman and Reynolds & Gutman (section 3).
- Separating `excellence_kind` (moral vs. skill) follows Algoe & Haidt's finding that the two predict *different* action tendencies (section 2). This is the single best guard against topic-level themes.

**2. Defer the why; aggregate before asserting.**
- Appraisal fields are hypotheses per save.
- A pattern statement promotes only when ≥3 saves share the same *reaction family + goal relevance* (this matches the existing emerging → active rule at 3 evidence), not merely the same topic.
- This is "hard laddering by inference" (section 3). The Grunert/Phillips critique predicts generic value rungs, so reject value-rung text that would apply to most people. A practical test: if the LLM, given only the statement, would rate it true for a random user above some threshold, it is generic.

**3. Triad construct mining (repertory grid; section 4).**
- Periodically sample triads from the user's own saves: two near neighbors and one distant item, plus within-cluster triads.
- Prompt: "How are two of these alike in a way the third is not? Name both poles."
- Keep constructs that recur across triads.
- Themes and principles must then be stated *as a choice between poles* ("you choose raw over polished when the subject is people, but polished over raw for tools"). That makes them directional and person-relative. Schwartz is used only internally, to detect *conflicts* between constructs.

**4. The single question, if one is spent.**
- Ask it after a construct or pattern is emerging, not at save time. Ask it at the **consequence rung**: "What would having more of this give you?" Or use a one-tap triad "which one doesn't belong?" to validate a construct's poles.
- This follows: laddering (consequence is the missing rung; section 3); "Whose Values?" (only the person's own reading is ground truth; section 5); and implicit-motive research (explicit answers measure a different system, so they should *annotate*, not overwrite, the inferred profile; section 7).

**5. Keep the actual-self and ideal-self ledgers separate.**
- Build principles from actual-self evidence (recognition, high coping potential, repeated).
- Build aspirations from ideal-self evidence (admiration, benign envy, low coping potential with high relevance).
- Surface the *discrepancy* between them as its own, highly specific kind of theme (Higgins; section 6).

**6. Personalize the item-to-value mapping.** Every user accept or reject on a derived statement is a training label for that person's own mapping. This is the perspectivist finding from "Whose Values?" (section 5): zero-shot LLM value labels agree poorly with the author's own view.

### Gaps / risks
- **Untested transfer.** None of these mechanisms has been validated on "saved third-party content" corpora. Every component (appraisal coding, implicit-motive coding, value detection, construct elicitation) has been validated on self-report, the person's own narratives, or argument text.
- **Bare links and images remain the hard case.** Without any user-authored token, a reaction family can only be inferred from the item's *likely* effect on a typical viewer. That is the generic-theme trap again. Reliability should come from cross-save consistency (mechanisms 2 and 3), not from single-item inference.
- **No source found** on how accurately LLMs infer appraisal profiles from an artifact alone. This needs a WAKA-internal eval: have users label a sample of their own saves with reaction family and why, then measure agreement with the schema.
