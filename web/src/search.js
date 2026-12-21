// Reverse search: text to clip. Clicking any result card loads that clip into the Workbench;
// a secondary link opens the exact YouTube timestamp.
import { trackSearchExecuted } from "./analytics.js";
import { getCopyMode, pickCopy } from "./copy-mode.js";
import { backend, formatTime, liveSearch, loadSearch, plural, shortTitle, spriteUrl, timeOf, youtubeSeconds, youtubeUrl } from "./data.js";
import { esc, offsetOf } from "./explorer.js";
import { alignLiveScores, rankResults } from "./search-ranking.js";
import { isAvailable } from "./segments.js";
import { busy, waiting } from "./wait.js";

const SHOW = 8;
const SHORT_MODELS = { qwen3vl: "Qwen3-VL 2B", gemma2: "EmbeddingGemma 2", siglip2: "SigLIP 2" };
const SHORT_VIDEOS = {
  zugspitze: "Zugspitze",
  wetterstein: "Wetterstein",
  kart: "Battaring kart",
  f16: "DCS F-16",
  assetto: "Assetto Corsa",
  trex: "Chrome T-Rex",
};

// Show the 8 sharpest presets on one row; all 12 precomputed queries still work if typed or linked.
const VISIBLE_PRESETS = [
  "a dark tunnel at night",
  "a computer screen",
  "sky",
  "snow and ice",
  "a summit cross",
  "a fighter jet over the sea",
  "racing",
  "road",
];

const PRESET_NOTES = {
  sky: {
    plain: "On EmbeddingGemma 2, blank white Chrome T-Rex ranks ahead of real mountain clips for “sky”.",
    technical: "On EmbeddingGemma 2, blank white Chrome T-Rex scores +2.2σ for “sky” ahead of mountain clips.",
  },
  "a computer screen": {
    plain: "Qwen3-VL and Gemma 2 rank the DCS F-16 debrief screen (#1, f16 2:55) ahead of Chrome T-Rex.",
    technical: "Qwen3-VL and Gemma 2 rank the DCS F-16 debrief screen (#1, f16 2:55) ahead of Chrome T-Rex.",
  },
  "a dark tunnel at night": {
    plain: "Finds the 0:10 Höllental headlamp gorge first; SigLIP 2 also pulls in an Assetto Corsa underpass.",
    technical: "Finds the 0:10 Höllental headlamp gorge at +3.8σ; SigLIP 2 also pulls in an Assetto Corsa underpass.",
  },
};

