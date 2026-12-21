// Whole-site reading mode ("plain" default | "technical").
// "plain" keeps the entire site jargon-free. "technical" blends clear prose with technical
// terms only where they add precision. Pure data exports stay side-effect-free for Node tests.

export const COPY_MODES = ["plain", "technical"];

export const SITE_COPY = {
  provenance_models: {
    plain: "3 models + second-pass reranker",
    technical: "3 encoders + cross-encoder reranker",
  },
  provenance_words: {
    plain: "words",
    technical: "nouns",
  },
  hero_lede: {
    plain:
      "We cut six real and game videos into five-second clips and checked which English words three AI models match to each moment — pick any card to load that clip below.",
    technical:
      "We embedded 289 five-second clips with Qwen3-VL 2B, EmbeddingGemma 2, and SigLIP 2 against 4.6k–119k English vocabularies to see where vector similarity breaks — pick any card to load that clip below.",
  },
  explore_sub: {
    plain:
      "Scrub 5-second clips, play the video inline, or compare what all three models pick on the same moment.",
    technical:
      "Scrub 5-second clips, play the source video inline, or compare all three encoders side by side under the same readout.",
  },
  label_readout: {
    plain: "Method",
    technical: "Readout",
  },
  label_vocab: {
    plain: "Word list",
    technical: "Vocab",
  },
  lens_raw: {
    plain: "Direct match",
    technical: "Raw cosine",
  },
  lens_centered: {
    plain: "Cleaned match",
    technical: "Mean-centred",
  },
  lens_sparse: {
    plain: "6 distinct words",
    technical: "Sparse sum",
  },
  rerank_title: {
    plain: "Second-pass cleanup (top 50)",
    technical: "Top-50 cross-encoder rerank",
  },
  rerank_sub: {
    plain:
      "Fast search models score words from a distance; Qwen3-VL-Reranker 2B watches the 5-second clip alongside the top 50 guesses and promotes what is actually on screen.",
    technical:
      "Qwen3-VL-Reranker 2B jointly reads the 5-second clip with each of the bi-encoder’s top 50 candidates and re-orders them by relevance score.",
  },
  search_sub: {
    plain:
      "Type a scene description to find matching 5-second clips across all six videos; click any match to inspect it above.",
    technical:
      "Rank all 289 clips by z-scored cosine similarity to a text query; click any match to load it in the workbench.",
  },
  search_best_video: {
    plain: "Best match per video",
    technical: "Best per video (≥ 1σ)",
  },
  game_title: {
    plain: "Beat the model",
    technical: "Beat the vector",
  },
  game_sub: {
    plain:
      "Guess up to five words for a random clip to see how high your words land in the model’s 23,000-word list.",
    technical:
      "Guess up to five words for a random clip to check their exact cosine rank and percentile inside the 23k phrase index.",
  },
  lab_sub: {
    plain:
      "Measured results across all six videos — practical takeaways for picking a video search or auto-tagging setup.",
    technical:
      "Measured results across 291 five-second clips, three bi-encoders, one cross-encoder reranker, and three vocabulary sizes (4.6k, 23k, 119k) on an Apple M3 Pro (18 GB).",
  },
  spec_corpus_key: {
    plain: "Videos",
    technical: "Corpus",
  },
  spec_corpus_html: {
    plain: "<b>6</b> videos (3 real camera, 3 game capture) cut into <b>291</b> five-second clips.",
    technical: "<b>6</b> videos (3 camera, 3 simulator) · <b>291</b> five-second clips (<i>N</i> = 291).",
  },
  spec_models_html: {
    plain:
      "<b>Qwen3-VL-Embedding 2B</b> (10 frames/clip) · <b>EmbeddingGemma 2</b> (5 frames/clip) · <b>SigLIP 2</b> (10-frame average) · <b>Qwen3-VL-Reranker 2B</b> (re-checks top 50).",
    technical:
      "<b>Qwen3-VL-Embedding 2B</b> (2048-d, 2 fps, 10 frames) · <b>EmbeddingGemma 2</b> (768-d, 1 fps, 5 frames) · <b>SigLIP 2</b> (768-d, 2 fps frame mean) · <b>Qwen3-VL-Reranker 2B</b> (top-50 cross-encoder).",
  },
  spec_vocab_key: {
    plain: "Word lists",
    technical: "Vocabularies",
  },
  spec_vocab_html: {
    plain:
      "<b>4,585</b> common tags · <b>22,985</b> objects, places, and actions · <b>118,979</b> English dictionary nouns.",
    technical:
      "<b>4,585</b> RAM++ tags · <b>22,985</b> ImageNet-21k + Places365 + Kinetics-400 · <b>118,979</b> WordNet 3.0 nouns.",
  },
  spec_eval_key: {
    plain: "Benchmarks & hardware",
    technical: "Evaluation & hardware",
  },
  spec_eval_html: {
    plain:
      'Top-5 visual accuracy checked across <b>12</b> clips (<b>60</b> tag slots/setup, <a href="https://github.com/bal-r/embedding-lens/blob/main/experiments/judgements.json">judgements.json</a>) · speed measured on Apple M3 Pro (18 GB) · <a href="https://github.com/bal-r/embedding-lens/tree/main/experiments">scripts ↗</a> · <a href="/data/results/agreement.json">agreement.json ↗</a>',
    technical:
      'Precision@5 across <b>12</b> stratified clips (<b>60</b> top-5 predictions/setup, <a href="https://github.com/bal-r/embedding-lens/blob/main/experiments/judgements.json">judgements.json</a>) · Apple M3 Pro (18 GB) · <a href="https://github.com/bal-r/embedding-lens/tree/main/experiments">scripts ↗</a> · <a href="/data/results/agreement.json">agreement.json ↗</a>',
  },
};

