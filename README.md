# Take Map

Know which lines you still need to record before you put the mic away.

Paste a script, record in any order, and audition every take of a line. The first version targets English voiceovers in desktop Chrome, with audio processed locally.

## Run locally

Use Node 24 and desktop Chrome. Run these commands from the repo root.

```sh
npm ci
sh setup.sh
npm run dev
```

Setup downloads the [TinyASR](https://github.com/dkaraush/tinyasr) WASM runtime, [English model](https://huggingface.co/TelegramMessenger/TinyASR) and Silero VAD from the upstream demo and checks SHA-256 hashes. If hashes change, review upstream changes before updating checksums. Assets are ignored by Git. Keep the local server running. The browser processes speech locally without sending audio to a remote service.

Read the sample in order 1, 2, 2, 4. Stop to audition takes. Download the full WAV and JSON before resetting or closing the tab. JSON line indices start at zero and times are seconds. A check flag means no confident match. Exact normalized wording is required for automatic matches. After stopping, listen to possible takes, add or dismiss them, and undo decisions as needed. Accepted takes enter the JSON export in recording order. Suggestions require similar beginnings and endings and can miss short lines or paraphrases. Identical script rows are deliberately left unresolved.

## Verify

Run `npm test` and `npm run build`. With the dev server on port 5173, `npm run smoke` uses macOS speech synthesis and Chrome fake capture to check the four-line demo, playback and exports. Voice and OS differences may affect transcription.

See the [build plan](PLAN.md) for remaining work. This prototype holds the session in memory and is intended for short reads.

Run `REVIEW_TEST=1 npm run smoke` to exercise the manual review flow with a deliberate word substitution. Set `STUDIO_URL` if using another port.

## Edit and export

After stopping, compare highlighted wording and listen to uncertain clips before accepting them. Each line defaults to its first exact take, falling back to its first accepted suggestion. Star another take to replace the selection. JSON includes the current preferred takes in script order.

Preview mix plays one selected take per line. Mix WAV downloads the same mono 16 kHz edit with 250 ms gaps and 5 ms edge fades. Both require a match on every line. Check the cuts by ear because word timestamps are approximate. WAV always downloads the original session, including false starts and pauses.

Use `MIX_TEST=1 npm run smoke` for the complete-script preview and download test.
