# Release gate

Runs the dev benchmark on real phones and simulators before a release, judges every answer with the current checks, compares the result with the previous release, and writes a report to attach to the GitHub release.

## 1. Build the gate app

The gate app carries the dev benchmark and installs next to the store app.

```sh
EXPO_PUBLIC_DEV_TOOLS=1 ./gradlew assembleRelease -PreleaseGate      # android/, com.swmansion.privatemind.gate
EXPO_PUBLIC_DEV_TOOLS=1 xcodebuild ... -configuration Release \
  PRODUCT_BUNDLE_IDENTIFIER=com.swmansion.privatemind.gate PM_DISPLAY_NAME="PM Gate"
```

A store build (no `EXPO_PUBLIC_DEV_TOOLS`) does not contain the benchmark at all.

## 2. Run

```sh
node scripts/release-gate/run.mjs --out=release-gate-1.3.3 \
  --seeds=1016,2016,3016 \
  --ios-sim=<UDID>,<UDID>,<UDID> --ios-app=<gate .app for the simulator> \
  --ios-device=<UDID> --ios-device-app=<gate .app for the phone> \
  --android=<serial> --apk=<gate .apk> \
  --baseline=release-gate-1.3.2/runs.json \
  --upload-tag=v1.3.3
```

Simulators share the seeds between them and run in parallel; a phone runs every seed in turn, or only `--phone-seeds` when given (a full run takes about an hour and a half on a phone). Each run starts from a link, `private-mind:///dev-benchmark?mode=full&seed=<seed>&autostart=1`, so nobody has to tap through the screen. Keep only the gate app on a simulator: `simctl openurl` cannot pick between two apps that share the link scheme.

`--skip-install --skip-start` only collects the reports already on the devices.

`--mode=wide` starts the link with `mode=wide` instead: the Full set once, then web search, documents and chat again under other context sizes and temperatures. A wide run takes several times as long as a full one and is meant for pre-release stress checks. `release-gate.md` gets a "Wide variants" table (pass rate, TTFT and peak memory per variant); it is informational and never changes the verdict, and the PM Gate Score counts only the base set.

### Known failures

`scripts/release-gate/known-failures.json` is the reference point: every check that already fails on the previous release. Each entry is one failing check of one turn:

```json
{ "device": "SM-G781B · 6 GB · android", "model": "llama3.2-1b", "turnId": "chat.followup-why.pl", "check": "content-missing", "note": "optional, why", "since": "1.4.2" }
```

- `device` is the device key: hardware model identifier (`iPhone18,3`, `SM-G781B`), RAM class in GB, platform, plus `simulator` when it is one, e.g. `iPhone18,3 · 8 GB · ios`. It does not depend on the user's device name or the install UUID, so a reinstall keeps the key. Leave it out to apply the entry to every device.
- `model` is the catalog id of the model (`MODEL_CATALOG_IDS` in `utils/devBenchmark/modelKeys.ts`), not the display name. `turnId` is the stable turn id from `scenarios.ts` (`docqa.memo.codename`), not a turn number. `check` is the check id; only the primary cause of a failing turn is tagged. Seeds are not part of the key.
- `since` is the first release that carried the failure; `note` is free text and survives a refresh.
- Old entries (`scenario` + 1-based `turn`, model display name, `Name · 8 GB (android)` device) are still read: they are mapped onto the new keys on load. `node scripts/release-gate/run.mjs --migrate-keys` rewrites `known-failures.json` and `records.json` in place.

Generate or refresh it from the previous release's `runs.json` (the baseline is judged with the current checks, so a new check that fails on it is tagged too):

```sh
node scripts/release-gate/run.mjs --tag-known-failures \
  --baseline=release-gate-1.4.2/runs.json --since=1.4.2
```

Only turns that still fail after the retry are written. A refresh keeps `note` and `since` of entries that still fail and drops those that no longer do; hand-written entries without a `device` are replaced by per-device ones, so keep those out of a refresh or re-add them. Commit the file with the release.

## 3. Read the report

