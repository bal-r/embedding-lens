// Measured experiment cards rendered from web/public/data/results/*.json.
import { esc } from "./explorer.js";
import { bars, card, registerCard } from "./lab.js";

const METHOD_LABELS = {
  raw: "raw cosine",
  null: "null-video offset",
  prior: "phrase prior",
  zscore: "z-score",
  csls: "CSLS",
  centered: "mean-centred",
  centered_csls: "centred + CSLS",
  sparse: "sparse sum (6 terms)",
};
const TINTS = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)", "var(--faint)"];
const pct = (v) => `${Math.round(v * 100)}%`;

registerCard(async ({ loadResult, labels }) => {
  const rows = await loadResult("eyeball_score");
  if (!rows) return null;
  const models = ["qwen3vl", "siglip2", "gemma2"].filter((m) => rows.some((r) => r.model === m));
  const methods = ["raw", "centered", "centered_csls", "prior", "sparse"];
  const tiers = ["small", "", "large"];
  const get = (m, method, tier) => rows.find((r) => r.model === m && r.method === (tier ? `${method}/${tier}` : method));

  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const table = document.createElement("table");
  table.innerHTML = `<thead><tr><th>Readout</th>${models
    .map((m) => `<th>${esc(labels[m] || m)}<span class="th-sub">4.6k · 23k · 119k</span></th>`)
    .join("")}</tr></thead><tbody>${methods
    .map(
      (k) => `
    <tr><td>${esc(METHOD_LABELS[k])}</td>${models
      .map((m) => {
        const best = Math.max(...rows.filter((r) => r.model === m).map((r) => r["precision@5"]));
        return `<td>${tiers
          .map((t) => {
            const r = get(m, k, t);
            if (!r) return "–";
            const v = `${Math.round(r["precision@5"] * 100)}%`;
            return r["precision@5"] === best ? `<b class="best-val">${v}</b>` : v;
          })
          .join(" · ")}</td>`;
      })
      .join("")}</tr>`,
    )
    .join("")}</tbody>`;
  wrap.append(table);

  return card({
    title: {
      plain: "How often the top 5 tags are actually visible",
      technical: "Visible precision@5 by model, readout, and vocabulary",
    },
    takeaway: {
      plain:
        "Bigger word lists add noise on every model. Subtracting each model’s average score first holds up best once you hit 119,000 words.",
      technical:
        "Top-5 visible precision across 12 clips (60 slots per cell). Expanding from 4.6k tags to 119k nouns lowers raw cosine precision@5 on every encoder; mean-centring degrades least at 119k.",
    },
    wide: true,
    body: wrap,
  });
}, 1);

registerCard(async ({ loadResult, labels }) => {
  const result = await loadResult("rerank");
  if (!result) return null;
  const main = result.rows.filter((r) => r.k === result.k);
  const models = ["qwen3vl", "siglip2", "gemma2"].filter((m) => main.some((r) => r.model === m));
  const tiers = ["medium", "large"];
  const get = (m, t) => main.find((r) => r.model === m && r.vocab === t);
  const cell = (r) => {
    if (!r) return "–";
    const before = Math.round(r["p@5 before"] * 100);
    const after = Math.round(r["p@5 after"] * 100);
    const diff = after - before;
    const tone = diff > 0 ? "var(--good)" : diff < 0 ? "var(--c5)" : "inherit";
    return `${before}% → <b style="color:${tone}">${after}%</b> <span class="td-note">(+${diff} pp)</span>`;
  };

  const body = document.createElement("div");
  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const table = document.createElement("table");
  table.innerHTML = `<thead><tr><th>First-stage encoder</th>${tiers
    .map((t) => `<th>${t === "medium" ? "23k phrases" : "119k WordNet nouns"}</th>`)
    .join("")}</tr></thead><tbody>${models
    .map((m) => `<tr><td>${esc(labels[m] || m)}</td>${tiers.map((t) => `<td>${cell(get(m, t))}</td>`).join("")}</tr>`)
    .join("")}</tbody>`;
  wrap.append(table);
  body.append(wrap);

  const sweep = result.rows.filter((r) => r.model === "qwen3vl" && r.vocab === "medium").sort((a, b) => a.k - b.k);
  if (sweep.length > 1) {
    const note = document.createElement("p");
    note.className = "hint";
    note.innerHTML =
      `Pool sweep (${esc(labels.qwen3vl || "Qwen3-VL 2B")}, 23k): ` +
      sweep.map((r) => `k=${r.k} → ${pct(r["p@5 after"])}`).join(" · ") +
      `. M3 Pro latency at k=50: 3.2–5.3 s/clip.`;
    body.append(note);
  }

  const gains = main.map((r) => r["p@5 after"] - r["p@5 before"]);
  const mean = gains.reduce((a, b) => a + b, 0) / gains.length;
  return card({
    title: {
      plain: `Re-checking the top ${result.k} guesses (Qwen3-VL-Reranker 2B)`,
      technical: `Top-${result.k} cross-encoder reranking (Qwen3-VL-Reranker 2B)`,
    },
    takeaway: {
      plain: `Letting a second model watch the clip alongside the top 50 guesses adds +${Math.round(mean * 100)} points on average — turning noisy 119,000-word tagging on SigLIP 2 from 48% into 95% in about 4 seconds.`,
      technical: `Precision@5 before → after joint video-phrase reranking across ${gains.length} setups (mean gain +${Math.round(mean * 100)} pp). Eliminates the 119k WordNet drop on SigLIP 2 (48% → 95%).`,
    },
    wide: true,
    body,
  });
}, 2);

