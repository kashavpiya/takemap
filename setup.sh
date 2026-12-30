set -eu
mkdir -p public/models
for file in web/tinyasr.wasm models/en-ru-uk.tzf.gz models/silero_vad.onnx.gz; do
 curl -fsSL "https://dkaraush.github.io/tinyasr/$file" -o "public/models/${file##*/}"
done
shasum -a 256 -c checksums