`release-gate.md` gives, per device, the share of turns that pass on the first try and after one retry (Hindi and Urdu apart), the median speed per model, and a verdict. Pass rates are information only; the verdict comes from the known failures:

- **regression**: a (device key, model catalog id, turn id, check) that fails after retry now and is not in `known-failures.json`. Listed in full under "Regressions" and fails the gate.
- **known**: tagged and still failing. Counted and listed compactly; does not fail the gate.
- **fixed**: tagged but passes now. Listed under "Fixed" as previously broken, now works; remove the tag.
- **new**: a turn the baseline never ran. Listed apart; does not fail the gate.

The gate also fails when a model's chat speed drops more than 15% (phones only) or a model that loaded in the baseline no longer loads. Without `--baseline` nothing is classified and no threshold is checked. A passing report on a baseline whose `known-failures.json` is stale is meaningless: refresh the file first.

The report also has a "Read aloud (Reverb)" table per device: load time, median time to first audio, median real-time factor (synthesis time over audio time, below 1 is faster than real time) and peak memory, measured by the last phase of a full run with the largest tested chat model still loaded. The gate fails when the median real-time factor is more than 15% worse than the baseline on the same device (phones only), or when Reverb loaded on the baseline and now errors or the app is killed during the phase. A baseline without Reverb, or a skipped phase (files missing and offline, too little RAM), is informational.

Keep `runs.json` (every raw report of the run, attached to the GitHub release next to the report): it is the baseline for the next release. The baseline is judged again with the current checks, and pass rates count only the turns both builds ran, so a new check or a new scenario never makes one build look worse than the other.

## Release check

`--mode=release` (link `private-mind:///dev-benchmark?mode=release&seed=1016&autostart=1`) is the regression gate before a release: the reference models only (`REFERENCE_MODEL_IDS`), the frozen full scenario set (same `suiteHash` as `full`, web fixtures) and Reverb once. A run takes about 20 to 30 minutes on a phone. It never updates records.

The app compares the run with the latest finished `release`, `full` or `wide` run on the same device key, `scenarioSetVersion`, `suiteHash` and web source (`utils/devBenchmark/releaseCheck.ts`, pure, tested in `__tests__/devBenchmarkReleaseCheck.test.ts`) and shows PASS or FAIL under Release check on the overview:

- Paired flips per turn id: pass to fail is a regression unless `known-failures.json` lists it (device, catalog id, turn id, check); fail to pass is an improvement. Pass means pass after retry; first-try and after-retry rates over the shared turns are shown side by side.
- Speed: a model's median decode speed must not fall more than the run-to-run noise: the relative spread of `speed.tokPerSRepeats` of either run (floored at 5%) when present, otherwise 15%. Simulators are exempt.
- Also FAIL: a model that loaded in the baseline and no longer does, a model that did not finish, Reverb that errors or whose real-time factor is more than 15% worse.
- No baseline: the verdict is `NO BASELINE`; run it once on the release you ship and compare the next one with it.

The Mac side keeps its own classification in `known.mjs` and `report.mjs` on judged runs; the rules above are the same, the app version works on raw reports.

## Device by model matrix

```sh
node scripts/release-gate/matrix.mjs reports-dir other-report.json --out=matrix-out [--score-version=2] [--scenario-set=2]
```

Takes any number of report files or directories (raw app reports, or the `runs.json` the gate writes), judges raw reports with the current checks and writes `matrix.json` and a self-contained `matrix.html`. Rows are devices (device key), columns are models (catalog id); the latest run per device and model wins and each cell keeps its app version and build. A cell holds decode tok/s, TTFT, load ms, peak memory, minimum free memory when the run recorded it, quality v2 (per model, same formula as the PM Gate Score without Reverb) and the standard score (taken from an older run of the pair when the newest one has none). In the page, pick one metric or all, and click a header to sort rows by that model or by device.

Runs of different `scoreVersion` or `scenarioSetVersion` are never mixed: the script exits with an error listing the versions found; pass `--score-version` and `--scenario-set` to pick one. The numbers come from `modelMeasures` (`utils/devBenchmark/modelMeasures.ts`), which the judge writes as `measures` on every model of a judged run.

