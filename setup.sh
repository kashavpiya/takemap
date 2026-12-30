#!/bin/sh
set -eu
mkdir -p public/models

HF_BASE="https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models"
WASM_URL="https://raw.githubusercontent.com/dkaraush/tinyasr/c2e03f26442ab2e4b9e14c3919a85eede2f86d84/web/tinyasr.wasm"

for file in en-ru-uk.tzf.gz silero_vad.onnx.gz; do
  curl -fsSL "$HF_BASE/$file" -o "public/models/$file"
done
curl -fsSL "$WASM_URL" -o "public/models/tinyasr.wasm"

shasum -a 256 -c checksums
