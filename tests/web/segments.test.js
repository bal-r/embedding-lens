import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { youtubeEmbedUrl, youtubeSeconds, youtubeUrl } from "../../web/src/data.js";
import { isAvailable, keyAt, visibleIndices } from "../../web/src/segments.js";

const manifest = JSON.parse(readFileSync(new URL("../../web/public/data/manifest.json", import.meta.url)));
const readouts = new URL("../../web/public/data/readouts/", import.meta.url);
const results = new URL("../../web/public/data/results/", import.meta.url);

test("withdrawn moments cannot be selected, without shifting other videos' corpus offsets", () => {
  assert.deepEqual(manifest.excludedSegments, ["zugspitze:40", "zugspitze:45"]);
  for (const key of manifest.excludedSegments) {
    assert.equal(isAvailable(manifest, key), false);
    const [video, index] = key.split(":");
    const sprite = new URL(`../../web/public/media/${video}/${index.padStart(3, "0")}.webp`, import.meta.url);
    assert.equal(existsSync(sprite), false);
    const game = new URL(`../../web/public/data/game/qwen3vl/${video}-${index.padStart(3, "0")}.bin`, import.meta.url);
    assert.equal(existsSync(game), false);
  }
  const indices = visibleIndices(manifest, "zugspitze");
  assert.deepEqual(indices.filter((i) => i >= 39 && i <= 46), [39, 41, 42, 43, 44, 46]);
  assert.equal(keyAt(manifest, 91), "wetterstein:0");
  assert.equal(keyAt(manifest, 140), "kart:0");
  assert.equal(manifest.videos.reduce((n, v) => n + visibleIndices(manifest, v.id).length, 0), 289);
});

test("every published readout and selected thumbnail has a published sprite and no excluded delta leaks", () => {
  assert.equal(existsSync(new URL("delta_qwen3vl_zugspitze.json", results)), false);
  assert.equal(existsSync(new URL("delta_gemma2_zugspitze.json", results)), false);

  for (const filename of readdirSync(readouts)) {
    const data = JSON.parse(readFileSync(new URL(filename, readouts)));
    for (const key of Object.keys(data.segments)) {
      assert.ok(isAvailable(manifest, key), `${filename}: ${key}`);
      const [video, index] = key.split(":");
      assert.ok(existsSync(new URL(`../../web/public/media/${video}/${index.padStart(3, "0")}.webp`, import.meta.url)), key);
      const prevKey = `${video}:${Number(index) - 1}`;
      if (manifest.excludedSegments.includes(prevKey)) {
        assert.equal(data.segments[key].change, undefined, `${filename}: ${key} must not diff against excluded ${prevKey}`);
      }
    }
  }
  for (const video of manifest.videos) {
    assert.ok(isAvailable(manifest, `${video.id}:${video.thumbnailIndex}`));
  }
});

test("YouTube watch and inline 5-second nocookie embed URLs include section offsets (kart +300s)", () => {
  assert.equal(youtubeSeconds(manifest, "kart:20"), 400);
  assert.equal(youtubeUrl(manifest, "kart:20"), "https://www.youtube.com/watch?v=TuOJHMUfayY&t=400s");
  assert.equal(
    youtubeEmbedUrl(manifest, "kart:20"),
    "https://www.youtube-nocookie.com/embed/TuOJHMUfayY?start=400&end=405&autoplay=1&rel=0&playsinline=1",
  );

  assert.equal(youtubeSeconds(manifest, "zugspitze:50"), 250);
  assert.equal(
    youtubeEmbedUrl(manifest, "zugspitze:50"),
    "https://www.youtube-nocookie.com/embed/8zeq6wXqP8k?start=250&end=255&autoplay=1&rel=0&playsinline=1",
  );
});
