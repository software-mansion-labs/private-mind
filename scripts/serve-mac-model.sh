#!/usr/bin/env bash
set -euo pipefail

MODEL="mlx-community/Qwen3.5-9B-4bit"
PORT=8080
HOST="127.0.0.1"

usage() {
  echo "Usage: $0 [--model <hugging-face-id>] [--port <port>] [--lan]"
  echo "  --lan  accept phones on the local network; the server has no password"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --model) MODEL="$2"; shift 2 ;;
    --port) PORT="$2"; shift 2 ;;
    --lan) HOST="0.0.0.0"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage; exit 1 ;;
  esac
done

command -v uvx >/dev/null || { echo "Install uv first: brew install uv"; exit 1; }

ADDRESS="127.0.0.1"
if [ "$HOST" = "0.0.0.0" ]; then
  INTERFACE="$(route -n get default | awk '/interface:/ {print $2}')"
  ADDRESS="$(ipconfig getifaddr "$INTERFACE")"
  echo "Anyone on this network can use the model while this runs."
fi

echo "Model:   $MODEL"
echo "Address: $ADDRESS:$PORT"
echo "Link:    private-mind://add-hosted-model?address=$ADDRESS:$PORT"

exec uvx --python 3.12 --from mlx-lm==0.32.2 mlx_lm.server \
  --model "$MODEL" --host "$HOST" --port "$PORT"
