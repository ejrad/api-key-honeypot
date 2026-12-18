#!/usr/bin/env node
/**
 * Interactive terminal setup.
 *   npm run setup
 */

import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { generateFakeOpenAIKey } from "./generate-bait.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER_TOML = path.join(ROOT, "wrangler.toml");
const KEYS_JSON = path.join(ROOT, "keys.json");
const DEV_VARS = path.join(ROOT, ".dev.vars");
const SCHEMA = path.join(ROOT, "schema.sql");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

function ask(q) {
  return new Promise((resolve) => rl.question(q, (a) => resolve(String(a ?? "").trim())));
}

async function pause(msg = "Press Enter when done...") {
  await ask(`\n${msg} `);
}

function say(msg = "") {
  console.log(msg);
}

function box(title, lines = []) {
  say("");
  say(`-- ${title} ${"-".repeat(Math.max(0, 54 - title.length))}`);
  for (const line of lines) say(line);
}

function run(cmd, args, { inherit = true, input = null } = {}) {
  const stdio =
    input != null
      ? ["pipe", inherit ? "inherit" : "pipe", inherit ? "inherit" : "pipe"]
      : inherit
        ? "inherit"
        : ["ignore", "pipe", "pipe"];
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    input: input ?? undefined,
    encoding: "utf8",
    stdio,
  });
  return {
    ok: res.status === 0,
    status: res.status ?? 1,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

function wrangler(args, opts = {}) {
  return run("npx", ["-y", "wrangler", ...args], opts);
}

function randomToken(bytes = 32) {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
}

function readToml() {
  return fs.readFileSync(WRANGLER_TOML, "utf8");
}

function writeToml(text) {
  fs.writeFileSync(WRANGLER_TOML, text);
}

function getDatabaseId(toml = readToml()) {
  const m = toml.match(/database_id\s*=\s*"([^"]+)"/);
  return m ? m[1] : null;
}

function setDatabaseId(id) {
  let toml = readToml();
  if (/database_id\s*=\s*"[^"]*"/.test(toml)) {
    toml = toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${id}"`);
  } else {
    toml += `\ndatabase_id = "${id}"\n`;
  }
  writeToml(toml);
}

function setResponseMode(mode) {
  let toml = readToml();
  if (/RESPONSE_MODE\s*=/.test(toml)) {
    toml = toml.replace(/RESPONSE_MODE\s*=\s*"[^"]*"/, `RESPONSE_MODE = "${mode}"`);
  }
  writeToml(toml);
}

function putSecret(name, value) {
  say(`  setting secret ${name}`);
  const res = wrangler(["secret", "put", name], { input: value });
  if (!res.ok) throw new Error(`Failed to set secret ${name}`);
}

function loadKeys() {
  if (!fs.existsSync(KEYS_JSON)) return { ALLOWED_KEYS: [], KEY_LIMITS: {} };
  try {
    const data = JSON.parse(fs.readFileSync(KEYS_JSON, "utf8"));
    return {
      ALLOWED_KEYS: Array.isArray(data.ALLOWED_KEYS) ? data.ALLOWED_KEYS : [],
      KEY_LIMITS: data.KEY_LIMITS && typeof data.KEY_LIMITS === "object" ? data.KEY_LIMITS : {},
    };
  } catch {
    return { ALLOWED_KEYS: [], KEY_LIMITS: {} };
  }
}

function saveKeys(store) {
  fs.writeFileSync(KEYS_JSON, `${JSON.stringify(store, null, 2)}\n`);
}

function writeDevVars(vars) {
  const lines = Object.entries(vars)
    .filter(([, v]) => v != null && String(v).length > 0)
    .map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(DEV_VARS, `${lines.join("\n")}\n`);
}

async function yn(q, defaultYes = true) {
  const hint = defaultYes ? "Y/n" : "y/N";
  const a = (await ask(`${q} [${hint}] `)).toLowerCase();
  if (!a) return defaultYes;
  return a === "y" || a === "yes";
}