registerCard(async ({ loadResult }) => {
  const data = await loadResult("agreement");
  if (!data) return null;
  const body = document.createElement("div");
  body.className = "bars";
  body.innerHTML = Object.entries(data.correlations)
    .map(([name, rho]) => {
      const width = Math.abs(rho) * 50;
      const left = rho >= 0 ? 50 : 50 - width;
      const tint = rho >= 0 ? "var(--good)" : "var(--c5)";
      return `<div class="row">
        <span>${esc(name)}</span>
        <div class="track bi-track">
          <span style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%;background:${tint};transform:none"></span>
          <i class="zero-axis"></i>
        </div>
        <span class="val">${rho >= 0 ? "+" : "−"}${Math.abs(rho).toFixed(2)}</span>
      </div>`;
    })
    .join("");
  return card({
    title: {
      plain: "Which shortcut checks actually predict good tags",
      technical: "Automatic metrics vs. visible precision (Spearman r)",
    },
    takeaway: {
      plain:
        "Don’t test an auto-tagger by checking whether its tags find the same clip back — weird rare words act like barcodes without describing the scene. Whether a second model agrees matches reality.",
      technical: `Spearman correlation with precision@5 across ${data.configurations} setups. Round-trip recall@5 goes the wrong way (r = −0.60), while second-encoder agreement tracks what is on screen (+0.62).`,
    },
    body,
  });
}, 3);

registerCard(async ({ loadResult, labels }) => {
  const rows = await loadResult("geometry");
  if (!rows) return null;
  const raw = rows.filter((r) => r.method === "raw");
  const body = document.createElement("div");
  body.append(
    bars(
      raw.map((r, i) => ({ label: labels[r.model] || r.model, value: r.cross_mean, tint: TINTS[i] })),
      { max: 1, format: (v) => v.toFixed(2) },
    ),
  );
  const note = document.createElement("p");
  note.className = "hint";
  note.innerHTML = Object.entries(
    rows.reduce((acc, r) => {
      (acc[r.model] ||= []).push(`${METHOD_LABELS[r.method]} ${pct(r.hub_top)}`);
      return acc;
    }, {}),
  )
    .map(([m, parts]) => `${esc(labels[m] || m)} top-10 hub slot share: ${esc(parts.join(" · "))}`)
    .join("<br>");
  body.append(note);
  return card({
    title: {
      plain: "How crowded each model’s default scores are",
      technical: "Cross-modal cosine mean and hub share",
    },
    takeaway: {
      plain:
        "Out of the box, EmbeddingGemma 2 scores almost every clip and word as fairly close together (0.56), so a few generic short words win by default until you subtract the average.",
      technical:
        "Mean cosine across every video-phrase pair. EmbeddingGemma 2 packs clips and words into a narrow 0.56 cosine cone, letting generic hub tokens dominate until mean-centring removes the offset.",
    },
    body,
  });
}, 4);

