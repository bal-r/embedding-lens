import "./styles.css";
import { initAnalytics } from "./analytics.js";
import { createTabs, initCopyMode } from "./copy-mode.js";
import { backend, detectBackend, loadManifest } from "./data.js";
import { createExplorer } from "./explorer.js";
import { createGame } from "./game.js";
import "./lab-cards.js";
import { createLab } from "./lab.js";
import { createPlays } from "./plays.js";
import { createRerank } from "./rerank.js";
import { createSearch } from "./search.js";
import { visibleIndices } from "./segments.js";
import { parseUrlState, serializeUrlState } from "./url-state.js";

function stats(manifest) {
  const segments = manifest.videos.reduce((n, v) => n + visibleIndices(manifest, v.id).length, 0);
  const set = (name, value) =>
    document.querySelectorAll(`[data-stat="${name}"]`).forEach((el) => {
      el.textContent = value;
    });
  set("segments", segments.toLocaleString());
  set("seconds", manifest.segmentSeconds);
  set("vocab", Math.max(...manifest.tiers.map((t) => t.size)).toLocaleString());
}

function statusPill() {
  const pill = document.getElementById("status");
  const help = document.getElementById("backend-help");
  const update = (live) => {
    pill.classList.toggle("live", live);
    pill.querySelector(".status-text").textContent = live ? "Live" : "Static";
  };
  backend.listeners.add(update);
  pill.addEventListener("click", () => {
    help.hidden = false;
  });
  document.getElementById("backend-close").addEventListener("click", () => {
    help.hidden = true;
  });
  help.addEventListener("click", (e) => {
    if (e.target === help) help.hidden = true;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !help.hidden) help.hidden = true;
  });
}

async function main() {
  // Dev-only worst-case data toggle (?data=worst|empty|one|offline). Dead code in production.
  if (import.meta.env.DEV) {
    const { installDevFixtures } = await import("./dev-break-fixtures.js");
    installDevFixtures();
  }

  // 1. Fire cookieless $pageview FIRST before any history.replaceState touches location.search
  initAnalytics();

  const copyMode = initCopyMode();
  const manifest = await loadManifest();
  stats(manifest);
  statusPill();

  // 2. Restore shareable state from URL (?v=&i=&m=&l=&w=&c=&q=)
  const { state, hasPlayParams, hasQueryParam } = parseUrlState(location.search, manifest);

  const explorer = createExplorer(manifest, state);
  const rerank = createRerank(manifest, state, explorer);

  const tabs = createTabs({
    hasPlayParams,
    hasQueryParam,
    onLeaveExplore: () => explorer.stopInlinePlayer(),
    onEnterExplore: () => {
      rerank.render();
    },
  });

  const openWorkbench = (anchor) => {
    tabs.activateTab("explore", { subAnchor: anchor === "#rerank" ? "#rerank" : null });
  };

  const plays = createPlays(manifest, state, explorer, openWorkbench);

  let readyForUrlSync = false;
  const syncUrl = () => {
    if (!readyForUrlSync) return;
    const nextSearch = serializeUrlState(state, location.search);
    const nextHref = `${location.pathname}${nextSearch}${location.hash}`;
    const currHref = `${location.pathname}${location.search}${location.hash}`;
    if (nextHref !== currHref) {
      history.replaceState(null, "", nextHref);
    }
  };

  await explorer.set({});
  plays.sync();
  await rerank.render();

  const search = createSearch(manifest, state, explorer, () => syncUrl(), openWorkbench);
  createGame(manifest, explorer, openWorkbench);
  const lab = await createLab(manifest);

  copyMode.onChange((mode) => {
    plays.syncCopy(mode);
    explorer.refreshCopy(mode);
    lab.syncCopy(mode);
  });

  let searchModel = state.model;
  explorer.onChange(() => {
    plays.sync();
    if (tabs.getActiveTab() === "explore") rerank.render();
    syncUrl();
    if (searchModel !== state.model) {
      searchModel = state.model;
      search.refresh();
    }
  });

  readyForUrlSync = true;
  if (hasPlayParams || hasQueryParam) {
    syncUrl();
  }

  detectBackend();
}

main();
