export function buildNoiseStatsSql(
  whereClause = "created_at >= datetime('now', '-24 hours')",
  havingClause = "total_reqs >= 50 OR stuffing_reqs >= 1"
) {
  return `
SELECT
  ip,
  MAX(country) AS country,
  MAX(as_org) AS as_org,
  COUNT(*) AS total_reqs,
  COUNT(DISTINCT api_key) AS unique_keys,
  MAX(COALESCE(body_bytes, length(body_text), 0)) AS max_blen,
  SUM(COALESCE(body_bytes, length(body_text), 0)) AS total_body_bytes,
  SUM(CASE WHEN COALESCE(body_bytes, length(body_text), 0) <= 600 THEN 1 ELSE 0 END) AS small_reqs,
  SUM(CASE
    WHEN messages_preview LIKE '%<environment_context>%'
      OR messages_preview LIKE '%<system-reminder>%'
      OR messages_preview LIKE '%<project_instructions>%'
      OR messages_preview LIKE '%<antigem-expansion%'
      OR messages_preview LIKE '%<ide-context>%'
      OR messages_preview LIKE '%Context handoff%'
      OR messages_preview LIKE '%DELEGATED EXECUTOR%'
      OR messages_preview LIKE '%"tools":%'
      OR (
        COALESCE(body_bytes, length(body_text), 0) > 1500
        AND (
          lower(COALESCE(user_agent, '')) LIKE '%opencode%'
          OR lower(COALESCE(user_agent, '')) LIKE '%codex%'
          OR lower(COALESCE(user_agent, '')) LIKE '%deepseek-harness%'
          OR lower(COALESCE(user_agent, '')) LIKE '%claude-cli%'
          OR lower(COALESCE(user_agent, '')) LIKE '%zcode%'
          OR lower(COALESCE(user_agent, '')) LIKE '%cline%'
          OR lower(COALESCE(user_agent, '')) LIKE '%roocode%'
          OR lower(COALESCE(user_agent, '')) LIKE '%aider%'
        )
      )
    THEN 1 ELSE 0
  END) AS harness_hits,
  SUM(CASE
    WHEN COALESCE(body_bytes, length(body_text), 0) >= 5000
      AND messages_preview NOT LIKE '%data:image/%'
      AND (
        messages_preview LIKE '%The quick brown fox%'
        OR messages_preview LIKE '%hello hello hello%'
        OR messages_preview LIKE '%hi hi hi hi%'
        OR messages_preview LIKE '%word0 word1%'
        OR messages_preview LIKE '%DOCUMENT: echo. foxtrot%'
        OR messages_preview LIKE '%xxxxxxxxxxxxxxxxxxxx%'
        OR messages_preview LIKE '%Routine metering probe%'
        OR (
          length(messages_preview) >= 120
          AND (
            length(replace(substr(messages_preview, 8, 180), substr(messages_preview, 12, 5), '')) <= 40
            OR length(replace(substr(messages_preview, 8, 180), substr(messages_preview, 12, 8), '')) <= 40
          )
        )
      )
    THEN 1 ELSE 0
  END) AS stuffing_reqs,
  MAX(user_agent) AS sample_ua,
  MAX(substr(messages_preview, 1, 100)) AS sample_msg,
  MIN(created_at) AS first_seen,
  MAX(created_at) AS last_seen
FROM requests
WHERE ${whereClause}
GROUP BY ip
HAVING ${havingClause}
ORDER BY total_reqs DESC;
`;
}

export const NOISE_STATS_SQL = buildNoiseStatsSql();
export const NOISE_STATS_HOURLY_SQL = buildNoiseStatsSql(
  "ip IN (SELECT DISTINCT ip FROM requests WHERE created_at >= datetime('now', '-1 hour') AND ip IS NOT NULL)",
  "total_reqs >= 50 OR stuffing_reqs >= 1 OR (harness_hits = 0 AND first_seen <= datetime('now', '-7 days'))"
);

export function evaluateNoiseCandidates(
  ipStats,
  harnessAlertIps = new Set(),
  {
    minRequests = 150,
    maxBodyBytes = 1500,
    minSmallRatio = 0.9,
    minStuffingReqs = 5,
    minStuffingBytes = 500_000,
    maxScraperKeys = 2,
    minAgedRequests = 5,
    maxAgeDays = 7,
    nowMs = Date.now(),
  } = {}
) {
  const candidates = [];
  for (const row of ipStats || []) {
    const ip = typeof row?.ip === "string" ? row.ip.trim() : "";
    if (!ip || ip === "unknown") continue;
    if (harnessAlertIps.has(ip)) continue;

    const totalReqs = Number(row.total_reqs || 0);
    const uniqueKeys = Number(row.unique_keys || 0);
    const maxBlen = Number(row.max_blen || 0);
    const totalBodyBytes = Number(row.total_body_bytes || 0);
    const smallReqs = Number(row.small_reqs || 0);
    const harnessHits = Number(row.harness_hits || 0);
    const stuffingReqs = Number(row.stuffing_reqs || 0);
    const firstSeenMs = row.first_seen ? Date.parse(row.first_seen) : NaN;
    const ageDays = Number.isFinite(firstSeenMs) ? (nowMs - firstSeenMs) / 86_400_000 : 0;

    const smallRatio = totalReqs > 0 ? smallReqs / totalReqs : 0;
    const isSingleTargetFlood = uniqueKeys <= maxScraperKeys;
    const isPureNoise =
      harnessHits === 0 &&
      totalReqs >= minRequests &&
      isSingleTargetFlood &&
      maxBlen <= maxBodyBytes &&
      smallRatio >= minSmallRatio;
    const isAgedPureNoise =
      harnessHits === 0 &&
      ageDays >= maxAgeDays &&
      totalReqs >= minAgedRequests &&
      maxBlen <= maxBodyBytes &&
      smallRatio >= minSmallRatio;
    const isStuffer =
      harnessHits === 0 &&
      stuffingReqs >= minStuffingReqs &&
      totalBodyBytes >= minStuffingBytes;

    if (!isPureNoise && !isAgedPureNoise && !isStuffer) continue;

    const kind = isStuffer ? "stuffing" : isPureNoise ? "pure_noise" : "aged_pure_noise";
    const reason = isStuffer
      ? `stuffing: ${stuffingReqs} filler reqs, ${Math.round(totalBodyBytes / 1024)} KB, 0 harness signals`
      : isPureNoise
        ? `pure_noise: ${totalReqs} reqs (${uniqueKeys || 1} key(s)), max ${maxBlen}B, ${Math.round(smallRatio * 100)}% <=600B, 0 harness signals`
        : `aged_pure_noise: ${totalReqs} reqs over ${Math.floor(ageDays)}d, max ${maxBlen}B, ${Math.round(smallRatio * 100)}% <=600B, 0 harness signals`;

    candidates.push({
      ip,
      kind,
      country: row.country || "",
      asOrg: row.as_org || "",
      totalReqs,
      maxBlen,
      totalBodyBytes,
      stuffingReqs,
      smallRatio: Number(smallRatio.toFixed(3)),
      sampleUa: row.sample_ua || "",
      sampleMsg: row.sample_msg || "",
      reason,
    });
  }
  return candidates.sort((a, b) => b.totalReqs - a.totalReqs || b.totalBodyBytes - a.totalBodyBytes);
}
