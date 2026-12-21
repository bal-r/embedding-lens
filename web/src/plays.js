// Six concrete findings from the 291-clip study. Each card loads its exact (video, index, model,
// readout, vocabulary) state into the Workbench and updates the URL.
import { trackPlayLoaded } from "./analytics.js";
import { formatTime, shortTitle, spriteUrl, timeOf } from "./data.js";

export const PLAYS = [
  {
    id: "retrieval-vs-truth",
    metric: "r = −0.60",
    title: "Retrieval recall and visible precision point opposite ways",
    summary:
      "Across 36 setups, round-trip recall@5 correlates −0.60 with judged visible accuracy. On this glacier clip, sparse decomposition lifts retrieval from 56% to 83% via rare anchors (beggarman, spadefoot, chisel) while visible accuracy drops from 80% to 35%.",
    patch: { video: "zugspitze", index: 50, model: "qwen3vl", lens: "sparse", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Inspect sparse vs. raw",
  },
  {
    id: "gemma-cone-collapse",
    metric: "0.56 cosine",
    title: "Raw modality-cone collapse on EmbeddingGemma 2",
    summary:
      "Every video sits close to every word (0.56 mean cosine), so three-letter hubs (net, mew, emu, bug) top a Chrome T-Rex clip at 0:50. Mean-centring removes the shared offset; reranking lifts precision from 55% to 88%.",
    patch: { video: "trex", index: 10, model: "gemma2", lens: "raw", tier: "medium", compare: true },
    anchor: "#explore",
    cta: "Compare T-Rex 0:50 across models",
  },
  {
    id: "vocab-rerank-rescue",
    metric: "48% → 95%",
    title: "119k WordNet noun dilution and reranker rescue",
    summary:
      "Scaling SigLIP 2 from 4.6k tags to 119k WordNet nouns drops visible precision from 77% to 48% (stalin peak, teapot dome scandal, steeplejack). Qwen3-VL-Reranker 2B re-sorts the top 50 in 4.0 s and lifts precision to 95%.",
    patch: { video: "zugspitze", index: 88, model: "siglip2", lens: "raw", tier: "large", compare: false },
    anchor: "#rerank",
    cta: "See top-50 re-sort",
  },
  {
    id: "glacier-cable-delta",
    metric: "Δ = 0.605",
    title: "Vector subtraction at a glacier-to-cable cut",
    summary:
      "At 5:20 the climb leaves glacier ice for steel via-ferrata cables. Subtracting the 5:15 vector in centred space surfaces +rope, +climbing a rope, +ridge rope and drops −ice bag, −ice pack.",
    patch: { video: "zugspitze", index: 64, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Inspect 5:20 delta",
  },
  {
    id: "backward-time",
    metric: "0.982 cos",
    title: "Playing clips backwards barely moves native video vectors",
    summary:
      "Forward-vs-reversed cosine averages 0.982 on Qwen3-VL 2B and 0.981 on EmbeddingGemma 2 (1.000 on frame-averaged SigLIP 2). During this F-16 landing rollout at 2:30, takeoff (0.634) still outranks landing (0.598).",
    patch: { video: "f16", index: 30, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
    cta: "Load F-16 landing",
  },
  {
    id: "kart-vs-assetto",
    metric: "0.50–0.61 AUC",
    title: "Real helmet camera vs. Assetto Corsa",
    summary:
      "A game-vs-camera linear probe separates all six videos at 0.95–0.96 ROC AUC by latching onto aircraft and mountain nouns. Restricted to real karting vs. Assetto Corsa, AUC drops to 0.61 (Qwen3-VL), 0.55 (SigLIP 2), and 0.50 (EmbeddingGemma 2, chance).",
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
  const buttons = [];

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
          <h3>${play.title}</h3>
        </div>
        <p>${play.summary}</p>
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
    buttons.push({ play, btn, card });
    grid.append(card);
  }

  function sync() {
    for (const { play, btn, card } of buttons) {
      const active = matchesPlay(state, play);
      btn.setAttribute("aria-pressed", String(active));
      card.classList.toggle("is-active", active);
      btn.querySelector(".play-btn-label").textContent = active ? "Loaded in workbench" : btn.dataset.defaultLabel;
    }
  }

  sync();
  return { sync };
}