async function stepPrereqs() {
  box("1. Prerequisites", [
    "Need: Node 20+, Cloudflare account.",
    "Optional later: Discord webhook, GitHub gist token.",
  ]);

  const major = Number(process.versions.node.split(".")[0]);
  if (major < 20) {
    say(`Node ${process.versions.node} found -- need >= 20.`);
    process.exit(1);
  }
  say(`Node ${process.versions.node} OK`);

  if (!fs.existsSync(path.join(ROOT, "node_modules"))) {
    say("Installing deps...");
    if (!run("npm", ["install"]).ok) throw new Error("npm install failed");
  }

  say("\nBrowser: https://dash.cloudflare.com/sign-up");
  say("Sign up / sign in, then come back.");
  await pause();

  say("\nWrangler login (browser opens)...");
  if (!wrangler(["login"]).ok) {
    say("Login failed. Fix, then: npm run setup");
    process.exit(1);
  }
  say("Login OK");
}

async function stepD1() {
  box("2. D1 database");

  const current = getDatabaseId();
  if (current && !/^REPLACE/i.test(current)) {
    say(`Current database_id: ${current}`);
    if (await yn("Keep this database?", true)) {
      say("Applying schema...");
      if (!wrangler(["d1", "execute", "honeypot-logs", "--remote", "--yes", "--file", SCHEMA]).ok) {
        throw new Error("schema apply failed");
      }
      return current;
    }
  }

  if (await yn("Create D1 database honeypot-logs?", true)) {
    say("Creating...");
    const created = run("npx", ["-y", "wrangler", "d1", "create", "honeypot-logs"], {
      inherit: false,
    });
    const out = `${created.stdout}\n${created.stderr}`;
    if (created.stdout) say(created.stdout.trim());
    if (!created.ok && created.stderr) say(created.stderr.trim());
    const m =
      out.match(/database_id\s*=\s*"([0-9a-f-]{36})"/i) ||
      out.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
    if (m) {
      setDatabaseId(m[1]);
      say(`Wrote database_id = ${m[1]}`);
    } else {
      say("Could not parse id from create output.");
    }
  }

  let id = getDatabaseId();
  if (!id || /^REPLACE/i.test(id)) {
    say("\nBrowser: https://dash.cloudflare.com -> Workers & Pages -> D1");
    say("Open honeypot-logs (or create it), copy the database UUID.");
    id = await ask("Paste database_id: ");
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid database_id");
    setDatabaseId(id);
  }

  say("Applying schema...");
  if (!wrangler(["d1", "execute", "honeypot-logs", "--remote", "--yes", "--file", SCHEMA]).ok) {
    throw new Error("schema apply failed");
  }
  return getDatabaseId();
}

async function stepCollectSecrets() {
  box("3. Collect secrets", [
    "Saved to .dev.vars now; uploaded to Cloudflare after deploy.",
  ]);

  let admin = "";
  if (await yn("Generate ADMIN_TOKEN?", true)) {
    admin = randomToken(32);
    say("\nADMIN_TOKEN (copy/save):");
    say(admin);
  } else {
    admin = await ask("Paste ADMIN_TOKEN: ");
  }
  if (!admin) throw new Error("ADMIN_TOKEN required");

  say("\nDiscord webhook (optional, harness alerts):");
  say("  Discord -> Server Settings -> Integrations -> Webhooks -> New Webhook");
  say("  Copy URL, paste below (or Enter to skip).");
  const webhook = await ask("Paste ALERT_WEBHOOK_URL: ");

  say("\nBlocked IPs optional (comma-separated). Enter to skip.");
  const blocked = await ask("Paste BLOCKED_IPS: ");

  const modeAns = (await ask("RESPONSE_MODE [smart/plausible/busy] (default smart): ")).toLowerCase();
  const mode = ["smart", "plausible", "busy"].includes(modeAns) ? modeAns : "smart";
  setResponseMode(mode);

  writeDevVars({
    ADMIN_TOKEN: admin,
    ALERT_WEBHOOK_URL: webhook || "",
    BLOCKED_IPS: blocked || "",
  });
  say("Wrote .dev.vars");

  return { admin, webhook: webhook || "", blocked: blocked || "", mode };
}

