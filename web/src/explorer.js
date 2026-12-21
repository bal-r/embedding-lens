// Workbench: pick a video, scrub 5-second clips, play the 5s YouTube excerpt inline, inspect
// ranked phrases with proportional score bars, and compare all 3 encoders side by side.
import { trackModelCompared, trackVideoClipPlayed } from "./analytics.js";
import { getCopyMode, pickCopy } from "./copy-mode.js";
import {
  formatScore,
  formatTime,
  loadLanes,
  loadReadouts,
  shortTitle,
  spriteUrl,
  timeOf,
  youtubeEmbedUrl,
  youtubeSeconds,
  youtubeUrl,
} from "./data.js";
import { isAvailable, visibleIndices } from "./segments.js";
import { buildCanonicalPlayUrl } from "./url-state.js";

const LENS_NOTES = {
  raw: {
    plain: "Straight word-to-clip match with no extra cleanup. Best out of the box on Qwen3-VL 2B (80%) and SigLIP 2 (75%).",
    technical: "Direct cosine similarity — highest visible precision@5 on Qwen3-VL 2B (80% at 23k) and SigLIP 2 (75% at 23k).",
  },
  centered: {
    plain: "Subtracts the average clip and average word first so generic filler stops winning. Essential on EmbeddingGemma 2.",
    technical: "Mean-centred cosine subtracts average video and phrase vectors first to remove EmbeddingGemma 2’s hub bias.",
  },
  sparse: {
    plain: "Picks 6 non-repeating words that fingerprint this clip. Great for finding clips back, noisier for readable tags.",
    technical: "6-term non-negative matching pursuit on centred residuals — strong clip recall@5, noisier visible tags.",
  },
};

const LENS_TITLES = {
  raw: { plain: "Direct match", technical: "Raw cosine" },
  centered: { plain: "Cleaned match", technical: "Mean-centred" },
  sparse: { plain: "6 distinct words", technical: "Sparse sum" },
};
const TIER_LABELS = { small: "4.6k", medium: "23k", large: "119k" };
const SHORT_MODELS = { qwen3vl: "Qwen3-VL 2B", gemma2: "EmbeddingGemma 2", siglip2: "SigLIP 2" };
const SHORT_VIDEO_NAMES = {
  zugspitze: "Zugspitze",
  wetterstein: "Wetterstein",
  kart: "Battaring kart",
  f16: "DCS F-16",
  assetto: "Assetto Corsa",
  trex: "Chrome T-Rex",
};
const LANE_COUNT = 4;

// Hubs named in the published findings: short tokens that EmbeddingGemma 2's raw cone puts on top
// of unrelated clips, plus rare anchors the sparse readout leans on. A word being short is not
// enough (ice, car, jet and ski are real, visible answers).
const KNOWN_HUBS = /^(net|mew|emu|bug|hen|ewe)$|myotis|greenling|corydalis|pleurothallis|spectrograph|twitterer|intelnet|spadefoot|beggarman/;
export const isKnownHub = (phrase) => KNOWN_HUBS.test(String(phrase).toLowerCase());

