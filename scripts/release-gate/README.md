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
