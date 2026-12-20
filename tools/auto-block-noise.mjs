import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { evaluateNoiseCandidates, NOISE_STATS_SQL } from "../src/noise-detector.mjs";

const ROOT = process.cwd();
const D1_DB_NAME = "honeypot-logs";

export { evaluateNoiseCandidates };

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function parseArgs(argv) {
  const opts = {
    apply: false,
    purge: false,
    remote: false,
    minReqs: 150,
    webhook: "",
    dbPath: path.join(ROOT, "honeypot-logs.db"),
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--apply") opts.apply = true;
    else if (arg === "--purge") opts.purge = true;
    else if (arg === "--remote") opts.remote = true;
    else if (arg === "--min-reqs" && argv[i + 1]) opts.minReqs = Number(argv[++i]);
    else if (arg === "--webhook" && argv[i + 1]) opts.webhook = argv[++i];
    else if (arg === "--db" && argv[i + 1]) opts.dbPath = path.resolve(ROOT, argv[++i]);
  }
  return opts;
}

function queryRemoteD1(sql) {
  const out = execFileSync(
    "npx",
    ["-y", "wrangler", "d1", "execute", D1_DB_NAME, "--remote", "--json", "--command", sql],
    { encoding: "utf8", cwd: ROOT }
  );
  return JSON.parse(out)[0]?.results || [];
}

function queryLocalSqlite(dbPath) {
  const py = `
import json, sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
conn.row_factory = sqlite3.Row
stats = [dict(r) for r in conn.execute(sys.argv[2]).fetchall()]
try:
    alerts = [r[0] for r in conn.execute("SELECT DISTINCT ip FROM harness_alerts WHERE ip IS NOT NULL").fetchall()]
except Exception:
    alerts = []
try:
    blocked = [r[0] for r in conn.execute("SELECT ip FROM blocked_ips").fetchall()]
except Exception:
    blocked = []
print(json.dumps({"stats": stats, "alerts": alerts, "blocked": blocked}))
`;
  const out = execFileSync("python3", ["-c", py, dbPath, NOISE_STATS_SQL], {
    encoding: "utf8",
    cwd: ROOT,
  });
  return JSON.parse(out);
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(`Usage: node tools/auto-block-noise.mjs [options]

Safely identifies pure-noise/abuse IPs (never blocking small liveness/litmus checks or any harness IP).

Options:
  --remote         Query remote D1 directly (default: local honeypot-logs.db if present)
  --db <path>      Local SQLite path (default: ./honeypot-logs.db)
  --min-reqs <n>   Minimum requests before an IP can be considered pure noise (default: 150)
  --apply          Insert detected noise IPs into remote D1 blocked_ips table
  --purge          With --apply, also delete their rows from remote D1 requests
  -h, --help       Show this help
`);
    process.exit(0);
  }

  let stats = [];
  let alertIps = new Set();
  let alreadyBlocked = new Set();

  if (!opts.remote && fs.existsSync(opts.dbPath)) {
    const local = queryLocalSqlite(opts.dbPath);
    stats = local.stats;
    alertIps = new Set(local.alerts);
    alreadyBlocked = new Set(local.blocked);
  } else {
    stats = queryRemoteD1(NOISE_STATS_SQL);
    try {
      const aRows = queryRemoteD1("SELECT DISTINCT ip FROM harness_alerts WHERE ip IS NOT NULL;");
      alertIps = new Set(aRows.map((r) => r.ip).filter(Boolean));
    } catch {}
    try {
      const bRows = queryRemoteD1("SELECT ip FROM blocked_ips;");
      alreadyBlocked = new Set(bRows.map((r) => r.ip).filter(Boolean));
    } catch {}
  }

  const candidates = evaluateNoiseCandidates(stats, alertIps, {
    minRequests: opts.minReqs,
  }).filter((c) => !alreadyBlocked.has(c.ip));

  if (candidates.length === 0) {
    console.log(`No new pure-noise IPs found (threshold: >= ${opts.minReqs} reqs, max <= 1500B, 0 harness signals).`);
    return;
  }

  console.log(`Found ${candidates.length} pure-noise IP(s) (>= ${opts.minReqs} reqs, 0 harness signals):`);
  for (const c of candidates) {
    console.log(
      `  ${c.ip} (${c.country}/${c.asOrg}) | reqs=${c.totalReqs} | maxB=${c.maxBlen} | ua=${c.sampleUa.slice(0, 40)} | msg=${JSON.stringify(c.sampleMsg.slice(0, 60))}`
    );
  }

  if (!opts.apply) {
    console.log("\nDry-run only. Re-run with --apply to block in D1 (or --apply --purge to also delete rows).");
    return;
  }

  const now = new Date().toISOString();
  const stmts = [
    "CREATE TABLE IF NOT EXISTS blocked_ips (ip TEXT PRIMARY KEY, reason TEXT, blocked_at TEXT NOT NULL);",
  ];
  const values = candidates
    .map((c) => `(${sqlString(c.ip)}, ${sqlString(c.reason)}, ${sqlString(now)})`)
    .join(",\n  ");
  stmts.push(`INSERT OR IGNORE INTO blocked_ips (ip, reason, blocked_at) VALUES\n  ${values};`);
  if (opts.purge) {
    const ipList = candidates.map((c) => sqlString(c.ip)).join(", ");
    stmts.push(`DELETE FROM requests WHERE ip IN (${ipList});`);
  }

  const tmpSql = path.join(os.tmpdir(), `honeypot-block-noise-${process.pid}.sql`);
  fs.writeFileSync(tmpSql, `${stmts.join("\n")}\n`, "utf8");
  try {
    execFileSync(
      "npx",
      ["-y", "wrangler", "d1", "execute", D1_DB_NAME, "--remote", "--yes", "--file", tmpSql],
      { stdio: "inherit", cwd: ROOT }
    );
    console.log(`Blocked ${candidates.length} IP(s) in D1 blocked_ips${opts.purge ? " and purged their rows" : ""}.`);
  } finally {
    fs.rmSync(tmpSql, { force: true });
  }

  try {
    process.loadEnvFile();
  } catch {}
  const webhookUrl = opts.webhook || process.env.BLOCKED_IP_WEBHOOK_URL || "";
  if (webhookUrl) {
    const lines = candidates
      .slice(0, 15)
      .map((c) => `• \`${c.ip}\` (${c.country || "?"}/${c.asOrg || "?"}) — ${c.totalReqs} reqs, max ${c.maxBlen}B`)
      .join("\n");
    fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        embeds: [
          {
            title: `🛡️ Auto-Blocked ${candidates.length} Pure-Noise IP(s)`,
            color: 0xef4444,
            description: lines,
            timestamp: now,
          },
        ],
      }),
    }).catch((err) => console.error("Failed to notify Discord webhook:", err));
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isMain) {
  main();
}
