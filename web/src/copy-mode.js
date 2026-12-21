// Dual explanation mode ("readable" default | "jargon") and single-panel tab navigation.
// Only pure data (TAB_COPY) executes at module load so Node unit tests can import it directly.

export const COPY_MODES = ["readable", "jargon"];

export const TAB_IDS = ["findings", "explore", "search", "game", "lab"];

export const TAB_COPY = {
  findings: {
    readable:
      "Video search and auto-tagging apps turn every clip into a list of numbers and match it against words. Across 289 clips, here are six ways those matches break in real products — and how a fast second-pass reranker fixes them.",
    jargon:
      "Empirical readout of 291 five-second video embeddings (Qwen3-VL-Embedding 2B, EmbeddingGemma 2, SigLIP 2) against 4.6k–119k English vocabularies, measuring cosine geometry, sparse pursuit, temporal invariance, and top-50 cross-encoder reranking.",
  },
  explore: {
    readable:
      "Open the black box behind video auto-tagging and highlight detection: pick any 5-second clip to see which words each model ranks highest, play the clip inline, or compare all three models side by side.",
    jargon:
      "Per-segment nearest vocabulary neighbours under raw cos(v, t), modality-centred cosine, and 6-term non-negative matching pursuit across 4.6k, 23k, and 119k phrase matrices, with adjacent centred Δv.",
  },
  rerank: {
    readable:
      "Fast embedding models guess from a distance; this second-pass model watches the clip together with the top 50 guesses and promotes what is genuinely on screen. This two-stage pattern makes large-dictionary video tagging reliable.",
    jargon:
      "Second-stage cross-attention re-scoring: Qwen3-VL-Reranker 2B jointly encodes the 5 s clip with each of the bi-encoder's top-50 candidates and re-orders by calibrated relevance logit.",
  },
  search: {
    readable:
      "Type a scene description to find matching 5-second moments across footage — how search works in a dashcam archive, sports library, or video editor. Notice where models nail dark tunnels yet confuse a white browser game with open sky.",
    jargon:
      "Bi-encoder text-to-video retrieval over N = 289 segments ranked by corpus-standardised z-score of cos(v_i, t_q), grouped by per-video peak (z ≥ 1σ) or global top-8.",
  },
  game: {
    readable:
      "Describe a random 5-second clip in plain words to see where human search terms land inside the model's 23,000-word vocabulary — a quick reality check before shipping raw vector search to users.",
    jargon:
      "Query-rank probe: maps up to five free-text terms into the encoder's 22,985-phrase cosine ranking (or live 118,979-noun index) and reports exact rank and percentile.",
  },
  lab: {
    readable:
      "Practical benchmarks for choosing a video search or tagging stack: visual accuracy vs. dictionary size, second-pass reranker gains, Mac indexing speed, and where single vectors miss motion direction.",
    jargon:
      "Measurements across N = 291 five-second segments, 3 bi-encoders, 1 cross-encoder reranker, and 3 vocabulary tiers (|V| ∈ {4,585, 22,985, 118,979}) on Apple M3 Pro (18 GB).",
  },
};

let currentMode = "readable";
const modeListeners = new Set();

function normalizeMode(raw) {
  return raw && raw.toLowerCase() === "jargon" ? "jargon" : "readable";
}

export function getCopyMode() {
  return currentMode;
}

export function pickCopy(entry, mode = currentMode) {
  if (typeof entry === "string") return entry;
  if (!entry) return "";
  return entry[mode] ?? entry.readable ?? entry.jargon ?? "";
}

export function onCopyModeChange(listener) {
  modeListeners.add(listener);
  return () => modeListeners.delete(listener);
}

function applyCopyToDom(mode) {
  document.documentElement.dataset.copyMode = mode;
  document.querySelectorAll("[data-mode-btn]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.modeBtn === mode));
  });
  document.querySelectorAll("[data-copy]").forEach((el) => {
    const key = el.dataset.copy;
    if (TAB_COPY[key]) el.textContent = pickCopy(TAB_COPY[key], mode);
  });
}

