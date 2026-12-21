// Chart explanation mode for the #lab section only ("readable" default | "jargon").
// Pure data exports stay side-effect-free so Node unit tests can import LAB_SUBTITLE directly.

export const COPY_MODES = ["readable", "jargon"];

export const LAB_SUBTITLE = {
  readable:
    "Practical benchmarks for picking a video search or auto-tagging stack — toggle Jargon for formal metrics.",
  jargon:
    "Empirical measurements across N = 291 five-second segments, 3 bi-encoders, 1 cross-encoder reranker, and |V| ∈ {4,585, 22,985, 118,979} on Apple M3 Pro (18 GB).",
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

function applyLabCopyToDom(mode) {
  const toggle = document.getElementById("lab-mode-toggle");
  toggle?.querySelectorAll("[data-mode-btn]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.modeBtn === mode));
  });
  const sub = document.getElementById("lab-sub");
  if (sub) sub.textContent = LAB_SUBTITLE[mode];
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
  applyLabCopyToDom(mode);
  if (updateUrl) syncModeInUrl(mode);
  modeListeners.forEach((fn) => fn(mode));
}

export function initLabCopyMode() {
  const initial = normalizeMode(new URLSearchParams(location.search).get("mode"));
  currentMode = initial;
  applyLabCopyToDom(initial);

  document.querySelectorAll("#lab-mode-toggle [data-mode-btn]").forEach((btn) => {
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
