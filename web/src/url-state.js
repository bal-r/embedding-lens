// Shareable URL state: restore ?v=&i=&m=&l=&w=&c=&q= on load and sync via history.replaceState
// while preserving incoming campaign tags (utm_*, ref).
import { CAMPAIGN_PARAMS, cleanParamValue } from "./analytics.js";
import { visibleIndices } from "./segments.js";

const LENS_ALIASES = {
  raw: "raw",
  centered: "centered",
  centred: "centered",
  sparse: "sparse",
};

const TIER_ALIASES = {
  small: "small",
  "4.6k": "small",
  medium: "medium",
  "23k": "medium",
  large: "large",
  "119k": "large",
};

export function nearestAvailableIndex(manifest, videoId, requestedIndex) {
  const indices = visibleIndices(manifest, videoId);
  if (!indices.length) return 0;
  if (!Number.isFinite(requestedIndex)) return indices[0];
  if (indices.includes(requestedIndex)) return requestedIndex;
  return indices.reduce((best, idx) =>
    Math.abs(idx - requestedIndex) < Math.abs(best - requestedIndex) ? idx : best,
  );
}

export function parseUrlState(search, manifest) {
  const params = new URLSearchParams(search || "");
  const defaultModel = manifest.models.find((m) => m.id === manifest.defaultModel) || manifest.models[0];
  const validModels = new Set(manifest.models.map((m) => m.id));
  const validVideos = new Set(manifest.videos.map((v) => v.id));

  const rawModel = params.get("m")?.trim().toLowerCase();
  const model = validModels.has(rawModel) ? rawModel : defaultModel.id;
  const modelMeta = manifest.models.find((m) => m.id === model) || defaultModel;

  const rawLens = params.get("l")?.trim().toLowerCase();
  const lens = LENS_ALIASES[rawLens] || (validModels.has(rawModel) ? modelMeta.bestLens : defaultModel.bestLens);

  const rawTier = params.get("w")?.trim().toLowerCase();
  const tier = TIER_ALIASES[rawTier] || manifest.defaultTier;

  const rawVideo = params.get("v")?.trim().toLowerCase();
  const video = validVideos.has(rawVideo) ? rawVideo : "zugspitze";
  const videoMeta = manifest.videos.find((v) => v.id === video);

  const rawIndex = params.get("i");
  const parsedIndex = rawIndex !== null && rawIndex.trim() !== "" ? Number.parseInt(rawIndex, 10) : null;
  const fallbackIndex = video === "zugspitze" ? 50 : (videoMeta?.thumbnailIndex ?? 0);
  const index = nearestAvailableIndex(manifest, video, Number.isInteger(parsedIndex) ? parsedIndex : fallbackIndex);

  const compare = params.get("c") === "1" || rawModel === "all" || rawModel === "compare";
  const query = params.get("q")?.trim().slice(0, 120) || "";

  const hasPlayParams = ["v", "i", "m", "l", "w", "c"].some((k) => params.has(k));
  const hasQueryParam = Boolean(query);

  return {
    state: { model, lens, tier, video, index, compare, query },
    hasPlayParams,
    hasQueryParam,
  };
}

export function serializeUrlState(state, currentSearch = "") {
  const incoming = new URLSearchParams(currentSearch || "");
  const next = new URLSearchParams();

  // Keep campaign / attribution tags intact so shares, refreshes, and subsequent cookieless
  // events retain utm_* and ref without losing attribution.
  for (const key of CAMPAIGN_PARAMS) {
    const val = cleanParamValue(incoming.get(key));
    if (val !== undefined) next.set(key, val);
  }
  const rawMode = incoming.get("mode")?.toLowerCase();
  if (rawMode === "technical" || rawMode === "jargon") next.set("mode", "technical");

  next.set("v", state.video);
  next.set("i", String(state.index));
  next.set("m", state.model);
  next.set("l", state.lens);
  next.set("w", state.tier);
  if (state.compare) next.set("c", "1");
  if (state.query && state.query !== "road") next.set("q", state.query);

  const qs = next.toString();
  return qs ? `?${qs}` : "";
}

export function buildCanonicalPlayUrl(state, origin = "https://embedding-lens.balta-tech.com", pathname = "/", hash = "#explore") {
  const params = new URLSearchParams();
  params.set("v", state.video);
  params.set("i", String(state.index));
  params.set("m", state.model);
  params.set("l", state.lens);
  params.set("w", state.tier);
  if (state.compare) params.set("c", "1");
  return `${origin}${pathname}?${params.toString()}${hash}`;
}
