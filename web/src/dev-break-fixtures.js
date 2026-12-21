// DEV ONLY. Loaded from main.js behind `if (import.meta.env.DEV)`, so none of this reaches the
// production bundle. It swaps data at the network boundary (fetch of /data/* and /api/*), never
// in components, so the worst case flows through exactly the same code as the real snapshot.
//
// States (persisted as ?data=…): demo · worst · empty · one · offline
//   worst   long WordNet lemmas, 1h+ YouTube offsets, negative / tied / 0.9999 cosines, ±12σ
//           z-scores, long lane concepts, flaky live backend (health OK, every POST 503s)
//   empty   no readouts, no rerank tables, all-NaN search scores, backend down
//   one     exactly one phrase / one rerank row / one search hit / a 1-clip video
//   offline real data, live backend unreachable (status pill, free-text search, live rerank)

const MODES = ["demo", "worst", "empty", "one", "offline"];
const LABELS = { demo: "Demo", worst: "Worst case", empty: "Empty", one: "One", offline: "Offline" };

// Real entries from the 119k WordNet / 23k vocabularies (longest, hyphenated, apostrophe,
// unbroken single tokens), plus short hubs. Nothing invented.
const LONG = [
  "armenian secret army for the liberation of armenia",
  "ship-towed long-range acoustic detection system",
  "makataimeshekiakiak",
  "paul ludwig von beneckendorff und von hindenburg",
  "ox",
  "tripleurospermum tchihatchewii",
  "systeme international d'unites",
  "otorhinolaryngology",
  "passing american football (not in game)",
  "field-sequential color television system",
  "mew",
  "musculus abductor digiti minimi manus",
];

const LONG_TITLES = {
  zugspitze: "Zugspitze via Höllentalklamm–Höllentalferner–Irmerscharte klettersteig (2,962 m), icy conditions",
  wetterstein: "Obere Wettersteinspitze Nordwand-Überschreitung ohne Kommentar",
  kart: "Battaring Silver Kart Endurance Race – Kecskemét Kartingpálya heat 3 of 4",
  f16: "F-16C Viper Block 50 cold start, take-off and landing in DCS",
  assetto: "Assetto Corsa Competizione Nürburgring Nordschleife 24h, early cut",
  trex: "A bot playing the Chrome T-Rex game",
};

export function currentMode() {
  const m = new URLSearchParams(location.search).get("data");
  return MODES.includes(m) ? m : "demo";
}

function worstPhrases(list, salt) {
  if (!Array.isArray(list) || !list.length) return list;
  const out = list.map(([p, s, ...rest]) => [p, s, ...rest]);
  // Spread different failures over the visible rows instead of stacking them on row 1.
  const slots = [0, 1, 2, 4, 6, 9, 11];
  slots.forEach((slot, n) => {
    if (out[slot]) out[slot][0] = LONG[(n + salt) % LONG.length];
  });
  if (out[0]) out[0][1] = 0.9999;
  if (out[1]) out[1][1] = 0.9999; // exact tie at the top
  if (out.length > 3) out[out.length - 1][1] = -0.0412; // realistic for SigLIP / centred
  return out;
}

function transformManifest(d, mode) {
  if (mode === "worst") {
    d.videos = d.videos.map((v) => ({
      ...v,
      title: LONG_TITLES[v.id] ?? v.title,
      // A 1h+ source video with the excerpt deep inside it (YouTube times past 59:59).
      ...(v.id === "kart" ? { offset: 3600, duration: 4380 } : {}),
    }));
  }
  if (mode === "one") {
    // Last video, so corpus offsets of every other video stay aligned.
    d.videos = d.videos.map((v) => (v.id === "trex" ? { ...v, segments: 1, duration: 5, thumbnailIndex: 0 } : v));
  }
  return d;
}

function transformReadouts(d, mode) {
  if (mode === "empty") return { ...d, segments: {} };
  let salt = 0;
  for (const seg of Object.values(d.segments)) {
    salt++;
    if (mode === "worst") {
      seg.raw = worstPhrases(seg.raw, salt);
      seg.centered = worstPhrases(seg.centered, salt + 3);
      if (seg.sparse?.terms) {
        seg.sparse.terms = worstPhrases(seg.sparse.terms, salt + 5);
        seg.sparse.fit = 1;
      }
      if (seg.change) {
        seg.change.amount = 1.2346;
        seg.change.appeared = [LONG[1], LONG[2], LONG[7], ...seg.change.appeared].slice(0, 6);
        seg.change.faded = [LONG[3], ...seg.change.faded].slice(0, 6);
      }
    } else if (mode === "one") {
      seg.raw = seg.raw?.slice(0, 1);
      seg.centered = seg.centered?.slice(0, 1);
      if (seg.sparse?.terms) seg.sparse.terms = seg.sparse.terms.slice(0, 1);
      if (seg.change) {
        seg.change.appeared = seg.change.appeared.slice(0, 1);
        seg.change.faded = [];
      }
    }
  }
  return d;
}

function transformRerank(d, mode) {
  if (mode === "empty") return null; // 404 → "no precomputed table" path
  let salt = 0;
  for (const [key, rows] of Object.entries(d.segments)) {
    salt++;
    if (mode === "worst") {
      d.segments[key] = rows.map(([p, logit, from], j) => {
        if (j === 0) return [LONG[(salt + 1) % LONG.length], 0.9999, 50];
        if (j === 2) return [LONG[(salt + 7) % LONG.length], logit, 49];
        if (j === 5) return [LONG[(salt + 3) % LONG.length], -2.3141, from];
        return [p, logit, from];
      });
    } else if (mode === "one") {
      d.segments[key] = rows.slice(0, 1);
    }
  }
  if (mode === "one") d.k = 1;
  return d;
}

