import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { formatScore, formatTime, plural, shortTitle } from "../../web/src/data.js";

test("formatTime handles sources longer than an hour", () => {
  assert.equal(formatTime(0), "0:00");
  assert.equal(formatTime(405), "6:45");
  assert.equal(formatTime(3599), "59:59");
  assert.equal(formatTime(3600), "1:00:00");
  assert.equal(formatTime(4380), "1:13:00");
  assert.equal(formatTime(Number.NaN), "0:00");
});

test("shortTitle keeps thousands separators inside a title", () => {
  assert.equal(shortTitle({ title: "Zugspitze via Höllental, icy conditions" }), "Zugspitze via Höllental");
  assert.equal(shortTitle({ title: "Irmerscharte klettersteig (2,962 m), icy conditions" }), "Irmerscharte klettersteig (2,962 m)");
  assert.equal(shortTitle({ id: "trex" }), "trex");
});

test("plural uses Intl.PluralRules and grouped numbers", () => {
  assert.equal(plural(1, "clip"), "1 clip");
  assert.equal(plural(0, "clip"), "0 clips");
  assert.equal(plural(2, "video"), "2 videos");
  assert.equal(plural(1284, "member"), "1,284 members");
});

test("formatScore uses a typographic minus and never prints −0.000", () => {
  assert.equal(formatScore(0.6929), "0.693");
  assert.equal(formatScore(-0.0412), "−0.041");
  assert.equal(formatScore(-0.0001), "0.000");
  assert.equal(formatScore(Number.NaN), "–");
});

test("worst-case data toggle is loaded only behind import.meta.env.DEV", () => {
  const main = readFileSync(new URL("../../web/src/main.js", import.meta.url), "utf8");
  const gate = main.indexOf("if (import.meta.env.DEV)");
  const load = main.indexOf('import("./dev-break-fixtures.js")');
  assert.ok(gate > 0 && load > gate, "dev fixtures must be dynamically imported inside the DEV branch");
  assert.doesNotMatch(main, /^import .*dev-break-fixtures/m, "no static import of the dev fixtures");
});
