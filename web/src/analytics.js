// Strictly cookieless PostHog EU analytics for embedding-lens (project 392568).
// Zero cookies, zero localStorage/sessionStorage, no person profiles, no consent banner required.

const ENDPOINT = "https://eu.i.posthog.com/i/v0/e/";
const TOKEN_RE = /^phc_[a-zA-Z0-9]+$/;
const EMAIL_RE = /[^\s@/?#&=]+@[^\s@/?#&=]+\.[a-z]{2,}/i;

export const CAMPAIGN_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ref"];
export const STATE_PARAMS = ["v", "i", "m", "l", "w"];
export const ALLOWED_URL_PARAMS = [...CAMPAIGN_PARAMS, ...STATE_PARAMS];

export const BOT_UA =
  /bot\b|bot\/|crawl|spider|slurp|headless|lighthouse|pagespeed|gtmetrix|preview|python|curl|wget|httpclient|okhttp|axios|node-fetch|phantom|puppeteer|playwright|selenium|chatgpt-user|claude-user|claude-searchbot|perplexitybot|bytespider|facebookexternalhit|embedly|bingpreview/i;

export const TRAFFIC_SOURCES = [
  { name: "chatgpt", channel: "ai", aliases: ["chatgpt.com", "chat.openai.com", "openai.com", "openai"] },
  { name: "perplexity", channel: "ai", aliases: ["perplexity.ai", "perplexity.com"] },
  { name: "claude", channel: "ai", aliases: ["claude.ai", "claude.com", "anthropic"] },
  { name: "gemini", channel: "ai", aliases: ["gemini.google.com", "bard.google.com"] },
  { name: "copilot", channel: "ai", aliases: ["copilot.microsoft.com", "copilot.cloud.microsoft", "bing-chat"] },
  { name: "you", channel: "ai", aliases: ["you.com"] },
  { name: "phind", channel: "ai", aliases: ["phind.com"] },
  { name: "deepseek", channel: "ai", aliases: ["deepseek.com", "chat.deepseek.com"] },
  { name: "kagi", channel: "ai", aliases: ["kagi.com"] },
  { name: "grok", channel: "ai", aliases: ["grok.com"] },
  { name: "mistral", channel: "ai", aliases: ["chat.mistral.ai", "lechat"] },
  { name: "google", channel: "search", aliases: ["google.com", "google.de", "google.hu", "google.at", "google.co.uk", "google.it"] },
  { name: "bing", channel: "search", aliases: ["bing.com"] },
  { name: "duckduckgo", channel: "search", aliases: ["duckduckgo.com"] },
  { name: "hackernews", channel: "social", aliases: ["news.ycombinator.com", "hackernews", "hn"] },
  { name: "reddit", channel: "social", aliases: ["reddit.com", "old.reddit.com"] },
  { name: "linkedin", channel: "social", aliases: ["linkedin.com", "lnkd.in"] },
  { name: "facebook", channel: "social", aliases: ["facebook.com", "fb.com"] },
  { name: "x", channel: "social", aliases: ["x.com", "twitter.com", "t.co"] },
  { name: "bluesky", channel: "social", aliases: ["bsky.app"] },
  { name: "github", channel: "referral", aliases: ["github.com"] },
  { name: "balta-tech", channel: "referral", aliases: ["balta-tech.com"] },
  { name: "newsletter", channel: "email", aliases: [] },
];

const AI_MEDIUMS = ["ai", "assistant", "llm"];
const KNOWN_MEDIUMS = [...AI_MEDIUMS, "organic", "referral", "social", "community", "email", "cpc", "paid"];

export function looksLikeEmail(value) {
  if (typeof value !== "string" || !value) return false;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch { /* ignore malformed escapes */ }
  return EMAIL_RE.test(decoded);
}

export function cleanParamValue(value, maxLen = 120) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, maxLen);
  return trimmed && !looksLikeEmail(trimmed) ? trimmed : undefined;
}

export function cleanCurrentUrl(href) {
  try {
    const url = new URL(href);
    const kept = new URLSearchParams();
    for (const key of ALLOWED_URL_PARAMS) {
      const val = cleanParamValue(url.searchParams.get(key));
      if (val !== undefined) kept.set(key, val);
    }
    const qs = kept.toString();
    return `${url.origin}${url.pathname}${qs ? `?${qs}` : ""}`;
  } catch {
    return undefined;
  }
}

export function cleanReferrer(referrer) {
  if (!referrer) return { $referrer: "$direct", $referring_domain: "$direct" };
  try {
    const url = new URL(referrer);
    if (!/^https?:$/i.test(url.protocol)) return { $referrer: "$direct", $referring_domain: "$direct" };
    return {
      $referrer: `${url.origin}${url.pathname}`,
      $referring_domain: url.hostname || "$direct",
    };
  } catch {
    return { $referrer: "$direct", $referring_domain: "$direct" };
  }
}

export function classifySource(value, fromHost) {
  if (!value) return undefined;
  const v = value.trim().toLowerCase();
  return TRAFFIC_SOURCES.find(({ name, aliases }) =>
    (!fromHost && name === v) ||
    aliases.some((alias) => v === alias || (alias.includes(".") && v.endsWith(`.${alias}`))),
  );
}

export function aiSource(referringHost, utmSource, refTag) {
  const match =
    classifySource(utmSource, false) ||
    classifySource(refTag, false) ||
    classifySource(referringHost, true);
  return match?.channel === "ai" ? match.name : undefined;
}