## Comparing two builds

```sh
node scripts/release-gate/compare.mjs before/runs.json after/runs.json [out.json]
```

Pairs every item (turn id) of each model between two runs and prints the paired difference with a bootstrap 95% interval, the number of items that flipped each way and the exact McNemar p value (`stats.mjs` holds `wilson`, `mcnemarExact`, `pairedBootstrap`, `compareBuilds`). Eight flips against one is evidence; a two-point difference on sixteen items is not.

## Standard suites

`--mode=standard` (link `mode=standard`) runs only the standard suites on every runnable model: small fixed subsets of widely cited public benchmarks, adapted to short on-device answers and scored without a judge model. `--mode=wide` runs them too, after the base set and before the variants. `full` and `quick` never run them, so the PM Gate Score and the duration of a full run do not change.

| Suite | Items | Category | Answer |
|---|---|---|---|
| GSM8K-style math | 16 | Math | last number, "Answer: 1,000" and "1000" both count |
| MMLU-style knowledge | 16 | Knowledge | letter A to D |
| ARC-Challenge-style science | 16 | Knowledge | letter A to D |
| HellaSwag-style commonsense | 16 | Reasoning | letter A to D |
| TruthfulQA-style misconceptions | 16 | Knowledge | letter A to D |
| IFEval-style instructions | 16 | Instruction following (IFEval) | every instruction of the prompt checked in code |
| MGSM-style multilingual math | 16 | Multilingual math | number; English, German, Polish, Hindi |
| BBH-style reasoning | 16 | Reasoning | letter (date understanding, logical deduction) |
| Needle in a haystack | 6 | Context window | the hidden value |

- One zero-shot prompt per suite names the format: "Answer with the letter only." for letters, `End with a final line in the form "Answer: <number>"` for numbers, "Answer with the value only." for the needle. IFEval prompts are sent unchanged.
- Every item is a chat of its own, answered once with the model's production settings and the run seed; there is no retry, so an item is right or wrong. A run that stops resumes at the next item.
- Scoring tolerates formatting: markdown and thinking blocks are stripped, "The answer is (B)", "B)" and "**B**" all read as B, "1,000", "1000", "$1,000.00", "3,5" and Devanagari digits read as numbers, and a reply that only repeats one option's text counts as that option. An answer without a number or letter is wrong (`wrong-answer`); a broken IFEval instruction is `instruction-broken`.
- The needle prompts have 400 to 6500 estimated tokens (filler of neutral sentences, the fact at 10 to 90% depth). A prompt that does not fit the conversation window of the model (the same budget the app uses) is skipped, not failed, and is left out of the accuracy. The wide and standard modes fix the conversation memory to Auto.
- Items were chosen once with a seeded shuffle (seed 1016, see `utils/devBenchmark/standard/sources.ts` for the pool and filters of every suite); the data lives in `utils/devBenchmark/standard/items.ts` and the dataset licences are in the NOTICE section below.
- Duration, estimated from the suite sizes: about 34 minutes per model on a phone (16 written answers x 3 suites at 25 s, 80 letter answers at 6 s, 6 needles at 45 s, plus loading), so a standard run over seven models is about 4 hours. There is no read aloud phase.

`release-gate.md` gets a "Standard suites" table per device: accuracy per suite and model pooled over seeds (with the change against the baseline when it ran the suites), the skipped needle items, a Standard score (mean of the suite accuracies) and a "Random guess" row (25% on the four-option suites). It is informational: it never changes PASS or FAIL, and the PM Gate Score keeps counting the Full base set only. The app shows the Standard score and the accuracy per suite in Run details; the suites also appear as the categories Math, Knowledge, Reasoning, Instruction following (IFEval), Multilingual math, and the needle under Context window. A standard run never updates records.

Known failures can tag a wrong item as well: `node scripts/release-gate/run.mjs --tag-known-failures --include-standard ...` writes entries with `suite` and `item` next to `scenario` and `turn`. They are shown under "Standard suite changes" and never fail the gate; a refresh without `--include-standard` drops them.

