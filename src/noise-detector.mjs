export const NOISE_STATS_SQL = `
SELECT
  ip,
  MAX(country) AS country,
  MAX(as_org) AS as_org,
  COUNT(*) AS total_reqs,
  MAX(COALESCE(length(body_text), 0)) AS max_blen,
  SUM(COALESCE(length(body_text), 0)) AS total_body_bytes,
  SUM(CASE WHEN COALESCE(length(body_text), 0) <= 600 THEN 1 ELSE 0 END) AS small_reqs,
  SUM(CASE
    WHEN body_text LIKE '%<environment_context>%'
      OR body_text LIKE '%<system-reminder>%'
      OR body_text LIKE '%<project_instructions>%'
      OR body_text LIKE '%<antigem-expansion%'
      OR body_text LIKE '%<ide-context>%'
      OR body_text LIKE '%Context handoff%'
      OR body_text LIKE '%DELEGATED EXECUTOR%'
      OR body_text LIKE '%"tools":%'
    THEN 1 ELSE 0
  END) AS harness_hits,
  SUM(CASE
    WHEN body_text LIKE '%The quick brown fox%'
      OR body_text LIKE '%hello hello hello%'
      OR body_text LIKE '%hi hi hi hi%'
      OR body_text LIKE '%word0 word1%'
      OR body_text LIKE '%DOCUMENT: echo. foxtrot%'
      OR body_text LIKE '%xxxxxxxxxxxxxxxxxxxx%'
    THEN 1 ELSE 0
  END) AS stuffing_reqs,
  MAX(user_agent) AS sample_ua,
  MAX(substr(messages_preview, 1, 100)) AS sample_msg
FROM requests
GROUP BY ip
HAVING total_reqs >= 150 OR stuffing_reqs >= 1
ORDER BY total_reqs DESC;
`;

export function evaluateNoiseCandidates(
  ipStats,
  harnessAlertIps = new Set(),
  {
    minRequests = 150,
    maxBodyBytes = 1500,
    minSmallRatio = 0.9,
    minStuffingBytes = 50_000,
  } = {}
) {
  const candidates = [];
  for (const row of ipStats || []) {
    const ip = typeof row?.ip === "string" ? row.ip.trim() : "";
    if (!ip || ip === "unknown") continue;
    if (harnessAlertIps.has(ip)) continue;

    const totalReqs = Number(row.total_reqs || 0);
    const maxBlen = Number(row.max_blen || 0);
    const totalBodyBytes = Number(row.total_body_bytes || 0);
    const smallReqs = Number(row.small_reqs || 0);
    const harnessHits = Number(row.harness_hits || 0);
    const stuffingReqs = Number(row.stuffing_reqs || 0);

    const smallRatio = totalReqs > 0 ? smallReqs / totalReqs : 0;
    const isPureNoise =
      harnessHits === 0 &&
      totalReqs >= minRequests &&
      maxBlen <= maxBodyBytes &&
      smallRatio >= minSmallRatio;
    const isStuffer =
      stuffingReqs >= 1 &&
      totalBodyBytes >= minStuffingBytes &&
      (harnessHits === 0 ||
        (stuffingReqs >= 2 && totalBodyBytes >= 500_000 && stuffingReqs >= harnessHits));

    if (!isPureNoise && !isStuffer) continue;

    const kind = isStuffer ? "stuffing" : "pure_noise";
    const reason = isStuffer
      ? `stuffing: ${stuffingReqs} filler reqs, ${Math.round(totalBodyBytes / 1024)} KB, 0 harness signals`
      : `pure_noise: ${totalReqs} reqs, max ${maxBlen}B, ${Math.round(smallRatio * 100)}% <=600B, 0 harness signals`;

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