export function esc(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function createExplorer(manifest, state) {
  const $ = (id) => document.getElementById(id);
  const tabs = $("video-tabs");
  const strip = $("strip");
  const labels = $("strip-labels");
  const phraseView = $("phrase-view");
  const playerWrap = $("moment-player-wrap");
  const spriteEl = $("moment-sprite");
  const playToggle = $("play-clip-toggle");
  const compareToggle = $("compare-toggle");
  const prevBtn = $("prev-clip");
  const nextBtn = $("next-clip");
  const copyBtn = $("copy-play-link");
  const listeners = new Set();

  let playingClipKey = null;

  // Compact horizontal video selector pills
  for (const video of manifest.videos) {
    const tab = document.createElement("button");
    tab.className = "video-tab";
    tab.type = "button";
    tab.role = "tab";
    tab.dataset.video = video.id;
    tab.title = `${video.title} (${video.world === "sim" ? "Sim" : "Camera"})`;
    const middle = video.thumbnailIndex ?? Math.floor(video.segments / 2);
    const label = SHORT_VIDEO_NAMES[video.id] || shortTitle(video);
    tab.innerHTML = `
      <span class="mini-thumb" style="background-image:url(${spriteUrl(`${video.id}:${middle}`)})" aria-hidden="true"></span>
      <span class="name">${esc(label)}</span>
      <span class="sub">${formatTime(video.duration)}</span>`;
    tab.addEventListener("click", () => {
      const targetIndex = video.id === state.video ? state.index : (video.thumbnailIndex ?? 0);
      set({ video: video.id, index: targetIndex });
    });
    tabs.append(tab);
  }

  // Model, readout, and vocabulary pickers
  const modelPicker = $("model-picker");
  for (const m of manifest.models) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.model = m.id;
    b.textContent = SHORT_MODELS[m.id] || m.label;
    b.title = `${m.label} (${m.kind}, ${m.dim}-d)`;
    b.addEventListener("click", () => set({ model: m.id, compare: false }));
    modelPicker.append(b);
  }

  $("lens-picker").addEventListener("click", (e) => {
    const lens = e.target.closest("button")?.dataset.lens;
    if (lens) set({ lens });
  });

  const tierPicker = $("tier-picker");
  for (const t of manifest.tiers) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.tier = t.id;
    b.textContent = TIER_LABELS[t.id] || t.id;
    b.title = `${t.size.toLocaleString()} words and phrases`;
    b.addEventListener("click", () => set({ tier: t.id }));
    tierPicker.append(b);
  }

  // Compare all 3 models toggle
  compareToggle.addEventListener("click", () => {
    const next = !state.compare;
    set({ compare: next });
    trackModelCompared({
      video: state.video,
      index: state.index,
      lens: state.lens,
      tier: state.tier,
      enabled: next,
    });
  });

  // Inline 5-second YouTube clip player toggle
  function stopInlinePlayer() {
    playingClipKey = null;
    playerWrap.hidden = true;
    playerWrap.innerHTML = "";
    spriteEl.hidden = false;
    playToggle.setAttribute("aria-pressed", "false");
    playToggle.textContent = "Play 5s clip";
  }

  function startInlinePlayer() {
    const key = `${state.video}:${state.index}`;
    playingClipKey = key;
    const src = youtubeEmbedUrl(manifest, key);
    const ytStart = youtubeSeconds(manifest, key);
    spriteEl.hidden = true;
    playerWrap.hidden = false;
    playerWrap.innerHTML = `
      <iframe
        src="${esc(src)}"
        title="5-second YouTube clip (${esc(state.video)} ${formatTime(timeOf(manifest, key))})"
        allow="autoplay; encrypted-media; picture-in-picture"
        referrerpolicy="strict-origin-when-cross-origin"
        allowfullscreen
      ></iframe>`;
    playToggle.setAttribute("aria-pressed", "true");
    playToggle.textContent = "Back to frames";
    trackVideoClipPlayed({
      video: state.video,
      index: state.index,
      youtube_start: ytStart,
    });
  }

  playToggle.addEventListener("click", () => {
    if (playingClipKey) stopInlinePlayer();
    else startInlinePlayer();
  });

  // Step buttons & keyboard scrubbing (NO animation on keyboard actions!)
  function stepClip(delta, instant = false) {
    const indices = visibleIndices(manifest, state.video);
    const current = indices.indexOf(state.index);
    if (current < 0) return;
    const nextIdx = indices[Math.max(0, Math.min(indices.length - 1, current + delta))];
    if (nextIdx !== state.index) set({ index: nextIdx }, { instant });
  }

  prevBtn.addEventListener("click", () => stepClip(-1, true));
  nextBtn.addEventListener("click", () => stepClip(1, true));

  strip.addEventListener("keydown", (e) => {
    const indices = visibleIndices(manifest, state.video);
    if (!indices.length) return;
    if (e.key === "ArrowRight") stepClip(1, true);
    else if (e.key === "ArrowLeft") stepClip(-1, true);
    else if (e.key === "Home") set({ index: indices[0] }, { instant: true });
    else if (e.key === "End") set({ index: indices[indices.length - 1] }, { instant: true });
    else return;
    e.preventDefault();
  });

  // Copy shareable link
  let copyTimer = null;
  copyBtn?.addEventListener("click", async () => {
    const shareUrl = buildCanonicalPlayUrl(state, location.origin, location.pathname, "#explore");
    try {
      await navigator.clipboard.writeText(shareUrl);
      copyBtn.textContent = "Copied link";
    } catch {
      copyBtn.textContent = "URL updated";
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyBtn.textContent = "Copy share link";
    }, 1600);
  });

  let drawnStrip = null;

  async function renderStrip({ instant = false } = {}) {
    const video = manifest.videos.find((v) => v.id === state.video);
    const [lanes, readouts] = await Promise.all([loadLanes(state.model), loadReadouts(state.model, state.tier)]);
    const key = `${state.video}:${state.model}:${state.tier}`;
    const indices = visibleIndices(manifest, video.id);
    if (drawnStrip !== key) {
      drawnStrip = key;
      strip.innerHTML = "";
      labels.innerHTML = "";
      const frames = row("frames", "Clip");
      for (const i of indices) {
        const b = document.createElement("button");
        b.className = "frame-btn";
        b.type = "button";
        b.role = "option";
        b.dataset.index = i;
        const tc = formatTime(i * manifest.segmentSeconds);
        b.title = tc;
        b.setAttribute("aria-label", `${shortTitle(video)} at ${tc}`);
        b.style.backgroundImage = `url(${spriteUrl(`${video.id}:${i}`)})`;
        b.addEventListener("click", () => set({ index: i }));
        frames.append(b);
      }
      strip.append(frames);

      const changeRow = row("lane", getCopyMode() === "technical" ? "Δ cut" : "Cut");
      const amounts = indices.map((i) => readouts.segments[`${video.id}:${i}`]?.change?.amount ?? 0);
      const peak = Math.max(...amounts) || 1;
      for (const amount of amounts) {
        const cell = document.createElement("span");
        cell.className = "lane-cell change";
        cell.style.opacity = Math.max(0.05, (amount / peak) ** 2).toFixed(2);
        changeRow.append(cell);
      }
      strip.append(changeRow);

      const start = offsetOf(manifest, video.id);
      const ranked = lanes.concepts
        .map((c) => {
          const values = indices.map((i) => lanes.scores[c][start + i]);
          return { c, values, spread: Math.max(...values) - Math.min(...values) };
        })
        .sort((a, b) => b.spread - a.spread)
        .slice(0, LANE_COUNT);
      for (const { c, values } of ranked) {
        const r = row("lane", c);
        for (const v of values) {
          const cell = document.createElement("span");
          cell.className = "lane-cell";
          cell.style.opacity = Math.max(0.05, Math.min(1, (v + 0.5) / 3)).toFixed(2);
          r.append(cell);
        }
        strip.append(r);
      }
    }

    strip.querySelectorAll(".frame-btn").forEach((b) => {
      const on = Number(b.dataset.index) === state.index;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    });

    const current = strip.querySelector(`.frame-btn[data-index="${state.index}"]`);
    if (current) {
      const target = current.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + current.clientWidth / 2;
      const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
      strip.scrollTo({ left: Math.max(0, target), behavior: instant || reduced ? "instant" : "smooth" });
      if (instant && document.activeElement?.classList.contains("frame-btn")) {
        current.focus({ preventScroll: true });
      }
    }
  }

  function row(kind, label) {
    const r = document.createElement("div");
    r.className = `strip-row ${kind}`;
    const l = document.createElement("span");
    l.className = `strip-label ${kind}`;
    l.textContent = label;
    l.title = label;
    labels.append(l);
    return r;
  }

  function extractWords(segData, lens) {
    if (!segData) return { words: [], fit: null };
    if (lens === "sparse") return { words: segData.sparse?.terms ?? [], fit: segData.sparse?.fit ?? null };
    return { words: segData[lens] ?? [], fit: null };
  }

  function renderPhraseRows(words, count = 12, { instant = false } = {}) {
    const top = words.slice(0, count);
    const mode = getCopyMode();
    if (!top.length) return `<p class="hint">No phrases exported for this clip at this word list size.</p>`;
    // Honest bars: drawn from 0 and scaled to this list's #1 score, so 0.683 vs 0.693 reads as
    // 99% vs 100%, never as a 10× gap. Negative scores draw no bar.
    const best = Math.max(...top.map(([, s]) => s));
    const fillerWord = mode === "technical" ? "hub" : "filler";
    const fillerTip = mode === "technical" ? "Hub token: lands near many unrelated clips" : "Generic word that shows up on many unrelated clips";
    return `<ol class="phrase-table${instant ? " is-instant" : ""}">
      ${top
        .map(([phrase, score], idx) => {
          const ratio = best > 0 ? Math.max(0, Math.min(1, score / best)) : 0;
          const hub = isKnownHub(phrase);
          return `<li class="phrase-row${idx < 3 ? " is-top" : ""}">
            <span class="phrase-rank">#${idx + 1}</span>
            <span class="phrase-text">${esc(phrase)}${hub ? `<span class="hub-tag" title="${fillerTip}">${fillerWord}</span>` : ""}</span>
            <span class="phrase-bar" title="${Math.round(ratio * 100)}% of the #1 score"><span style="transform:scaleX(${ratio.toFixed(3)})"></span></span>
            <span class="phrase-score">${formatScore(score)}</span>
          </li>`;
        })
        .join("")}
    </ol>`;
  }

  async function renderReadout({ instant = false } = {}) {
    const key = `${state.video}:${state.index}`;
    const video = manifest.videos.find((v) => v.id === state.video);
    const indices = visibleIndices(manifest, state.video);
    const pos = indices.indexOf(state.index);

    if (playingClipKey && playingClipKey !== key) {
      stopInlinePlayer();
    }

    spriteEl.style.backgroundImage = `url(${spriteUrl(key)})`;
    const clipStart = timeOf(manifest, key);
    const clipEnd = clipStart + manifest.segmentSeconds;
    const ytStart = youtubeSeconds(manifest, key);
    const offsetNote = video.offset ? ` · YT ${formatTime(ytStart)}` : "";
    $("moment-time").textContent = `${formatTime(clipStart)}–${formatTime(clipEnd)}${offsetNote}`;
    $("moment-yt").href = youtubeUrl(manifest, key);
    $("moment-yt").title = `Open YouTube at ${formatTime(ytStart)}`;

    prevBtn.disabled = pos <= 0;
    nextBtn.disabled = pos < 0 || pos >= indices.length - 1;

    tabs.querySelectorAll(".video-tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.video === state.video)));
    modelPicker.querySelectorAll("button").forEach((b) =>
      b.setAttribute("aria-pressed", String(!state.compare && b.dataset.model === state.model)),
    );
    compareToggle.setAttribute("aria-pressed", String(Boolean(state.compare)));
    compareToggle.textContent = state.compare ? "Single-model view" : "Compare all 3 models";

    const activeModelMeta = manifest.models.find((m) => m.id === state.model) || manifest.models[0];
    const best = activeModelMeta.bestLens;
    $("lens-picker").querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.lens === state.lens));
      b.classList.toggle("best", !state.compare && b.dataset.lens === best);
      b.title = b.dataset.lens === best ? `Highest visible precision for ${activeModelMeta.label}` : "";
    });
    tierPicker.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tier === state.tier)));

    const tierMeta = manifest.tiers.find((t) => t.id === state.tier);
    const tierCount = tierMeta ? tierMeta.size.toLocaleString() : state.tier;

    const mode = getCopyMode();
    const isTech = mode === "technical";
    const primaryData = (await loadReadouts(state.model, state.tier)).segments[key];
    const { words, fit } = extractWords(primaryData, state.lens);
    let note = pickCopy(LENS_NOTES[state.lens], mode);
    if (state.lens === "sparse" && fit !== null && !state.compare) {
      note += isTech ? ` (${Math.round(fit * 100)}% fit)` : ` Matches ${Math.round(fit * 100)}% of this clip.`;
    }
    $("lens-note").textContent = note;

    // Vector delta since the previous clip, always named after the model it belongs to
    const prevKey = `${state.video}:${state.index - 1}`;
    const prevPublic = isAvailable(manifest, prevKey);
    const change = prevPublic ? primaryData?.change : null;
    const prevTime = formatTime(clipStart - manifest.segmentSeconds);
    const deltaOwner = esc(SHORT_MODELS[state.model] || activeModelMeta.label);
    const unitWord = isTech ? "phrases" : "words";
    if (!change) {
      const why =
        state.index === 0
          ? isTech ? "Initial clip (t = 0:00)" : "First clip of video"
          : !prevPublic
            ? isTech ? "No adjacent 5 s baseline" : "No previous 5s clip"
            : isTech ? "No delta exported" : "No change data";
      $("change").innerHTML = `<span class="change-label">${deltaOwner} ${isTech ? "Δ" : "change"}</span><span class="change-none">${why}</span>`;
    } else if (!change.appeared.length && !change.faded.length) {
      const head = isTech ? `${deltaOwner} Δ since ${prevTime} · ${change.amount.toFixed(3)}` : `${deltaOwner} change since ${prevTime}`;
      $("change").innerHTML = `<span class="change-label">${head}</span><span class="change-none">Top words stayed the same</span>`;
    } else {
      const head = isTech ? `${deltaOwner} Δ since ${prevTime} · ${change.amount.toFixed(3)}` : `${deltaOwner} change since ${prevTime}`;
      $("change").innerHTML =
        `<span class="change-label">${head}</span>` +
        `<span class="change-pills">` +
        change.appeared.slice(0, 3).map((w) => `<span class="delta-pill plus">+${esc(w)}</span>`).join("") +
        change.faded.slice(0, 3).map((w) => `<span class="delta-pill minus">−${esc(w)}</span>`).join("") +
        `</span>`;
    }

    const lensTitle = pickCopy(LENS_TITLES[state.lens], mode);
    if (!state.compare) {
      $("readout-summary").innerHTML =
        `<b>${esc(activeModelMeta.label)}</b> <span class="sep">·</span> ${esc(lensTitle)} <span class="sep">·</span> ${tierCount} ${unitWord}`;
      phraseView.classList.remove("is-compare");
      phraseView.innerHTML = renderPhraseRows(words, state.lens === "sparse" ? 6 : 12, { instant });
    } else {
      $("readout-summary").innerHTML =
        `<b>${isTech ? "All 3 encoders side by side" : "All 3 models side by side"}</b> <span class="sep">·</span> ${esc(lensTitle)} <span class="sep">·</span> ${tierCount} ${unitWord}`;
      const allReadouts = await Promise.all(
        manifest.models.map(async (m) => ({
          meta: m,
          seg: (await loadReadouts(m.id, state.tier)).segments[key],
        })),
      );
      phraseView.classList.add("is-compare");
      phraseView.innerHTML = `<div class="compare-grid">
        ${allReadouts
          .map(({ meta, seg }) => {
            const extracted = extractWords(seg, state.lens);
            const isBestLens = meta.bestLens === state.lens;
            const altLens = pickCopy(LENS_TITLES[meta.bestLens], mode).toLowerCase();
            return `<div class="compare-col${meta.id === state.model ? " is-primary" : ""}">
              <div class="compare-col-head">
                <button type="button" class="compare-focus-btn" data-focus-model="${esc(meta.id)}" title="Focus ${esc(meta.label)}">
                  <b>${esc(SHORT_MODELS[meta.id] || meta.label)}</b>
                  <span>${isTech ? `${meta.dim}-d · ${esc(meta.kind)}` : esc(meta.kind)}</span>
                </button>
                <span class="compare-lens-tag${isBestLens ? " good" : " warn"}">
                  ${isBestLens ? `best: ${lensTitle.toLowerCase()}` : `best: ${altLens}`}
                </span>
              </div>
              ${renderPhraseRows(extracted.words, state.lens === "sparse" ? 6 : 8, { instant })}
            </div>`;
          })
          .join("")}
      </div>`;
      phraseView.querySelectorAll("[data-focus-model]").forEach((btn) => {
        btn.addEventListener("click", () => set({ model: btn.dataset.focusModel, compare: false }));
      });
    }
  }

  let renderToken = 0;

  async function set(patch, options = {}) {
    const token = ++renderToken;
    Object.assign(state, patch);
    const indices = visibleIndices(manifest, state.video);
    if (!indices.includes(state.index)) {
      state.index = indices.reduce((best, i) =>
        Math.abs(i - state.index) < Math.abs(best - state.index) ? i : best,
      );
    }
    await Promise.all([renderStrip(options), renderReadout(options)]);
    if (token !== renderToken) return;
    listeners.forEach((fn) => fn(state, options));
  }

  function refreshCopy() {
    const cutLabel = labels.querySelector(".strip-label.lane");
    if (cutLabel) {
      const next = getCopyMode() === "technical" ? "Δ cut" : "Cut";
      cutLabel.textContent = next;
      cutLabel.title = next;
    }
    void renderReadout({ instant: true });
  }

  return { set, onChange: (fn) => listeners.add(fn), stopInlinePlayer, refreshCopy };
}

export function offsetOf(manifest, videoId) {
  let offset = 0;
  for (const v of manifest.videos) {
    if (v.id === videoId) return offset;
    offset += v.segments;
  }
  return offset;
}