registerCard(async ({ loadResult, labels }) => {
  const rows = await loadResult("methods");
  if (!rows) return null;
  const models = ["qwen3vl", "siglip2", "gemma2"].filter((m) => rows.some((r) => r.model === m));
  const tier = "medium";
  const at = (m, method) => rows.find((r) => r.model === m && r.vocab === tier && r.method === method);
  const methods = Object.keys(METHOD_LABELS).filter((k) => rows.some((r) => r.method === k));

  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const table = document.createElement("table");
  table.innerHTML = `<thead><tr><th>Correction (23k)</th>${models
    .map((m) => `<th>${esc(labels[m] || m)}<span class="th-sub">agree pctl · r@5</span></th>`)
    .join("")}</tr></thead>`;
  const tbody = document.createElement("tbody");
  const bestJudge = Object.fromEntries(
    models.map((m) => [m, Math.max(...methods.map((k) => at(m, k)?.judge ?? -1))]),
  );
  for (const k of methods) {
    const tr = document.createElement("tr");
    tr.innerHTML =
      `<td>${esc(METHOD_LABELS[k])}</td>` +
      models
        .map((m) => {
          const r = at(m, k);
          if (!r) return "<td>–</td>";
          const best = r.judge === bestJudge[m] ? "best" : "";
          return `<td class="${best}">${Number.isNaN(r.judge) ? "–" : r.judge.toFixed(1)} · ${pct(r["r@5"])}</td>`;
        })
        .join("");
    tbody.append(tr);
  }
  table.append(tbody);
  wrap.append(table);

  return card({
    title: {
      plain: "Common cleanup tricks: second-model agreement vs. clip lookup",
      technical: "Hub corrections: agreement vs. round-trip recall@5",
    },
    takeaway: {
      plain:
        "Popular math fixes for repetitive tags make clip-lookup tests look much higher on paper while actually picking worse labels for what is on screen.",
      technical:
        "Measured across all 291 clips at 23k phrases (second-encoder percentile · round-trip recall@5). Z-score and CSLS boost recall@5 while lowering cross-model agreement.",
    },
    wide: true,
    body: wrap,
  });
}, 5);

