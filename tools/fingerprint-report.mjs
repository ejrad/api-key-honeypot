#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const DEFAULT_DB = path.join(ROOT, "honeypot-logs.db");

function parseArgs(argv) {
  const opts = { dbPath: DEFAULT_DB, limit: 20, help: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--help" || argv[i] === "-h") opts.help = true;
    else if (argv[i] === "--db" && argv[i + 1]) opts.dbPath = path.resolve(ROOT, argv[++i]);
    else if (argv[i] === "--limit" && argv[i + 1]) opts.limit = Number(argv[++i]);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`Usage: node tools/fingerprint-report.mjs [--db <path>] [--limit <n>]

Summarizes passive client fingerprints, tool-set signatures, SDK headers, and key-to-harness
propagation from the local SQLite database (no active probing or external requests).
`);
    process.exit(0);
  }

  if (!fs.existsSync(opts.dbPath)) {
    console.error(`Database not found: ${opts.dbPath}`);
    process.exit(1);
  }

  const py = `
import json, sqlite3, sys
from collections import Counter, defaultdict

conn = sqlite3.connect(sys.argv[1])
limit = int(sys.argv[2])

sdk_clusters = Counter()
tool_clusters = Counter()
header_clusters = Counter()
key_prop = defaultdict(lambda: {"total": 0, "ips": set(), "harness_ips": set(), "harness_reqs": 0})

cur = conn.execute("""
  SELECT ip, api_key, user_agent, headers_json, length(body_text) AS blen, body_text
  FROM requests
  WHERE path LIKE '%/chat/completions%' OR path LIKE '%/responses%'
""")

for ip, key, ua, hj, blen, body in cur:
  if key:
    kp = key_prop[key]
    kp["total"] += 1
    if ip: kp["ips"].add(ip)
    is_h = (blen or 0) > 1500 or (body and '"tools":' in body)
    if is_h:
      kp["harness_reqs"] += 1
      if ip: kp["harness_ips"].add(ip)

  try:
    h = json.loads(hj) if hj else {}
  except Exception:
    h = {}

  fp = h.get("_fp") or {}
  if fp.get("header_order_hash"):
    cf = h.get("_cf") or {}
    header_clusters[(fp["header_order_hash"], cf.get("tlsVersion") or "-", cf.get("httpProtocol") or "-", (ua or "-")[:45])] += 1
  if fp.get("tools"):
    t = fp["tools"]
    tool_clusters[(t.get("hash"), t.get("count"), ",".join(t.get("sample") or [])[:60])] += 1

  sdk_bits = []
  for k in ("x-zcode-agent", "x-opencode-client", "x-codex-beta-features", "x-stainless-lang", "x-stainless-os", "x-stainless-runtime"):
    if h.get(k):
      sdk_bits.append(f"{k}={h[k]}")
  if sdk_bits:
    sdk_clusters[(" | ".join(sdk_bits[:4]), (ua or "-")[:40])] += 1

print("=== Top SDK / Harness Header Signatures ===")
for (sig, ua), c in sdk_clusters.most_common(limit):
  print(f"  {c:5d}x | {sig} | ua={ua}")

print("\\n=== Top Passive Header-Order + TLS Fingerprints ===")
for (hh, tls, proto, ua), c in header_clusters.most_common(limit):
  print(f"  {c:5d}x | hdr={hh} tls={tls} {proto} | ua={ua}")

print("\\n=== Top Tool-Set Signatures ===")
for (th, cnt, sample), c in tool_clusters.most_common(limit):
  print(f"  {c:5d}x | hash={th} tools={cnt} | {sample}")

print("\\n=== Top Leaked Keys Reaching Harnesses ===")
top_keys = sorted(key_prop.items(), key=lambda kv: kv[1]["harness_reqs"], reverse=True)[:limit]
for key, kp in top_keys:
  if kp["harness_reqs"] == 0: continue
  kdisp = key[:16] + "..." + key[-4:]
  print(f"  {kdisp} | reqs={kp['total']:5d} | ips={len(kp['ips']):3d} | harness_reqs={kp['harness_reqs']:4d} | harness_ips={len(kp['harness_ips']):2d}")
`;

  const out = execFileSync("python3", ["-c", py, opts.dbPath, String(opts.limit)], {
    encoding: "utf8",
    cwd: ROOT,
  });
  process.stdout.write(out);
}

main();