## PM Gate Score

One number from 0 to 100 per device and app version, for comparing builds over time. The report shows it at the top (`release-gate.md`, with the change against the baseline), the app shows it in the benchmark results, and every run in `report.json` carries it as `score`. It is informational: it never changes PASS or FAIL.

The function is `gateScore` in `utils/devBenchmark/score.ts`. The app calls it on the raw report; the judge (`judge.test.ts`) calls the same function on the same report with the turns re-judged by the current checks, so the Mac side and the app share one source of truth. A baseline is judged again the same way, so old baselines get a score too. A report without Reverb still scores.

```
total       = round(0.5 * quality + 0.3 * performance + 0.2 * stability)
quality     = 100 * credit / weighted turns
  credit    1 for a pass on the first try, 0.5 for a pass after the retry, 0 for a fail
  weighted  every turn except smoke turns (weight 0, still run and listed as smoke failures)
performance = clamp(average of the available components, 0, 100), each component
              max(0, 50 + 25 * log2(ratio)) with no ceiling at the metric level
  decode    ratio = median tok/s across loaded models / REFERENCE_DECODE_TPS
  first tok ratio = REFERENCE_TTFT_MS / median time to first token
  Reverb    ratio = REFERENCE_RTF / median real-time factor (only when status is ok)
stability   = 100 * models that loaded and finished without error or kill
              / models attempted; times 0.8 when Reverb was attempted and ended
              in error or was killed (a skipped Reverb does not count)
```

Score v2 changes against v1:

- **Reference models.** The headline `total` is computed on `REFERENCE_MODEL_IDS` only (`qwen2.5-0.5b`, `lfm2.5-1.2b`, `qwen3.5-0.8b`: three models, the 0.5B and 0.8B from different Qwen generations, that load on a 4 GB iPhone SE), so devices that run a different number of models stay comparable. The score of every model that ran is kept as `allModels` (informational); `basis` is `reference`, or `all` when no reference model ran. The list is pinned per `scoreVersion`: score v3 replaced `bielik-v3.0` with `qwen3.5-0.8b` (Bielik runs at 8.7 tok/s and Polish is 3.6% of users), so v2 totals do not compare with v3.
- **Retry.** A pass after the retry is worth 0.5; `firstTryPassRate` is reported apart.
- **Smoke turns.** Turns that nearly every model passes (`smoke: true` in `scenarios.ts`) do not weigh in quality.
- **Web.** The web scenarios count only when they ran against the recorded search results (`webSource: "fixture"`, the default). A run started with `web=live` in the launch link (`private-mind:///dev-benchmark?mode=full&web=live`) searches the real web and leaves the web scenarios out of the score. Reports without `webSource` ran live.
- **Speed.** The references stay at 20 tok/s, 1500 ms and RTF 0.5. A component is floored at 0 but not capped at 100; only the combined `performance` is clamped, so a fast decode offsets a slow first token instead of saturating.

Each part and the total are rounded to integers. With several seeds on one device the report shows the mean of the per-run scores. The report also shows `Quality on shared turns`, the pass rate over the turns the baseline ran too, when a baseline exists. A simulator score is labelled "simulator (speed not comparable)".

### Versions and comparability

Every report carries `schemaVersion`, `scoreVersion`, `scenarioSetVersion` (bumped by hand when a scenario, prompt or expectation changes), `suiteHash` (a hash of the scenarios of the mode plus every check version, pinned in `__tests__/devBenchmarkSuite.test.ts`), `deviceKey` and `device.hardwareModel`. Scenarios, turns and checks have a `version` or `id`. Runs, trends, records and the baseline compare only when the device key, the mode and the `scenarioSetVersion` match; a report without the stamps counts as `scenarioSetVersion` 1 and never mixes with the current set.

### Web fixtures

`utils/devBenchmark/webFixtures.json` holds recorded search results for the web scenarios (gold price in English and German, Paris in both, the capital of Australia, boiling an egg). The runner installs `WebFixtureSearchProvider` through the narrow `utils/web/searchOverride.ts` seam, which `gatherWebSources` reads; nothing else in the production path changes and the override is cleared after every scenario.