registerCard(async ({ loadResult, labels }) => {
  const rows = await loadResult("sparse");
  if (!rows) return null;
  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const table = document.createElement("table");
  table.innerHTML = `<thead><tr><th>Model</th><th>Readout</th><th>recall@5</th><th>redundancy</th><th>vector fit</th></tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><td>${esc(labels[r.model] || r.model)}</td><td>${esc(r["read-out"])}</td><td>${pct(r["r@5"])}</td><td>${r.redundancy.toFixed(2)}</td><td>${r.fit.toFixed(2)}</td></tr>`,
    )
    .join("")}</tbody>`;
  wrap.append(table);
  return card({
    title: {
      plain: "Top 6 matches vs. 6 non-repeating words",
      technical: "Top-k cosine vs. sparse matching pursuit",
    },
    takeaway: {
      plain:
        "Picking 6 distinct words instead of near-synonyms cuts repetition and makes clips easy to find again (70%–83%), though later picks drift off-screen.",
      technical:
        "Greedy 6-term non-negative matching pursuit in mean-centred space drops term redundancy from 0.34–0.45 to 0.03–0.08 and lifts recall@5 to 70%–83%.",
    },
    body: wrap,
  });
}, 6);

registerCard(async ({ loadResult, labels }) => {
  const rows = await loadResult("templates");
  if (!rows) return null;
  const sel = rows.filter((r) => r.method === "centered");
  const models = ["siglip2", "gemma2", "qwen3vl"].filter((m) => sel.some((r) => r.model === m));
  const templates = [...new Set(sel.map((r) => r.template))];
  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const table = document.createElement("table");
  table.innerHTML = `<thead><tr><th>Prompt template</th>${models.map((m) => `<th>${esc(labels[m] || m)}</th>`).join("")}</tr></thead><tbody>${templates
    .map(
      (t) => `
    <tr><td>${esc(t === "{}" ? "bare phrase" : t.replace("{}", "…"))}</td>${models
      .map((m) => {
        const r = sel.find((x) => x.model === m && x.template === t);
        const best = Math.max(...sel.filter((x) => x.model === m).map((x) => x["r@5"]));
        return r ? `<td class="${r["r@5"] === best ? "best" : ""}">${pct(r["r@5"])}</td>` : "<td>–</td>";
      })
      .join("")}</tr>`,
    )
    .join("")}</tbody>`;
  wrap.append(table);
  return card({
    title: {
      plain: "Does rewording tag prompts help? (4.6k words)",
      technical: "Prompt template sensitivity (4.6k tags, recall@5)",
    },
    takeaway: {
      plain:
        "Wrapping words in extra phrases (“a video of…”) barely changes results — each model’s standard default works near the top.",
      technical:
        "Mean-centred recall@5 across prompt templates. Prompt ensembling moves recall@5 by at most a few points over each encoder’s documented default.",
    },
    body: wrap,
  });
}, 7);

registerCard(async ({ loadResult, labels }) => {
  const results = await loadResult("time_arrow");
  if (!results) return null;
  const body = document.createElement("div");
  body.append(
    bars(
      results.map((r, i) => ({
        label: `${labels[r.model] || r.model} (cos ${r.reversed_cos.toFixed(3)})`,
        value: 1 - r.reversed_cos,
        tint: TINTS[i],
      })),
      {
        max: Math.max(0.05, ...results.map((r) => 1 - r.reversed_cos)),
        format: (v) => `Δ ${v.toFixed(3)}`,
      },
    ),
  );
  const shift = (r) => {
    const s = r.probe.map((p) => (p.phase === "take-off" ? p.forward - p.backward : p.backward - p.forward));
    const val = s.reduce((a, b) => a + b, 0) / s.length;
    return Math.abs(val) < 1e-6 ? 0 : val;
  };
  const note = document.createElement("p");
  note.className = "hint";
  note.innerHTML =
    "Mean directional shift along (“taking off” − “landing”) across 7 F-16 clips when frames reverse:<br>" +
    results
      .map((r) => {
        const v = shift(r);
        const sign = v > 0 ? "+" : v < 0 ? "−" : "";
        return `${esc(labels[r.model] || r.model)}: ${sign}${Math.abs(v).toFixed(4)}`;
      })
      .join(" · ");
  body.append(note);
  return card({
    title: {
      plain: "How much playing a clip backwards changes the score",
      technical: "Temporal reversal invariance (1 − cosine)",
    },
    takeaway: {
      plain:
        "Reversing a clip moves its score by under 2%. Single-clip search spots an F-16 on a runway, not whether it is landing or taking off.",
      technical:
        "Frame reversal shifts Qwen3-VL 2B by 0.018 (0.982 cosine) and EmbeddingGemma 2 by 0.019 (0.981 cosine). Frame-averaged SigLIP 2 is completely order-invariant (0.000).",
    },
    body,
  });
}, 8);

registerCard(async ({ loadResult, labels }) => {
  const results = await loadResult("residual");
  if (!results) return null;
  const body = document.createElement("div");
  body.append(
    bars(
      results.map((r, i) => ({
        label: labels[r.model] || r.model,
        value: 1 - r.video_vs_frames_cos,
        tint: TINTS[i],
      })),
      { max: Math.max(0.05, ...results.map((r) => 1 - r.video_vs_frames_cos)), format: (v) => v.toFixed(2) },
    ),
  );
  const examples = results.flatMap((r) => r.examples.map((e) => ({ ...e, model: r.model })));
  const at = (e) => e.motion.slice(0, 5).findIndex((w) => /video game|screenshot|simulator/.test(w));
  const pick = examples.filter((e) => at(e) >= 0).sort((a, b) => at(a) - at(b))[0] || examples[0];
  const words = document.createElement("div");
  words.className = "words-pair";
  words.innerHTML =
    `<div><b>${esc(pick.segment)} full clip vector</b>${esc(pick.content.slice(0, 5).join(", "))}</div>` +
    `<div><b>sequence-only residual</b>${esc(pick.motion.slice(0, 5).join(", "))}</div>`;
  body.append(words);
  return card({
    title: {
      plain: "Full video clip vs. average of its still photos",
      technical: "Clip vector vs. mean frame embedding (1 − cosine)",
    },
    takeaway: {
      plain:
        "The gap between reading a clip as video and averaging still shots isolates motion and action — strongest on Qwen3-VL 2B (0.18 vs. 0.06 on EmbeddingGemma 2).",
      technical: `Distance between native video encoding and mean frame embedding (Qwen3-VL: 0.18; Gemma 2: 0.06). Action verbs rise in the residual: ${results.map((r) => `${pct(r.action_share_residual)} vs. ${pct(r.action_share_content)} full`).join("; ")}.`,
    },
    body,
  });
}, 9);

registerCard(async ({ loadResult, labels }) => {
  const results = await loadResult("sim_real");
  if (!results) return null;
  const body = document.createElement("div");
  body.append(
    bars(
      results.flatMap((r, i) => [
        { label: `${labels[r.model] || r.model}: all 6`, value: r.auc_all, tint: TINTS[i] },
        { label: `↳ kart vs. Assetto`, value: r.auc_racing, tint: TINTS[i] },
      ]),
      { max: 1, format: (v) => v.toFixed(2) },
    ),
  );
  const best = results.reduce((a, b) => (a.auc_racing >= b.auc_racing ? a : b));
  const words = document.createElement("div");
  words.className = "words-pair";
  words.innerHTML =
    `<div><b>Sim pole (${esc(labels[best.model] || best.model)})</b>${esc(best.sim_words.slice(0, 7).join(", "))}</div>` +
    `<div><b>Camera pole</b>${esc(best.real_words.slice(0, 7).join(", "))}</div>`;
  body.append(words);
  return card({
    title: {
      plain: "Spotting real camera footage vs. video games",
      technical: "Sim-vs-camera separation (ROC AUC)",
    },
    takeaway: {
      plain:
        "A “game vs. real camera” detector looks nearly solved on mixed footage only because jets and mountains give it away. On real karting vs. a racing sim, it drops near a coin flip.",
      technical:
        "Linear probe along (“video game” − “real camera”): 0.95–0.96 ROC AUC across all 6 videos via subject nouns, dropping to 0.61 (Qwen3-VL), 0.55 (SigLIP 2), and 0.50 (Gemma 2) on karting vs. Assetto Corsa.",
    },
    body,
  });
}, 10);

registerCard(async ({ loadResult, labels }) => {
  const data = await loadResult("speed");
  if (!data) return null;
  const wrap = document.createElement("div");
  wrap.className = "table-scroll";
  const table = document.createElement("table");
  table.innerHTML = `<thead><tr><th>Model</th><th>phrases / s</th><th>4.6k</th><th>23k</th><th>119k</th><th>clips / s</th></tr></thead><tbody>${data.rows
    .map(
      (r) =>
        `<tr><td>${esc(labels[r.model] || r.model)}</td><td>${Math.round(r.phrases_per_s)}</td><td>${r.small_min.toFixed(1)} m</td><td>${r.medium_min.toFixed(1)} m</td><td>${r.large_min.toFixed(1)} m</td><td>${r.segments_per_s.toFixed(1)}</td></tr>`,
    )
    .join("")}</tbody>`;
  wrap.append(table);
  return card({
    title: {
      plain: "How fast each model indexes on a MacBook Pro",
      technical: "Indexing throughput on Apple M3 Pro (18 GB)",
    },
    takeaway: {
      plain:
        "Building a 119,000-word tag list locally on a Mac is nearly 10× faster on EmbeddingGemma 2 than Qwen3-VL 2B (5.5 min vs. 52 min), and tagging each new clip takes under 2 ms.",
      technical:
        "EmbeddingGemma 2 encodes text at 363 phrases/s vs. 38 phrases/s for Qwen3-VL 2B (5.5 min vs. 52.2 min for 119k nouns). Once cached, scoring a clip is a single matrix multiply (< 2 ms).",
    },
    body: wrap,
  });
}, 11);
