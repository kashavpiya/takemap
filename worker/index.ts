type Env = {
  ASSETS: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
};
type Ctx = { waitUntil(promise: Promise<unknown>): void };

const MODEL_PATH = "/models/en-ru-uk.tzf.gz";
const MODEL_PARTS = [
  "/models/en-ru-uk.tzf.gz.part0",
  "/models/en-ru-uk.tzf.gz.part1",
];

// Stream the split TinyASR model back as one byte-identical asset under Cloudflare's 25 MiB per-file limit.
async function serveModel(request: Request, env: Env, ctx?: Ctx): Promise<Response> {
  const origin = new URL(request.url).origin;
  const partResponses = await Promise.all(
    MODEL_PARTS.map((part) => env.ASSETS.fetch(new URL(part, origin))),
  );
  if (partResponses.some((r) => !r.ok || !r.body)) {
    console.error(
      JSON.stringify({
        event: "model_parts_missing",
        statuses: partResponses.map((r) => r.status),
      }),
    );
    return new Response("Model asset unavailable", { status: 503 });
  }

  const lengths = partResponses.map((r) =>
    Number(r.headers.get("content-length") ?? "0"),
  );
  const totalLength = lengths.reduce((sum, n) => sum + n, 0);
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  if (totalLength > 0 && lengths.every((n) => n > 0)) {
    headers.set("Content-Length", String(totalLength));
  }

  if (request.method === "HEAD") {
    return new Response(null, { status: 200, headers });
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const pump = (async () => {
    try {
      for (let i = 0; i < partResponses.length; i++) {
        await partResponses[i].body!.pipeTo(writable, {
          preventClose: i < partResponses.length - 1,
        });
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          event: "model_stream_failed",
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      await writable.abort(err);
    }
  })();
  ctx?.waitUntil(pump);

  return new Response(readable, { status: 200, headers });
}

export default {
  async fetch(request: Request, env: Env, ctx?: Ctx): Promise<Response> {
    const url = new URL(request.url);
    if (
      url.pathname === MODEL_PATH &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      return serveModel(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};
