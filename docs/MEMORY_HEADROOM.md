# Memory headroom gates

Private Mind refuses a memory-hungry step when the phone cannot carry it, and shows a toast instead of
letting the operating system kill the app. This page lists the thresholds, where each number comes from,
and how to measure them again. The numbers live in `constants/device-memory.ts`; the checks live in
`utils/memoryHeadroom.ts`.

## What "headroom" means

| Platform | Reading                                                                              | Kill line                                                                                                           |
| -------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| iOS      | `os_proc_available_memory()`: bytes the app may still allocate before jetsam ends it | 0                                                                                                                   |
| Android  | `ActivityManager.MemoryInfo.availMem − threshold`                                    | about 0: lmkd killed the foreground app with `LOW_MEMORY` when this reached 0 to −0.2 GB on Galaxy A16 and Pixel 9a |

Both readings come from `modules/memory-probe` (`getAvailableMemoryBytes`). When the native module is
missing the reading is `null` and no gate blocks anything. A negative Android reading is kept: it means the
phone is already past the kill line. iOS reports 0 where no limit applies (the simulator), so 0 is `null`
there.

## Thresholds

A step is allowed when `headroom ≥ cost + 0.2 GB` (`MEMORY_HEADROOM_MARGIN_GB`).

| Step                                                                                          | Gate                           | iOS cost         | Android cost               | What happens when it does not fit                                           |
| --------------------------------------------------------------------------------------------- | ------------------------------ | ---------------- | -------------------------- | --------------------------------------------------------------------------- |
| Load or switch a model                                                                        | `hasHeadroomToLoad`            | 1.0 × model size | 0.45 × model size + 0.5 GB | Toast, model not loaded (a switch keeps the old one); a send keeps its text |
| Conversation digest after an answer                                                           | `hasHeadroomFor('digest')`     | 0.8 GB           | 0.1 GB                     | Digest skipped silently                                                     |
| Re-prime the tool instructions after an answer, or at warm-up (tools on; replaces the digest) | `hasHeadroomFor('toolPrefix')` | 0.8 GB           | 0.1 GB                     | Priming skipped; the next answer processes the tool instructions itself     |
| Send with documents (RAG)                                                                     | `hasHeadroomFor('documents')`  | 0.9 GB           | 0.2 GB                     | Toast, message stays in the composer                                        |
| Send with web search on                                                                       | `hasHeadroomFor('webSearch')`  | 1.0 GB           | 0.1 GB                     | Toast, message stays in the composer                                        |
| Send with a photo (vision model)                                                              | `hasHeadroomFor('image')`      | 0.8 GB           | 0.3 GB                     | Toast, message stays in the composer                                        |
| Read an answer aloud (Reverb voice load), by hand or automatically                            | `hasHeadroomFor('readAloud')`  | 0.5 GB           | 0.6 GB                     | Toast, nothing played                                                       |
| Start dictation                                                                               | `hasHeadroomFor('dictation')`  | 0.8 GB           | 0.3 GB                     | Chat model released before Whisper loads                                    |

A switch adds the cost of the model being replaced to the reading, since it is unloaded first.

Examples on Android: LFM 2.5 VL 450M needs 0.90 GB free (measured cost, see below), LFM 3 1.7B (1.27 GB) 1.27 GB,
LFM 3 VL 2B (2.03 GB) 1.61 GB. On iOS LFM 3 1.7B needs 1.47 GB.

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
- With 4 GB-phone ballast a plain answer was killed right after it finished (+0.51 GB in about 1 s). With
  tools on (1.4.5) the digest is not run; the same spike (+0.55 GB, killed 1 s after the answer) came from
  re-priming the tool instructions, which now has its own gate. With that gated, the app was still killed
  4–5 s after the answer: automatic read-aloud loading the Reverb voice, +0.45 GB. Gated, the answer
  finished and the app stayed alive (568 MB minimum); without ballast read-aloud played normally.
- Android read-aloud cost is taken from the Pixel 9a (voice +0.57 GB PSS next to Gemma 4 2B), not measured
  against headroom.

**Android (XNNPACK)**

| Phone                       | RAM                | Headroom before load                         | After LFM 3 1.7B load             | Result                                                             |
| --------------------------- | ------------------ | -------------------------------------------- | --------------------------------- | ------------------------------------------------------------------ |
| Galaxy A16                  | 3.6 GB + 8 GB swap | 1.04 GB                                      | 0.38 GB                           | Loaded; ballast killed it at headroom −0.06 GB                     |
| Galaxy A16                  | 3.6 GB             | 0.64 GB                                      | 0                                 | Killed during load (LOW_MEMORY)                                    |
| Galaxy A16                  | 3.6 GB             | 0.50 GB (1.2 GB at cold start, fell in 20 s) | 0                                 | Killed during load (LOW_MEMORY)                                    |
| Galaxy A16, LFM 2.5 VL 450M | 3.6 GB             | 0.70 GB                                      | −0.08 GB at the peak, then 0.1 GB | Survived, just past the kill line                                  |
| Galaxy S20 FE               | 5.5 GB             | 1.8 GB                                       | 0.8 GB                            | All features fine, minimum 0.74 GB                                 |
| Pixel 9a, LFM 3 VL 2B       | 7.6 GB             | 3.3 GB                                       | 1.9 GB                            | Photo turn, minimum 1.28 GB; ballast killed it at headroom −0.2 GB |

- Model load cost in headroom at its peak: 0.78 GB for the 0.65 GB 450M, 0.98 GB for the 1.27 GB LFM 3 1.7B,
  1.37 GB for the 2.03 GB VL 2B. A share of the size alone undercounts small models, so the cost is
  0.45 × size + 0.5 GB, which covers all three.
- Measured 2026-12-24 on the Galaxy A16, fresh process per run, same command for both models: loading
  LFM 2.5 VL 450M takes a median of 0.68 GB of headroom (0.61–0.72 GB, 11 loads) and LFM 2.5 1.2B 0.66 GB
  (0.56–0.77 GB, 15 loads). The phone swaps out and kills other apps during the load, so on 4 GB the
  smaller file saves nothing; on a Galaxy A57 with free memory the same loads take 0.96 GB and 1.27 GB.
  The formula asked 0.79 GB for the 450M and refused it where 1.2B loaded, so the 450M now carries its
  measured cost of 0.7 GB.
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

- A switch assumes the replaced model gives back what its load cost; this was not measured separately.
- A real iPhone 13 was not available; its limit is emulated, and the live reading adapts if the real
  limit is higher.
- No Android phone with 6 GB other than the S20 FE (Android 13) was measured.
