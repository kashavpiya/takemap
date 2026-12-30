import { getLanguage, LANGUAGES, modelUrl } from "./languages";
import { buildCues, formatSrt, formatVtt } from "./captions";
import { Waveform } from "./Waveform";
import { parseLines, readScript, remapChoices, splitScript } from "./script";
import { appendRead, type Retake } from "./retake";
import {
  createSessionId,
  defaultTitle,
  deleteSessionById,
  loadInitialSession,
  loadSessionSnapshot,
  renameSessionById,
  saveSessionSnapshot,
  type SessionMeta,
} from "./sessions";
type Snapshot = {
  lang?: string;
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
import { assemble, clipLength, pauseCuts } from "./audio";
import { Star } from "lucide-react";
import { compare } from "./comparison";
import { useLayoutEffect, useMemo, useState, useRef, useEffect } from "react";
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
  Keyboard,
  Upload,
  ChevronDown,
  FolderOpen,
  Plus,
  Trash2,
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
    [gapMs, setGap] = useState(250),
    [lang, setLang] = useState("en");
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
    focusLine(possible[i].line);
    decide({ ...decisions, [i]: value });
  }
  const [storage, notify] = useState("");
  const [removing, remove] = useState(false);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const sessionsMenu = useRef<HTMLDetailsElement>(null);
  const activeTitleRef = useRef<string>("");
  const saved = "Saved in this browser";

  function applySnapshot(data: Snapshot) {
    edit(data.script);
    setLang(data.lang ?? "en");
    setTrim(data.trim ?? false);
    setGap(data.gapMs ?? 250);
    updateSegments(data.segments ?? []);
    setWords(data.words);
    audio.current = data.samples;
    meter(data.bars);
    clock(data.samples.length / rate);
    pick(data.choices);
    decide(data.decisions);
    focusLine(null);
    toggle(false);
    restore(null);
    announce("");
    warn("");
  }

  function clearWorkspace() {
    notify("");
    audio.current = new Float32Array(0);
    setWords([]);
    updateSegments([]);
    focusLine(null);
    setTrim(false);
    setGap(250);
    announce("");
    decide({});
    pick({});
    meter([]);
    clock(0);
    toggle(false);
    restore(null);
    warn("");
    status("Ready");
  }

  function snapshotStats(data: Snapshot) {
    const sLines = parseLines(data.script);
    const segs = data.segments ?? [];
    const baseWords = data.words.slice(0, segs[0]?.firstWord ?? data.words.length);
    const exactTakes = [
      ...match(sLines, baseWords),
      ...segs.flatMap((s) => s.exact),
    ];
    const possibleTakes = [
      ...suggest(sLines, baseWords, exactTakes),
      ...segs.flatMap((s) => s.possible),
    ];
    const accepted = possibleTakes.filter(
      (_, i) => data.decisions[i] === "accepted",
    );
    return {
      durationSec: data.samples.length / rate,
      matched: new Set([...exactTakes, ...accepted].map((t) => t.line)).size,
      totalLines: sLines.length,
    };
  }

  useEffect(() => {
    loadInitialSession<Snapshot>(snapshotStats)
      .then(({ index, activeId, snapshot }) => {
        setSessions(index.items);
        if (!snapshot || !activeId) {
          status("Ready");
          return;
        }
        setSessionId(activeId);
        activeTitleRef.current =
          index.items.find((s) => s.id === activeId)?.title ??
          defaultTitle(snapshot.script);
        applySnapshot(snapshot);
        status("Review");
      })
      .catch(() => {
        warn(
          "Could not restore browser storage. Download your WAV before closing.",
        );
        status("Ready");
      });
  }, []);

  useLayoutEffect(() => {
    if (phase !== "Review") return;
    let current = true;
    const id = sessionId ?? createSessionId();
    if (!sessionId) {
      setSessionId(id);
      activeTitleRef.current = defaultTitle(script);
    }
    notify("Saving…");
    const snapshot: Snapshot = {
      lang,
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
    const meta: SessionMeta = {
      id,
      title: activeTitleRef.current || defaultTitle(script),
      updatedAt: Date.now(),
      durationSec: audio.current.length / rate,
      matched: count,
      totalLines: lines.length,
    };
    saveSessionSnapshot(meta, snapshot)
      .then((next) => {
        if (!current) return;
        setSessions(next.items);
        notify(saved);
      })
      .catch(() => {
        if (current) notify("Save failed. Download the WAV before leaving.");
      });
    return () => {
      current = false;
    };
  }, [phase, sessionId, script, words, bars, choices, decisions, segments, trim, gapMs, lang]);

  function startNewSession() {
    silence();
    sessionsMenu.current?.removeAttribute("open");
    setRenamingId(null);
    setSessionId(null);
    activeTitleRef.current = "";
    edit(demo);
    clearWorkspace();
  }

  async function openSession(id: string) {
    sessionsMenu.current?.removeAttribute("open");
    setRenamingId(null);
    if (id === sessionId && phase === "Review") return;
    silence();
    status("Restoring");
    try {
      const { index, snapshot } = await loadSessionSnapshot<Snapshot>(id);
      setSessions(index.items);
      if (!snapshot) {
        warn("Could not open that saved session.");
        status(sessionId ? "Review" : "Ready");
        return;
      }
      setSessionId(id);
      activeTitleRef.current =
        index.items.find((s) => s.id === id)?.title ??
        defaultTitle(snapshot.script);
      applySnapshot(snapshot);
      status("Review");
    } catch {
      warn("Could not open that saved session.");
      status(sessionId ? "Review" : "Ready");
    }
  }

  async function commitRename(id: string) {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (!trimmed) return;
    try {
      const next = await renameSessionById(id, trimmed);
      setSessions(next.items);
      if (id === sessionId) activeTitleRef.current = trimmed.slice(0, 80);
    } catch {
      warn("Could not rename that session.");
    }
  }

  async function deleteSession(id: string) {
    const targetSession = sessions.find((s) => s.id === id);
    const label = targetSession ? `“${targetSession.title}”` : "this recording";
    if (
      !confirm(
        `Delete ${label} from this browser? Download your WAV first if you need a backup.`,
      )
    )
      return;
    silence();
    if (id === sessionId) remove(true);
    try {
      const next = await deleteSessionById(id);
      setSessions(next.items);
      if (id === sessionId) {
        const fallbackId = next.activeId;
        if (fallbackId) {
          const loaded = await loadSessionSnapshot<Snapshot>(fallbackId);
          setSessions(loaded.index.items);
          if (loaded.snapshot) {
            setSessionId(fallbackId);
            activeTitleRef.current =
              loaded.index.items.find((s) => s.id === fallbackId)?.title ??
              defaultTitle(loaded.snapshot.script);
            applySnapshot(loaded.snapshot);
            status("Review");
            return;
          }
        }
        setSessionId(null);
        activeTitleRef.current = "";
        clearWorkspace();
      }
    } catch {
      warn("Could not delete the saved copy. Your recording is still open.");
    } finally {
      if (id === sessionId) remove(false);
    }
  }
  const scriptFile = useRef<HTMLInputElement>(null);
  const [prior, restore] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [reading, loading] = useState(false);
  const draftLines = useMemo(() => parseLines(draft), [draft]);
  function openEditor() {
    silence();
    warn("");
    restore(null);
    setDraft(script);
    toggle(true);
  }
  function cancelEditor() {
    restore(null);
    warn("");
    toggle(false);
  }
  function applyEditor() {
    if (!draftLines.length) return;
    if (review) {
      const same =
        draftLines.length === lines.length &&
        draftLines.every((l, i) => l === lines[i]);
      if (!same) {
        silence();
        pick((prev) => remapChoices(lines, draftLines, prev));
        decide({});
        updateSegments([]);
        focusLine(null);
        announce("Script updated · existing audio re-matched.");
      }
    }
    edit(draft);
    restore(null);
    warn("");
    toggle(false);
  }
  async function importScript(file: File) {
    loading(true);
    warn("");
    try {
      const text = await readScript(file);
      silence();
      restore(editing ? draft : script);
      setDraft(text);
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
    if (a.paused)
      void a.play().catch((err) => {
        if (err.name !== "AbortError" && player.current === a) silence();
      });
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
    a.onended = () => {
      if (player.current === a) {
        if (i === mixId && !seek) heardMix(true);
        silence();
      }
    };
    void a.play().catch((err) => {
      if (err.name !== "AbortError" && player.current === a) silence();
    });
  }
  async function start(file?: File, line?: number) {
    announce("");
    if (line !== undefined) {
      silence();
      setTarget(line);
      focusLine(line);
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
      if (data.status === "downloading") {
        announce(
          `Downloading ${getLanguage(lang).label} model from Hugging Face (first use only)…`,
        );
        return;
      }
      if (data.error) {
        const pack = getLanguage(lang);
        finish(
          modelUrl(pack).startsWith("/")
            ? "Could not start TinyASR. Run sh setup.sh and retry."
            : `Could not load the ${pack.label} model from Hugging Face. Check your connection and retry.`,
        );
        return;
      }
      if (data === "done") {
        finish();
        return;
      }
      if (data === "ready") {
        announce("");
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
        const pack = getLanguage(lang);
        worker.postMessage({
          cmd: "start",
          context: lines.join("\n"),
          lang: pack.code,
          modelUrl: modelUrl(pack),
        });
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
      const pack = getLanguage(lang);
      worker.postMessage({
        cmd: "start",
        context: line === undefined ? lines.join("\n") : lines[line],
        lang: pack.code,
        modelUrl: modelUrl(pack),
      });
    } catch {
      finish(
        file
          ? "Could not decode this file. Try a WAV or MP3."
          : "Microphone unavailable. Allow microphone access in Chrome and try again.",
      );
    }
  }
  async function reset() {
    if (!sessionId) {
      startNewSession();
      return;
    }
    await deleteSession(sessionId);
  }
  const pending = possible.findIndex((_, i) => !decisions[i]);
  const nextLine = preferred.findIndex((t) => !t);
  const [focus, focusLine] = useState<number | null>(null);
  const active = focus ?? (pending >= 0 ? possible[pending].line : -1);
  const [listened, heardMix] = useState(false);
  useEffect(() => {
    heardMix(false);
  }, [choices, decisions, trim, gapMs, words]);
  function showLine(n: number) {
    focusLine(n);
    requestAnimationFrame(() =>
      document
        .getElementById("line-" + n)
        ?.scrollIntoView({ block: "center", behavior: "smooth" }),
    );
  }
  const selected = takes.flatMap((t, i) => (t.line === active ? [i] : []));
  const complete = count === lines.length && lines.length > 0;
  const timeline = useMemo(() => {
    if (phase !== "Review" || !complete) return [];
    let offset = 0;
    return preferred.map((t) => {
      const length = clipLength(audio.current, t, words, trim) / rate;
      const item = { length, start: offset };
      offset += length + gapMs / 1000;
      return item;
    });
  }, [phase, complete, takes, choices, words, trim, gapMs]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.repeat ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        editing ||
        reading ||
        removing ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      if (
        e.code === "Space" &&
        phase === "Review" &&
        !(e.target instanceof HTMLElement && e.target.closest("button,summary"))
      ) {
        e.preventDefault();
        togglePlayback();
      }
      if (e.key.toLowerCase() === "r") {
        if (live) stopFn.current();
        else if (phase === "Ready" && lines.length) void start();
      }
      if (e.key.toLowerCase() === "t" && phase === "Review" && active >= 0)
        void start(undefined, active);
      if (e.key === "Escape") {
        if (live && target !== null) cancel.current();
        else silence();
      }
      if (e.key.toLowerCase() === "m" && phase === "Review" && complete)
        play(mixId);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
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
        <div className="tools">
          <details className="sessions-menu" ref={sessionsMenu}>
            <summary aria-label="Saved sessions">
              <FolderOpen size={16} />
              Sessions
            </summary>
            <div className="sessions-panel">
              <div className="sessions-head">
                <strong>Saved sessions</strong>
                <button
                  className="ghost"
                  onClick={startNewSession}
                  disabled={busy}
                >
                  <Plus size={14} /> New
                </button>
              </div>
              {sessions.length === 0 ? (
                <p className="sessions-empty">
                  Completed recordings are saved here locally.
                </p>
              ) : (
                <div className="sessions-list">
                  {sessions.map((item) => {
                    const isActive = item.id === sessionId && review;
                    const isRenaming = renamingId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={"session-item" + (isActive ? " active" : "")}
                      >
                        {isRenaming ? (
                          <form
                            className="session-rename"
                            onSubmit={(e) => {
                              e.preventDefault();
                              void commitRename(item.id);
                            }}
                          >
                            <input
                              autoFocus
                              aria-label="Session name"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") setRenamingId(null);
                              }}
                            />
                            <button type="submit" aria-label="Save name">
                              <Check size={14} />
                            </button>
                          </form>
                        ) : (
                          <>
                            <button
                              className="session-open"
                              disabled={busy}
                              onClick={() => void openSession(item.id)}
                            >
                              <span className="session-title">
                                <span className="session-check">
                                  {isActive && <Check size={14} />}
                                </span>
                                <span className="session-name">{item.title}</span>
                              </span>
                              <small>
                                {item.matched}/{item.totalLines} matched ·{" "}
                                {timer(item.durationSec)}
                              </small>
                            </button>
                            <div className="session-actions">
                              <button
                                className="icon-btn"
                                aria-label={`Rename ${item.title}`}
                                title="Rename"
                                onClick={() => {
                                  setRenamingId(item.id);
                                  setRenameDraft(item.title);
                                }}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                className="icon-btn danger"
                                aria-label={`Delete ${item.title}`}
                                title="Delete"
                                onClick={() => void deleteSession(item.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </details>
          <details className="keys">
            <summary aria-label="Keyboard shortcuts">
              <Keyboard size={16} />
              Shortcuts
            </summary>
            <div>
              <p><kbd>R</kbd> Start or stop recording</p>
              <p><kbd>Space</kbd> Play or pause</p>
              <p><kbd>T</kbd> Retake selected line</p>
              <p><kbd>M</kbd> Preview mix</p>
              <p><kbd>Esc</kbd> Cancel or stop</p>
            </div>
          </details>
          <span className="privacy">
            <ShieldCheck size={15} /> Local
          </span>
        </div>
      </header>
      <main className={review ? "editing" : busy ? "working" : "preparing"}>
        <div className="heading">
          <div className="guide">
            <h1>
              {editing
                ? "Edit your script"
                : review
                  ? pending >= 0
                    ? "Check line " + (possible[pending].line + 1)
                    : !complete
                      ? "Record line " + (nextLine + 1)
                      : listened
                        ? "Save your mix"
                        : "Listen to your mix"
                  : live
                    ? "Read your script"
                    : busy
                      ? phase + "…"
                      : "Start with your script"}
            </h1>
            <p>
              {editing
                ? review
                  ? "Your recording stays intact. Done re-matches your lines."
                  : "Review the sentence breaks, then choose Done."
                : review
                  ? pending >= 0
                    ? "A read differs from the script. Listen, then add or dismiss it."
                    : !complete
                      ? "This line has no take yet. Record it to finish your mix."
                      : listened
                        ? "Download the mix, or select a line below to change its take."
                        : "Each line has a starred take. Preview them together before exporting."
                  : live
                    ? "Repeat a line to try again. Stop when you’re finished."
                    : busy
                      ? "Your audio stays on this device."
                      : "Edit the sample or import a script, then record or import audio."}
            </p>
          </div>
          {review &&
            !editing &&
            (pending >= 0 ? (
              <button
                className="primary"
                onClick={() => {
                  showLine(possible[pending].line);
                  play(-3 - pending);
                }}
              >
                {playing === -3 - pending
                  ? "Stop"
                  : "Listen to line " + (possible[pending].line + 1)}
              </button>
            ) : !complete ? (
              <button
                className="primary"
                onClick={() => start(undefined, nextLine)}
              >
                <Mic />
                Record line {nextLine + 1}
              </button>
            ) : null)}
        </div>
        {target !== null && (
          <div className="prompt">
            <small>RETAKE · LINE {target + 1}</small>
            <div>{lines[target]}</div>
          </div>
        )}
        <section
          className={"deck " + (review ? "review" : busy ? "busy" : "ready")}
        >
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
            {review || busy ? (
              <span className="metric">
                <Headphones size={16} />
                {count} of {lines.length} lines matched
              </span>
            ) : (
              <div className="deck-note">
                <select
                  aria-label="Language"
                  value={lang}
                  disabled={editing || busy}
                  onChange={(e) => setLang(e.target.value)}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
                <span>Read in any order · repeat lines for extra takes</span>
              </div>
            )}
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
                <details className="more">
                  <summary>
                    Files & reset
                    <ChevronDown size={15} />
                  </summary>
                  <div>
                    <button
                      onClick={() => save(wav(audio.current), "take-map.wav")}
                    >
                      <Download /> Original WAV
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
                      Session JSON
                    </button>
                    <button
                      disabled={!complete}
                      onClick={() =>
                        save(
                          new Blob([formatSrt(buildCues(lines, timeline))], {
                            type: "application/x-subrip;charset=utf-8",
                          }),
                          "take-map-mix.srt",
                        )
                      }
                    >
                      Mix SRT captions
                    </button>
                    <button
                      disabled={!complete}
                      onClick={() =>
                        save(
                          new Blob([formatVtt(buildCues(lines, timeline))], {
                            type: "text/vtt;charset=utf-8",
                          }),
                          "take-map-mix.vtt",
                        )
                      }
                    >
                      Mix VTT captions
                    </button>
                    <button title="Discard recording" onClick={reset}>
                      <RotateCcw /> Discard recording
                    </button>
                  </div>
                </details>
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
          <p className="saved" role="status">
            {storage}
          </p>
        ) : (
          !busy && (
            <p className="saved-hint">
              Saved locally in this browser when recording ends.
            </p>
          )
        )}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {review && !editing && (
          <section className="mix">
            <div>
              <strong>Mix timeline</strong>
              <span>
                {count === lines.length
                  ? "Select a number to play from that line"
                  : "Match every line to enable the mix."}
              </span>
            </div>
            <div className="tools">
              <button
                disabled={count !== lines.length}
                className={complete && !listened && pending < 0 ? "primary" : ""}
                onClick={() => play(mixId)}
              >
                {playing === mixId ? "Stop mix" : "Preview mix"}
              </button>
              <button
                disabled={count !== lines.length}
                className={listened ? "primary" : ""}
                onClick={() => save(wav(mix()), "take-map-mix.wav")}
              >
                <Download />
                Export mix WAV
              </button>
            </div>
            {timeline.length > 0 && (
              <div className="timeline" aria-label="Mix timeline">
                {timeline.map((t, n) => (
                  <button
                    key={n}
                    style={{
                      flexGrow: t.length,
                      marginRight: n === timeline.length - 1 ? 0 : gapMs / 70,
                    }}
                    title={lines[n]}
                    aria-label={`Play mix from line ${n + 1}`}
                    onClick={() => {
                      focusLine(n);
                      if (playing === mixId && player.current) {
                        player.current.currentTime = t.start;
                        if (paused) togglePlayback();
                      } else play(mixId, t.start);
                    }}
                  >
                    {n + 1}
                  </button>
                ))}
              </div>
            )}
            <div className="timing" role="group" aria-label="Mix timing">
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
        <div className="heading scriptTitle">
          <h2>Script</h2>
          {!busy && (
            <div className="tools">
              <input
                hidden
                type="file"
                ref={scriptFile}
                accept=".txt,.md,.markdown,.json,.docx,.pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void importScript(f);
                }}
              />
              {(!review || editing) && (
                <button
                  className="ghost"
                  title="Accepts .txt, .md, .json (1 MB) and .docx, .pdf (5 MB)"
                  onClick={() => scriptFile.current?.click()}
                >
                  <Upload size={15} />
                  Import script
                </button>
              )}
              {editing && prior !== null && (
                <button
                  onClick={() => {
                    if (review) {
                      setDraft(prior);
                      restore(null);
                      warn("");
                    } else {
                      edit(prior);
                      restore(null);
                      warn("");
                      toggle(false);
                    }
                  }}
                >
                  Undo import
                </button>
              )}
              {editing && (
                <button className="ghost" onClick={cancelEditor}>
                  Cancel
                </button>
              )}
              <button
                disabled={editing && !draftLines.length}
                onClick={() => (editing ? applyEditor() : openEditor())}
              >
                {editing ? <Check /> : <Pencil />}
                {editing ? "Done" : "Edit script"}
              </button>
            </div>
          )}
        </div>
        {editing ? (
          <>
            <div className="tools editor-meta">
              <span>{draftLines.length} script lines</span>
              {review && (
                <span className="editor-note">
                  Your audio stays intact and re-matches on Done.
                </span>
              )}
              {draft !== splitScript(draft) && (
                <button onClick={() => setDraft(splitScript(draft))}>
                  Split into sentences
                </button>
              )}
            </div>
            <textarea
              aria-label="Script text"
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </>
        ) : (
          <>
            <div className={review ? "workspace" : ""}>
              <article>
                {lines.map((line, n) => {
                  const hits = takes.filter((t) => t.line === n);
                  return (
                    <div
                      id={"line-" + n}
                      className={
                        "scriptrow " +
                        (review && active === n ? "current " : "") +
                        (hits.length ? "matched" : "")
                      }
                      key={n}
                    >
                      <button
                        className="readline"
                        aria-expanded={review ? active === n : undefined}
                        disabled={!review}
                        aria-label={
                          review ? "Select line " + (n + 1) : undefined
                        }
                        aria-pressed={review ? active === n : undefined}
                        onClick={() => focusLine(active === n ? -1 : n)}
                      >
                        <small>{String(n + 1).padStart(2, "0")}</small>
                        <div>{line}</div>
                        <span>
                          {possible.some(
                            (t, i) => t.line === n && !decisions[i],
                          ) ? (
                            "Review take"
                          ) : hits.length ? (
                            <>
                              <Check />
                              {hits.length}{" "}
                              {hits.length === 1 ? "take" : "takes"}
                            </>
                          ) : review ? (
                            "Check line"
                          ) : (
                            ""
                          )}
                        </span>
                      </button>
                      {review && (
                        <button
                          className="redo"
                          aria-label={`Retake line ${n + 1}`}
                          title="Retake"
                          onClick={() => start(undefined, n)}
                        >
                          <Mic />
                          Retake
                        </button>
                      )}
                      {review && active === n && (
                        <aside>
                          {possible.map(
                            (t, i) =>
                              t.line === n && (
                                <div className="candidate" key={i}>
                                  <div>
                                    <strong>
                                      Line {t.line + 1} · {timer(t.start)}
                                    </strong>
                                    {compare(lines[t.line], t.text).map(
                                      (row, k) => (
                                        <div key={k} className="comparison">
                                          <small>
                                            {k ? "Heard" : "Script"}
                                          </small>
                                          <div>
                                            {row.map(({ word, changed }, j) => (
                                              <span key={j}>
                                                {changed ? (
                                                  <mark>{word}</mark>
                                                ) : (
                                                  word
                                                )}{" "}
                                              </span>
                                            ))}
                                          </div>
                                        </div>
                                      ),
                                    )}
                                  </div>
                                  <div className="tools">
                                    <button onClick={() => play(-3 - i)}>
                                      {playing === -3 - i ? "Stop" : "Listen"}
                                    </button>
                                    {decisions[i] ? (
                                      <>
                                        {decisions[i] === "accepted"
                                          ? "Added"
                                          : "Dismissed"}
                                        <button onClick={() => choose(i, "")}>
                                          Undo
                                        </button>
                                      </>
                                    ) : (
                                      <>
                                        <button
                                          className="add"
                                          onClick={() => choose(i, "accepted")}
                                        >
                                          Add take
                                        </button>
                                        <button
                                          onClick={() => choose(i, "dismissed")}
                                        >
                                          Dismiss
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              ),
                          )}
                          <p className="hint">
                            {selected.length > 1
                              ? "Play a take to compare. Star the one you want in the mix."
                              : selected.length
                                ? "The starred take plays in your mix."
                                : ""}
                          </p>{" "}
                          {selected.map((i, k) => (
                            <div className="entry" key={i}>
                              <div className="take">
                                <button onClick={() => play(i)}>
                                  {playing === i ? <Square /> : <Play />}Take{" "}
                                  {k + 1}
                                </button>
                                <small>
                                  {(takes[i].end - takes[i].start).toFixed(1)} s
                                </small>
                                <button
                                  title="Use in mix"
                                  aria-pressed={preferred[active] === takes[i]}
                                  aria-label={`Prefer line ${active + 1} take ${k + 1}`}
                                  onClick={() => {
                                    silence();
                                    pick({
                                      ...choices,
                                      [active]: takes[i].start,
                                    });
                                  }}
                                >
                                  <Star />
                                </button>
                              </div>
                              <div className="score">
                                <strong>{ratings[i].score}/100</strong>
                                {recommended[active] === takes[i] && (
                                  <b>Recommended</b>
                                )}
                                {ratings[i].flags.join(" · ")}
                              </div>
                            </div>
                          ))}
                          {!selected.length && <p>No confirmed take yet.</p>}
                          {preferred[active] !== recommended[active] && (
                            <button
                              onClick={() => {
                                silence();
                                const next = { ...choices };
                                delete next[active];
                                pick(next);
                              }}
                            >
                              Use recommendation
                            </button>
                          )}
                          <details>
                            <summary>How are takes scored?</summary>
                            <p>
                              Wording, volume, clipping, pauses and pace affect
                              the score. The earliest take wins a tie. Star any
                              take to use it in the mix.
                            </p>
                          </details>
                        </aside>
                      )}{" "}
                    </div>
                  );
                })}
              </article>
            </div>
          </>
        )}
        {(busy || review) && (
          <details className="transcript">
            <summary>
              Transcript
              <ChevronDown size={15} />
            </summary>
            <p>
              {[...words, ...partial].map((w) => w.text).join(" ") ||
                (review ? "No speech recognized." : "Listening for speech…")}
            </p>
          </details>
        )}
        {review && (
          <p className="footnote">
            Original audio and session data are under Files &amp; reset.
          </p>
        )}
      </main>
      <footer className="app-footer">
        <span>Open source (MIT) · Run locally</span>
        <span aria-hidden="true">·</span>
        <a
          href="https://github.com/kashavpiya/takemap"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub
        </a>
        <span aria-hidden="true">·</span>
        <a
          href="https://github.com/kashavpiya/takemap/releases/tag/v0.2.0"
          target="_blank"
          rel="noopener noreferrer"
        >
          Demo video
        </a>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
if (
  import.meta.env.PROD &&
  import.meta.env.VITE_REMOTE_MODELS !== "1" &&
  "serviceWorker" in navigator
) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
