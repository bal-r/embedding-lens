// Six concrete findings from the 291-clip study. Each card loads its exact (video, index, model,
// readout, vocabulary) state into the Workbench section below and updates the URL.
import { trackPlayLoaded } from "./analytics.js";
import { formatTime, shortTitle, spriteUrl, timeOf } from "./data.js";

export const PLAYS = [
  {
    id: "retrieval-vs-truth",
    metric: "r = −0.60",
    title: "Higher clip recall can mean worse visible tags",
    summary:
      "Across 36 setups, self-retrieval opposes visual accuracy (r = −0.60): sparse vectors find clips via rare anchors (“beggarman”) that aren’t on screen.",
    patch: { video: "zugspitze", index: 50, model: "qwen3vl", lens: "sparse", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Inspect sparse vs. raw",
  },
  {
    id: "gemma-cone-collapse",
    metric: "0.56 cos",
    title: "Short hub words top raw EmbeddingGemma 2",
    summary:
      "A narrow 0.56 cosine cone puts “net”, “mew”, and “bug” atop Chrome T-Rex until mean-centring and reranking lift precision to 88%.",
    patch: { video: "trex", index: 10, model: "gemma2", lens: "raw", tier: "medium", compare: true },
    anchor: "#explore",
    cta: "Compare T-Rex 0:50",
  },
  {
    id: "vocab-rerank-rescue",
    metric: "48% → 95%",
    title: "119k nouns break fast tagging; a 4s rerank fixes it",
    summary:
      "Scaling SigLIP 2 to 119k WordNet nouns drops precision to 48% (“teapot dome scandal”); top-50 cross-modal reranking restores 95%.",
    patch: { video: "zugspitze", index: 88, model: "siglip2", lens: "raw", tier: "large", compare: false },
    anchor: "#rerank",
    cta: "See top-50 re-sort",
  },
  {
    id: "glacier-cable-delta",
    metric: "Δ = 0.605",
    title: "Subtracting adjacent clips pinpoints scene cuts",
    summary:
      "At 5:20, subtracting the 5:15 vector in centred space surfaces +rope and +ridge rope right as the climb leaves glacier ice.",
    patch: { video: "zugspitze", index: 64, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Inspect 5:20 delta",
  },
  {
    id: "backward-time",
    metric: "0.982 cos",
    title: "Playing video backwards barely moves the vector",
    summary:
      "Reversed clips stay 0.982 cosine-similar on Qwen3-VL 2B — single vectors spot the F-16, not whether it is landing or taking off.",
    patch: { video: "f16", index: 30, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Load F-16 landing",
  },
  {
    id: "kart-vs-assetto",
    metric: "0.50–0.61 AUC",
    title: "Sim-vs-camera separation collapses on matched racing",
    summary:
      "A linear probe separates all six videos at 0.96 AUC via jet and mountain nouns, then drops to 0.50–0.61 on karting vs. Assetto Corsa.",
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

export function createPlays(manifest, state, explorer) {
  const grid = document.getElementById("findings-grid");
  if (!grid) return { sync() {} };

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
          <h3 class="play-title">${play.title}</h3>
        </div>
        <p class="play-summary">${play.summary}</p>
        <button type="button" class="play-btn" aria-pressed="false">
          <span class="play-btn-label">${play.cta}</span>
          <span aria-hidden="true">↓</span>
        </button>
      </div>`;

    const btn = card.querySelector(".play-btn");
    btn.dataset.defaultLabel = play.cta;

    const activate = async () => {
      await explorer.set(play.patch, { source: "play" });
      trackPlayLoaded({
        play_id: play.id,
        video: play.patch.video,
        index: play.patch.index,
        model: play.patch.model,
        lens: play.patch.lens,
        tier: play.patch.tier,
      });
      const target = document.querySelector(play.anchor) || document.getElementById("explore");
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
    };
    btn.addEventListener("click", activate);
    card.querySelector(".play-thumb").addEventListener("click", activate);
    cards.push({ play, btn, card });
    grid.append(card);
  }

  function sync() {
    for (const { play, btn, card } of cards) {
      const active = matchesPlay(state, play);
      btn.setAttribute("aria-pressed", String(active));
      card.classList.toggle("is-active", active);
      btn.querySelector(".play-btn-label").textContent = active ? "Loaded in workbench" : btn.dataset.defaultLabel;
    }
  }

  sync();
  return { sync };
}
