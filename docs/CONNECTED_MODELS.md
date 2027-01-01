# Connected models

Private Mind can chat with a model that runs outside the phone: on your own
computer, or at an online service. The phone needs an address and, when the
server asks for one, an API key. Any server that speaks the OpenAI chat
completions API works.

With a connected model your messages, and any sources added to them, leave the
phone. The chat header says where they go.

## Add one in the app

Open **Manage models → Add model → From a computer or service**, type the
address, add a key if the server needs one, and tap **Find models**.

| Server                                    | Address to type                                    | Key                                  |
| ----------------------------------------- | -------------------------------------------------- | ------------------------------------ |
| Ollama, LM Studio or MLX on your computer | the computer's address, for example `192.168.1.20` | only if you put one in front (below) |
| OpenRouter                                | `openrouter.ai/api`                                | required                             |
| Another service                           | its base URL, for example `api.example.com/v1`     | usually required                     |

For a home address without a port the app tries 11434 (Ollama), 1234
(LM Studio) and 8080 (MLX). Outside the home network the address must be
HTTPS.

To replace a key, add the same model again with the new key.

## Serve a model from your computer

Local servers listen only on the computer itself and have no password. Put a
key in front and offer that to the phone:

```sh
ollama serve                      # or LM Studio, or mlx_lm.server
scripts/serve-with-key.py         # prints the address and a key to type
```

The script also prints a pairing link, and a QR code of it when `qrencode` is
installed. Scanning the code with the phone's camera opens the app with the
address and the key filled in. The app takes a key from a link only when the
address is on your own network.

`serve-with-key.py` forwards to port 11434 by default; pass
`--upstream-port 1234` for LM Studio or the port of your MLX server.

If the phone cannot connect although the script is running, check the macOS
firewall. It asks once per Python version whether to accept incoming
connections, and until you allow it a phone's request hangs without an error.
A Homebrew upgrade of Python counts as a new version.

### Ollama: raise the context length

Ollama cuts every conversation to 4096 tokens unless told otherwise, and drops
the oldest text silently. The app sends up to 16384. Start Ollama with:

```sh
OLLAMA_CONTEXT_LENGTH=16384 ollama serve
```

### Ollama: several phones at once

Ollama answers one question at a time, so a second phone waits for the first
answer to finish before its own starts. Add `OLLAMA_NUM_PARALLEL=4` to the same
command to let four phones be answered together; each parallel answer reserves
its own context memory.

## What does not work yet

- Images and tool calls are not sent to connected models.
- A thinking model's reasoning is not shown; the chat says "Thinking…" until
  the answer starts.
- An answer in progress is lost when the app goes to the background, and is
  asked for again when you return. iOS suspends the app at once. Samsung
  phones close a background app's connections after about five seconds, and
  only a foreground service would prevent that.

## Hybrid: the phone and a bigger model in one chat

Three ways to hand a question to a connected model while the chat stays on an
on-device model:

- **By hand.** The arrow under the phone's latest answer asks the connected
  model the same question and replaces the answer once the new one arrives.
- **Automatically** (Settings → "Send hard questions to a bigger model", off by
  default). Turns with an image or web search stay on the phone; turns with
  documents follow the next point. So do
  messages with an email, a long number or a password, and messages in which
  the writer speaks of themselves together with health, money, legal or work
  matters, or gives their own figures ("I'm 52 and have 40k saved"). For the
  rest the on-device model answers one word, PRIVATE, EASY or HARD, and only
  HARD goes out. If the connected model cannot be reached, the phone answers.
- **Documents** (Settings → "Let your computer read documents", on by
  default, shown once a model on your own network is connected). When a
  message has a file, or the chat has sources switched on, the phone finds the
  matching parts and the model on your computer writes the answer, without
  asking the judge. Only a model on your own network is used for this, never a
  service on the internet. Images and chats with web search stay on the phone.
  Reading 3 matching parts took gemma3:4b 0.7 s against 8.9 s for the whole
  7,400-token document, and the phone's own 1.7B model is the weakest at
  exactly this job.

