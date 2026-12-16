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

| Server | Address to type | Key |
| --- | --- | --- |
| Ollama, LM Studio or MLX on your computer | the computer's address, for example `192.168.1.20` | only if you put one in front (below) |
| OpenRouter | `openrouter.ai/api` | required |
| Another service | its base URL, for example `api.example.com/v1` | usually required |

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

## What does not work yet

- Images and tool calls are not sent to connected models.
- A thinking model's reasoning is not shown; the chat says "Thinking…" until
  the answer starts.
- An answer in progress is lost when the app goes to the background, and is
  asked for again when you return. iOS suspends the app at once. Samsung
  phones close a background app's connections after about five seconds, and
  only a foreground service would prevent that.