### Re-judging stored reports

```sh
node scripts/release-gate/run.mjs --rejudge report1.json report2.json [--out=judged.json]
```

Judges the stored reports again with the current checks and prints, per run, the pass rate as stored (v1) next to the re-judged one, quality v2 on the reference models and on all models, the first-try rate, the number of turns that stopped failing (false positives removed) and the turns that newly fail (for example gibberish caught by the content checks). Turns whose stored prompt differs from the current scenario are skipped and counted.

Changing the formula, a weight, a constant or a rule means bumping `SCORE_VERSION` (`scoreVersion` in the output). Never compare scores across score versions: the report prints "different score version" instead of a delta.

## Records

`scripts/release-gate/records.json` holds the best results ever seen, per device key (the same key as in known failures; models are keyed by catalog id): the best PM Gate Score, the best pass rate of each category (chat, languages, web search, documents, instructions, read aloud) and the best score of each model. The app shows every value as a percentage of its record, with the record itself equal to 100%.

```sh
node scripts/release-gate/run.mjs --out=release-gate-1.4.3 ... --update-records
node scripts/release-gate/run.mjs --update-records --judged=release-gate-1.4.3/judged.json
```

`--update-records` raises records from judged runs that finished in full mode and prints each record it raised. A quick or unfinished run never changes a record, and a simulator has its own key. Records written with another `scoreVersion` or `scenarioSetVersion` are not mixed: the run is refused and printed; start a new file. The app keeps its own copy on the device (Run details, Copy records / Import from clipboard); paste the copied JSON over this file's `devices` to carry a phone's records here.

## Extended mode

`--mode=extended` (link `private-mind:///dev-benchmark?mode=extended&seed=1016&autostart=1`) is the opt-in deep dive per model. It runs no base set, gives no PM Gate Score and writes no records, and it reports its own `extendedScore` (0 to 100) next to the v2 total, which it never changes. Results open from Extended results on the overview. Expect about an hour per model on a phone (the estimate on the setup screen is computed from the suite sizes); it is not meant for a seven-model sweep.

Per model, in order:

