export function createRateLimiter({ maxRequests = 20, windowMs = 10_000, maxKeys = 5000 } = {}) {
  const hits = new Map();

  return {
    check(key, now = Date.now()) {
      const id = key || "unknown";
      const cutoff = now - windowMs;
      let timestamps = hits.get(id);

      if (timestamps) {
        timestamps = timestamps.filter((t) => t > cutoff);
      } else {
        timestamps = [];
      }

      if (timestamps.length >= maxRequests) {
        hits.set(id, timestamps);
        const oldest = timestamps[0] || now;
        const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
        return { allowed: false, remaining: 0, retryAfterSec };
      }

      timestamps.push(now);
      if (hits.size >= maxKeys && !hits.has(id)) {
        const firstKey = hits.keys().next().value;
        if (firstKey !== undefined) hits.delete(firstKey);
      }
      hits.set(id, timestamps);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - timestamps.length),
        retryAfterSec: 0,
      };
    },
  };
}