function syncModeInUrl(mode) {
  const params = new URLSearchParams(location.search);
  if (mode === "jargon") params.set("mode", "jargon");
  else params.delete("mode");
  const qs = params.toString();
  const nextHref = `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`;
  const currHref = `${location.pathname}${location.search}${location.hash}`;
  if (nextHref !== currHref) history.replaceState(null, "", nextHref);
}

export function setCopyMode(nextMode, { updateUrl = true } = {}) {
  const mode = normalizeMode(nextMode);
  currentMode = mode;
  applyCopyToDom(mode);
  if (updateUrl) syncModeInUrl(mode);
  modeListeners.forEach((fn) => fn(mode));
}

export function initCopyMode() {
  const initial = normalizeMode(new URLSearchParams(location.search).get("mode"));
  currentMode = initial;
  applyCopyToDom(initial);

  document.querySelectorAll("[data-mode-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.modeBtn !== currentMode) setCopyMode(btn.dataset.modeBtn);
    });
  });

  return {
    getMode: getCopyMode,
    setMode: setCopyMode,
    onChange: onCopyModeChange,
  };
}

export function resolveInitialTab(hash, { hasPlayParams = false, hasQueryParam = false } = {}) {
  const clean = (hash || "").replace(/^#/, "").toLowerCase();
  if (clean === "rerank") return { tab: "explore", subAnchor: "#rerank" };
  if (TAB_IDS.includes(clean)) return { tab: clean, subAnchor: null };
  if (hasPlayParams) return { tab: "explore", subAnchor: null };
  if (hasQueryParam) return { tab: "search", subAnchor: null };
  return { tab: "findings", subAnchor: null };
}

export function createTabs({ onLeaveExplore, onEnterExplore, hasPlayParams = false, hasQueryParam = false } = {}) {
  const tabLinks = Array.from(document.querySelectorAll('[role="tab"][data-tab]'));
  const panels = new Map(TAB_IDS.map((id) => [id, document.getElementById(id)]));
  let activeTab = null;

  function activateTab(tabId, { subAnchor = null, updateHash = true, scroll = true } = {}) {
    const target = TAB_IDS.includes(tabId) ? tabId : "findings";
    if (activeTab === "explore" && target !== "explore") {
      onLeaveExplore?.();
    }
    activeTab = target;

    for (const [id, el] of panels) {
      if (el) el.hidden = id !== target;
    }

    for (const link of tabLinks) {
      const selected = link.dataset.tab === target;
      link.setAttribute("aria-selected", String(selected));
      link.tabIndex = selected ? 0 : -1;
    }

    if (updateHash) {
      const nextHash = subAnchor || (target === "findings" ? "" : `#${target}`);
      const nextHref = `${location.pathname}${location.search}${nextHash}`;
      const currHref = `${location.pathname}${location.search}${location.hash}`;
      if (nextHref !== currHref) history.replaceState(null, "", nextHref);
    }

    if (target === "explore") {
      requestAnimationFrame(() => onEnterExplore?.());
    }

    if (scroll) {
      if (subAnchor === "#rerank") {
        const subEl = document.getElementById("rerank");
        const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
        requestAnimationFrame(() => {
          subEl?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
        });
      } else {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }
  }

  tabLinks.forEach((link, idx) => {
    link.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      activateTab(link.dataset.tab);
    });
    link.addEventListener("keydown", (e) => {
      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabLinks.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabLinks.length) % tabLinks.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabLinks.length - 1;
      if (nextIdx < 0) return;
      e.preventDefault();
      const nextLink = tabLinks[nextIdx];
      activateTab(nextLink.dataset.tab);
      nextLink.focus({ preventScroll: true });
    });
  });

  document.querySelectorAll('.brand[href="#top"], .brand[href="#findings"]').forEach((el) => {
    el.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      activateTab("findings");
    });
  });

  window.addEventListener("hashchange", () => {
    const resolved = resolveInitialTab(location.hash);
    activateTab(resolved.tab, { subAnchor: resolved.subAnchor, updateHash: false });
  });

  const initial = resolveInitialTab(location.hash, { hasPlayParams, hasQueryParam });
  activateTab(initial.tab, {
    subAnchor: initial.subAnchor,
    updateHash: false,
    scroll: Boolean(initial.subAnchor),
  });

  return {
    activateTab,
    getActiveTab: () => activeTab,
  };
}