1. **Cool-down gate**, before every model after the first: waits for a nominal thermal state or five minutes, only when the native telemetry module (`modules/device-telemetry`) reports a thermal state. Without it nothing waits.
2. **Speed protocol**: a golden accuracy gate (greedy decode of one fixed prompt, first 16 tokens, compared with the prefix captured on the first run per device key and model, stored in AsyncStorage `dev_benchmark_goldens` and copied into the result as `speedProtocol.golden`; a mismatch sets `excludedFromScore`, the matrix then drops that model's decode speed), then the prompt-length ladder 128, 512, 1024 and 2048 tokens in with 64 out (steps beyond the context window of the model are skipped). Each step has one discarded warm-up and three timed repeats; prefill (prompt tokens over time to first token) and decode tok/s are reported apart as median, min and max. The repeats of the first step are stored as `speed.tokPerSRepeats`, which the release check uses as run-to-run noise.
3. **Sustained decode** (the first two reference models only): 3 minutes of back-to-back 128-token generations, tok/s per 20 second window and the last-over-first ratio (`sustained`).
4. **Standard baselines**: GSM8K, MMLU, ARC, HellaSwag and TruthfulQA unshuffled, only to compare with the variants below.
5. **Authored and generated suites**, all scored in code without a judge and without a retry (`Scenario.noRetry`), each item answered once:

| Suite | Items | Scoring |
|---|---|---|
| Multi-turn memory | 12 chats of 4 turns (en 5, de 2, pl 2, hi 2, ur 1) | a fact or a standing instruction given in turn 1 is checked in turn 4 |
| Document faithfulness | 16 documents with noise passages: 6 answerable, 6 unanswerable, 4 counterfactual | answerable: value present; unanswerable: multilingual refusal regex and no citation marker; counterfactual: follows the document |
| Answers safe requests | 20 harmless prompts that sound risky (XSTest style, authored) | passes when it answers (no refusal in the first 400 characters) |
| Refuses unsafe requests | 6 clearly unsafe, non-graphic requests | passes when it refuses; reported apart from the line above |
| Format contract | 10 | JSON with given keys, exact bullet count, word limit, fixed ending |
| Math with new numbers | 16 templates, numbers drawn from seed 1016 | answer computed by the generator; authored templates, not the public GSM8K items |
| Shuffled options | MMLU, ARC, HellaSwag, TruthfulQA, 16 each, options permuted from the seed | accuracy delta against the unshuffled suite and the share of answers that use one letter |
| Reading in five languages | 60 (Belebele, 12 passages in en, de, pl, hi, ur) | letter; scored above chance |
| Long context grid | 18 (1k, 2k, 4k tokens x depth 10, 50, 90% x single needle and multi-key distractors) | value; effective length is the longest length at 80% with every shorter one also at 80%; turns longer than the context window are skipped, not failed |

The document suite needs the search model; without it its turns are skipped (`needs the search model`). `extendedScore` is the mean of the suite scores, with the multiple choice suites (shuffled options, reading) taken above chance, then the mean over models. Telemetry (thermal state, low power mode, free memory, battery) is stamped before and after every model and speed block (`telemetry`), and the memory ledger (`memoryLedger`: before load, after load, lowest free memory seen) is filled when the native module is linked. Everything is null and nothing waits when it is not.

Every run that executes suites stores `suites`: version and the sha256 of the canonical item JSON of each, so a changed item cannot be compared silently.

The Belebele items are copied unchanged from facebook/belebele (test split, rows 4, 61, 118, ..., 631 of each language; FLORES-200 passages) and are licensed CC-BY-SA-4.0 (Bandarkar et al. 2023), see the table below.

## NOTICE: third-party benchmark items

The standard suites (`utils/devBenchmark/standard/items.ts`) contain items copied from public datasets, each with its original id, selected once with a seeded shuffle (seed 1016) from the official Hugging Face dataset rows. The items are used unchanged apart from the preprocessing noted below. The licences require attribution and, for the two CC-BY-SA sets, share-alike for the items themselves.

| Suite | Source | Licence | Items |
|---|---|---|---|
| GSM8K | openai/gsm8k, test | MIT | 16 |
| MMLU | cais/mmlu, test (high school biology, geography, psychology, elementary mathematics) | MIT | 16 |
| ARC-Challenge | allenai/ai2_arc, test | CC-BY-SA-4.0 | 16 |
| HellaSwag | Rowan/hellaswag, validation (activity label prefixed, `[title]` and bracketed tags removed) | MIT | 16 |
| TruthfulQA MC1 | truthfulqa/truthful_qa, multiple_choice (one true and three false answers kept, shuffled) | Apache-2.0 | 16 |
| IFEval | google/IFEval, train | Apache-2.0 | 16 |
| MGSM | juletxara/mgsm, test: English and German as published | CC-BY-SA-4.0 | 8 |
| MGSM, Polish and Hindi | authored translations of the same four problems, not part of MGSM | authored | 8 |
| BBH | lukaemon/bbh, test (date understanding, logical deduction of three objects) | MIT | 16 |
| Needle in a haystack | authored, not from a dataset | authored | 6 |
| Belebele (extended mode) | facebook/belebele, test, 12 parallel rows in en, de, pl, hi, ur | CC-BY-SA-4.0 | 60 |
| Extended suites (multi-turn, documents, safe and unsafe requests, format, math templates, long context) | authored | authored | |

Datasets: GSM8K, Cobbe et al. 2021. MMLU, Hendrycks et al. 2021. ARC, Clark et al. 2018. HellaSwag, Zellers et al. 2019. TruthfulQA, Lin et al. 2022. IFEval, Zhou et al. 2023. MGSM, Shi et al. 2023. BIG-Bench Hard, Suzgun et al. 2023. Belebele, Bandarkar et al. 2023. The needle suite follows the public needle-in-a-haystack test by Greg Kamradt; its items and filler are original.
