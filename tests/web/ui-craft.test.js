import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { TAB_COPY, TAB_IDS } from "../../web/src/copy-mode.js";
import { PLAYS } from "../../web/src/plays.js";
import { isAvailable } from "../../web/src/segments.js";

const manifest = JSON.parse(readFileSync(new URL("../../web/public/data/manifest.json", import.meta.url)));
const html = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
const css = readFileSync(new URL("../../web/src/styles.css", import.meta.url), "utf8");
const labCards = readFileSync(new URL("../../web/src/lab-cards.js", import.meta.url), "utf8");
const explorerSrc = readFileSync(new URL("../../web/src/explorer.js", import.meta.url), "utf8");

test("all 6 Finding / Play cards reference valid public clips and readouts", () => {
  assert.equal(PLAYS.length, 6);
  const validModels = new Set(manifest.models.map((m) => m.id));
  const validTiers = new Set(manifest.tiers.map((t) => t.id));
  const validLenses = new Set(["raw", "centered", "sparse"]);

  for (const play of PLAYS) {
    const { video, index, model, lens, tier } = play.patch;
    const key = `${video}:${index}`;
    assert.ok(isAvailable(manifest, key), `${play.id}: ${key} must be available`);
    assert.ok(validModels.has(model), `${play.id}: unknown model ${model}`);
    assert.ok(validTiers.has(tier), `${play.id}: unknown tier ${tier}`);
    assert.ok(validLenses.has(lens), `${play.id}: unknown lens ${lens}`);
    const readout = JSON.parse(
      readFileSync(new URL(`../../web/public/data/readouts/${model}.${tier}.json`, import.meta.url), "utf8"),
    );
    assert.ok(readout.segments[key], `${play.id}: missing readout segment ${key}`);
  }
});

test("HTML preserves all section anchors and obeys mobile-native & anti-LLM rules", () => {
  for (const id of ["findings", "explore", "rerank", "search", "game", "lab"]) {
    assert.match(html, new RegExp(`id="${id}"`), `missing #${id} anchor`);
  }
  assert.match(html, /viewport-fit=cover,\s*interactive-widget=resizes-content/);
  assert.match(html, /name="theme-color"\s+media="\(prefers-color-scheme:\s*light\)"/);
  assert.match(html, /name="theme-color"\s+media="\(prefers-color-scheme:\s*dark\)"/);
  assert.doesNotMatch(html, /user-scalable=no|maximum-scale=1/i);
  assert.doesNotMatch(html, /Instrument\+Serif|Instrument Serif/);
  assert.doesNotMatch(html, /class="eyebrow"/);
});

test("CSS gates every :hover inside @media (hover: hover) and (pointer: fine) and avoids banned transitions", () => {
  const hoverMediaStart = css.indexOf("@media (hover: hover) and (pointer: fine)");
  assert.ok(hoverMediaStart > 0, "missing @media (hover: hover) and (pointer: fine) block");

  // Extract the hover block by matching braces and assert zero :hover outside it
  let depth = 0;
  let blockStart = -1;
  let blockEnd = -1;
  for (let i = hoverMediaStart; i < css.length; i++) {
    if (css[i] === "{") {
      if (depth === 0) blockStart = i;
      depth++;
    } else if (css[i] === "}") {
      depth--;
      if (depth === 0) {
        blockEnd = i + 1;
        break;
      }
    }
  }
  const outsideHover = css.slice(0, hoverMediaStart) + css.slice(blockEnd);
  assert.doesNotMatch(outsideHover, /:hover\b/, "found ungated :hover rule outside @media (hover: hover) and (pointer: fine)");

  assert.doesNotMatch(css, /transition\s*:\s*all\b/i);
  assert.doesNotMatch(css, /scaleX\(0\)|scale\(0\)/);
  assert.match(css, /tabular-nums/);
  assert.match(css, /touch-action:\s*manipulation/);
  assert.match(css, /touch-action:\s*pan-x/);
  assert.match(css, /overscroll-behavior-x:\s*contain/);
  assert.match(css, /env\(safe-area-inset-top/);
});

test("every tab has both readable and jargon copy, and disclaimers stay out of scientific views", () => {
  for (const id of [...TAB_IDS, "rerank"]) {
    assert.ok(TAB_COPY[id]?.readable?.trim().length > 20, `${id}: missing readable copy`);
    assert.ok(TAB_COPY[id]?.jargon?.trim().length > 20, `${id}: missing jargon copy`);
    assert.notEqual(TAB_COPY[id].readable, TAB_COPY[id].jargon, `${id}: readable and jargon must differ`);
  }
  const banned = /withheld from public|one AI annotator|same annotator prompt|at the cost of off-screen|withheld from the public demo/i;
  assert.doesNotMatch(html, banned, "found disclaimer text in index.html");
  assert.doesNotMatch(labCards, banned, "found disclaimer text in lab-cards.js");
  assert.doesNotMatch(explorerSrc, banned, "found disclaimer text in explorer.js");
  assert.match(html, /id="copy-mode-toggle"/);
  assert.match(html, /data-mode-btn="readable"/);
  assert.match(html, /data-mode-btn="jargon"/);
});
