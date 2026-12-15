#!/usr/bin/env node
/**
 * Analyze captured honeypot logs from a local JSONL file or remote Worker endpoint.
 * Usage:
 *   node tools/analyze-logs.mjs --file logs/requests.jsonl
 *   node tools/analyze-logs.mjs --url https://your-honeypot.workers.dev --token YOUR_ADMIN_TOKEN --only-chat
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export function summarizeLogs(logs) {
  const byPath = new Map();
  const byCountry = new Map();
  const byIp = new Map();
  const byKey = new Map();
  const chats = [];

  for (const entry of logs) {
    byPath.set(entry.path, (byPath.get(entry.path) || 0) + 1);
    const country = entry.country || "UNKNOWN";
    byCountry.set(country, (byCountry.get(country) || 0) + 1);
    if (entry.ip) byIp.set(entry.ip, (byIp.get(entry.ip) || 0) + 1);
    if (entry.api_key) byKey.set(entry.api_key, (byKey.get(entry.api_key) || 0) + 1);

    if (
      entry.messages_preview &&
      (entry.path?.includes("chat/completions") ||
        entry.path?.includes("/responses") ||
        entry.path?.includes("/completions"))
    ) {
      chats.push(entry);
    }
  }

  const sortDesc = (map, limit = 10) =>
    [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);

  return {
    totalRequests: logs.length,
    uniqueIps: byIp.size,
    uniqueKeys: byKey.size,
    chatRequests: chats.length,
    topPaths: sortDesc(byPath),
    topCountries: sortDesc(byCountry),
    topIps: sortDesc(byIp),
    topKeys: sortDesc(byKey),
    chats,
  };
}

function parseArgs(argv) {
  const args = {
    file: "logs/requests.jsonl",
    url: null,
    token: process.env.ADMIN_TOKEN || null,
    limit: 500,
    onlyChat: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--file" && argv[i + 1]) args.file = argv[++i];
    else if (argv[i] === "--url" && argv[i + 1]) args.url = argv[++i];
    else if (argv[i] === "--token" && argv[i + 1]) args.token = argv[++i];
    else if (argv[i] === "--limit" && argv[i + 1]) args.limit = Number(argv[++i]);
    else if (argv[i] === "--only-chat") args.onlyChat = true;
  }
  return args;
}

async function loadLogs(args) {
  if (args.url) {
    if (!args.token) {
      throw new Error("--token (or ADMIN_TOKEN env var) is required when using --url");
    }
    const base = args.url.replace(/\/+$/, "");
    const endpoint = `${base}/_internal/logs?limit=${args.limit}${args.onlyChat ? "&only_chat=1" : ""}`;
    const res = await fetch(endpoint, {
      headers: { Authorization: `Bearer ${args.token}` },
    });
    if (!res.ok) {
      throw new Error(`Worker returned HTTP ${res.status}: ${await res.text()}`);
    }
    const data = await res.json();
    return data.logs || [];
  }

  if (!fs.existsSync(args.file)) {
    throw new Error(`Log file not found: ${args.file}`);
  }
  const raw = fs.readFileSync(args.file, "utf8");
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const logs = await loadLogs(args);
  const summary = summarizeLogs(logs);

  console.log("=== Honeypot Summary ===");
  console.log(`Total requests: ${summary.totalRequests}`);
  console.log(`Unique IPs:     ${summary.uniqueIps}`);
  console.log(`Unique keys:    ${summary.uniqueKeys}`);
  console.log(`AI prompts:     ${summary.chatRequests}\n`);

  const printTop = (title, items) => {
    console.log(title);
    if (!items.length) console.log("  (none)");
    for (const [k, v] of items) console.log(`  ${String(v).padStart(6)}  ${k}`);
    console.log("");
  };

  printTop("Top Paths:", summary.topPaths);
  printTop("Top Countries:", summary.topCountries);
  printTop("Top IPs:", summary.topIps);
  printTop("Top Keys:", summary.topKeys);

  if (summary.chats.length) {
    console.log("=== Captured AI Prompts / Conversations (most recent 20) ===");
    for (const c of summary.chats.slice(0, 20)) {
      console.log(
        `\n[${c.created_at}] ip=${c.ip || "?"} (${c.country || "?"}) model=${c.model || "?"} key=${c.api_key || "?"}`
      );
      console.log(c.messages_preview);
      console.log("-".repeat(60));
    }
  }
}
