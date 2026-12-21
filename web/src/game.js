// Beat the vector: write up to 5 words for a clip, inspect exact vocabulary ranks in tabular-nums,
// compare against the model's top hubs, or open the round's clip straight in the Workbench.
import { trackGameRoundScored } from "./analytics.js";
import { getCopyMode } from "./copy-mode.js";
import { backend, formatTime, liveScore, loadGameRanks, loadGameVocab, loadReadouts, shortTitle, spriteUrl, timeOf } from "./data.js";
import { esc, isKnownHub } from "./explorer.js";
import { isAvailable } from "./segments.js";
import { busy, waiting } from "./wait.js";

const ROUNDS = 5;
const MAX_WORDS = 5;
const SHORT_MODELS = { qwen3vl: "Qwen3-VL 2B", gemma2: "EmbeddingGemma 2", siglip2: "SigLIP 2" };

function shuffle(items) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function variants(word) {
  const w = word.trim().toLowerCase().replace(/\s+/g, " ");
  const forms = [w, w.replace(/-/g, " "), w.replace(/ /g, "-"), w.replace(/[- ]/g, "")];
  for (const f of [...forms]) {
    if (f.endsWith("ies")) forms.push(`${f.slice(0, -3)}y`);
    if (f.endsWith("es")) forms.push(f.slice(0, -2));
    if (f.endsWith("s")) forms.push(f.slice(0, -1));
    if (f.endsWith("e")) forms.push(f.slice(0, -1)); // British spellings: "ice axe" → WordNet "ice ax"
  }
  return [...new Set(forms)];
}

function distance(a, b, limit) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, row[j]);
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length];
}

function closest(word, vocab, n = 3) {
  const w = word.trim().toLowerCase();
  const limit = w.length < 5 ? 1 : 2;
  const scored = [];
  for (const v of vocab) {
    if (v.startsWith(w)) scored.push([v.length - w.length - 100, v]);
    else if (Math.abs(v.length - w.length) <= limit) {
      const d = distance(w, v, limit);
      if (d <= limit) scored.push([d, v]);
    }
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, n).map(([, v]) => v);
}

const isHubLike = isKnownHub;