Once any answer in a chat came from a connected model, the header drops its
privacy shield.

Measured with LFM 3 1.7B on five labelled sets (324 private, 262 hard and 262
easy messages; seven languages, Polish with and without diacritics):

| Judge                                                     | Private sent out | Hard sent on      | Easy sent on |
| --------------------------------------------------------- | ---------------- | ----------------- | ------------ |
| Prompt before 23.12                                       | 3 of 324         | 151 of 262 (57 %) | 0 of 262     |
| Shipped: prompt with unaccented examples + own-life rules | 2 of 324         | 217 of 262 (82 %) | 10 of 262    |

The earlier prompt called most hard Polish questions PRIVATE (36 of 76 sent);
the shipped one sends 64 of 76. The new prompt alone lets 22 private messages
through; the rules bring that back to 2. The rules were written after seeing
four of the five sets; on the fifth, 100 private messages nobody had tuned
against, the rules alone hold back 36 and both judges let 2 through. Both of
those name a child or a condition without "I" or a number. A second question
to the model ("PRIVATE or OPEN?") caught nothing the rules had missed and was
dropped. Urdu questions are almost never sent on (2 of 13). The prompts, sets
and verdicts are kept outside the repository, in `~/pm-qa/hybrid/router-eval`.

Since 25.12 a question the judge calls HARD gets one more one-word question
before it leaves: PERSONAL, UNCLEAR or GENERAL. Only a clear GENERAL is sent;
PERSONAL, UNCLEAR and anything unreadable stay on the phone.

Since 30.12 both questions are turns of one conversation. Its opening (the
instructions and 14 examples, each showing both answers) is read once and
kept in the model's memory; a question then adds only its own few tokens, and
"Personal?" a few more. Read from scratch, the two prompts took 2.0-2.6 s
each on a Galaxy S26 and about 3 s each on an iPhone 17. With the opening
kept, the S26 takes 0.28 s for the first answer and 0.34 s for the second
(280 questions over Wi-Fi), the iPhone 17 about 0.35 s each.

Every answer the phone writes takes the model's memory, so the opening is
read again in the background afterwards (3-9 s of work, depending on the
phone and how warm it is). A question sent before that finishes waits for
it. Nothing is kept while hard questions stay on the phone.

All 848 labelled messages through the app's own engine (iOS simulator):

| Sorting                        | Private sent out | Hard sent on | Easy sent on |
| ------------------------------ | ---------------- | ------------ | ------------ |
| Two separate prompts (25.12)   | 5 of 324         | 214 of 262   | 3 of 262     |
| One conversation, opening kept | 4 of 324         | 235 of 262   | 8 of 262     |

The same messages scored on a Mac build of the model had shown 1 and 0
private messages sent; the engine in the app is less strict than that for
both layouts.

The connected model used is the one added most recently, unless you pick
another: open a connected model's sheet and choose "Use as the bigger model".

### On your own network

- **A computer that is away.** After one failed attempt the app stops asking
  that computer for two minutes, or until the phone changes network, and the
  phone answers at once. The arrow under an answer still tries.
- **A model the server has dropped from memory.** Ollama unloads a model after
  five idle minutes, and loading it again took 3.4 s before the first token
  against 0.04 s when loaded (gemma3:4b). Opening a chat or returning to the
  app asks the computer for one token, which loads the model. To keep it
  loaded longer, start Ollama with `OLLAMA_KEEP_ALIVE=1h`.
- **A computer that sleeps** cannot answer. Keep it awake while you rely on
  it (`caffeinate -s` on a Mac that is plugged in).
- **An address that changes.** Routers hand out new addresses; the computer's
  name does not change. `my-mac.local:8091` works in place of the numbers.
