import assert from "node:assert/strict";
import test from "node:test";
import {
  attribution,
  buildEventPayload,
  cleanCurrentUrl,
  cleanReferrer,
  extractEntryCampaign,
  isBot,
} from "../../web/src/analytics.js";

test("cookieless event payload isolates embedding-lens from balta-tech.com funnels and omits persistent IDs", () => {
  const href =
    "https://embedding-lens.balta-tech.com/?utm_source=reddit&utm_medium=community&utm_campaign=embedding_lens_launch_2026_12&v=trex&i=10&m=gemma2&l=raw&w=medium&q=private+query&gclid=123#explore";
  const referrer = "https://www.reddit.com/r/computervision/comments/abc/post/?rdt=999#top";
  const baseAttribution = attribution(href, referrer, "navigate");
  const entryCampaign = extractEntryCampaign(href, baseAttribution.entry);

  const payload = buildEventPayload({
    token: "phc_testToken123",
    event: "$pageview",
    href,
    referrer,
    userAgent: "Mozilla/5.0",
    baseAttribution,
    entryCampaign,
  });

  assert.equal(payload.distinct_id, "$posthog_cookieless");
  assert.equal(payload.properties.$cookieless_mode, true);
  assert.equal(payload.properties.$process_person_profile, false);
  assert.equal(payload.properties.$host, "embedding-lens.balta-tech.com");
  assert.notEqual(payload.properties.$host, "balta-tech.com");
  assert.equal(payload.properties.site, "embedding-lens");
  assert.equal(payload.properties.$device_id, undefined);
  assert.equal(payload.properties.$session_id, undefined);
  assert.equal(payload.properties.$window_id, undefined);
  assert.equal(payload.properties.$referrer, "https://www.reddit.com/r/computervision/comments/abc/post/");
  assert.equal(payload.properties.$referring_domain, "www.reddit.com");
  assert.equal(
    payload.properties.$current_url,
    "https://embedding-lens.balta-tech.com/?utm_source=reddit&utm_medium=community&utm_campaign=embedding_lens_launch_2026_12&v=trex&i=10&m=gemma2&l=raw&w=medium",
  );
  assert.equal(payload.properties.entry, true);
  assert.equal(payload.properties.traffic_source, "reddit");
  assert.equal(payload.properties.utm_campaign, "embedding_lens_launch_2026_12");
});

test("AI answer engines and HN referrals classify cleanly, while reloads mark entry=false", () => {
  const aiVisit = attribution(
    "https://embedding-lens.balta-tech.com/",
    "https://chatgpt.com/c/12345?prompt=secret",
    "navigate",
  );
  assert.equal(aiVisit.entry, true);
  assert.equal(aiVisit.ai_source, "chatgpt");
  assert.equal(aiVisit.traffic_channel, "ai");

  const hnVisit = attribution(
    "https://embedding-lens.balta-tech.com/?ref=hn",
    "https://news.ycombinator.com/item?id=42",
    "navigate",
  );
  assert.equal(hnVisit.entry, true);
  assert.equal(hnVisit.traffic_source, "hackernews");

  const reloadVisit = attribution(
    "https://embedding-lens.balta-tech.com/?utm_source=reddit",
    "https://www.reddit.com/",
    "reload",
  );
  assert.equal(reloadVisit.entry, false);
  assert.deepEqual(extractEntryCampaign("https://embedding-lens.balta-tech.com/?utm_source=reddit", reloadVisit.entry), {});
});

test("cleanCurrentUrl, cleanReferrer, and isBot strip PII and block automation", () => {
  assert.equal(
    cleanCurrentUrl("https://embedding-lens.balta-tech.com/?ref=alice@example.com&v=f16&i=30&fbclid=xyz"),
    "https://embedding-lens.balta-tech.com/?v=f16&i=30",
  );
  assert.deepEqual(cleanReferrer(""), { $referrer: "$direct", $referring_domain: "$direct" });
  assert.equal(isBot({ webdriver: true, userAgent: "Mozilla/5.0" }), true);
  assert.equal(isBot({ webdriver: false, userAgent: "Mozilla/5.0 (compatible; Claude-SearchBot/1.0)" }), true);
  assert.equal(
    isBot({ webdriver: false, userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36" }),
    false,
  );
});
