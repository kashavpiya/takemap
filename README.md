# Take Map

Know which lines you still need to record before you put the mic away.

[![Take Map demo preview](docs/demo.gif)](https://github.com/kashavpiya/takemap/releases/tag/v0.2.0)

**[Try live at takemap.piyakashav.xyz](https://takemap.piyakashav.xyz)** · **[Try on Hugging Face Spaces](https://huggingface.co/spaces/kpiya/takemap)** · **[Watch full 1080p demo (v0.2.0)](https://github.com/kashavpiya/takemap/releases/tag/v0.2.0)**

Paste or import a script (`.txt`, `.md`, `.json`, `.docx`, `.pdf`), record in any order, and audition every take of a line—all locally in desktop Chrome using [TinyASR](https://github.com/dkaraush/tinyasr) (WebAssembly) with zero audio leaving your device.

- **Script-aware recognition:** Runs TinyASR locally at beam width 4 with context biasing for rare terms, scientific words, and proper names.
- **Review without silent errors:** Exact normalized reads attach automatically; close matches go to a side-by-side word-diff queue for listen/accept/dismiss/undo.
- **Auto-scored takes & Mix WAV:** Ranks takes locally (wording, level, clipping, pauses, pace), auto-stars the best read, supports individual line retakes, trims verified quiet pauses, and exports a stitched **Mix WAV** alongside the untouched original **WAV** and **JSON**.
- **Offline-ready & editable mid-session:** Persists multiple named sessions in IndexedDB (`Sessions` menu), caches the app and model weights via service worker in production builds, and lets you edit or import scripts even after recording.
- **25 languages via Hugging Face:** English, Russian, and Ukrainian load immediately from the bundled local model; additional languages (Spanish, French, German, Hindi, Japanese, Korean, Chinese, Arabic, and more) download directly from `TelegramMessenger/TinyASR` on Hugging Face on first use and cache locally for offline reuse.
- **Synced captions:** Export **Mix SRT** or **Mix VTT** subtitles under **Files & reset**, locked to the exact Mix WAV timeline (including pause trimming and between-line spacing).

## Run locally

Use Node 24 and desktop Chrome. Run these commands from the repo root.

```sh
npm ci
sh setup.sh
npm run dev
```

Setup downloads the [English model](https://huggingface.co/TelegramMessenger/TinyASR) (`en-ru-uk.tzf.gz`) and Silero VAD (`silero_vad.onnx.gz`) from Hugging Face, and the pinned [TinyASR](https://github.com/dkaraush/tinyasr) WASM runtime (`tinyasr.wasm`) from GitHub, then verifies all SHA-256 hashes against [checksums](checksums). If hashes change, review upstream changes before updating checksums. Assets are ignored by Git. Keep the local server running. The browser processes speech locally without sending audio to a remote service. TinyASR runs with beam width 4 and receives your script (or the targeted retake line) via `tinyasr_session_set_context` so rare terms, scientific words, and proper names are biased toward your script during second-pass decoding.

Read the sample in order 1, 2, 2, 4. Stop to audition takes. Download the full WAV and JSON before resetting or closing the tab. JSON line indices start at zero and times are seconds. A check flag means no confident match. Exact normalized wording is required for automatic matches. After stopping, listen to possible takes, add or dismiss them, and undo decisions as needed. Accepted takes enter the JSON export in recording order. Suggestions require similar beginnings and endings and can miss short lines or paraphrases. Identical script rows are deliberately left unresolved.

## Verify

Run `npm test` and `npm run build`. With the dev server on port 5173, `npm run smoke` uses macOS speech synthesis and Chrome fake capture to check the four-line demo, playback and exports. Voice and OS differences may affect transcription.

See the [build plan](PLAN.md) for remaining work. Use short reads. Decoding and editing load the entire audio file into memory.

Run `REVIEW_TEST=1 npm run smoke` to exercise the manual review flow with a deliberate word substitution. Set `STUDIO_URL` if using another port.

## Edit and export

After stopping, compare highlighted wording and listen to uncertain clips before accepting them. Each line defaults to its highest-scoring accepted take. The earlier take wins a tie. Star another take to replace the selection. JSON includes the current preferred takes in script order.

Preview mix plays one selected take per line. Mix WAV downloads the same mono 16 kHz edit with 250 ms gaps and 5 ms edge fades. Both require a match on every line. Check the cuts by ear because word timestamps are approximate. WAV always downloads the original session, including false starts and pauses.

Use `MIX_TEST=1 npm run smoke` for the complete-script preview and download test.

## Check automatic picks

Read “The streets are empty and quiet” twice. Pause for about 0.8 seconds after “streets” the first time and read smoothly the second time. Stop and compare both scores. If recognized with a gap above 450 ms, the first take should show a pause penalty. Star the other take and select **Use recommendation** to restore the automatic pick.

Scores are local heuristics, not calibrated probabilities. Starting from 100, deductions cover a manually accepted wording change, low RMS level, near-full-scale samples, the longest internal word gap and pace relative to the session median (three or more takes). They do not judge acting, expression, background noise or pronunciation. A deliberate pause can be penalized. JSON contains ratings in take order and recommendations and preferred picks in script order.

## Import and resume

Set the script first. Choose Import audio and select a recording supported by the browser. WAV is the tested format. The app decodes and mixes channels to mono at 16 kHz locally, then transcribes again. Use the original WAV for retakes. A Mix WAV only contains selected clips. Import does not recover earlier stars or decisions.

Wait for “Saved in this browser” before closing. One completed session is stored in IndexedDB, including audio, script, transcript, decisions and stars. Open the same address (including port) in the same browser profile. Active recordings and unsent script drafts are not saved. Avoid editing in multiple tabs. Discard removes the saved copy. Clearing site data or losing browser storage can erase the session. Keep a separate WAV backup.

## Script files and individual retakes

Before recording or importing audio, choose Import script. Select a UTF-8 `.txt`, `.md`, `.markdown`, or `.json` file up to 1 MB, or a `.docx` or text-based `.pdf` file up to 5 MB (200 pages max), such as [sample-script.txt](sample-script.txt). JSON accepts Take Map exports (`{ "lines": [...] }`), a plain string array, or `{ "script": "..." }` / `{ "text": "..." }`. Imported paragraphs split into sentences within each nonempty row. Existing line breaks are preserved. Pasted text can be split using Split into sentences. Common Markdown list and heading markers are stripped, but the heading text stays. Word and PDF imports run entirely locally in the browser; scanned image-only PDFs and password-protected PDFs are rejected with a clear message. Review the text, edit it or undo the import, then choose Done.

In Review, choose Retake for any line, read it and stop. Exact matches join the line's takes, near matches go to Possible takes, and unrelated reads are discarded. Cancel keeps the previous session. The pace baseline uses the initial recording. Manual stars take priority. WAV includes appended retake audio. Mix WAV uses one starred clip per line. Reimporting the full WAV will transcribe it again without the target-line metadata.

Run `node test/retake.mjs` against the dev server to test script import, recording a replacement, restoring preferences and cancellation. Set STUDIO_URL for a custom port.

## Mix timing

Set Between lines to adjust the silence inserted between clips (default 250 ms). Shorten long pauses is optional. It checks gaps of at least 700 ms between recognized words and keeps 160 ms at either end when every 10 ms frame in the middle is quiet. Noise or uncertain word boundaries may leave pauses intact. Preview mix and Mix WAV use the saved settings. Individual takes and the full WAV remain unchanged.

## Studio controls

Select a script row to compare its takes. The star picks the clip used by the mix. Click a numbered segment to play the mix from that line. Drag the waveform to seek in the active clip, mix or recording. Files & reset contains the original session WAV, JSON and discard action. Adjust pauses directly below the mix timeline. Takes appear beneath the selected sentence.

With focus outside text, file and timing inputs, R starts or stops recording, T records a retake for the selected line, M previews the mix and Escape cancels a live retake or stops playback. Space plays or pauses when no button or disclosure is focused.

Run `node test/layout.mjs` for responsive layout and playback checks. Run `node test/long.mjs` for a longer local import using repeated synthetic readings of the four sample sentences. Run `node test/long-varied.mjs` for a varied 24-sentence narration check with skips, retakes, false starts, and scientific terms. Both use macOS speech synthesis and Chrome and support STUDIO_URL.

## Offline & privacy

Production builds (`npm run build && npx vite preview`) register [sw.js](public/sw.js), which caches the app shell, Vite assets, and the local TinyASR model weights (`public/models/`) for offline reload. The service worker is intentionally disabled in `npm run dev` so live reload stays clean. All audio processing, script parsing, and session storage stay inside your browser with zero outbound requests.

Run `node test/offline.mjs` after `npm run build` to verify service worker caching, zero non-localhost requests, offline reload, and offline transcription.

## Dependencies & licenses

All runtime dependencies use permissive open-source licenses:

- `react` 19.3.1 / `react-dom` 19.3.1 — MIT
- `fflate` 0.8.4 — MIT
- `idb-keyval` 6.3.0 — Apache-2.0
- `pdfjs-dist` 6.5.438 — Apache-2.0
- `diff` 10.0.1 — BSD-3-Clause
- `lucide-react` 1.96.0 — ISC
- Downloaded locally via `setup.sh`: TinyASR runtime and English model (Apache-2.0) and Silero VAD

## License

[MIT](LICENSE) © 2026 Kashav Piya