export function createSearch(manifest, state, explorer, onQuerySync) {
  const $ = (id) => document.getElementById(id);
  const form = $("search-form");
  const input = $("search-input");
  const presets = $("search-presets");
  const modelPicker = $("search-model-picker");
  const hint = $("search-hint");
  const results = $("search-results");
  const lanes = $("search-lanes");
  const view = $("search-view");
  const summary = $("search-summary");

  let active = null;
  let acrossVideos = true;
  let currentScores = null;
  let request = 0;

  for (const m of manifest.models) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.model = m.id;
    b.textContent = SHORT_MODELS[m.id] || m.label;
    b.addEventListener("click", () => explorer.set({ model: m.id }));
    modelPicker.append(b);
  }

  function syncModelButtons() {
    modelPicker.querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.model === state.model));
    });
  }

  async function renderPresets() {
    const data = await loadSearch(state.model);
    const available = new Set(data.queries);
    const ordered = VISIBLE_PRESETS.filter((q) => available.has(q));
    if (active && available.has(active) && !ordered.includes(active)) ordered.push(active);
    presets.innerHTML = "";
    for (const q of ordered) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip";
      b.textContent = q;
      b.setAttribute("aria-pressed", String(q === active));
      b.addEventListener("click", () => run(q, { userInitiated: true }));
      presets.append(b);
    }
  }

  function updateHint() {
    if (backend.live) {
      hint.hidden = false;
      hint.textContent = "Live backend connected: free-text queries embed on demand.";
    } else {
      hint.hidden = true;
      hint.textContent = "";
    }
  }

  async function run(query, { userInitiated = false } = {}) {
    const token = ++request;
    const model = state.model;
    active = query;
    input.value = query;
    syncModelButtons();

    const data = await loadSearch(model);
    if (token !== request) return;
    const isPreset = Object.prototype.hasOwnProperty.call(data.scores, query);
    let scores = isPreset ? data.scores[query] : null;

    if (!scores) {
      if (!backend.live) {
        hint.hidden = false;
        hint.textContent = "Free-text search requires the live model server. Pick one of the 12 preset queries above.";
        return;
      }
      hint.hidden = false;
      const done = busy(form.querySelector("button"), "Embedding…");
      const stop = waiting(hint, `Embedding query with ${SHORT_MODELS[model] || model}…`);
      try {
        scores = alignLiveScores(manifest, (await liveSearch(query, model)).segments);
      } catch {
        if (token === request) hint.textContent = "Live search request timed out. Try a preset query or retry shortly.";
        return;
      } finally {
        done();
        stop();
      }
      updateHint();
    }
    if (token !== request) return;

    currentScores = scores;
    if (userInitiated) {
      state.query = query;
      onQuerySync?.(query);
    }
    await renderPresets();
    const order = render(scores, query);

    if (userInitiated) {
      trackSearchExecuted({
        model,
        query_type: isPreset ? "preset" : "custom",
        ...(isPreset ? { preset_query: query } : {}),
        result_count: order.length,
        view: acrossVideos ? "videos" : "moments",
      });
    }
  }

  function render(scores, query) {
    const mode = getCopyMode();
    const isTech = mode === "technical";
    const order = rankResults(manifest, scores, { acrossVideos, limit: SHOW });
    const videos = new Set(order.map(({ key }) => key.split(":")[0])).size;
    const modelLabel = SHORT_MODELS[state.model] || state.model;
    const extraNote = PRESET_NOTES[query] ? ` ${pickCopy(PRESET_NOTES[query], mode)}` : "";
    summary.textContent =
      (order.length
        ? isTech
          ? `${plural(order.length, "clip")} across ${plural(videos, "video")} (${modelLabel}, z-score above corpus mean).`
          : `${plural(order.length, "matching clip")} across ${plural(videos, "video")} (${modelLabel}).`
        : `No clip scored for “${query}” with ${modelLabel}.`) +
      extraNote;

    results.innerHTML = "";
    order.forEach(({ score, key }, n) => {
      const [vid, rawIdx] = key.split(":");
      const idx = Number(rawIdx);
      const video = manifest.videos.find((v) => v.id === vid);
      const card = document.createElement("div");
      card.className = "result";
      card.dataset.segment = key;
      const clipTime = formatTime(timeOf(manifest, key));
      const ytUrl = youtubeUrl(manifest, key);
      const ytStart = formatTime(youtubeSeconds(manifest, key));
      const shortName = SHORT_VIDEOS[vid] || shortTitle(video);
      card.innerHTML = `
        <button type="button" class="result-open" aria-label="Load ${esc(shortName)} ${clipTime} in workbench">
          <div class="sprite" style="background-image:url(${spriteUrl(key)})"></div>
          <span class="rank">#${n + 1}</span>
          <span class="open-badge">Inspect in workbench</span>
        </button>
        <div class="meta">
          <button type="button" class="meta-load" title="${esc(video.title)} · ${clipTime}">${esc(shortName)} · ${clipTime}</button>
          <span class="meta-right">
            <span class="zscore">${score >= 0 ? "+" : "−"}${Math.abs(score).toFixed(1)}${isTech ? "σ" : ""}</span>
            <a class="result-yt" href="${esc(ytUrl)}" target="_blank" rel="noopener" title="Watch on YouTube (${ytStart})" aria-label="Watch on YouTube">YT ↗</a>
          </span>
        </div>`;

      const openInWorkbench = () => {
        explorer.set({ video: vid, index: idx, compare: false });
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById("explore")?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
      };
      card.querySelector(".result-open").addEventListener("click", openInWorkbench);
      card.querySelector(".meta-load").addEventListener("click", openInWorkbench);
      results.append(card);
    });

    // Corpus heatmap lanes per video
    lanes.innerHTML = "";
    lanes.hidden = !scores.some(Number.isFinite);
    const max = Math.max(1, ...scores.filter(Number.isFinite));
    for (const v of manifest.videos) {
      const start = offsetOf(manifest, v.id);
      const row = document.createElement("div");
      row.className = "search-lane";
      row.innerHTML = `<span class="lane-video-name" title="${esc(v.title)}">${esc(shortTitle(v))}</span><div class="cells"></div>`;
      const cells = row.querySelector(".cells");
      for (let j = 0; j < v.segments; j++) {
        if (!isAvailable(manifest, `${v.id}:${j}`)) continue;
        const s = scores[start + j];
        if (!Number.isFinite(s)) continue;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "lane-hit";
        cell.style.opacity = Math.max(0.06, Math.min(1, s / max)).toFixed(2);
        const tc = formatTime(j * manifest.segmentSeconds);
        cell.title = `${shortTitle(v)} ${tc} (${s >= 0 ? "+" : "−"}${Math.abs(s).toFixed(2)}σ)`;
        cell.setAttribute("aria-label", `Open ${shortTitle(v)} ${tc} (${s.toFixed(1)}σ) in workbench`);
        cell.addEventListener("click", () => {
          explorer.set({ video: v.id, index: j, compare: false });
          const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
          document.getElementById("explore")?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
        });
        cells.append(cell);
      }
      lanes.append(row);
    }

    return order;
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (q) run(q, { userInitiated: true });
  });

  view.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-view]");
    if (!button) return;
    acrossVideos = button.dataset.view === "videos";
    view.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
    if (currentScores) render(currentScores, active);
  });

  backend.listeners.add(updateHint);
  updateHint();
  syncModelButtons();

  const initialQuery = state.query || "road";
  renderPresets().then(() => run(initialQuery, { userInitiated: false }));

  return {
    run: (q) => run(q, { userInitiated: true }),
    refresh: () => {
      syncModelButtons();
      if (active) run(active, { userInitiated: false });
    },
  };
}