function transformSearch(d, mode) {
  for (const q of Object.keys(d.scores)) {
    const s = d.scores[q];
    if (mode === "empty") d.scores[q] = s.map(() => null);
    else if (mode === "one") {
      const best = s.reduce((bi, v, i) => (v !== null && v > (s[bi] ?? -Infinity) ? i : bi), 0);
      d.scores[q] = s.map((v, i) => (i === best ? 3.21 : Math.min(v ?? 0, 0.42)));
    } else if (mode === "worst") {
      d.scores[q] = s.map((v, i) => (i === 7 ? 12.38 : i === 8 ? -4.71 : v));
    }
  }
  if (mode === "worst") {
    const long = "a person in a red hardshell jacket abseiling down a frozen waterfall at dusk";
    d.queries = [...d.queries, long];
    d.scores[long] = d.scores[d.queries[0]].map((v) => (v === null ? v : -v));
  }
  return d;
}

function transformLanes(d, mode) {
  if (mode !== "worst") return d;
  const rename = { mountain: "snow-covered mountain ridge", tunnel: "railroad tunnel", snow: "ice-axe self-arrest" };
  d.concepts = d.concepts.map((c) => rename[c] ?? c);
  for (const [from, to] of Object.entries(rename)) {
    if (d.scores[from]) {
      d.scores[to] = d.scores[from];
      delete d.scores[from];
    }
  }
  return d;
}

function transformData(path, data, mode) {
  if (path === "manifest.json") return transformManifest(data, mode);
  if (/^readouts\/.+\.rerank\.json$/.test(path)) return transformRerank(data, mode);
  if (/^readouts\//.test(path)) return transformReadouts(data, mode);
  if (/^search\//.test(path)) return transformSearch(data, mode);
  if (/^lanes\//.test(path)) return transformLanes(data, mode);
  return data;
}

const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function apiResponse(pathname, mode, init) {
  if (mode === "demo") return null;
  if (mode === "worst") {
    if (pathname === "/api/health") return Promise.resolve(jsonResponse({ ok: true, features: ["readout", "score", "search", "rerank"] }));
    // Flaky backend: the request is accepted, then fails like an overloaded GPU box.
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => resolve(jsonResponse({ detail: "Service Unavailable" }, 503)), 900);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(t);
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  }
  return Promise.reject(new TypeError("Failed to fetch (dev fixture: backend offline)"));
}

function mountToggle(mode) {
  const bar = document.createElement("div");
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Dev data fixture");
  bar.style.cssText = [
    "position:fixed",
    "left:50%",
    "bottom:calc(12px + env(safe-area-inset-bottom, 0px))",
    "transform:translateX(-50%)",
    "z-index:2147483647",
    "display:flex",
    "gap:2px",
    "padding:3px",
    "border-radius:10px",
    "background:#e5e5e5",
    "box-shadow:0 1px 3px rgba(0,0,0,.25)",
    "font:500 12px/1 -apple-system,BlinkMacSystemFont,system-ui,sans-serif",
    "max-width:calc(100vw - 16px)",
    "overflow-x:auto",
  ].join(";");
  for (const m of MODES) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = LABELS[m];
    b.setAttribute("aria-pressed", String(m === mode));
    b.style.cssText = [
      "all:unset",
      "cursor:pointer",
      "white-space:nowrap",
      "padding:6px 10px",
      "border-radius:7px",
      "color:#222",
      m === mode ? "background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.18)" : "background:transparent",
    ].join(";");
    b.addEventListener("click", () => {
      const url = new URL(location.href);
      if (m === "demo") url.searchParams.delete("data");
      else url.searchParams.set("data", m);
      location.replace(url.toString());
    });
    bar.append(b);
  }
  const attach = () => document.body.append(bar);
  if (document.body) attach();
  else addEventListener("DOMContentLoaded", attach, { once: true });
}

export function installDevFixtures() {
  const mode = currentMode();
  mountToggle(mode);

  // Keep ?data= when the app rewrites the URL with its own state.
  const replace = history.replaceState.bind(history);
  history.replaceState = (state, title, url) => {
    if (url !== undefined && mode !== "demo") {
      const next = new URL(url, location.href);
      next.searchParams.set("data", mode);
      url = `${next.pathname}${next.search}${next.hash}`;
    }
    return replace(state, title, url);
  };

  if (mode === "demo") return mode;
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const href = typeof input === "string" ? input : input.url;
    const url = new URL(href, location.href);
    if (url.pathname.startsWith("/api/")) {
      const fake = apiResponse(url.pathname, mode, init);
      if (fake) return fake;
    }
    if (url.origin === location.origin && url.pathname.startsWith("/data/") && url.pathname.endsWith(".json")) {
      const r = await realFetch(input, init);
      if (!r.ok) return r;
      const path = url.pathname.slice("/data/".length);
      const out = transformData(path, await r.json(), mode);
      return out === null ? jsonResponse({ detail: "Not found" }, 404) : jsonResponse(out);
    }
    return realFetch(input, init);
  };
  return mode;
}
