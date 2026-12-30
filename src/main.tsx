import { Waveform } from "./Waveform";
import { readScript } from "./script";
import { appendRead, type Retake } from "./retake";
import { get, set, del } from "idb-keyval";
const sessionKey = "takemap-v1";
type Snapshot = {
  segments?: Retake[];
  trim?: boolean;
  gapMs?: number;
  script: string;
  words: Word[];
  samples: Float32Array<ArrayBuffer>;
  bars: number[];
  choices: Record<number, number>;
  decisions: Record<number, string>;
};
import { rank, recommend } from "./rank";
import { assemble, pauseCuts } from "./audio";
import { Star } from "lucide-react";
import { compare } from "./comparison";
import { useMemo, useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  AudioLines,
  ShieldCheck,
  Mic,
  Square,
  Pencil,
  Download,
  Play,
  RotateCcw,
  Check,
  Headphones,
} from "lucide-react";
import { match, suggest, type Word } from "./match";
import { decode, capture, rate, wav } from "./audio";
import "./style.css";
const demo = [
  "The sun is rising over the mountains.",
  "The streets are empty and quiet.",
  "Somewhere, a window opens.",
  "A new day has begun.",
].join("\n");
const timer = (t: number) =>
  [Math.floor(t / 60), Math.floor(t % 60)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function App() {
  const [script, edit] = useState(demo),
    [editing, toggle] = useState(false),
    [phase, status] = useState("Restoring"),
    [error, warn] = useState(""),
    [words, setWords] = useState<Word[]>([]),
    [partial, preview] = useState<Word[]>([]),
    [time, clock] = useState(0),
    [bars, meter] = useState<number[]>([]),
    [playing, select] = useState(-1);
  const audio = useRef(new Float32Array(0)),
    player = useRef<HTMLAudioElement | null>(null),
    stopFn = useRef(() => {});
  const [decisions, decide] = useState<Record<number, string>>({});
  const lines = useMemo(
    () =>
      script
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    [script],
  );
  const [trim, setTrim] = useState(false),
    [gapMs, setGap] = useState(250);
  const [segments, updateSegments] = useState<Retake[]>([]);
  const [target, setTarget] = useState<number | null>(null);
  const [notice, announce] = useState("");
  const cancel = useRef(() => {});
  const base = useMemo(
    () => words.slice(0, segments[0]?.firstWord ?? words.length),
    [words, segments],
  );
  const exact = useMemo(
    () => [...match(lines, base), ...segments.flatMap((s) => s.exact)],
    [lines, base, segments],
  );
  const possible = useMemo(
    () =>
      phase === "Review"
        ? [
            ...suggest(lines, base, exact),
            ...segments.flatMap((s) => s.possible),
          ]
        : [],
    [phase, lines, base, exact, segments],
  );
  const takes = useMemo(
    () =>
      [
        ...exact,
        ...possible.filter((_, i) => decisions[i] === "accepted"),
      ].sort((a, b) => a.start - b.start),
    [exact, possible, decisions],
  );
  const ratings = useMemo(
    () =>
      phase === "Review"
        ? rank(takes, exact, words, audio.current, rate, segments[0]?.start)
        : [],
    [phase, takes, exact, words, segments],
  );
  const recommended = lines.map((_, n) =>
    ratings.length ? takes[recommend(takes, ratings, n)] : undefined,
  );
  const [choices, pick] = useState<Record<number, number>>({});
  const preferred = lines.map(
    (_, line) =>
      takes.find((t) => t.line === line && t.start === choices[line]) ??
      recommended[line] ??
      takes.find((t) => t.line === line),
  );
  const count = new Set(takes.map((t) => t.line)).size;
  function choose(i: number, value: string) {
    silence();
    decide({ ...decisions, [i]: value });
  }
  const [storage, notify] = useState("");
  const [removing, remove] = useState(false);
  const saved = "Saved in this browser";
  useEffect(() => {
    get<Snapshot>(sessionKey)
      .then((data) => {
        if (!data) {
          status("Ready");
          return;
        }
        edit(data.script);
        setTrim(data.trim ?? false);
        setGap(data.gapMs ?? 250);
        updateSegments(data.segments ?? []);
        setWords(data.words);
        audio.current = data.samples;
        meter(data.bars);
        clock(data.samples.length / rate);
        pick(data.choices);
        decide(data.decisions);
        status("Review");
      })
      .catch(() => {
        warn(
          "Could not restore browser storage. Download your WAV before closing.",
        );
        status("Ready");
      });
  }, []);
  useEffect(() => {
    if (phase !== "Review") return;
    let current = true;
    notify("Saving…");
    const snapshot: Snapshot = {
      trim,
      gapMs,
      segments,
      script,
      words,
      samples: audio.current,
      bars,
      choices,
      decisions,
    };
    set(sessionKey, snapshot)
      .then(() => {
        if (current) notify(saved);
      })
      .catch(() => {
        if (current) notify("Save failed. Download the WAV before leaving.");
      });
    return () => {
      current = false;
    };
  }, [phase, script, words, bars, choices, decisions, segments, trim, gapMs]);
  const scriptFile = useRef<HTMLInputElement>(null);
  const [prior, restore] = useState<string | null>(null);
  const [reading, loading] = useState(false);
  async function importScript(file: File) {
    loading(true);
    warn("");
    try {
      const text = await readScript(file);
      restore(script);
      edit(text);
      toggle(true);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Unable to read this script.");
    } finally {
      loading(false);
    }
  }
  const picker = useRef<HTMLInputElement>(null);
  const live = phase === "Recording",
    busy =
      phase === "Restoring" ||
      phase === "Importing" ||
      live ||
      phase === "Starting" ||
      phase === "Finishing";
  useEffect(() => {
    if (phase === "Restoring" || (!busy && (!time || storage === saved)))
      return;
    const protect = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [busy, time, storage, phase]);
  function silence() {
    if (player.current) {
      player.current.pause();
      URL.revokeObjectURL(player.current.src);
      player.current = null;
    }
    select(-1);
    setTrack(null);
    pause(false);
  }
  const mixId = takes.length;
  function mix() {
    return assemble(audio.current, preferred, words, trim, gapMs);
  }
  const [track, setTrack] = useState<Float32Array | null>(null);
  const [paused, pause] = useState(false);
  function togglePlayback() {
    const a = player.current;
    if (!a) return play(-2);
    if (a.paused) void a.play().catch(silence);
    else a.pause();
  }
  function play(i: number, seek = 0) {
    silence();
    if (playing === i) return;
    const t = i <= -3 ? possible[-3 - i] : takes[i];
    const data =
      i === mixId
        ? mix()
        : t
          ? audio.current.slice(
              Math.max(0, (t.start - 0.12) * rate),
              (t.end + 0.18) * rate,
            )
          : audio.current;
    setTrack(data);
    pause(false);
    const a = new Audio(URL.createObjectURL(wav(data)));
    if (seek) a.currentTime = seek;
    a.onpause = () => {
      if (player.current === a) pause(true);
    };
    a.onplay = () => {
      if (player.current === a) pause(false);
    };
    player.current = a;
    select(i);
    a.onended = silence;
    void a.play().catch(() => {
      if (player.current === a) silence();
    });
  }
  async function start(file?: File, line?: number) {
    announce("");
    if (line !== undefined) {
      silence();
      setTarget(line);
      clock(0);
      meter([]);
      window.scrollTo(0, 0);
    }

    let imported: Float32Array | undefined;
    let cursor = 0;

    status(file ? "Importing" : "Starting");
    warn("");
    const worker = new Worker("/engine.js");
    const chunks: Float32Array[] = [];
    let total = 0,
      closed = false,
      finished = false,
      release = () => {},
      final: Word[] = [];
    function finish(message = "") {
      if (finished) return;
      finished = true;
      closed = true;
      release();
      worker.terminate();
      const samples = new Float32Array(total);
      let offset = 0;
      for (const x of chunks) {
        samples.set(x, offset);
        offset += x.length;
      }
      if (line !== undefined) {
        const result = message
          ? null
          : appendRead(
              audio.current,
              words,
              samples,
              final,
              line,
              lines[line],
              rate,
            );
        if (result) {
          audio.current = result.audio;
          setWords(result.words);
          updateSegments([...segments, result.segment]);
          announce(
            "Line " +
              (line + 1) +
              (result.segment.exact.length
                ? " · Retake added. Compare the takes below."
                : " · Check Possible takes before adding."),
          );
        } else {
          meter(bars);
          warn(
            message ||
              "No match for line " +
                (line + 1) +
                ". Nothing changed. Try reading the full line again.",
          );
        }
        clock(audio.current.length / rate);
        setTarget(null);
        preview([]);
        status("Review");
        stopFn.current = () => {};
        cancel.current = () => {};
        return;
      }
      audio.current = samples;
      clock(total / rate);
      preview([]);
      status(total ? "Review" : "Ready");
      warn(message);
      stopFn.current = () => {};
    }
    function stop() {
      if (closed) return;
      closed = true;
      release();
      release = () => {};
      status("Finishing");
      worker.postMessage("stop");
    }
    stopFn.current = stop;
    cancel.current = () =>
      finish("Retake canceled. Your previous audio is unchanged.");
    worker.onerror = () =>
      finish("Recognition stopped unexpectedly. Check the local model files.");
    worker.onmessage = ({ data }) => {
      if (data.error) {
        finish("Could not start TinyASR. Run sh setup.sh and retry.");
        return;
      }
      if (data === "done") {
        finish();
        return;
      }
      if (data === "next" || (data === "ready" && imported)) {
        if (!imported) return;
        if (cursor >= imported.length) {
          stop();
          return;
        }
        const chunk = imported.subarray(cursor, cursor + rate);
        cursor += chunk.length;
        clock(cursor / rate);
        const peak = Math.max(...chunk.map(Math.abs));
        meter((b) => [...b.slice(-119), Math.min(1, peak * 5)]);
        worker.postMessage({ importChunk: chunk });
        return;
      }
      if (data === "ready") return;
      for (const event of data) {
        if (event.type === "partial") preview([...event.open, ...event.tail]);
        if (event.type === "commit" || event.type === "replace") {
          final =
            event.type === "commit" ? [...final, ...event.words] : event.words;
          if (line === undefined) setWords(final);
          preview([]);
        }
      }
    };
    // Start capture on the click gesture. Queue samples until the worker is ready.
    let ready = false;
    worker.addEventListener("message", (e) => {
      if (!file && e.data === "ready") {
        ready = true;
        for (const x of chunks) worker.postMessage(x);
        if (closed) worker.postMessage("stop");
        else status("Recording");
      }
    });
    try {
      if (file) {
        imported = await decode(file);
        chunks.push(imported);
        total = imported.length;
        worker.postMessage("start");
        return;
      }
      release = await capture((x) => {
        if (closed) return;
        chunks.push(x);
        total += x.length;
        if (ready) worker.postMessage(x);
        if (chunks.length % 6 === 0) {
          clock(total / rate);
          const peak = Math.max(...x.map(Math.abs));
          meter((b) => [...b.slice(-119), Math.min(1, peak * 5)]);
        }
      }, stop);
      worker.postMessage("start");
    } catch {
      finish(
        file
          ? "Could not decode this file. Try a WAV or MP3."
          : "Microphone unavailable. Allow microphone access in Chrome and try again.",
      );
    }
  }
  async function reset() {
    if (
      !confirm(
        "Delete this recording and its saved browser copy? Download your WAV first.",
      )
    )
      return;
    silence();
    remove(true);
    try {
      await del(sessionKey);
    } catch {
      warn("Could not delete the saved copy. Your recording is still open.");
      return;
    } finally {
      remove(false);
    }
    notify("");
    audio.current = new Float32Array(0);
    setWords([]);
    updateSegments([]);
    setTrim(false);
    setGap(250);
    announce("");
    decide({});
    pick({});
    meter([]);
    clock(0);
    status("Ready");
    warn("");
  }
  if (reading) return <main>Opening script…</main>;
  if (removing) return <main>Removing saved recording…</main>;
  const review = phase === "Review";
  const cuts =
    review && trim
      ? preferred.flatMap((t) => (t ? pauseCuts(audio.current, t, words) : []))
      : [];
  const removed = cuts.reduce((s, c) => s + c.to - c.from, 0) / rate;
  return (
    <>
      <header>
        <strong>
          <AudioLines />
          Take Map
        </strong>
        <span>
          <ShieldCheck size={16} /> On this device
        </span>
      </header>
      <main>
        <div className="heading">
          <h1>Recording studio</h1>
          <small>ENGLISH · 16 KHZ</small>
        </div>
        {target !== null && (
          <div className="prompt">
            <small>RETAKE · LINE {target + 1}</small>
            <div>{lines[target]}</div>
          </div>
        )}
        <section className="deck">
          <div className="row">
            <span className="state">
              <i />
              {phase}
            </span>
            <b>{timer(time)}</b>
          </div>
          {review ? (
            <Waveform
              samples={track ?? audio.current}
              player={player.current}
              label={
                playing === mixId
                  ? "Script mix"
                  : playing >= 0
                    ? "Line " + (takes[playing]?.line + 1)
                    : playing <= -3
                      ? "Suggested take"
                      : "Full recording"
              }
              onSeek={(s) => {
                if (player.current) player.current.currentTime = s;
                else play(-2, s);
              }}
            />
          ) : (
            <div className="wave">
              {Array.from({ length: 120 }, (_, i) => (
                <em
                  key={i}
                  style={{
                    height: 3 + 55 * (bars[i + bars.length - 120] ?? 0),
                  }}
                />
              ))}
            </div>
          )}
          <div className="row">
            <span>
              <Headphones size={16} />
              {count} of {lines.length} lines matched
            </span>
            {review ? (
              <div className="tools">
                {track && (
                  <button onClick={togglePlayback}>
                    {paused ? "Resume" : "Pause"}
                  </button>
                )}
                <button onClick={() => play(-2)}>
                  {playing === -2 ? "Stop" : "Play all"}
                </button>
                <button
                  onClick={() => save(wav(audio.current), "take-map.wav")}
                >
                  <Download /> WAV
                </button>
                <button
                  onClick={() =>
                    save(
                      new Blob([
                        JSON.stringify(
                          {
                            lines,
                            takes,
                            words,
                            preferred,
                            recommended,
                            ratings,
                            trim,
                            gapMs,
                            segments,
                          },
                          null,
                          2,
                        ),
                      ]),
                      "take-map.json",
                    )
                  }
                >
                  JSON
                </button>
                <button title="Discard recording" onClick={reset}>
                  <RotateCcw />
                </button>
              </div>
            ) : (
              <div className="tools">
                {!busy && (
                  <>
                    <input
                      hidden
                      ref={picker}
                      type="file"
                      accept="audio/*,.wav,.mp3,.m4a"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) void start(f);
                      }}
                    />
                    <button
                      className="import"
                      disabled={editing || !lines.length}
                      onClick={() => picker.current?.click()}
                    >
                      Import audio
                    </button>
                  </>
                )}
                {target !== null && live && (
                  <button className="import" onClick={() => cancel.current()}>
                    Cancel
                  </button>
                )}
                <button
                  className="record"
                  disabled={editing || !lines.length || (busy && !live)}
                  onClick={() => (live ? stopFn.current() : start())}
                >
                  {live ? <Square /> : <Mic />}
                  {live
                    ? target !== null
                      ? "Stop retake"
                      : "Stop recording"
                    : busy
                      ? phase + "…"
                      : "Start recording"}
                </button>
              </div>
            )}
          </div>
        </section>
        {review ? (
          <p role="status">{storage}</p>
        ) : (
          !busy && (
            <p>
              Set your script before recording or importing. This browser saves
              one completed session locally. Discard deletes the saved copy.
            </p>
          )
        )}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="heading">
          <h2>Script</h2>
          {!busy && !review && (
            <div className="tools">
              <input
                hidden
                type="file"
                ref={scriptFile}
                accept=".txt,.md,.markdown"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void importScript(f);
                }}
              />
              <button onClick={() => scriptFile.current?.click()}>
                Import script
              </button>
              {editing && prior !== null && (
                <button
                  onClick={() => {
                    edit(prior);
                    restore(null);
                    warn("");
                    toggle(false);
                  }}
                >
                  Undo import
                </button>
              )}
              <button
                disabled={editing && !lines.length}
                onClick={() => {
                  restore(null);
                  toggle(!editing);
                }}
              >
                {editing ? <Check /> : <Pencil />}
                {editing ? "Done" : "Edit script"}
              </button>
            </div>
          )}
        </div>
        {editing ? (
          <>
            <p>
              Review {lines.length} lines. Put each spoken line on a separate
              row, then click Done.
            </p>
            <textarea
              autoFocus
              value={script}
              onChange={(e) => edit(e.target.value)}
            />
          </>
        ) : (
          <>
            {possible.length > 0 && (
              <section className="suggestions">
                <h3>Possible takes</h3>
                <p>
                  Listen before adding. Only accepted takes count toward your
                  script.
                </p>
                {possible.map((t, i) => (
                  <div className="candidate" key={i}>
                    <div>
                      <strong>
                        Line {t.line + 1} · {timer(t.start)}
                      </strong>
                      {compare(lines[t.line], t.text).map((row, k) => (
                        <div key={k} className="comparison">
                          <small>{k ? "Heard" : "Script"}</small>
                          <div>
                            {row.map(({ word, changed }, j) => (
                              <span key={j}>
                                {changed ? <mark>{word}</mark> : word}{" "}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="tools">
                      <button onClick={() => play(-3 - i)}>
                        {playing === -3 - i ? "Stop" : "Listen"}
                      </button>
                      {decisions[i] ? (
                        <>
                          {decisions[i] === "accepted" ? "Added" : "Dismissed"}
                          <button onClick={() => choose(i, "")}>Undo</button>
                        </>
                      ) : (
                        <>
                          <button
                            className="add"
                            onClick={() => choose(i, "accepted")}
                          >
                            Add take
                          </button>
                          <button onClick={() => choose(i, "dismissed")}>
                            Dismiss
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </section>
            )}
            {review && (
              <p>
                The highest score gets the star. Ties go to the earliest take.
                Star any other take to override.
              </p>
            )}
            {review && (
              <section className="mix">
                <div>
                  <strong>Script mix</strong>
                  <span>
                    {count === lines.length
                      ? "Starred takes in script order"
                      : "Match every line to enable the mix."}
                  </span>
                </div>
                <div className="tools">
                  <button
                    disabled={count !== lines.length}
                    onClick={() => play(mixId)}
                  >
                    {playing === mixId ? "Stop mix" : "Preview mix"}
                  </button>
                  <button
                    disabled={count !== lines.length}
                    className="add"
                    onClick={() => save(wav(mix()), "take-map-mix.wav")}
                  >
                    <Download />
                    Mix WAV
                  </button>
                </div>
                <div className="timing">
                  <label>
                    <input
                      type="checkbox"
                      checked={trim}
                      onChange={(e) => {
                        silence();
                        setTrim(e.target.checked);
                      }}
                    />{" "}
                    Shorten long pauses
                  </label>
                  <label>
                    Between lines{" "}
                    <select
                      value={gapMs}
                      onChange={(e) => {
                        silence();
                        setGap(Number(e.target.value));
                      }}
                    >
                      {[0, 150, 250, 400, 600, 1000].map((ms) => (
                        <option key={ms} value={ms}>
                          {ms} ms
                        </option>
                      ))}
                    </select>
                  </label>
                  <span aria-live="polite">
                    {trim
                      ? cuts.length
                        ? removed.toFixed(2) + " s removed from quiet pauses"
                        : "No long quiet pauses found"
                      : "Keep pauses within each take"}
                  </span>
                </div>
              </section>
            )}
            {review && (
              <details>
                <summary>How are takes scored?</summary>
                <p>
                  Each take starts at 100. Points come off for changed wording,
                  very low volume, near-clipping peaks, pauses over 450 ms and
                  unusual pace compared with this recording. Pace needs at least
                  three takes. Scores are estimates. Listen for tone and
                  expression yourself.
                </p>
              </details>
            )}
            <article>
              {lines.map((line, n) => {
                const indexes = takes.flatMap((t, i) =>
                  t.line === n ? [i] : [],
                );
                return (
                  <div className="line" key={n}>
                    <small>{String(n + 1).padStart(2, "0")}</small>
                    <div>
                      {line}
                      {review && indexes.length > 1 && (
                        <div className="scores">
                          {indexes.map((i, k) => (
                            <div key={i} className="score">
                              <strong>
                                Take {k + 1} · {ratings[i].score}/100
                              </strong>
                              {recommended[n] === takes[i] && (
                                <b>Recommended</b>
                              )}
                              <span>
                                {ratings[i].flags.join(" · ") || "No flags"}
                              </span>
                            </div>
                          ))}
                          {preferred[n] !== recommended[n] && (
                            <button
                              onClick={() => {
                                silence();
                                const next = { ...choices };
                                delete next[n];
                                pick(next);
                              }}
                            >
                              Use recommendation
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <aside>
                      {indexes.length
                        ? indexes.map((i, k) => (
                            <div key={i} className="take">
                              <button
                                disabled={!review}
                                key={i}
                                onClick={() => play(i)}
                              >
                                {playing === i ? (
                                  <Square />
                                ) : review ? (
                                  <Play />
                                ) : (
                                  <Check />
                                )}
                                Take {k + 1}
                              </button>
                              {review && (
                                <button
                                  aria-pressed={preferred[n] === takes[i]}
                                  aria-label={`Prefer line ${n + 1} take ${k + 1}`}
                                  onClick={() => {
                                    silence();
                                    pick({ ...choices, [n]: takes[i].start });
                                  }}
                                >
                                  <Star />
                                </button>
                              )}
                            </div>
                          ))
                        : review
                          ? "Check line"
                          : "—"}
                      {review && (
                        <button
                          className="redo"
                          aria-label={`Retake line ${n + 1}`}
                          onClick={() => start(undefined, n)}
                        >
                          <Mic />
                          Retake
                        </button>
                      )}
                    </aside>
                  </div>
                );
              })}
            </article>
          </>
        )}
        <p>
          {busy || review
            ? [...words, ...partial].map((w) => w.text).join(" ") ||
              (review ? "No speech recognized." : "Listening for speech…")
            : "Read in any order. Repeat a line to record another take."}
        </p>
        {review && (
          <p>
            Check unmatched lines against the recording. Download a WAV for a
            permanent backup.
          </p>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