async function stepKeysLocal() {
  box("4. Bait API key");

  const store = loadKeys();
  let key = store.ALLOWED_KEYS[0] || "";

  if (key) {
    say(`Existing keys.json key: ${key.slice(0, 20)}...${key.slice(-6)}`);
    if (!(await yn("Keep existing keys.json?", true))) key = "";
  }

  if (!key) {
    key = generateFakeOpenAIKey("proj");
    const limitRaw = await ask("Fake usage limit USD (default 100): ");
    const limit = Number(limitRaw) > 0 ? Number(limitRaw) : 100;
    store.ALLOWED_KEYS = [key, ...store.ALLOWED_KEYS.filter((k) => k !== key)];
    store.KEY_LIMITS[key] = limit;
    saveKeys(store);
    say("\nBait key (plant in gists / configs):");
    say(key);
    say(`Saved keys.json (limit $${limit})`);
  }

  return key;
}

async function stepDeploy() {
  box("5. Deploy");
  if (!(await yn("Deploy worker now?", true))) {
    say("Skipped. Later: npx wrangler deploy");
    return null;
  }
  if (!wrangler(["deploy"]).ok) throw new Error("deploy failed");

  say("\nCopy the workers.dev URL from the deploy output above.");
  say("Or: https://dash.cloudflare.com -> Workers & Pages -> gateway");
  let url = await ask("Paste worker base URL (https://....workers.dev): ");
  url = url.replace(/\/+$/, "").replace(/\/v1$/, "");
  if (!url.startsWith("http")) {
    say("No URL -- smoke test skipped.");
    return null;
  }
  return url;
}

async function stepUploadSecrets(secrets) {
  box("6. Upload secrets + sync keys");
  putSecret("ADMIN_TOKEN", secrets.admin);
  if (secrets.webhook) putSecret("ALERT_WEBHOOK_URL", secrets.webhook);
  if (secrets.blocked) putSecret("BLOCKED_IPS", secrets.blocked);

  say("\nSyncing keys.json -> D1...");
  if (!run("node", [path.join(ROOT, "tools/sync-secrets.mjs")]).ok) {
    throw new Error("sync-secrets failed");
  }
}

async function stepSmoke(workerUrl, admin, baitKey) {
  if (!workerUrl) return;
  box("7. Smoke test");

  say(`GET ${workerUrl}/v1/models`);
  try {
    const res = await fetch(`${workerUrl}/v1/models`, {
      headers: { Authorization: `Bearer ${baitKey}` },
    });
    say(`  status ${res.status}`);
  } catch (err) {
    say(`  failed: ${err.message}`);
  }

  say(`GET ${workerUrl}/_internal/stats`);
  try {
    const res = await fetch(`${workerUrl}/_internal/stats`, {
      headers: { Authorization: `Bearer ${admin}` },
    });
    say(`  status ${res.status}`);
  } catch (err) {
    say(`  failed: ${err.message}`);
  }
}

async function stepDone(workerUrl, baitKey) {
  const base = workerUrl || "https://<worker>.workers.dev";
  const v1 = `${base}/v1`;
  box("Done", [
    `Worker:   ${base}`,
    `API:      ${v1}`,
    `Admin:    ${base}/_internal/stats`,
    `Bait key: ${baitKey}`,
    "",
    "Next:",
    `  npm run bait -- --url ${v1}`,
    "  npm run dev",
    `  npm run analyze -- --url ${base} --token '<ADMIN_TOKEN>' --only-chat`,
    "",
    "Plant bait:",
    `  1. npm run bait -- --url ${v1}`,
    "  2. https://gist.github.com -> New gist -> paste snippet",
    "  3. Or GITHUB_TOKEN in .env + npm run dev",
    "",
    "Do not commit keys.json or .dev.vars",
  ]);
}

async function main() {
  say("API Key Honeypot -- CLI setup");
  say(`cwd: ${ROOT}`);

  try {
    await stepPrereqs();
    await stepD1();
    const secrets = await stepCollectSecrets();
    const baitKey = await stepKeysLocal();
    const workerUrl = await stepDeploy();
    if (workerUrl || (await yn("Upload secrets/keys to Cloudflare now?", true))) {
      await stepUploadSecrets(secrets);
    } else {
      say("Skipped. After deploy: npm run setup (or wrangler secret put ...)");
    }
    await stepSmoke(workerUrl, secrets.admin, baitKey);
    await stepDone(workerUrl, baitKey);
  } catch (err) {
    say(`\nSetup failed: ${err.message || err}`);
    process.exitCode = 1;
  } finally {
    rl.close();
  }
}

main();
