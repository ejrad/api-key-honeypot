/**
 * Passive, strictly legal request fingerprinting for honeypot research.
 * Extracts only metadata already present on the incoming HTTP request and
 * Cloudflare's `request.cf` object (no active probing, no client-side payloads).
 */

/**
 * Compute a short deterministic FNV-1a hex digest for a string.
 * Synchronous so it works identically in Workers, Node, and tests.
 * @param {string} input
 * @returns {string}
 */
export function fnv1aHex(input) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/**
 * Extract passive TLS, HTTP, and edge metadata from Cloudflare's `request.cf`.
 * @param {Record<string, any> | undefined | null} cf
 * @returns {Record<string, any> | null}
 */
export function extractCfMetadata(cf) {
  if (!cf || typeof cf !== "object") return null;
  const out = {};
  const scalarKeys = [
    "colo",
    "region",
    "timezone",
    "httpProtocol",
    "tlsVersion",
    "tlsCipher",
    "tlsClientExtensionsSha1",
    "tlsClientHelloLength",
  ];
  for (const k of scalarKeys) {
    if (cf[k] !== undefined && cf[k] !== null && cf[k] !== "") {
      out[k] = cf[k];
    }
  }
  if (cf.botManagement && typeof cf.botManagement === "object") {
    const bm = {};
    if (cf.botManagement.ja3Hash) bm.ja3Hash = cf.botManagement.ja3Hash;
    if (cf.botManagement.ja4) bm.ja4 = cf.botManagement.ja4;
    if (typeof cf.botManagement.score === "number") bm.score = cf.botManagement.score;
    if (Object.keys(bm).length > 0) out.botManagement = bm;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Extract sorted tool names and a deterministic hash from a chat/responses body.
 * @param {Record<string, any> | null | undefined} json
 * @returns {{ count: number, hash: string, sample: string[] } | null}
 */
export function extractToolSignature(json) {
  if (!Array.isArray(json?.tools) || json.tools.length === 0) return null;
  const names = [];
  for (const t of json.tools) {
    const name = t?.function?.name || t?.name;
    if (typeof name === "string" && name) names.push(name);
  }
  if (names.length === 0) return { count: json.tools.length, hash: "unnamed", sample: [] };
  const sorted = [...new Set(names)].sort();
  return {
    count: json.tools.length,
    hash: fnv1aHex(sorted.join(",")),
    sample: sorted.slice(0, 12),
  };
}

/**
 * Build a passive client/harness fingerprint from headers and parsed body.
 * @param {Headers | Record<string, string>} headers
 * @param {Record<string, string>} headersObj Lowercase-keyed header map
 * @param {Record<string, any> | null | undefined} parsedJson
 * @returns {Record<string, any>}
 */
export function extractPassiveFingerprint(headers, headersObj = {}, parsedJson = null) {
  const headerOrder =
    headers && typeof headers.keys === "function"
      ? Array.from(headers.keys())
      : Object.keys(headersObj);

  const fp = {
    header_order_hash: fnv1aHex(headerOrder.join(",").toLowerCase()),
    header_count: headerOrder.length,
  };

  // SDK / runtime headers (OpenAI Stainless SDK, Codex, OpenCode, ZCode, etc.)
  const sdk = {};
  for (const k of [
    "x-stainless-lang",
    "x-stainless-package-version",
    "x-stainless-os",
    "x-stainless-arch",
    "x-stainless-runtime",
    "x-stainless-runtime-version",
    "x-zcode-agent",
    "x-zcode-app-version",
    "x-zcode-query-source",
    "x-opencode-client",
    "x-codex-beta-features",
    "x-title",
    "http-referer",
    "x-client-timezone",
    "x-os-category",
    "x-platform",
  ]) {
    if (headersObj[k]) sdk[k] = String(headersObj[k]).slice(0, 120);
  }
  if (Object.keys(sdk).length > 0) fp.sdk = sdk;

  if (parsedJson && typeof parsedJson === "object") {
    const bodyKeys = Object.keys(parsedJson).sort();
    fp.body_keys_hash = fnv1aHex(bodyKeys.join(","));
    const tools = extractToolSignature(parsedJson);
    if (tools) fp.tools = tools;
  }

  return fp;
}
