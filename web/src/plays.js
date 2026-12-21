// Six concrete findings from the 291-clip study. Each card loads its exact (video, index, model,
// readout, vocabulary) state into the Workbench tab and supports Readable / Jargon copy modes.
import { trackPlayLoaded } from "./analytics.js";
import { getCopyMode, pickCopy } from "./copy-mode.js";
import { formatTime, shortTitle, spriteUrl, timeOf } from "./data.js";

export const PLAYS = [
  {
    id: "retrieval-vs-truth",
    metric: "r = −0.60",
    title: "Better clip lookup can mean worse auto-tags",
    summary:
      "Methods that excel at finding a clip back often latch onto weird, rare words (“beggarman”, “spadefoot”) instead of what is on screen.",
    readable: {
      title: "Better clip lookup can mean worse auto-tags",
      summary:
        "Methods that excel at finding a clip back often latch onto weird, rare words (“beggarman”, “spadefoot”) instead of what is on screen.",
    },
    jargon: {
      title: "Retrieval recall opposes visible precision",
      summary:
        "Across 36 setups, round-trip recall@5 correlates ρ = −0.60 with precision@5. Sparse pursuit lifts recall 56% → 83% while precision drops 80% → 35%.",
    },
    patch: { video: "zugspitze", index: 50, model: "qwen3vl", lens: "sparse", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Inspect sparse vs. raw",
  },
  {
    id: "gemma-cone-collapse",
    metric: "0.56 cos",
    title: "Why tiny junk words top raw EmbeddingGemma 2",
    summary:
      "Out of the box, 3-letter words like “net”, “mew”, and “bug” beat real labels on Chrome T-Rex until you subtract the average vector.",
    readable: {
      title: "Why tiny junk words top raw EmbeddingGemma 2",
      summary:
        "Out of the box, 3-letter words like “net”, “mew”, and “bug” beat real labels on Chrome T-Rex until you subtract the average vector.",
    },
    jargon: {
      title: "Modality-cone collapse on EmbeddingGemma 2",
      summary:
        "Cross-modal cosine averages 0.56, crowding short hub tokens atop unrelated clips. Mean-centring removes the cone offset; reranking reaches 88% precision@5.",
    },
    patch: { video: "trex", index: 10, model: "gemma2", lens: "raw", tier: "medium", compare: true },
    anchor: "#explore",
    cta: "Compare T-Rex 0:50",
  },
  {
    id: "vocab-rerank-rescue",
    metric: "48% → 95%",
    title: "Big dictionaries break tagging; a 4s rerank fixes it",
    summary:
      "Giving a fast model 119,000 nouns floods tags with odd matches (“teapot dome scandal”). Re-checking the top 50 jumps accuracy from 48% to 95%.",
    readable: {
      title: "Big dictionaries break tagging; a 4s rerank fixes it",
      summary:
        "Giving a fast model 119,000 nouns floods tags with odd matches (“teapot dome scandal”). Re-checking the top 50 jumps accuracy from 48% to 95%.",
    },
    jargon: {
      title: "119k WordNet dilution and cross-encoder rescue",
      summary:
        "Scaling SigLIP 2 from 4.6k tags to 119k WordNet nouns drops precision@5 from 77% to 48%. Qwen3-VL-Reranker 2B re-scores top-50 to 95% in 4.0 s.",
    },
    patch: { video: "zugspitze", index: 88, model: "siglip2", lens: "raw", tier: "large", compare: false },
    anchor: "#rerank",
    cta: "See top-50 re-sort",
  },
  {
    id: "glacier-cable-delta",
    metric: "Δ = 0.605",
    title: "Detecting exact scene cuts by subtracting two clips",
    summary:
      "Subtracting the previous 5 seconds from the next spotlights the exact cut from glacier ice to steel cables — useful for auto-chaptering.",
    readable: {
      title: "Detecting exact scene cuts by subtracting two clips",
      summary:
        "Subtracting the previous 5 seconds from the next spotlights the exact cut from glacier ice to steel cables — useful for auto-chaptering.",
    },
    jargon: {
      title: "Centred vector differencing across scene cuts",
      summary:
        "At 5:20, centred Δv = v_t − v_{t−1} surfaces +rope, +climbing a rope, +ridge rope while dropping −ice bag and −ice pack.",
    },
    patch: { video: "zugspitze", index: 64, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Inspect 5:20 delta",
  },
  {
    id: "backward-time",
    metric: "0.982 cos",
    title: "Models see the jet, not whether it lands or takes off",
    summary:
      "Playing footage backwards barely moves the vector. Don’t rely on single-vector search alone to separate “entering” from “exiting” or “landing” from “takeoff”.",
    readable: {
      title: "Models see the jet, not whether it lands or takes off",
      summary:
        "Playing footage backwards barely moves the vector. Don’t rely on single-vector search alone to separate “entering” from “exiting” or “landing” from “takeoff”.",
    },
    jargon: {
      title: "Near-invariance under temporal frame reversal",
      summary:
        "cos(v_fwd, v_rev) averages 0.982 on Qwen3-VL 2B and 0.981 on EmbeddingGemma 2 (1.000 on SigLIP 2). On F-16 rollout, takeoff (0.634) outranks landing (0.598).",
    },
    patch: { video: "f16", index: 30, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Load F-16 landing",
  },
  {
    id: "kart-vs-assetto",
    metric: "0.50–0.61 AUC",
    title: "Real helmet cam vs. racing game looks nearly identical",
    summary:
      "A “game vs. real video” filter looks 96% accurate across mixed topics, then drops near a coin flip on real karting vs. Assetto Corsa.",
    readable: {
      title: "Real helmet cam vs. racing game looks nearly identical",
      summary:
        "A “game vs. real video” filter looks 96% accurate across mixed topics, then drops near a coin flip on real karting vs. Assetto Corsa.",
    },
    jargon: {
      title: "Domain-probe collapse on matched sim vs. camera",
      summary:
        "A linear probe along (t_game − t_camera) scores 0.95–0.96 ROC AUC across all 6 videos via subject nouns, dropping to 0.50–0.61 on karting vs. Assetto Corsa.",
    },
    patch: { video: "kart", index: 20, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Load kart 1:40",
  },
];

export function matchesPlay(state, play) {
  const p = play.patch;
  return (
    state.video === p.video &&
    state.index === p.index &&
    state.model === p.model &&
    state.lens === p.lens &&
    state.tier === p.tier &&
    Boolean(state.compare) === Boolean(p.compare)
  );
}

const SHORT_VIDEO_NAMES = {
  zugspitze: "Zugspitze",
  wetterstein: "Wetterstein",
  kart: "Battaring kart",
  f16: "DCS F-16",
  assetto: "Assetto Corsa",
  trex: "Chrome T-Rex",
};

export function createPlays(manifest, state, explorer, onOpenWorkbench) {
  const grid = document.getElementById("findings-grid");
  if (!grid) return { sync() {}, syncCopy() {} };

  grid.innerHTML = "";
  const cards = [];

  for (const play of PLAYS) {
    const key = `${play.patch.video}:${play.patch.index}`;
    const video = manifest.videos.find((v) => v.id === play.patch.video);
    const shortVideo = SHORT_VIDEO_NAMES[play.patch.video] || (video ? shortTitle(video) : play.patch.video);
    const clipTime = formatTime(timeOf(manifest, key));
    const card = document.createElement("article");
    card.className = "play-card";
    card.dataset.play = play.id;
    card.innerHTML = `
      <div class="play-thumb" style="background-image:url(${spriteUrl(key)})" aria-hidden="true">
        <span class="play-metric">${play.metric}</span>
      </div>
      <div class="play-body">
        <div class="play-head">
          <span class="play-where">${shortVideo} · ${clipTime}</span>
          <h3 class="play-title"></h3>
        </div>
        <p class="play-summary"></p>
        <button type="button" class="play-btn" aria-pressed="false">
          <span class="play-btn-label">${play.cta}</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>`;

    const btn = card.querySelector(".play-btn");
    const titleEl = card.querySelector(".play-title");
    const summaryEl = card.querySelector(".play-summary");
    btn.dataset.defaultLabel = play.cta;

    const activate = async () => {
      onOpenWorkbench?.(play.anchor);
      await explorer.set(play.patch, { source: "play" });
      trackPlayLoaded({
        play_id: play.id,
        video: play.patch.video,
        index: play.patch.index,
        model: play.patch.model,
        lens: play.patch.lens,
        tier: play.patch.tier,
      });
    };
    btn.addEventListener("click", activate);
    card.querySelector(".play-thumb").addEventListener("click", activate);
    cards.push({ play, btn, card, titleEl, summaryEl });
    grid.append(card);
  }

  function syncCopy(mode = getCopyMode()) {
    for (const { play, titleEl, summaryEl } of cards) {
      const copy = pickCopy(play, mode);
      titleEl.textContent = copy.title;
      summaryEl.textContent = copy.summary;
    }
  }

  function sync() {
    for (const { play, btn, card } of cards) {
      const active = matchesPlay(state, play);
      btn.setAttribute("aria-pressed", String(active));
      card.classList.toggle("is-active", active);
      btn.querySelector(".play-btn-label").textContent = active ? "Loaded in workbench" : btn.dataset.defaultLabel;
    }
  }

  syncCopy();
  sync();
  return { sync, syncCopy };
}
