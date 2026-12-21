// Six concrete findings from the 291-clip study. Each card loads its exact (video, index, model,
// readout, vocabulary) state into the Workbench section below and switches cleanly between
// jargon-free "plain" copy and tasteful "technical" copy.
import { trackPlayLoaded } from "./analytics.js";
import { getCopyMode, pickCopy } from "./copy-mode.js";
import { formatTime, shortTitle, spriteUrl, timeOf } from "./data.js";

export const PLAYS = [
  {
    id: "retrieval-vs-truth",
    metric: "80% → 35%",
    title: "Better clip lookup can mean worse auto-tags",
    summary:
      "Tricks that help a search engine find a clip back often latch onto weird, rare words (“beggarman”, “spadefoot”) instead of what is actually on screen.",
    cta: "Compare tags on glacier clip",
    plain: {
      metric: "80% → 35%",
      title: "Better clip lookup can mean worse auto-tags",
      summary:
        "Tricks that help a search engine find a clip back often latch onto weird, rare words (“beggarman”, “spadefoot”) instead of what is actually on screen.",
      cta: "Compare tags on glacier clip",
    },
    technical: {
      metric: "r = −0.60",
      title: "Higher retrieval recall can mean lower visible precision",
      summary:
        "Across 36 setups, round-trip recall@5 correlates negatively (r = −0.60) with visible accuracy: sparse decomposition finds clips via rare anchors (“beggarman”) that aren’t in the frame.",
      cta: "Inspect sparse vs. raw cosine",
    },
    patch: { video: "zugspitze", index: 50, model: "qwen3vl", lens: "sparse", tier: "medium", compare: false },
    anchor: "#explore",
  },
  {
    id: "gemma-cone-collapse",
    metric: "52% → 88%",
    title: "Why tiny junk words top raw EmbeddingGemma 2",
    summary:
      "Out of the box, 3-letter words like “net”, “mew”, and “bug” beat real labels on Chrome T-Rex until you subtract the average score and re-check the top 50.",
    cta: "Compare T-Rex 0:50",
    plain: {
      metric: "52% → 88%",
      title: "Why tiny junk words top raw EmbeddingGemma 2",
      summary:
        "Out of the box, 3-letter words like “net”, “mew”, and “bug” beat real labels on Chrome T-Rex until you subtract the average score and re-check the top 50.",
      cta: "Compare T-Rex 0:50",
    },
    technical: {
      metric: "0.56 cos",
      title: "Short hub tokens top raw EmbeddingGemma 2",
      summary:
        "A narrow 0.56 cosine cone puts hub tokens like “net”, “mew”, and “bug” atop Chrome T-Rex until mean-centring removes the shared offset and reranking lifts precision to 88%.",
      cta: "Compare T-Rex 0:50",
    },
    patch: { video: "trex", index: 10, model: "gemma2", lens: "raw", tier: "medium", compare: true },
    anchor: "#explore",
  },
  {
    id: "vocab-rerank-rescue",
    metric: "48% → 95%",
    title: "Huge word lists break fast tagging; a 4s second look fixes it",
    summary:
      "Giving a fast model 119,000 dictionary words floods tags with odd matches (“teapot dome scandal”). Having a second model watch the clip with the top 50 guesses restores 95% accuracy.",
    cta: "See top-50 cleanup",
    plain: {
      metric: "48% → 95%",
      title: "Huge word lists break fast tagging; a 4s second look fixes it",
      summary:
        "Giving a fast model 119,000 dictionary words floods tags with odd matches (“teapot dome scandal”). Having a second model watch the clip with the top 50 guesses restores 95% accuracy.",
      cta: "See top-50 cleanup",
    },
    technical: {
      metric: "48% → 95%",
      title: "119k WordNet dilution and top-50 reranker rescue",
      summary:
        "Scaling SigLIP 2 from 4.6k tags to 119k WordNet nouns drops precision@5 to 48% (“teapot dome scandal”); Qwen3-VL-Reranker 2B re-scores the top 50 to 95% in 4.0 s.",
      cta: "See top-50 rerank",
    },
    patch: { video: "zugspitze", index: 88, model: "siglip2", lens: "raw", tier: "large", compare: false },
    anchor: "#rerank",
  },
  {
    id: "glacier-cable-delta",
    metric: "5:15 → 5:20",
    title: "Comparing back-to-back clips spots exact scene cuts",
    summary:
      "At 5:20 the climb leaves glacier ice for steel cables — comparing that clip against 5:15 brings “rope” to the top and drops “ice”, useful for auto-chaptering.",
    cta: "Inspect 5:20 scene cut",
    plain: {
      metric: "5:15 → 5:20",
      title: "Comparing back-to-back clips spots exact scene cuts",
      summary:
        "At 5:20 the climb leaves glacier ice for steel cables — comparing that clip against 5:15 brings “rope” to the top and drops “ice”, useful for auto-chaptering.",
      cta: "Inspect 5:20 scene cut",
    },
    technical: {
      metric: "Δ = 0.605",
      title: "Subtracting adjacent clip vectors pinpoints scene cuts",
      summary:
        "At 5:20, subtracting the 5:15 vector in mean-centred space surfaces +rope and +ridge rope while dropping −ice bag right as the climb leaves glacier ice.",
      cta: "Inspect 5:20 vector delta",
    },
    patch: { video: "zugspitze", index: 64, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
  },
  {
    id: "backward-time",
    metric: "98% same",
    title: "Models see the jet, not whether it lands or takes off",
    summary:
      "Playing a clip backwards barely changes its score. Single-clip search can find an F-16 on a runway, not tell landing apart from takeoff.",
    cta: "Load F-16 landing",
    plain: {
      metric: "98% same",
      title: "Models see the jet, not whether it lands or takes off",
      summary:
        "Playing a clip backwards barely changes its score. Single-clip search can find an F-16 on a runway, not tell landing apart from takeoff.",
      cta: "Load F-16 landing",
    },
    technical: {
      metric: "0.982 cos",
      title: "Playing clips backwards barely moves video vectors",
      summary:
        "Forward vs. time-reversed clips average 0.982 cosine similarity on Qwen3-VL 2B — during this F-16 landing rollout, “takeoff” (0.634) still outranks “landing” (0.598).",
      cta: "Load F-16 landing",
    },
    patch: { video: "f16", index: 30, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
  },
  {
    id: "kart-vs-assetto",
    metric: "Coin flip",
    title: "Real helmet cam vs. racing game looks nearly identical",
    summary:
      "A “game vs. real camera” detector looks 96% accurate on mixed clips only because jets and mountains give it away. On real karting vs. Assetto Corsa, it drops near a coin flip.",
    cta: "Load kart 1:40",
    plain: {
      metric: "Coin flip",
      title: "Real helmet cam vs. racing game looks nearly identical",
      summary:
        "A “game vs. real camera” detector looks 96% accurate on mixed clips only because jets and mountains give it away. On real karting vs. Assetto Corsa, it drops near a coin flip.",
      cta: "Load kart 1:40",
    },
    technical: {
      metric: "0.50–0.61 AUC",
      title: "Sim-vs-camera probe collapses on matched racing",
      summary:
        "A linear probe along (“video game” − “real camera”) hits 0.96 ROC AUC across all six videos via subject nouns, then drops to 0.50–0.61 AUC on karting vs. Assetto Corsa.",
      cta: "Load kart 1:40",
    },
    patch: { video: "kart", index: 20, model: "qwen3vl", lens: "raw", tier: "medium", compare: false },
    anchor: "#explore",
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
        <span class="play-metric"></span>
      </div>
      <div class="play-body">
        <div class="play-head">
          <span class="play-where">${shortVideo} · ${clipTime}</span>
          <h3 class="play-title"></h3>
        </div>
        <p class="play-summary"></p>
        <button type="button" class="play-btn" aria-pressed="false">
          <span class="play-btn-label"></span>
          <span aria-hidden="true">↓</span>
        </button>
      </div>`;

    const btn = card.querySelector(".play-btn");
    const metricEl = card.querySelector(".play-metric");
    const titleEl = card.querySelector(".play-title");
    const summaryEl = card.querySelector(".play-summary");
    const labelEl = card.querySelector(".play-btn-label");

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
    cards.push({ play, btn, card, metricEl, titleEl, summaryEl, labelEl });
    grid.append(card);
  }

  function syncCopy(mode = getCopyMode()) {
    for (const { play, metricEl, titleEl, summaryEl, labelEl } of cards) {
      const copy = pickCopy(play, mode);
      metricEl.textContent = copy.metric;
      titleEl.textContent = copy.title;
      summaryEl.textContent = copy.summary;
      labelEl.dataset.defaultLabel = copy.cta;
      if (!matchesPlay(state, play)) labelEl.textContent = copy.cta;
    }
  }

  function sync() {
    const mode = getCopyMode();
    for (const { play, btn, card, labelEl } of cards) {
      const active = matchesPlay(state, play);
      const copy = pickCopy(play, mode);
      btn.setAttribute("aria-pressed", String(active));
      card.classList.toggle("is-active", active);
      labelEl.textContent = active ? "Loaded in workbench" : copy.cta;
    }
  }

  syncCopy();
  sync();
  return { sync, syncCopy };
}