export function attribution(urlInput, referrer = "", navigationType = "navigate") {
  const url = urlInput instanceof URL ? urlInput : new URL(urlInput);
  const internal = { entry: false, traffic_source: "internal", traffic_channel: "internal" };
  if (navigationType === "reload" || navigationType === "back_forward") return internal;

  let referringHost = "";
  try {
    referringHost = referrer ? new URL(referrer).hostname.toLowerCase() : "";
  } catch { /* ignore invalid referrer */ }
  if (referringHost && referringHost === url.hostname.toLowerCase()) return internal;

  const tag = cleanParamValue(url.searchParams.get("utm_source"))?.toLowerCase();
  const ref = cleanParamValue(url.searchParams.get("ref"))?.toLowerCase();
  const medium = cleanParamValue(url.searchParams.get("utm_medium"))?.toLowerCase();
  const known = classifySource(tag, false) || classifySource(ref, false) || classifySource(referringHost, true);

  let fallback = "direct";
  if (referringHost) fallback = "other_referral";
  if (tag || medium || ref) fallback = "other_campaign";

  let channel = fallback;
  if (AI_MEDIUMS.includes(medium)) channel = "ai";
  else if (["email", "social", "community", "organic", "referral"].includes(medium)) channel = medium;
  else if (["cpc", "paid"].includes(medium)) channel = "paid";

  const ai = aiSource(referringHost, tag, ref);
  return {
    entry: true,
    traffic_source: known?.name || fallback,
    traffic_channel: known?.channel || channel,
    ...(ai && { ai_source: ai }),
    ...(medium && { traffic_medium: KNOWN_MEDIUMS.includes(medium) ? medium : "other" }),
  };
}

export function isBot(nav = typeof navigator !== "undefined" ? navigator : null) {
  if (!nav) return true;
  if (nav.webdriver === true) return true;
  const ua = nav.userAgent || "";
  const brands = nav.userAgentData?.brands?.map((b) => b.brand).join(" ") || "";
  return BOT_UA.test(ua) || BOT_UA.test(brands);
}

export function extractEntryCampaign(urlInput, isEntry) {
  if (!isEntry) return {};
  const url = urlInput instanceof URL ? urlInput : new URL(urlInput);
  const out = {};
  for (const key of CAMPAIGN_PARAMS) {
    const val = cleanParamValue(url.searchParams.get(key));
    if (val !== undefined) out[key] = val;
  }
  return out;
}

export function sanitizeProps(props = {}) {
  const out = {};
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null) continue;
    if (typeof v === "string") {
      if (!looksLikeEmail(v)) out[k] = v.slice(0, 200);
    } else if (typeof v === "number") {
      if (Number.isFinite(v)) out[k] = v;
    } else if (typeof v === "boolean") {
      out[k] = v;
    }
  }
  return out;
}

export function buildEventPayload({
  token,
  event,
  href,
  referrer = "",
  userAgent = "",
  baseAttribution,
  entryCampaign,
  props = {},
  timestamp = new Date().toISOString(),
}) {
  const url = new URL(href);
  const ref = cleanReferrer(referrer);
  return {
    api_key: token,
    event,
    timestamp,
    distinct_id: "$posthog_cookieless",
    properties: {
      $cookieless_mode: true,
      $process_person_profile: false,
      $host: url.hostname,
      $pathname: url.pathname,
      $current_url: cleanCurrentUrl(href),
      $raw_user_agent: userAgent,
      ...ref,
      site: "embedding-lens",
      ...baseAttribution,
      ...entryCampaign,
      ...sanitizeProps(props),
    },
  };
}

let session = null;

function resolveToken() {
  try {
    return (import.meta.env?.VITE_POSTHOG_TOKEN ?? "").trim();
  } catch {
    return "";
  }
}

export function initAnalytics({ token = resolveToken(), send } = {}) {
  if (typeof window === "undefined" || typeof location === "undefined") return null;
  if (!TOKEN_RE.test(token) || isBot(navigator)) {
    session = null;
    return null;
  }
  const initialUrl = new URL(location.href);
  const navType = performance.getEntriesByType?.("navigation")?.[0]?.type || "navigate";
  const referrer = document.referrer || "";
  const baseAttribution = attribution(initialUrl, referrer, navType);
  const entryCampaign = extractEntryCampaign(initialUrl, baseAttribution.entry);

  const transport = send || ((payload) => {
    void fetch(ENDPOINT, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).catch(() => {});
  });

  session = {
    token,
    referrer,
    baseAttribution,
    entryCampaign,
    transport,
  };

  track("$pageview");

  window.addEventListener("pageshow", (e) => {
    if (e.persisted && session) {
      session.baseAttribution = attribution(new URL(location.href), "", "back_forward");
      session.entryCampaign = {};
      track("$pageview");
    }
  });

  return session;
}

export function track(event, props = {}) {
  if (!session) return false;
  const payload = buildEventPayload({
    token: session.token,
    event,
    href: location.href,
    referrer: session.referrer,
    userAgent: navigator.userAgent || "",
    baseAttribution: session.baseAttribution,
    entryCampaign: session.entryCampaign,
    props,
  });
  session.transport(payload);
  return true;
}

export const trackPlayLoaded = (props) => track("play_loaded", props);
export const trackModelCompared = (props) => track("model_compared", props);
export const trackVideoClipPlayed = (props) => track("video_clip_played", props);
export const trackSearchExecuted = (props) => track("search_executed", props);
export const trackGameRoundScored = (props) => track("game_round_scored", props);
