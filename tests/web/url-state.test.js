import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { buildCanonicalPlayUrl, parseUrlState, serializeUrlState } from "../../web/src/url-state.js";

const manifest = JSON.parse(readFileSync(new URL("../../web/public/data/manifest.json", import.meta.url)));

test("parseUrlState restores valid play parameters and human-readable aliases", () => {
  const parsed = parseUrlState("?v=trex&i=10&m=gemma2&l=centred&w=23k&c=1&q=sky", manifest);
  assert.deepEqual(parsed.state, {
    video: "trex",
    index: 10,
    model: "gemma2",
    lens: "centered",
    tier: "medium",
    compare: true,
    query: "sky",
  });
  assert.equal(parsed.hasPlayParams, true);
  assert.equal(parsed.hasQueryParam, true);
});

test("parseUrlState never selects excluded or out-of-range clips", () => {
  const excluded40 = parseUrlState("?v=zugspitze&i=40", manifest);
  assert.notEqual(excluded40.state.index, 40);
  assert.ok([39, 41].includes(excluded40.state.index));

  const excluded45 = parseUrlState("?v=zugspitze&i=45", manifest);
  assert.notEqual(excluded45.state.index, 45);
  assert.ok([44, 46].includes(excluded45.state.index));

  const overflow = parseUrlState("?v=trex&i=999&m=unknown&l=bogus&w=bogus", manifest);
  assert.equal(overflow.state.video, "trex");
  assert.equal(overflow.state.index, 27);
  assert.equal(overflow.state.model, "qwen3vl");
  assert.equal(overflow.state.lens, "raw");
  assert.equal(overflow.state.tier, "medium");
});

test("serializeUrlState preserves utm_* and ref while dropping ad IDs and emails", () => {
  const state = {
    video: "zugspitze",
    index: 88,
    model: "siglip2",
    lens: "raw",
    tier: "large",
    compare: false,
    query: "road",
  };
  const qs = serializeUrlState(
    state,
    "?utm_source=reddit&utm_campaign=embedding_lens_launch_2026_12&ref=hn&fbclid=abc123&utm_term=user@example.com",
  );
  const out = new URLSearchParams(qs);
  assert.equal(out.get("utm_source"), "reddit");
  assert.equal(out.get("utm_campaign"), "embedding_lens_launch_2026_12");
  assert.equal(out.get("ref"), "hn");
  assert.equal(out.get("fbclid"), null);
  assert.equal(out.get("utm_term"), null);
  assert.equal(out.get("v"), "zugspitze");
  assert.equal(out.get("i"), "88");
  assert.equal(out.get("m"), "siglip2");
  assert.equal(out.get("l"), "raw");
  assert.equal(out.get("w"), "large");
  assert.equal(out.get("q"), null);

  assert.equal(
    buildCanonicalPlayUrl({ ...state, compare: true }),
    "https://embedding-lens.balta-tech.com/?v=zugspitze&i=88&m=siglip2&l=raw&w=large&c=1#explore",
  );
});
