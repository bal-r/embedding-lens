// Loading precomputed data, media URLs, and talking to the optional live backend.

const cache = new Map();

async function json(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(`/data/${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json();
    }));
  }
  return cache.get(path);
}

export const loadManifest = () => json("manifest.json");
export const loadReadouts = (model, tier) => json(`readouts/${model}.${tier}.json`);
export const loadLanes = (model) => json(`lanes/${model}.json`);
export const loadSearch = (model) => json(`search/${model}.json`);
export const loadResult = (name) => json(`results/${name}.json`).catch(() => null);
// Reranked read-outs exist offline for medium (23k) and large (119k) across all three models
export const loadRerank = (model, tier) => json(`readouts/${model}.${tier}.rerank.json`).catch(() => null);

export const loadGameVocab = (model) => json(`game/${model}/vocab.json`).catch(() => null);

export async function loadGameRanks(model, key) {
  const [video, index] = key.split(":");
  const path = `game/${model}/${video}-${String(index).padStart(3, "0")}.bin`;
  if (!cache.has(path)) {
    cache.set(path, fetch(`/data/${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.arrayBuffer();
    }).then((b) => new Uint16Array(b)));
  }
  return cache.get(path);
}

export function spriteUrl(key) {
  const [video, index] = key.split(":");
  return `/media/${video}/${String(index).padStart(3, "0")}.webp`;
}

export function timeOf(manifest, key) {
  const index = Number(key.split(":")[1]);
  return index * manifest.segmentSeconds;
}

export function youtubeSeconds(manifest, key) {
  const video = manifest.videos.find((v) => v.id === key.split(":")[0]);
  return Math.floor((video?.offset ?? 0) + timeOf(manifest, key));
}

export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

// "Zugspitze via Höllental, icy conditions" → "Zugspitze via Höllental". Splits on ", " only, so
// numbers such as "2,962 m" stay intact.
export function shortTitle(video) {
  return String(video?.title ?? video?.id ?? "").split(/,\s/)[0];
}

const pluralRules = new Intl.PluralRules("en");
export function plural(n, one, other = `${one}s`) {
  return `${n.toLocaleString("en")} ${pluralRules.select(n) === "one" ? one : other}`;
}

// Typographic minus and fixed decimals for scores that can go negative (centred / SigLIP).
export function formatScore(value, digits = 3) {
  if (!Number.isFinite(value)) return "–";
  const text = Math.abs(value).toFixed(digits);
  return value < 0 && Number(text) !== 0 ? `−${text}` : text;
}

export function youtubeUrl(manifest, key) {
  const video = manifest.videos.find((v) => v.id === key.split(":")[0]);
  const t = youtubeSeconds(manifest, key);
  return `https://www.youtube.com/watch?v=${video.youtube}&t=${t}s`;
}

export function youtubeEmbedUrl(manifest, key) {
  const video = manifest.videos.find((v) => v.id === key.split(":")[0]);
  const start = youtubeSeconds(manifest, key);
  const end = start + manifest.segmentSeconds;
  return `https://www.youtube-nocookie.com/embed/${video.youtube}?start=${start}&end=${end}&autoplay=1&rel=0&playsinline=1`;
}

// --- live backend --------------------------------------------------------------------------

// In development Vite proxies /api; the deployed site calls the hosted backend. Setting
// localStorage "embedding-lens:api" in DevTools (e.g. http://localhost:8000) points it elsewhere.
const API_HOST = "https://embedding-lens-api.balta-tech.com";

const API = (() => {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const override = window.localStorage.getItem("embedding-lens:api");
      if (override) return override;
    }
  } catch { /* storage unavailable */ }
  if (typeof location !== "undefined" && (location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    return "";
  }
  return API_HOST;
})();

export const backend = { live: false, features: [], listeners: new Set() };

export async function detectBackend() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const r = await fetch(`${API}/api/health`, { signal: controller.signal });
    const body = r.ok ? await r.json() : null;
    backend.live = Boolean(body?.ok);
    backend.features = backend.live ? (body.features ?? ["readout", "score", "search"]) : [];
  } catch {
    backend.live = false;
  } finally {
    clearTimeout(timer);
  }
  backend.listeners.forEach((fn) => fn(backend.live));
  return backend.live;
}

async function post(path, body, timeoutMs = 14000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const r = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

export const liveSearch = (query, model) => post("/api/search", { query, model }, 12000);
export const liveScore = (segment, words, model) => post("/api/score", { segment, words, model }, 12000);
export const liveRerank = (segment, model, tier) => post("/api/rerank", { segment, model, tier }, 15000);
