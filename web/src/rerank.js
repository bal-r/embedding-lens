// Rerank: connected second-stage view inside the Workbench. Draws the top-8 slope movement
// from embedding readout to Qwen3-VL-Reranker 2B (top-50 re-sort) with exact rank delta badges.
import { getCopyMode } from "./copy-mode.js";
import { backend, formatScore, formatTime, liveRerank, loadReadouts, loadRerank, shortTitle, timeOf, youtubeSeconds } from "./data.js";
import { esc } from "./explorer.js";
import { busy, waiting } from "./wait.js";

const ROWS = 8;
// Slope rows are absolutely positioned, so their pitch follows the root font size (browser text
// size / zoom) instead of a fixed 34px that overlapping 2x text would spill out of.
const rootPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

export function createRerank(manifest, state, explorer) {
  const root = document.getElementById("rerank-root");
  const chart = document.getElementById("rerank-chart");
  const meta = document.getElementById("rerank-meta");
  const emptyBox = document.getElementById("rerank-empty-box");
  const emptyText = document.getElementById("rerank-empty");
  const liveBtn = document.getElementById("rerank-live");
  const switchTierBtn = document.getElementById("rerank-switch-tier");
  let current = null;

  async function render() {
    const key = `${state.video}:${state.index}`;
    const model = manifest.models.find((m) => m.id === state.model) || manifest.models[0];
    const video = manifest.videos.find((v) => v.id === state.video);
    const lens = model.bestLens;
    const isTech = getCopyMode() === "technical";
    const tierLabel = isTech
      ? state.tier === "large" ? "118,979 nouns" : state.tier === "medium" ? "22,985 phrases" : "4,585 tags"
      : state.tier === "large" ? "118,979 words" : state.tier === "medium" ? "22,985 words" : "4,585 tags";

    const clipTime = formatTime(timeOf(manifest, key));
    const ytNote = video?.offset ? ` (YT ${formatTime(youtubeSeconds(manifest, key))})` : "";
    const lensLabel = isTech
      ? lens === "centered" ? "mean-centred" : "raw cosine"
      : lens === "centered" ? "cleaned" : "direct";
    meta.textContent = `${isTech ? "First stage" : "Initial pass"}: ${model.label} (${lensLabel}) · ${tierLabel} · ${shortTitle(video)} ${clipTime}${ytNote}`;

    const [readouts, reranked] = await Promise.all([
      loadReadouts(state.model, state.tier),
      loadRerank(state.model, state.tier),
    ]);
    const before = readouts.segments[key]?.[lens]?.map(([p, s]) => [p, s]) ?? [];
    const after = reranked?.segments[key];
    current = { key, before };

    if (!after) {
      chart.innerHTML = "";
      root.dataset.empty = "";
      emptyBox.hidden = false;
      emptyText.textContent =
        state.tier === "small"
          ? "Precomputed top-50 reranking ships for the 23k and 119k vocabularies. Switch to 23k phrases for instant results."
          : "No precomputed rerank for this clip at this vocabulary size.";
      switchTierBtn.hidden = state.tier !== "small";
      updateLive();
      return;
    }

    delete root.dataset.empty;
    emptyBox.hidden = true;
    draw(before, after, reranked.k);
  }

  function deltaBadge(fromRank, toIndex) {
    const toRank = toIndex + 1;
    const diff = fromRank - toRank;
    if (fromRank > ROWS) {
      return { text: `+${diff} (#${fromRank})`, cls: "badge-new" };
    }
    if (diff > 0) return { text: `+${diff}`, cls: "badge-up" };
    if (diff < 0) return { text: `−${Math.abs(diff)}`, cls: "badge-down" };
    return { text: "=", cls: "badge-same" };
  }

  function draw(before, after, k) {
    const width = chart.getBoundingClientRect().width || 640;
    const em = rootPx() / 16;
    const ROW_H = Math.round(34 * em);
    const compact = width < 560 * em;
    // Never promise 8 rows when the table holds fewer (tiny k, partial exports).
    const rows = Math.max(1, Math.min(ROWS, Math.max(before.length, after.length)));
    const shownBefore = Math.min(rows, before.length);

    const firstHead = getCopyMode() === "technical" ? `Bi-encoder top ${shownBefore}` : `Initial top ${shownBefore}`;
    if (compact) {
      // Clean 2-column structured diff cards on narrow phones so zero text truncates or collides
      const rightRank = new Map(after.slice(0, rows).map(([p], i) => [p, i + 1]));
      chart.innerHTML = `
        <div class="rerank-mobile-grid">
          <div class="rerank-col">
            <div class="rerank-col-title">${firstHead}</div>
            <ol class="rerank-list">
              ${before
                .slice(0, rows)
                .map(([p], i) => {
                  const dest = rightRank.get(p);
                  const dropped = dest === undefined;
                  const diff = dropped ? null : i + 1 - dest;
                  return `<li class="${dropped ? "is-dropped" : ""}">
                    <span class="rr-rank">#${i + 1}</span>
                    <span class="rr-word" title="${esc(p)}">${esc(p)}</span>
                    <span class="rr-badge ${dropped ? "badge-drop" : diff > 0 ? "badge-up" : diff < 0 ? "badge-down" : "badge-same"}">
                      ${dropped ? "dropped" : diff > 0 ? `→ #${dest}` : diff < 0 ? `→ #${dest}` : "="}
                    </span>
                  </li>`;
                })
                .join("")}
            </ol>
          </div>
          <div class="rerank-col">
            <div class="rerank-col-title">Reranked (from top ${k})</div>
            <ol class="rerank-list">
              ${after
                .slice(0, rows)
                .map(([p, logit, from], j) => {
                  const b = deltaBadge(from, j);
                  return `<li>
                    <span class="rr-rank">#${j + 1}</span>
                    <span class="rr-word" title="${esc(p)}">${esc(p)}</span>
                    <span class="rr-badge ${b.cls}">${esc(b.text)}</span>
                    <span class="rr-logit">${formatScore(logit, 2)}</span>
                  </li>`;
                })
                .join("")}
            </ol>
          </div>
        </div>`;
      return;
    }

    // Desktop / tablet slope chart with exact rank delta badges & scores
    const leftCol = Math.min(230 * em, Math.round(width * 0.33));
    const rightCol = Math.min(285 * em, Math.round(width * 0.41));
    const x1 = leftCol;
    const x2 = width - rightCol;
    const mid = (x1 + x2) / 2;
    const height = rows * ROW_H + Math.round(44 * em);
    const y = (i) => Math.round(28 * em) + i * ROW_H;
    const deep = height - 6;

    const rightRank = new Map(after.slice(0, rows).map(([p], i) => [p, i]));
    const lines = [];
    const leftRows = [];
    const rightRows = [];

    before.slice(0, rows).forEach(([p], i) => {
      const j = rightRank.get(p);
      const kept = j !== undefined;
      const cls = kept ? (j < i ? "up" : j > i ? "down" : "same") : "out";
      const yEnd = kept ? y(j) : deep;
      lines.push(`<path class="${cls}" d="M${x1 + 6},${y(i)} C${mid},${y(i)} ${mid},${yEnd} ${x2 - 6},${yEnd}" />`);
      leftRows.push(`
        <div class="slope-item left${kept ? "" : " is-dropped"}" style="top:${y(i)}px;width:${leftCol}px">
          ${kept ? "" : '<span class="rr-badge badge-drop">dropped</span>'}
          <span class="rr-word" title="${esc(p)}">${esc(p)}</span>
          <span class="rr-rank">#${i + 1}</span>
        </div>`);
    });

    after.slice(0, rows).forEach(([p, logit, from], j) => {
      const fromTop = from <= ROWS;
      if (!fromTop) {
        lines.push(`<path class="new" d="M${x1 + 6},${deep} C${mid},${deep} ${mid},${y(j)} ${x2 - 6},${y(j)}" />`);
      }
      const b = deltaBadge(from, j);
      rightRows.push(`
        <div class="slope-item right" style="top:${y(j)}px;width:${rightCol}px">
          <span class="rr-rank">#${j + 1}</span>
          <span class="rr-word" title="${esc(p)}">${esc(p)}</span>
          <span class="rr-badge ${b.cls}">${esc(b.text)}</span>
          <span class="rr-logit">${formatScore(logit, 2)}</span>
        </div>`);
    });

    chart.innerHTML = `
      <div class="slope-stage" style="height:${height}px">
        <div class="slope-head left" style="width:${leftCol}px">${firstHead}</div>
        <div class="slope-head right" style="width:${rightCol}px">Qwen3-VL-Reranker (top ${k})</div>
        <svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Slope comparison from embedding top ${shownBefore} to reranked top ${Math.min(rows, after.length)}">
          <g class="lines">${lines.join("")}</g>
        </svg>
        ${leftRows.join("")}
        ${rightRows.join("")}
        ${k > ROWS ? `<div class="slope-foot left" style="width:${leftCol}px">candidates #${ROWS + 1}–${k}</div>` : ""}
        <div class="slope-foot right" style="width:${rightCol}px">fell out of top ${rows}</div>
      </div>`;
  }

  function updateLive() {
    liveBtn.hidden = !backend.features.includes("rerank") || !("empty" in root.dataset);
  }

  switchTierBtn?.addEventListener("click", () => {
    explorer.set({ tier: "medium" });
  });

  liveBtn.addEventListener("click", async () => {
    if (!current) return;
    const done = busy(liveBtn, "Reranking…");
    const stop = waiting(emptyText, "Scoring 50 phrases jointly with this 5-second clip…");
    try {
      const result = await liveRerank(current.key, state.model, state.tier);
      delete root.dataset.empty;
      emptyBox.hidden = true;
      draw(current.before, result.ranked, result.k);
    } catch {
      emptyText.textContent =
        "Live reranking timed out or has no cached frames on the remote server. Switch to 23k or 119k phrases to inspect the precomputed top-50 rerank.";
      switchTierBtn.hidden = false;
    } finally {
      done();
      stop();
    }
  });

  backend.listeners.add(updateLive);
  let lastWidth = 0;
  new ResizeObserver((entries) => {
    const w = Math.round(entries[0]?.contentRect?.width || 0);
    if (current && w && Math.abs(w - lastWidth) > 4) {
      lastWidth = w;
      render();
    }
  }).observe(chart);

  return { render };
}