export function createGame(manifest, explorer) {
  const root = document.getElementById("game-root");
  const modelPicker = document.getElementById("game-model-picker");
  let activeModel = manifest.defaultModel;
  let game = null;

  for (const m of manifest.models) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.model = m.id;
    b.textContent = SHORT_MODELS[m.id] || m.label;
    b.addEventListener("click", () => {
      if (activeModel === m.id) return;
      activeModel = m.id;
      syncModelButtons();
      start({ preserveRounds: Boolean(game && game.round < ROUNDS && !game.revealed) });
    });
    modelPicker.append(b);
  }

  function syncModelButtons() {
    modelPicker.querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.model === activeModel));
    });
  }

  async function start({ preserveRounds = false } = {}) {
    syncModelButtons();
    const [baseVocab, modelVocab, readouts] = await Promise.all([
      loadGameVocab(manifest.defaultModel),
      loadGameVocab(activeModel),
      loadReadouts(activeModel, "medium"),
    ]);
    const vocabList = (modelVocab || baseVocab)?.vocab ?? [];
    const index = new Map(vocabList.map((w, i) => [w, i]));
    const pool = manifest.videos.flatMap((v) =>
      Array.from({ length: v.segments - 2 }, (_, i) => `${v.id}:${i + 1}`)
        .filter((k) => isAvailable(manifest, k) && readouts.segments[k]?.change?.appeared?.length !== 0),
    );
    const rounds = preserveRounds && game?.rounds ? game.rounds : shuffle(pool).slice(0, ROUNDS);
    const round = preserveRounds && game ? game.round : 0;
    const total = preserveRounds && game ? game.total : 0;
    const savedWords = preserveRounds && game ? [...game.words] : [];

    game = {
      rounds,
      round,
      total,
      words: savedWords,
      revealed: false,
      hasOfflineTable: Boolean(modelVocab),
      vocabList,
      index,
      readouts,
    };
    renderRound({ restoreChips: savedWords.length > 0 });
  }

  function openRoundInWorkbench(key) {
    const [vid, idx] = key.split(":");
    const modelMeta = manifest.models.find((m) => m.id === activeModel) || manifest.models[0];
    explorer.set({ video: vid, index: Number(idx), model: activeModel, lens: modelMeta.bestLens, tier: "medium", compare: false });
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("explore")?.scrollIntoView({ behavior: reduced ? "instant" : "smooth", block: "start" });
  }

  function modeDescription() {
    const isTech = getCopyMode() === "technical";
    const modelLabel = manifest.models.find((m) => m.id === activeModel)?.label ?? activeModel;
    if (backend.live) return `${modelLabel} · ${isTech ? "118,979-noun index" : "118,979-word list"} (live)`;
    if (game.hasOfflineTable) return `${modelLabel} · ${game.vocabList.length.toLocaleString()}${isTech ? "-phrase index" : "-word list"}`;
    return `${modelLabel} · ${isTech ? "top-24 readout" : "top 24 words"}`;
  }

  function renderRound({ restoreChips = false } = {}) {
    if (game.round >= ROUNDS) return renderFinal();
    const key = game.rounds[game.round];
    if (!restoreChips) game.words = [];
    game.revealed = false;
    const video = manifest.videos.find((v) => v.id === key.split(":")[0]);
    const clipTime = formatTime(timeOf(manifest, key));

    root.innerHTML = `
      <div class="game-media-col">
        <div class="game-head">
          <span>Round ${game.round + 1} of ${ROUNDS}</span>
          <span class="game-score">${Math.round(game.total)} pts</span>
        </div>
        <div class="game-frame"><div class="sprite" style="background-image:url(${spriteUrl(key)})"></div></div>
        <div class="game-clip-bar">
          <span class="hint" title="${esc(video.title)}">${esc(shortTitle(video))} · ${clipTime}</span>
          <button type="button" class="btn small ghost" id="game-open-workbench">Open clip in workbench</button>
        </div>
      </div>
      <div class="game-play-col">
        <div class="game-input-head">
          <label class="control-label" for="game-input">Your guesses (up to ${MAX_WORDS})</label>
          <span class="game-mode-note" id="game-mode-note">${esc(modeDescription())}</span>
        </div>
        <div class="word-entry" id="word-entry">
          <input
            id="game-input"
            placeholder="type a word or phrase, press Enter"
            autocomplete="off"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="done"
          />
        </div>
        <p class="suggest" id="game-suggest" hidden></p>
        <div class="game-actions">
          <button class="btn primary" id="reveal" type="button" disabled>Score guesses</button>
          <button class="btn ghost" id="skip" type="button">Skip clip</button>
        </div>
        <div id="game-result"></div>
      </div>`;

    const input = root.querySelector("#game-input");
    let timer;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(() => suggest(input.value), 140);
    });
    input.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === ",") && input.value.trim()) {
        e.preventDefault();
        addWord(input.value);
        input.value = "";
        suggest("");
      } else if (e.key === "Backspace" && !input.value && game.words.length) {
        game.words.pop();
        renderChips();
      }
    });

    root.querySelector("#reveal").addEventListener("click", () => {
      if (input.value.trim()) {
        addWord(input.value);
        input.value = "";
      }
      if (game.words.length) reveal(key);
    });
    root.querySelector("#skip").addEventListener("click", () => {
      game.round++;
      renderRound();
    });
    root.querySelector("#game-open-workbench").addEventListener("click", () => openRoundInWorkbench(key));

    if (restoreChips) renderChips();
  }

  function suggest(value) {
    const el = root.querySelector("#game-suggest");
    if (!el) return;
    const known = (w) => variants(w).some((f) => game.index.has(f));
    if (backend.live || !game.hasOfflineTable || value.trim().length < 3 || known(value)) {
      el.hidden = true;
      return;
    }
    const options = closest(value, game.vocabList);
    el.hidden = false;
    el.innerHTML = options.length
      ? `Not in the 23k offline vocabulary. Nearest entries: ${options.map((o) => `<button type="button" class="chip" data-suggest="${esc(o)}">${esc(o)}</button>`).join("")}`
      : "Not in the 23k offline vocabulary (live mode scores arbitrary words).";
    el.querySelectorAll("button[data-suggest]").forEach((b) =>
      b.addEventListener("click", () => {
        const input = root.querySelector("#game-input");
        addWord(b.dataset.suggest);
        input.value = "";
        el.hidden = true;
        input.focus();
      }),
    );
  }

  function addWord(raw) {
    const w = raw.trim().toLowerCase().replace(/,$/, "");
    if (!w || game.words.includes(w) || game.words.length >= MAX_WORDS) return;
    game.words.push(w);
    renderChips();
  }

  function renderChips() {
    const entry = root.querySelector("#word-entry");
    if (!entry) return;
    entry.querySelectorAll(".word-chip").forEach((c) => c.remove());
    const input = entry.querySelector("input");
    game.words.forEach((w, i) => {
      const chip = document.createElement("span");
      chip.className = "word-chip";
      chip.innerHTML = `<span>${esc(w)}</span><button type="button" aria-label="Remove ${esc(w)}">×</button>`;
      chip.querySelector("button").addEventListener("click", () => {
        game.words.splice(i, 1);
        renderChips();
      });
      entry.insertBefore(chip, input);
    });
    input.disabled = game.words.length >= MAX_WORDS;
    root.querySelector("#reveal").disabled = game.words.length === 0;
  }

  async function score(key) {
    if (backend.live) {
      try {
        const r = await liveScore(key, game.words, activeModel);
        return {
          size: r.vocabulary_size,
          live: true,
          partial: false,
          words: r.words.map((w) => ({ phrase: w.phrase, rank: w.rank, percentile: w.percentile })),
        };
      } catch { /* fall back to offline tables */ }
    }

    if (game.hasOfflineTable) {
      const size = game.vocabList.length;
      const ranks = await loadGameRanks(activeModel, key);
      return {
        size,
        live: false,
        partial: false,
        words: game.words.map((w) => {
          const i = variants(w).map((f) => game.index.get(f)).find((x) => x !== undefined);
          if (i === undefined) return { phrase: w, rank: null, percentile: null };
          const rank = ranks[i];
          return { phrase: w, rank, percentile: 100 * (1 - (rank - 1) / size) };
        }),
      };
    }

    // Offline fallback for non-default models: exact match against exported top-24 readout
    const modelMeta = manifest.models.find((m) => m.id === activeModel) || manifest.models[0];
    const seg = game.readouts.segments[key];
    const top24 = seg?.[modelMeta.bestLens] ?? [];
    const size = 22985;
    return {
      size,
      live: false,
      partial: true,
      words: game.words.map((w) => {
        const forms = new Set(variants(w));
        const pos = top24.findIndex(([p]) => forms.has(p.toLowerCase()));
        if (pos < 0) return { phrase: w, rank: null, percentile: null };
        const rank = pos + 1;
        return { phrase: w, rank, percentile: 100 * (1 - (rank - 1) / size) };
      }),
    };
  }

  async function reveal(key) {
    game.revealed = true;
    const button = root.querySelector("#reveal");
    const skipBtn = root.querySelector("#skip");
    root.querySelector("#game-input").disabled = true;
    root.querySelector("#game-suggest").hidden = true;
    root.querySelectorAll(".word-chip button").forEach((b) => {
      b.hidden = true;
    });
    if (skipBtn) skipBtn.hidden = true;

    let result;
    if (backend.live) {
      const done = busy(button, "Ranking…");
      const out = root.querySelector("#game-result");
      out.innerHTML = '<p class="hint"></p>';
      waiting(out.firstChild, `Ranking guesses against 118,979 phrases…`);
      result = await score(key);
      done();
    } else {
      result = await score(key);
    }
    button.disabled = true;
    if (backend.live && !result.live) {
      const note = root.querySelector("#game-mode-note");
      if (note) note.textContent = `Live server did not answer, so these ranks come from the offline ${result.partial ? "top-24 readout" : `${result.size.toLocaleString()}-phrase table`}.`;
    }

    const modelMeta = manifest.models.find((m) => m.id === activeModel) || manifest.models[0];
    const bestLens = modelMeta.bestLens;
    const known = result.words.filter((w) => w.percentile !== null).map((w) => w.percentile).sort((a, b) => b - a);
    const best = known.slice(0, 3);
    const points = best.length ? best.reduce((a, b) => a + b, 0) / 3 : 0;
    game.total += points;

    const topPairs = (game.readouts.segments[key]?.[bestLens] ?? []).slice(0, 8);
    const guessedForms = new Set(game.words.flatMap((w) => variants(w)));

    const [vid, idx] = key.split(":");
    trackGameRoundScored({
      model: activeModel,
      video: vid,
      index: Number(idx),
      guess_count: game.words.length,
      matched_count: known.length,
      round_points: Math.round(points),
      live: result.live,
    });

    root.querySelector("#game-result").innerHTML = `
      <div class="verdicts">
        ${result.words
          .map((w) => {
            if (w.percentile === null) {
              return `<div class="verdict unknown">
                <span class="verdict-word">${esc(w.phrase)}</span>
                <div class="bar"></div>
                <span class="num">${result.partial ? "outside top 24" : "not in vocab"}</span>
              </div>`;
            }
            const fill = Math.max(0.04, w.percentile / 100);
            return `<div class="verdict${w.rank <= 25 ? " is-hit" : ""}">
              <span class="verdict-word">${esc(w.phrase)}</span>
              <div class="bar"><span style="transform:scaleX(${fill.toFixed(3)})"></span></div>
              <span class="num">#${w.rank.toLocaleString()} / ${result.size.toLocaleString()} <em>(${topPct(w.rank, result.size)})</em></span>
            </div>`;
          })
          .join("")}
      </div>
      <p class="hint">
        Scored by <b>${esc(modelMeta.label)}</b>${getCopyMode() === "technical" ? ` (${bestLens === "centered" ? "mean-centred" : "raw"})${result.live ? " · live 119k index" : result.partial ? " · offline top-24 check" : " · 23k index"}` : ""}.
        Round score: <b>${Math.round(points)} / 100</b>.
      </p>
      <div class="model-says">
        <h4>${esc(SHORT_MODELS[activeModel] || modelMeta.label)} top 8 ${getCopyMode() === "technical" ? "phrases" : "words"}</h4>
        <div class="chips">
          ${topPairs
            .map(([p, s], rIdx) => {
              const hit = guessedForms.has(p.toLowerCase());
              const hub = !hit && isHubLike(p);
              const tagText = getCopyMode() === "technical" ? "hub" : "filler";
              return `<span class="chip model-word${hit ? " is-hit" : ""}${hub ? " is-hub" : ""}" title="Rank #${rIdx + 1}, score ${s.toFixed(3)}">
                <span class="mw-rank">#${rIdx + 1}</span>
                <span>${esc(p)}</span>
                ${hit ? '<b class="mw-tag">hit</b>' : hub ? `<i class="mw-tag">${tagText}</i>` : `<span class="mw-cos">${s.toFixed(2)}</span>`}
              </span>`;
            })
            .join("")}
        </div>
      </div>
      <div class="game-actions">
        <button class="btn primary" id="next" type="button">${game.round + 1 < ROUNDS ? "Next clip" : "View total"} →</button>
      </div>`;

    root.querySelector(".game-score").textContent = `${Math.round(game.total)} pts`;
    root.querySelector("#next").addEventListener("click", () => {
      game.round++;
      renderRound();
    });
  }

  function renderFinal() {
    const avg = game.total / ROUNDS;
    const verdict =
      avg > 90
        ? "Your guesses landed inside the top percentile of the model's vector neighbourhood."
        : avg > 75
        ? "Strong overlap with the encoder's nearest phrases across most clips."
        : avg > 50
        ? "Partial overlap: plain human nouns often lose out to specific taxonomic or hub tokens."
        : "Wide gap between human labels and this encoder's nearest vector neighbours.";
    root.innerHTML = `
      <div class="game-final" style="grid-column:1/-1">
        <p class="final-label">5-round total (${esc(SHORT_MODELS[activeModel] || activeModel)})</p>
        <div class="big">${Math.round(game.total)}<span> / ${ROUNDS * 100}</span></div>
        <p class="section-sub">${esc(verdict)}</p>
        <div class="game-actions" style="justify-content:center">
          <button class="btn primary" id="again" type="button">Play 5 new clips</button>
        </div>
      </div>`;
    root.querySelector("#again").addEventListener("click", () => start());
  }

  function refreshCopy() {
    const note = root.querySelector("#game-mode-note");
    if (note && game) note.textContent = modeDescription();
  }

  backend.listeners.add(refreshCopy);

  start();
  return { restart: () => start(), refreshCopy };
}

function topPct(rank, size) {
  const p = (100 * rank) / size;
  return p < 1 ? `top ${p.toFixed(2)}%` : `top ${Math.round(p)}%`;
}
