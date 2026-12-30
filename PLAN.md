# Take Map v0.1

The first demo is a four-line script. Read lines 1, 2, 2 and 4. The screen should show two playable takes for line 2 and flag line 3 as missing. Record line 3 last and watch the gap close.

## Day 1 · Prove the two risky parts

- [ ] Test [TinyASR](https://huggingface.co/TelegramMessenger/TinyASR) in desktop Chrome on a Mac. Verify the WebAssembly build, model loading, input sample rate, word timestamps and offline reload. Log hardware, model size, first result latency and lag after 60 seconds. If browser inference lags behind speech, test recorded chunks locally before attempting live highlighting.
- [ ] Build a pure TypeScript matcher against synthetic timestamped words. Normalize punctuation and casing, preserve original line IDs, and score contiguous word spans against all lines. Penalize missing words. Prefer nearby lines only to break ties. Leave ambiguous repeats for review.
- [ ] Test skips, restarts, repeated lines, identical lines, paraphrases, silence and out-of-order reads. A partial transcript can highlight a line. Only finalized words can create a take.

## Day 2 · Connect recording to playback

- [ ] Use Vite, React and TypeScript. Start with one script pane, a record/stop control, and a list filtered to missing or uncertain lines.
- [ ] Capture microphone samples using Web Audio. Use sample offsets as the shared clock for recording and recognition. Run inference in a worker. Keep each take as a line ID, start/end offsets, transcript and match score referring to a single session recording.
- [ ] Let users audition individual takes with short playback padding, choose a preferred take and correct a match. Keep earlier takes when a line is reread.
- [ ] Explain mic denial, interrupted capture and model-load errors. Keep audio in memory, warn before leaving, and offer WAV and JSON downloads. Stop mic tracks on stop or discard.

## Day 3 · Decide whether it is ready for a private trial

- [ ] Label ten recordings with deliberate omissions, retakes, false starts and reordered lines. Report missed lines marked complete, correctly recognized complete lines, and clipped playback boundaries.
- [ ] Target zero skipped lines marked complete and at least 90% of fully read lines matched on this small set. Check every take in the four-line demo by ear. If precision fails, route uncertain spans to review and repeat on fresh reads.
- [ ] Cache app and model locally. Reload offline and complete a session. Inspect network traffic to confirm no audio or script leaves the browser. No analytics or cloud fallback.
- [ ] Record a short demo using an original script. Document setup, measured performance, known failures and dependency licenses before any release.

Defer automatic best-take ranking, video editing, accounts, multilingual support and native packaging. Revisit persistence if testers lose work. Allow a fourth day for integration issues.
