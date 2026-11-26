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

## 3. Read the report

`release-gate.md` gives, per device, the share of turns that pass on the first try and after one retry (Hindi and Urdu apart), the median speed per model, every failed turn, and a verdict. The gate fails when a device loses more than 3 points after retry, a model's chat speed drops more than 15%, or a model that loaded in the baseline no longer loads. Keep `runs.json` (every raw report of the run, attached to the GitHub release next to the report): it is the baseline for the next release. The baseline is judged again with the current checks, and pass rates count only the turns both builds ran, so a new check or a new scenario never makes one build look worse than the other; turns the baseline did not run are listed apart.
