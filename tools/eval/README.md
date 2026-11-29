# Top of Mind evaluation

Run the production reader on eight fictional profiles and grade each reading against the saves it cites. The runner writes a Markdown report and a JSON report to `work/wow-eval/`. The report counts empty readings, separates ungraded outputs, and records how many candidates the current reader can compare.

Set `DB_CONNECTION_URL` to a disposable **loopback PostgreSQL** database. The runner creates and removes its own schema. From the repository root, run:

```sh
pnpm eval:wow
```

This default uses deterministic model and embedding responses. To evaluate just one profile, add `--personas=hana`. A live model run requires `WAKA_EVAL_LIVE=1`, the `--live` flag, and the selected provider's credentials. Set `--max-calls=N` to bound requests. The limit counts requests; actual cost depends on tokens and provider pricing.

The model grader checks the reading's central claim against its cited saves. Uncited saves and retrospective themes inform recall only. It checks numbers against cited material and leaves cross-script name matching to the model. The deterministic grader uses word overlap as a regression signal.

This branch treats each fictional onboarding answer as a saved note. The writer and grader both receive the answer text. This branch benchmarks the final Top of Mind reading. Development also generates an early hunch after three saves and grades it using the evidence available at that time. The production app does not generate a hunch.
