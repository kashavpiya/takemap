// TinyASR single-thread WASM ABI. All offsets returned by the session are seconds.
const MODEL_CACHE = "takemap-models-v1";
let api, model, session;
async function fetchCached(url, remote) {
  if (remote && typeof caches !== "undefined") {
    const cache = await caches.open(MODEL_CACHE);
    const hit = await cache.match(url);
    if (hit) return hit;
    postMessage({ status: "downloading" });
    const res = await fetch(url);
    if (!res.ok) throw Error(url);
    await cache.put(url, res.clone());
    return res;
  }
  const res = await fetch(url);
  if (!res.ok) throw Error(url);
  return res;
}
async function weights(url, remote = false) {
  const res = await fetchCached(url, remote);
  if (res.headers.get("content-encoding") === "gzip")
    return new Uint8Array(await res.arrayBuffer());
  return new Uint8Array(
    await new Response(
      res.body.pipeThrough(new DecompressionStream("gzip")),
    ).arrayBuffer(),
  );
}
function put(data) {
  const p = api.tinyasr_alloc(data.byteLength);
  new Uint8Array(api.memory.buffer, p, data.byteLength).set(
    new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
  );
  return p;
}
function read(p) {
  const mem = new Uint8Array(api.memory.buffer);
  return new TextDecoder().decode(mem.subarray(p, mem.indexOf(0, p)));
}
function putText(text) {
  const bytes = new TextEncoder().encode(text + "\0");
  return [put(bytes), bytes.byteLength];
}
function applyContext(context) {
  const trimmed = typeof context === "string" ? context.trim() : "";
  if (!trimmed) return;
  const [empty, emptyLen] = putText("");
  const [desc, descLen] = putText(trimmed.slice(0, 65536));
  api.tinyasr_session_set_context(session, empty, desc, empty, 2.0);
  api.tinyasr_dealloc(empty, emptyLen);
  api.tinyasr_dealloc(desc, descLen);
}
async function boot(options = {}) {
  const langCode = typeof options.lang === "string" && options.lang ? options.lang : "en";
  const modelUrl =
    typeof options.modelUrl === "string" && options.modelUrl
      ? options.modelUrl
      : "/models/en-ru-uk.tzf.gz";
  const isRemote = modelUrl.startsWith("https://");
  const [wasm, a, v] = await Promise.all([
    fetch("/models/tinyasr.wasm").then((r) => r.arrayBuffer()),
    weights(modelUrl, isRemote),
    weights("/models/silero_vad.onnx.gz", false),
  ]);
  api = (
    await WebAssembly.instantiate(wasm, {
      env: { now: () => performance.now() / 1000 },
    })
  ).instance.exports;
  const err = api.tinyasr_alloc(512),
    ap = put(a),
    vp = put(v);
  model = api.tinyasr_load(ap, a.length, vp, v.length, err, 512);
  api.tinyasr_dealloc(ap, a.length);
  api.tinyasr_dealloc(vp, v.length);
  if (!model) throw Error(read(err));
  const [lang, langLen] = putText(langCode);
  // Beam width 4 enables TinyASR's second-pass decoder so context biasing applies.
  session = api.tinyasr_session_new(
    model,
    lang,
    api.tinyasr_clock(),
    4,
    0,
    err,
    512,
  );
  api.tinyasr_dealloc(lang, langLen);
  if (!session) throw Error(read(err));
  api.tinyasr_dealloc(err, 512);
  applyContext(options.context);
  postMessage("ready");
}
onmessage = ({ data }) => {
  if (data === "start" || data?.cmd === "start")
    return boot(typeof data === "object" ? data : {}).catch((e) =>
      postMessage({ error: String(e) }),
    );
  if (data === "stop") {
    postMessage(JSON.parse(read(api.tinyasr_session_finish(session))));
    api.tinyasr_session_free(session);
    postMessage("done");
  } else {
    const pcm = data.importChunk ?? data;
    const p = put(pcm);
    const events = JSON.parse(
      read(api.tinyasr_session_push(session, p, pcm.length)),
    );
    api.tinyasr_dealloc(p, pcm.byteLength);
    if (events.length) postMessage(events);
    if (data.importChunk) postMessage("next");
  }
};
