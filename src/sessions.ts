import { del, get, set } from "idb-keyval";

export const LEGACY_SESSION_KEY = "takemap-v1";
export const SESSIONS_INDEX_KEY = "takemap-sessions-v1";
export const sessionKey = (id: string) => `takemap-session:${id}`;

export type SessionMeta = {
  id: string;
  title: string;
  updatedAt: number;
  durationSec: number;
  matched: number;
  totalLines: number;
};

export type SessionIndex = {
  activeId: string | null;
  items: SessionMeta[];
};

export type KVStore = {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
};

const defaultKV: KVStore = { get, set, del };

export function createSessionId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function defaultTitle(script: string) {
  const first =
    script
      .split(/\r\n?|\n/)
      .map((l) => l.trim())
      .find(Boolean) ?? "";
  if (!first) return "Untitled session";
  const cleaned = first.replace(/[.!?…]+$/, "").trim();
  if (!cleaned) return "Untitled session";
  return cleaned.length > 42 ? cleaned.slice(0, 41).trimEnd() + "…" : cleaned;
}

export function sortSessions(items: SessionMeta[]) {
  return [...items].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function upsertMeta(
  index: SessionIndex,
  meta: SessionMeta,
  setActive = true,
): SessionIndex {
  const items = sortSessions([
    ...index.items.filter((item) => item.id !== meta.id),
    meta,
  ]);
  return { activeId: setActive ? meta.id : index.activeId, items };
}

export function renameMeta(
  index: SessionIndex,
  id: string,
  rawTitle: string,
): SessionIndex {
  const title = rawTitle.trim().slice(0, 80);
  if (!title) return index;
  return {
    ...index,
    items: index.items.map((item) =>
      item.id === id ? { ...item, title } : item,
    ),
  };
}

export function removeMeta(index: SessionIndex, id: string): SessionIndex {
  const items = index.items.filter((item) => item.id !== id);
  const activeId =
    index.activeId === id ? (items[0]?.id ?? null) : index.activeId;
  return { activeId, items };
}

export function emptyIndex(): SessionIndex {
  return { activeId: null, items: [] };
}

export async function readIndex(kv: KVStore = defaultKV): Promise<SessionIndex> {
  const index = await kv.get<SessionIndex>(SESSIONS_INDEX_KEY);
  if (!index || !Array.isArray(index.items)) return emptyIndex();
  return { activeId: index.activeId ?? null, items: sortSessions(index.items) };
}

export async function loadInitialSession<
  T extends { script: string; words?: unknown[]; samples?: { length: number } },
>(
  metaFromSnapshot: (snapshot: T) => Omit<SessionMeta, "id" | "title" | "updatedAt">,
  kv: KVStore = defaultKV,
): Promise<{ index: SessionIndex; activeId: string | null; snapshot: T | null }> {
  const existing = await kv.get<SessionIndex>(SESSIONS_INDEX_KEY);
  if (existing && Array.isArray(existing.items)) {
    const items = sortSessions(existing.items);
    const candidateId = existing.activeId ?? items[0]?.id ?? null;
    if (candidateId) {
      const snap = await kv.get<T>(sessionKey(candidateId));
      if (snap) {
        return {
          index: { activeId: candidateId, items },
          activeId: candidateId,
          snapshot: snap,
        };
      }
      for (const item of items) {
        if (item.id === candidateId) continue;
        const fallback = await kv.get<T>(sessionKey(item.id));
        if (fallback) {
          const next = { activeId: item.id, items };
          await kv.set(SESSIONS_INDEX_KEY, next);
          return { index: next, activeId: item.id, snapshot: fallback };
        }
      }
    }
    return { index: { activeId: null, items }, activeId: null, snapshot: null };
  }

  // Migrate single-slot legacy session seamlessly on first load.
  const legacy = await kv.get<T>(LEGACY_SESSION_KEY);
  if (!legacy) {
    return { index: emptyIndex(), activeId: null, snapshot: null };
  }
  const id = createSessionId();
  const stats = metaFromSnapshot(legacy);
  const meta: SessionMeta = {
    id,
    title: defaultTitle(legacy.script),
    updatedAt: Date.now(),
    ...stats,
  };
  const next: SessionIndex = { activeId: id, items: [meta] };
  await kv.set(sessionKey(id), legacy);
  await kv.set(SESSIONS_INDEX_KEY, next);
  await kv.del(LEGACY_SESSION_KEY);
  return { index: next, activeId: id, snapshot: legacy };
}

export async function saveSessionSnapshot<T>(
  meta: SessionMeta,
  snapshot: T,
  kv: KVStore = defaultKV,
): Promise<SessionIndex> {
  await kv.set(sessionKey(meta.id), snapshot);
  const current = await readIndex(kv);
  const next = upsertMeta(current, meta, true);
  await kv.set(SESSIONS_INDEX_KEY, next);
  return next;
}

export async function loadSessionSnapshot<T>(
  id: string,
  kv: KVStore = defaultKV,
): Promise<{ index: SessionIndex; snapshot: T | null }> {
  const snapshot = (await kv.get<T>(sessionKey(id))) ?? null;
  const current = await readIndex(kv);
  const next = snapshot ? { ...current, activeId: id } : current;
  if (snapshot) await kv.set(SESSIONS_INDEX_KEY, next);
  return { index: next, snapshot };
}

export async function renameSessionById(
  id: string,
  title: string,
  kv: KVStore = defaultKV,
): Promise<SessionIndex> {
  const current = await readIndex(kv);
  const next = renameMeta(current, id, title);
  await kv.set(SESSIONS_INDEX_KEY, next);
  return next;
}

export async function deleteSessionById(
  id: string,
  kv: KVStore = defaultKV,
): Promise<SessionIndex> {
  await kv.del(sessionKey(id));
  const current = await readIndex(kv);
  const next = removeMeta(current, id);
  await kv.set(SESSIONS_INDEX_KEY, next);
  return next;
}
