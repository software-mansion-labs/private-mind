# Memory headroom gates

Private Mind refuses a memory-hungry step when the phone cannot carry it, and shows a toast instead of
letting the operating system kill the app. This page lists the thresholds, where each number comes from,
and how to measure them again. The numbers live in `constants/device-memory.ts`; the checks live in
`utils/memoryHeadroom.ts`.

## What "headroom" means

| Platform | Reading | Kill line |
| --- | --- | --- |
| iOS | `os_proc_available_memory()`: bytes the app may still allocate before jetsam ends it | 0 |
| Android | `ActivityManager.MemoryInfo.availMem − threshold` | about 0: lmkd killed the foreground app with `LOW_MEMORY` when this reached 0 to −0.2 GB on Galaxy A16 and Pixel 9a |

Both readings come from `modules/memory-probe` (`getAvailableMemoryBytes`). When the native module is
missing the reading is `null` and no gate blocks anything.

## Thresholds

A step is allowed when `headroom ≥ cost + 0.2 GB` (`MEMORY_HEADROOM_MARGIN_GB`).

| Step | Gate | iOS cost | Android cost | What happens when it does not fit |
| --- | --- | --- | --- | --- |
| Load a model (nothing loaded yet) | `hasHeadroomToLoad` | 1.0 × model size | 0.7 × model size | Toast, model not loaded; a send keeps its text |
| Conversation digest after an answer | `hasHeadroomFor('digest')` | 0.8 GB | 0.1 GB | Digest skipped silently |
| Send with documents (RAG) | `hasHeadroomFor('documents')` | 0.9 GB | 0.2 GB | Toast, message stays in the composer |
| Send with web search on | `hasHeadroomFor('webSearch')` | 1.0 GB | 0.1 GB | Toast, message stays in the composer |
| Send with a photo (vision model) | `hasHeadroomFor('image')` | 0.8 GB | 0.3 GB | Toast, message stays in the composer |
| Start dictation | `hasHeadroomFor('dictation')` | 0.8 GB | 0.3 GB | Chat model released before Whisper loads |

Example: LFM 3 1.7B (1.27 GB) needs 1.47 GB free to load on iOS and 1.09 GB on Android.

## Where the costs come from (measured 2026-12-17)

All runs used LFM 3 1.7B unless stated, with the app's dark theme and haptics off. Logs are in
`~/pm-qa/speech-mem/logs/` on the measuring Mac.

**iOS, iPhone 17 (6144 MB limit), with ballast emulating 4 GB and 6 GB phones**

- Idle with the model loaded: 1.50 GB footprint. Model load ≈ model size.
- Every finished answer is followed by the conversation digest, a second long-prompt prefill: +0.80 GB for
  a few seconds (2.30–2.33 GB peaks, reproduced). A stopped answer, which skips the digest, showed no spike.
- RAG: prefill 2.17 GB, then digest 2.43 GB; the embedding model stays resident (+0.18 GB).
- Web search: 2.48 GB peak. LFM 3 VL 2B with a photo: +0.76 GB over idle (3.26 GB).
- Whisper (CoreML) dictation: +0.1 GB on load, then +22 MB per second of speech for about 30 s.
- With 4 GB-phone ballast a plain answer was killed right after it finished (+0.51 GB in about 1 s).

**Android (XNNPACK)**

| Phone | RAM | Headroom before load | After LFM 3 1.7B load | Result |
| --- | --- | --- | --- | --- |
| Galaxy A16 | 3.6 GB + 8 GB swap | 1.04 GB | 0.38 GB | Loaded; ballast killed it at headroom −0.06 GB |
| Galaxy A16 | 3.6 GB | 0.64 GB | 0 | Killed during load (LOW_MEMORY) |
| Galaxy A16 | 3.6 GB | 0.50 GB (1.2 GB at cold start, fell in 20 s) | 0 | Killed during load (LOW_MEMORY) |
| Galaxy S20 FE | 5.5 GB | 1.8 GB | 0.8 GB | All features fine, minimum 0.74 GB |
| Pixel 9a, LFM 3 VL 2B | 7.6 GB | 3.3 GB | 1.9 GB | Photo turn, minimum 1.28 GB; ballast killed it at headroom −0.2 GB |

- Model load costs 0.5–0.8 × model size in headroom (the system reclaims cache from other apps for the rest).
- No prefill spike: a plain answer, its digest, web search and a 450M vision photo each moved PSS by
  under 0.1 GB on the S20 FE. RAG unloads the chat model while it embeds, so its net cost is the
  resident embedding model.
- Whisper load: PSS +0.27 GB on the S20 FE; earlier the A16 was killed at Whisper start with the chat
  model loaded.
- VL 2B photo on Pixel 9a: PSS +0.15 GB, headroom −0.2 to −0.6 GB during the turn.

## Measuring again

The measurement harness lives on the local branch `exp/speech-mem-ceiling` (never pushed):
`utils/speechMemHarness.ts` reads `files/memprobe/cmd.json` (Android) or `Documents/memprobe/cmd.json`
(iOS) and logs headroom, footprint/PSS and `/proc/meminfo` every 0.5 s; `ballastMb` grows incompressible
ballast (Android: `SharedMemory`) to find the kill line. Drive the app by hand or with Argent while a
`holdSeconds` command logs. Compare headroom before and at the peak of each step, then take the cost as
the larger of the PSS growth and the headroom drop, rounded up to 0.1 GB.

## Not covered

- Switching models: the load gate only runs when no model is loaded, because the reading still includes
  the model being replaced.
- Read-aloud (Reverb) has no gate yet; on iOS it overlapped with the digest in every run.
- A real iPhone 13 was not available; its limit is emulated, and the live reading adapts if the real
  limit is higher.
- No Android phone with 6 GB other than the S20 FE (Android 13) was measured.