let currentMode = "plain";
const modeListeners = new Set();

function normalizeMode(raw) {
  const val = raw?.toLowerCase();
  return val === "technical" || val === "jargon" ? "technical" : "plain";
}

export function getCopyMode() {
  return currentMode;
}

export function pickCopy(entry, mode = currentMode) {
  if (typeof entry === "string") return entry;
  if (!entry) return "";
  return entry[mode] ?? entry.plain ?? entry.technical ?? "";
}

function applySiteCopyToDom(mode) {
  document.documentElement.dataset.copyMode = mode;
  const toggle = document.getElementById("site-mode-toggle");
  toggle?.querySelectorAll("[data-mode-btn]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.modeBtn === mode));
  });
  document.querySelectorAll("[data-copy]").forEach((el) => {
    const key = el.dataset.copy;
    if (SITE_COPY[key]) el.textContent = pickCopy(SITE_COPY[key], mode);
  });
  document.querySelectorAll("[data-copy-html]").forEach((el) => {
    const key = el.dataset.copyHtml;
    if (SITE_COPY[key]) el.innerHTML = pickCopy(SITE_COPY[key], mode);
  });
}

function syncModeInUrl(mode) {
  const params = new URLSearchParams(location.search);
  if (mode === "technical") params.set("mode", "technical");
  else params.delete("mode");
  const qs = params.toString();
  const nextHref = `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`;
  const currHref = `${location.pathname}${location.search}${location.hash}`;
  if (nextHref !== currHref) history.replaceState(null, "", nextHref);
}

export function setCopyMode(nextMode, { updateUrl = true } = {}) {
  const mode = normalizeMode(nextMode);
  currentMode = mode;
  applySiteCopyToDom(mode);
  if (updateUrl) syncModeInUrl(mode);
  modeListeners.forEach((fn) => fn(mode));
}

export function initSiteCopyMode() {
  const initial = normalizeMode(new URLSearchParams(location.search).get("mode"));
  currentMode = initial;
  applySiteCopyToDom(initial);

  document.querySelectorAll("#site-mode-toggle [data-mode-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.modeBtn !== currentMode) setCopyMode(btn.dataset.modeBtn);
    });
  });

  return {
    getMode: getCopyMode,
    setMode: setCopyMode,
    onChange: (fn) => {
      modeListeners.add(fn);
      return () => modeListeners.delete(fn);
    },
  };
}
