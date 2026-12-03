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
{ "device": "Pixel 8 · 8 GB (android)", "model": "Llama 3.2 1B", "scenario": "chat", "turn": 2, "check": "no-repetition", "note": "optional, why", "since": "1.4.2" }
```

- `device` is the device key the report prints: name, RAM, platform and `, simulator` when it is one, e.g. `iPhone 17 · 8 GB (ios, simulator)`. A simulator and a phone with the same name therefore never share a tag. Leave it out to apply the entry to every device.
- `model` is the model name, `scenario` the scenario id, `turn` the 1-based turn number as the report prints it, `check` the name of the failing check. Seeds are not part of the key.
- `since` is the first release that carried the failure; `note` is free text and survives a refresh.

Generate or refresh it from the previous release's `runs.json` (the baseline is judged with the current checks, so a new check that fails on it is tagged too):

```sh
node scripts/release-gate/run.mjs --tag-known-failures \
  --baseline=release-gate-1.4.2/runs.json --since=1.4.2
```

Only turns that still fail after the retry are written. A refresh keeps `note` and `since` of entries that still fail and drops those that no longer do; hand-written entries without a `device` are replaced by per-device ones, so keep those out of a refresh or re-add them. Commit the file with the release.

## 3. Read the report

`release-gate.md` gives, per device, the share of turns that pass on the first try and after one retry (Hindi and Urdu apart), the median speed per model, and a verdict. Pass rates are information only; the verdict comes from the known failures:

- **regression**: a (device, model, scenario, turn, check) that fails after retry now and is not in `known-failures.json`. Listed in full under "Regressions" and fails the gate.
- **known**: tagged and still failing. Counted and listed compactly; does not fail the gate.
- **fixed**: tagged but passes now. Listed under "Fixed" as previously broken, now works; remove the tag.
- **new**: a turn the baseline never ran. Listed apart; does not fail the gate.

The gate also fails when a model's chat speed drops more than 15% (phones only) or a model that loaded in the baseline no longer loads. Without `--baseline` nothing is classified and no threshold is checked. A passing report on a baseline whose `known-failures.json` is stale is meaningless: refresh the file first.

The report also has a "Read aloud (Reverb)" table per device: load time, median time to first audio, median real-time factor (synthesis time over audio time, below 1 is faster than real time) and peak memory, measured by the last phase of a full run with the largest tested chat model still loaded. The gate fails when the median real-time factor is more than 15% worse than the baseline on the same device (phones only), or when Reverb loaded on the baseline and now errors or the app is killed during the phase. A baseline without Reverb, or a skipped phase (files missing and offline, too little RAM), is informational.

Keep `runs.json` (every raw report of the run, attached to the GitHub release next to the report): it is the baseline for the next release. The baseline is judged again with the current checks, and pass rates count only the turns both builds ran, so a new check or a new scenario never makes one build look worse than the other.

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
quality     = 100 * judged turns that pass after one retry / judged turns
performance = average of the available components, each
              clamp(50 + 25 * log2(ratio), 0, 100)
  decode    ratio = median tok/s across loaded models / REFERENCE_DECODE_TPS
  first tok ratio = REFERENCE_TTFT_MS / median time to first token
  Reverb    ratio = REFERENCE_RTF / median real-time factor (only when status is ok)
stability   = 100 * models that loaded and finished without error or kill
              / models attempted; times 0.8 when Reverb was attempted and ended
              in error or was killed (a skipped Reverb does not count)
```

| Constant | Value |
|---|---|
| `REFERENCE_DECODE_TPS` | 20 |
| `REFERENCE_TTFT_MS` | 1500 |
| `REFERENCE_RTF` | 0.5 |

Each part and the total are rounded to integers. With several seeds on one device the report shows the mean of the per-run scores. The report also shows `Quality on shared turns`, the pass rate over the turns the baseline ran too, when a baseline exists. A simulator score is labelled "simulator (speed not comparable)".

Changing the formula, a weight, a constant or a rule means bumping `SCORE_VERSION` (`scoreVersion` in the output). Never compare scores across score versions: the report prints "different score version" instead of a delta.

## Records

`scripts/release-gate/records.json` holds the best results ever seen, per device key (the same key as in known failures): the best PM Gate Score, the best pass rate of each category (chat, languages, web search, documents, instructions, read aloud) and the best score of each model. The app shows every value as a percentage of its record, with the record itself equal to 100%.

```sh
node scripts/release-gate/run.mjs --out=release-gate-1.4.3 ... --update-records
node scripts/release-gate/run.mjs --update-records --judged=release-gate-1.4.3/judged.json
```

`--update-records` raises records from judged runs that finished in full mode and prints each record it raised. A quick or unfinished run never changes a record, and a simulator has its own key. Records written with another `scoreVersion` are not mixed: bump the version and start a new file. The app keeps its own copy on the device (Run details, Copy records / Import from clipboard); paste the copied JSON over this file's `devices` to carry a phone's records here.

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

Datasets: GSM8K, Cobbe et al. 2021. MMLU, Hendrycks et al. 2021. ARC, Clark et al. 2018. HellaSwag, Zellers et al. 2019. TruthfulQA, Lin et al. 2022. IFEval, Zhou et al. 2023. MGSM, Shi et al. 2023. BIG-Bench Hard, Suzgun et al. 2023. The needle suite follows the public needle-in-a-haystack test by Greg Kamradt; its items and filler are original.
