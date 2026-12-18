import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const keysPath = path.resolve(process.cwd(), "keys.json");
if (!fs.existsSync(keysPath)) {
  console.error("keys.json not found.");
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(keysPath, "utf8"));
const allowedKeys = Array.isArray(data.ALLOWED_KEYS)
  ? data.ALLOWED_KEYS.map((k) => String(k).trim()).filter(Boolean)
  : [];
const keyLimits =
  data.KEY_LIMITS && typeof data.KEY_LIMITS === "object" ? data.KEY_LIMITS : {};

if (allowedKeys.length === 0) {
  console.error("ALLOWED_KEYS in keys.json is empty.");
  process.exit(1);
}

function sqlString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

const now = new Date().toISOString();
const statements = [
  `CREATE TABLE IF NOT EXISTS allowed_keys (api_key TEXT PRIMARY KEY, usage_limit REAL DEFAULT 100, created_at TEXT NOT NULL);`,
];

const BATCH_SIZE = 50;
for (let i = 0; i < allowedKeys.length; i += BATCH_SIZE) {
  const batch = allowedKeys.slice(i, i + BATCH_SIZE);
  const values = batch
    .map((key) => {
      const rawLimit = Number(keyLimits[key]);
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 100;
      return `(${sqlString(key)}, ${limit}, ${sqlString(now)})`;
    })
    .join(",\n  ");
  statements.push(
    `INSERT INTO allowed_keys (api_key, usage_limit, created_at) VALUES\n  ${values}\nON CONFLICT(api_key) DO UPDATE SET usage_limit = excluded.usage_limit WHERE allowed_keys.usage_limit != excluded.usage_limit;`
  );
}

const tmpSqlPath = path.join(os.tmpdir(), `honeypot-sync-keys-${process.pid}.sql`);
fs.writeFileSync(tmpSqlPath, `${statements.join("\n")}\n`, "utf8");

try {
  console.log(`Syncing ${allowedKeys.length} keys to Cloudflare D1 (honeypot-logs)...`);
  execFileSync(
    "npx",
    ["-y", "wrangler", "d1", "execute", "honeypot-logs", "--remote", "--yes", "--file", tmpSqlPath],
    { stdio: "inherit" }
  );
  console.log(`Done! Synced ${allowedKeys.length} keys from keys.json to D1.`);
} finally {
  fs.rmSync(tmpSqlPath, { force: true });
}
