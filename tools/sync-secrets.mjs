import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const keysPath = path.resolve(process.cwd(), "keys.json");
if (!fs.existsSync(keysPath)) {
  console.error("keys.json not found.");
  process.exit(1);
}

const data = JSON.parse(fs.readFileSync(keysPath, "utf8"));
const allowedKeys = Array.isArray(data.ALLOWED_KEYS) ? data.ALLOWED_KEYS.join(",") : "";
const keyLimits = data.KEY_LIMITS && typeof data.KEY_LIMITS === "object" ? JSON.stringify(data.KEY_LIMITS) : "{}";

if (!allowedKeys) {
  console.error("ALLOWED_KEYS in keys.json is empty.");
  process.exit(1);
}

console.log("Uploading ALLOWED_KEYS secret...");
execFileSync("npx", ["wrangler", "secret", "put", "ALLOWED_KEYS"], {
  input: allowedKeys,
  stdio: ["pipe", "inherit", "inherit"],
});

console.log("Uploading KEY_LIMITS secret...");
execFileSync("npx", ["wrangler", "secret", "put", "KEY_LIMITS"], {
  input: keyLimits,
  stdio: ["pipe", "inherit", "inherit"],
});

console.log("Done! Secrets synced from keys.json.");
