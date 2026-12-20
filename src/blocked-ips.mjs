/**
 * Parse comma/space-separated IP blocklist from env.BLOCKED_IPS
 * (Cloudflare secret / .dev.vars - not wrangler [vars]).
 * @param {string | undefined | null} raw
 * @returns {Set<string>}
 */
export function parseBlockedIps(raw) {
  if (!raw || typeof raw !== "string") return new Set();
  return new Set(
    raw
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

/**
 * @param {string | null | undefined} ip
 * @param {string | undefined | null} blockedRaw
 * @param {Set<string> | undefined | null} extraSet
 * @returns {boolean}
 */
export function isIpBlocked(ip, blockedRaw, extraSet = null) {
  if (!ip || ip === "unknown") return false;
  if (extraSet && extraSet.has(ip)) return true;
  const set = parseBlockedIps(blockedRaw);
  return set.has(ip);
}

/**
 * OpenAI-shaped 403 for blocked clients (no logging / no D1).
 */
export function buildBlockedIpResponse(model = "gpt-4o") {
  const body = JSON.stringify({
    error: {
      message: "Your request was blocked.",
      type: "access_terminated",
      param: null,
      code: "access_terminated",
    },
  });
  return {
    status: 403,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
    body,
  };
}
