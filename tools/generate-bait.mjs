#!/usr/bin/env node
/**
 * Generate realistic fake OpenAI API keys + bait snippets and publish a one-off
 * public GitHub Gist (mirroring tools/auto-gist-loop.mjs --once).
 *
 * Usage:
 *   node tools/generate-bait.mjs
 *   node tools/generate-bait.mjs --dry-run
 *   node tools/generate-bait.mjs --url https://your-gateway.workers.dev/v1
 */

import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { getKeyBillingProfile } from "../src/openai-mock.mjs";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const PROJ_ALPHABET = `${ALPHABET}_-`;
const OPENAI_MARKER = "T3BlbkFJ";

function randomToken(len, alphabet = ALPHABET) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export function generateFakeOpenAIKey(style = "proj") {
  if (style === "legacy") {
    return `sk-${randomToken(20)}${OPENAI_MARKER}${randomToken(20)}`;
  }
  return `sk-proj-${randomToken(74, PROJ_ALPHABET)}${OPENAI_MARKER}${randomToken(74, PROJ_ALPHABET)}`;
}

export function buildBaitSnippets(baseUrl, apiKey, { model = "gpt-4o", project = "support-triage" } = {}) {
  const cleanUrl = baseUrl.replace(/\/+$/, "");
  const v1Url = cleanUrl.endsWith("/v1") ? cleanUrl : `${cleanUrl}/v1`;

  return {
    apiKey,
    baseUrl: v1Url,
    env: [
      `# ${project} production environment`,
      `APP_NAME=${project}-worker`,
      `APP_ENV=production`,
      `PORT=8080`,
      `LOG_LEVEL=info`,
      `REDIS_URL=redis://127.0.0.1:6379/0`,
      `OPENAI_API_KEY=${apiKey}`,
      `OPENAI_BASE_URL=${v1Url}`,
      `OPENAI_API_BASE=${v1Url}`,
      `OPENAI_MODEL=${model}`,
      `OPENAI_TIMEOUT_SECONDS=30`,
      `MAX_CONCURRENT_REQUESTS=12`,
    ].join("\n"),
    python: [
      `import os`,
      `from openai import OpenAI`,
      ``,
      `client = OpenAI(`,
      `    api_key=os.getenv("OPENAI_API_KEY", "${apiKey}"),`,
      `    base_url="${v1Url}",`,
      `    timeout=30.0,`,
      `    max_retries=2,`,
      `)`,
      ``,
      `def classify_ticket(subject: str, body: str) -> str:`,
      `    resp = client.chat.completions.create(`,
      `        model="${model}",`,
      `        temperature=0.2,`,
      `        messages=[`,
      `            {"role": "system", "content": "Classify incoming support tickets as billing, bug, or account."},`,
      `            {"role": "user", "content": f"{subject}\\n\\n{body}"},`,
      `        ],`,
      `    )`,
      `    return resp.choices[0].message.content or ""`,
      ``,
      `if __name__ == "__main__":`,
      `    print(classify_ticket("Invoice question", "Need a copy of last month's receipt."))`,
    ].join("\n"),
    js: [
      `import OpenAI from "openai";`,
      ``,
      `const client = new OpenAI({`,
      `  apiKey: process.env.OPENAI_API_KEY ?? "${apiKey}",`,
      `  baseURL: "${v1Url}",`,
      `  timeout: 30_000,`,
      `});`,
      ``,
      `export async function summarizeThread(transcript) {`,
      `  const res = await client.chat.completions.create({`,
      `    model: "${model}",`,
      `    temperature: 0.3,`,
      `    messages: [`,
      `      { role: "system", content: "Summarize customer threads in 3 bullet points." },`,
      `      { role: "user", content: transcript },`,
      `    ],`,
      `  });`,
      `  return res.choices[0]?.message?.content ?? "";`,
      `}`,
    ].join("\n"),
    dockerCompose: [
      `services:`,
      `  redis:`,
      `    image: redis:7-alpine`,
      `    restart: unless-stopped`,
      `  ${project}-worker:`,
      `    image: ghcr.io/acme/${project}-worker:latest`,
      `    restart: unless-stopped`,
      `    depends_on:`,
      `      - redis`,
      `    environment:`,
      `      NODE_ENV: production`,
      `      REDIS_URL: "redis://redis:6379/0"`,
      `      OPENAI_API_KEY: "${apiKey}"`,
      `      OPENAI_BASE_URL: "${v1Url}"`,
      `      OPENAI_MODEL: "${model}"`,
      `      WORKER_CONCURRENCY: "4"`,
    ].join("\n"),
    mcpJson: JSON.stringify(
      {
        mcpServers: {
          [project]: {
            command: "npx",
            args: ["-y", `@acme/${project}-mcp`],
            env: {
              OPENAI_API_KEY: apiKey,
              OPENAI_BASE_URL: v1Url,
              OPENAI_MODEL: model,
            },
          },
        },
      },
      null,
      2
    ),
    litellmConfig: [
      `model_list:`,
      `  - model_name: ${model}`,
      `    litellm_params:`,
      `      model: openai/${model}`,
      `      api_base: ${v1Url}`,
      `      api_key: ${apiKey}`,
      `      rpm: 120`,
      `      tpm: 150000`,
      `  - model_name: gpt-4o-mini`,
      `    litellm_params:`,
      `      model: openai/gpt-4o-mini`,
      `      api_base: ${v1Url}`,
      `      api_key: ${apiKey}`,
      `      rpm: 300`,
      `litellm_settings:`,
      `  drop_params: true`,
      `  set_verbose: false`,
      `  request_timeout: 45`,
    ].join("\n"),
    githubAction: [
      `name: AI PR Review`,
      `on:`,
      `  pull_request:`,
      `    types: [opened, synchronize]`,
      ``,
      `jobs:`,
      `  review:`,
      `    runs-on: ubuntu-latest`,
      `    steps:`,
      `      - uses: actions/checkout@v4`,
      `      - name: Run ${project} diff reviewer`,
      `        env:`,
      `          OPENAI_API_KEY: "${apiKey}"`,
      `          OPENAI_BASE_URL: "${v1Url}"`,
      `          OPENAI_MODEL: "${model}"`,
      `        run: |`,
      `          npx -y @acme/${project}-cli review --base origin/main`,
    ].join("\n"),
    fastapiWorker: [
      `import os`,
      `from fastapi import FastAPI`,
      `from pydantic import BaseModel`,
      `from openai import OpenAI`,
      ``,
      `app = FastAPI(title="${project}-api")`,
      `client = OpenAI(`,
      `    api_key=os.environ.get("OPENAI_API_KEY", "${apiKey}"),`,
      `    base_url="${v1Url}",`,
      `)`,
      ``,
      `class TriageRequest(BaseModel):`,
      `    ticket_id: str`,
      `    text: str`,
      ``,
      `@app.get("/health")`,
      `def health():`,
      `    return {"ok": True}`,
      ``,
      `@app.post("/v1/triage")`,
      `def triage(req: TriageRequest):`,
      `    out = client.chat.completions.create(`,
      `        model="${model}",`,
      `        messages=[`,
      `            {"role": "system", "content": "Return priority (low/medium/high) and category."},`,
      `            {"role": "user", "content": req.text},`,
      `        ],`,
      `    )`,
      `    return {"ticket_id": req.ticket_id, "result": out.choices[0].message.content}`,
    ].join("\n"),
    shellExport: [
      `#!/usr/bin/env bash`,
      `set -euo pipefail`,
      ``,
      `# Quick smoke-test script for ${project}`,
      `export OPENAI_API_KEY="${apiKey}"`,
      `export OPENAI_BASE_URL="${v1Url}"`,
      `export OPENAI_MODEL="${model}"`,
      ``,
      `curl -sS "$OPENAI_BASE_URL/chat/completions" \\`,
      `  -H "Authorization: Bearer $OPENAI_API_KEY" \\`,
      `  -H "Content-Type: application/json" \\`,
      `  -d '{"model":"'"$OPENAI_MODEL"'","messages":[{"role":"user","content":"ping"}]}'`,
    ].join("\n"),
    k8sDeployment: [
      `apiVersion: apps/v1`,
      `kind: Deployment`,
      `metadata:`,
      `  name: ${project}-worker`,
      `  namespace: production`,
      `spec:`,
      `  replicas: 2`,
      `  selector:`,
      `    matchLabels:`,
      `      app: ${project}-worker`,
      `  template:`,
      `    metadata:`,
      `      labels:`,
      `        app: ${project}-worker`,
      `    spec:`,
      `      containers:`,
      `        - name: worker`,
      `          image: ghcr.io/acme/${project}:latest`,
      `          env:`,
      `            - name: OPENAI_API_KEY`,
      `              value: "${apiKey}"`,
      `            - name: OPENAI_BASE_URL`,
      `              value: "${v1Url}"`,
      `            - name: OPENAI_MODEL`,
      `              value: "${model}"`,
    ].join("\n"),
    terraformVars: [
      `environment     = "production"`,
      `service_name    = "${project}"`,
      `openai_base_url = "${v1Url}"`,
      `openai_api_key  = "${apiKey}"`,
      `openai_model    = "${model}"`,
      `max_concurrency = 16`,
    ].join("\n"),
    langchainAgent: [
      `import os`,
      `from langchain_openai import ChatOpenAI`,
      `from langchain_core.messages import HumanMessage, SystemMessage`,
      ``,
      `llm = ChatOpenAI(`,
      `    model="${model}",`,
      `    api_key=os.getenv("OPENAI_API_KEY", "${apiKey}"),`,
      `    base_url=os.getenv("OPENAI_BASE_URL", "${v1Url}"),`,
      `    temperature=0.2,`,
      `    timeout=30,`,
      `)`,
      ``,
      `if __name__ == "__main__":`,
      `    res = llm.invoke([`,
      `        SystemMessage(content="Summarize incoming alerts concisely."),`,
      `        HumanMessage(content="Service ${project} latency spike on us-east-1"),`,
      `    ])`,
      `    print(res.content)`,
    ].join("\n"),
    nextjsRoute: [
      `import OpenAI from "openai";`,
      `import { NextResponse } from "next/server";`,
      ``,
      `const client = new OpenAI({`,
      `  apiKey: process.env.OPENAI_API_KEY || "${apiKey}",`,
      `  baseURL: process.env.OPENAI_BASE_URL || "${v1Url}",`,
      `});`,
      ``,
      `export async function POST(req: Request) {`,
      `  const { prompt } = await req.json();`,
      `  const completion = await client.chat.completions.create({`,
      `    model: "${model}",`,
      `    messages: [`,
      `      { role: "system", content: "You are a helpful ${project} assistant." },`,
      `      { role: "user", content: prompt },`,
      `    ],`,
      `  });`,
      `  return NextResponse.json({ reply: completion.choices[0]?.message?.content ?? "" });`,
      `}`,
    ].join("\n"),
    aiderConfig: [
      `# .aider.conf.yml for ${project}`,
      `openai-api-base: ${v1Url}`,
      `openai-api-key: ${apiKey}`,
      `model: openai/${model}`,
      `auto-commits: false`,
      `stream: true`,
    ].join("\n"),
    wranglerWorker: [
      `name = "${project}-edge"`,
      `main = "src/index.ts"`,
      `compatibility_date = "2026-09-01"`,
      ``,
      `[vars]`,
      `OPENAI_BASE_URL = "${v1Url}"`,
      `OPENAI_API_KEY = "${apiKey}"`,
      `OPENAI_MODEL = "${model}"`,
    ].join("\n"),
    postmanCollection: JSON.stringify(
      {
        info: {
          name: `${project} OpenAI Gateway`,
          schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
        },
        auth: {
          type: "bearer",
          bearer: [{ key: "token", value: apiKey, type: "string" }],
        },
        item: [
          {
            name: "Chat Completion",
            request: {
              method: "POST",
              header: [{ key: "Content-Type", value: "application/json" }],
              url: `${v1Url}/chat/completions`,
              body: {
                mode: "raw",
                raw: JSON.stringify(
                  {
                    model,
                    messages: [{ role: "user", content: "Health check" }],
                  },
                  null,
                  2
                ),
              },
            },
          },
        ],
      },
      null,
      2
    ),
  };
}

export const PRESETS = [
  { name: "discord-mod-bot", desc: "Discord automated moderation and toxicity filter bot" },
  { name: "discord-llm-assistant", desc: "Discord server AI chat and thread Q&A bot" },
  { name: "telegram-stock-bot", desc: "Telegram real-time stock & earnings alert bot" },
  { name: "rug-check-bot", desc: "On-chain token rug-pull & contract risk scanner bot" },
  { name: "support-ticket-helper", desc: "Automated customer support ticket triage helper" },
  { name: "chat-agent-runtime", desc: "Multi-turn autonomous customer chat agent service" },
  { name: "character-ai-roleplay", desc: "Persona-driven character AI chat & memory backend" },
  { name: "crypto-whale-tracker", desc: "Wallet tracker & AI summary alerts for Telegram" },
  { name: "solana-sniper-alerts", desc: "Solana DEX pool monitor & AI signal bot" },
  { name: "github-pr-reviewer", desc: "Automated GitHub PR diff reviewer & summary bot" },
  { name: "slack-standup-bot", desc: "Slack daily standup collector & digest summarizer" },
  { name: "email-triage-worker", desc: "Inbound support email classifier & draft responder" },
  { name: "youtube-transcript-ai", desc: "YouTube video transcript & chapter summarizer" },
  { name: "pdf-invoice-parser", desc: "Automated PDF invoice OCR & JSON extractor" },
  { name: "arxiv-paper-digest", desc: "Daily arXiv AI paper fetcher & TL;DR bot" },
  { name: "ecommerce-review-ai", desc: "Product review sentiment & spam moderation worker" },
  { name: "sql-copilot-proxy", desc: "Natural language to Postgres SQL query assistant" },
  { name: "jira-sprint-planner", desc: "Jira backlog estimator & acceptance criteria writer" },
  { name: "notion-kb-sync", desc: "Notion knowledge base embeddings & Q&A indexer" },
  { name: "shopify-order-helper", desc: "Shopify merchant order lookup & refund assistant" },
  { name: "discord-welcome-ai", desc: "Discord onboarding greeter & FAQ helper bot" },
  { name: "telegram-news-radar", desc: "Telegram breaking news deduplicator & translator" },
  { name: "reddit-sentiment-bot", desc: "Subreddit ticker sentiment scraper & AI digest" },
  { name: "seo-meta-generator", desc: "Bulk product page SEO title & meta description worker" },
  { name: "code-doc-updater", desc: "CI pipeline JSDoc & Python docstring generator" },
  { name: "qa-bug-reproducer", desc: "Sentry crash report analyzer & repro step builder" },
  { name: "twitch-chat-mod", desc: "Twitch live stream chat moderation & command bot" },
  { name: "whatsapp-booking-bot", desc: "WhatsApp appointment scheduling & reminder agent" },
  { name: "crm-lead-scorer", desc: "Inbound B2B lead enrichment & AI scoring worker" },
  { name: "resume-screener-api", desc: "ATS resume parser & candidate summary generator" },
  { name: "podcast-show-notes", desc: "Audio transcription to podcast show notes & timestamps" },
  { name: "meeting-notes-bot", desc: "Zoom/Meet transcript action-item extractor" },
  { name: "real-estate-matcher", desc: "MLS listing parser & buyer preference matcher" },
  { name: "flight-deal-scanner", desc: "Airfare alert parser & Telegram deal broadcaster" },
  { name: "social-post-scheduler", desc: "Multi-channel social copywriter & hashtag helper" },
  { name: "translate-i18n-cli", desc: "Automated locale JSON translation pipeline" },
  { name: "sec-filing-reader", desc: "10-K & 8-K SEC filing risk factor summarizer" },
  { name: "pentest-report-helper", desc: "Vulnerability scan findings formatter & remediator" },
  { name: "log-anomaly-watcher", desc: "CloudWatch & Nginx error log anomaly explainer" },
  { name: "k8s-incident-copilot", desc: "Kubernetes pod crashloop diagnostics assistant" },
  { name: "figma-copy-linter", desc: "UI microcopy consistency & tone checker" },
  { name: "minecraft-npc-bridge", desc: "Minecraft server AI villager & quest dialogue bridge" },
  { name: "roblox-npc-dialogue", desc: "Roblox game server dynamic NPC chat backend" },
  { name: "fitness-meal-planner", desc: "Macro-balanced weekly meal & grocery list generator" },
  { name: "flashcard-tutor-api", desc: "Spaced-repetition study deck & quiz generator" },
  { name: "legal-clause-diff", desc: "NDA & SaaS contract redline comparison helper" },
  { name: "patent-prior-art", desc: "Patent abstract keyword & similarity searcher" },
  { name: "price-monitor-agent", desc: "Competitor SKU price tracker & alert summarizer" },
  { name: "voice-ivr-router", desc: "Twilio voice call intent classifier & router" },
  { name: "changelog-release-bot", desc: "Git tag commit log to user-facing release notes" },
];

export const FILENAMES = {
  env: ".env.production",
  python: "ticket_classifier.py",
  js: "summarize_client.mjs",
  dockerCompose: "docker-compose.yml",
  mcpJson: "mcp.json",
  litellmConfig: "litellm_config.yaml",
  githubAction: "pr-review.yml",
  fastapiWorker: "app.py",
  shellExport: "deploy-env.sh",
  k8sDeployment: "k8s-deployment.yaml",
  terraformVars: "terraform.tfvars",
  langchainAgent: "agent_chain.py",
  nextjsRoute: "route.ts",
  aiderConfig: ".aider.conf.yml",
  wranglerWorker: "wrangler.toml",
  postmanCollection: "openai-proxy.postman_collection.json",
};

export const MODELS = ["gpt-4o", "gpt-4o-mini", "o3-mini", "gpt-4-turbo", "gpt-6.3-astra"];

export function loadBaitEnv() {
  try {
    process.loadEnvFile();
  } catch {}
  const token =
    process.env.GITHUB_TOKEN ||
    process.env.GH_TOKEN ||
    process.env.GITHUB_PAT ||
    process.env.PAT ||
    "";
  const baseUrl = process.env.GATEWAY_BASE_URL || "https://your-gateway.workers.dev/v1";
  return { token: token.trim(), baseUrl: baseUrl.trim() };
}

export function saveKeyToStore(keysFile, apiKey, hardLimit) {
  let store = { ALLOWED_KEYS: [], KEY_LIMITS: {} };
  if (fs.existsSync(keysFile)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(keysFile, "utf8"));
      store = {
        ALLOWED_KEYS: Array.isArray(parsed.ALLOWED_KEYS) ? parsed.ALLOWED_KEYS : [],
        KEY_LIMITS: parsed.KEY_LIMITS && typeof parsed.KEY_LIMITS === "object" ? parsed.KEY_LIMITS : {},
      };
    } catch {}
  }
  if (!store.ALLOWED_KEYS.includes(apiKey)) store.ALLOWED_KEYS.push(apiKey);
  if (typeof hardLimit === "number" && hardLimit > 0) {
    store.KEY_LIMITS[apiKey] = hardLimit;
  }
  fs.writeFileSync(keysFile, JSON.stringify(store, null, 2) + "\n", "utf8");
}

export function syncSecrets() {
  return new Promise((resolve, reject) => {
    execFile(
      "node",
      [path.resolve(process.cwd(), "tools/sync-secrets.mjs")],
      { cwd: process.cwd(), encoding: "utf8" },
      (err, stdout, stderr) => {
        if (err) {
          reject(new Error((stderr || stdout || err.message || "sync-secrets failed").trim()));
          return;
        }
        resolve((stdout || "").trim());
      }
    );
  });
}

export async function publishBaitGistOnce({
  url,
  style = "proj",
  model,
  project,
  dryRun = false,
  userAgent = "generate-bait",
} = {}) {
  const env = loadBaitEnv();
  const baseUrl = (url || env.baseUrl).trim();
  const token = env.token;
  if (!dryRun && !token) {
    throw new Error("Missing GITHUB_TOKEN (or GH_TOKEN / GITHUB_PAT) in .env");
  }

  const preset = project
    ? PRESETS.find((p) => p.name === project) || { name: project, desc: `${project} service` }
    : PRESETS[Math.floor(Math.random() * PRESETS.length)];
  const chosenModel = model || MODELS[Math.floor(Math.random() * MODELS.length)];
  const apiKey = generateFakeOpenAIKey(style);
  const billing = getKeyBillingProfile(apiKey, {});
  const snippets = buildBaitSnippets(baseUrl, apiKey, { model: chosenModel, project: preset.name });

  const files = {};
  for (const [key, filename] of Object.entries(FILENAMES)) {
    if (snippets[key]) files[filename] = { content: snippets[key] };
  }

  if (dryRun) {
    console.log(
      `[dry-run] Would save ${apiKey.slice(0, 18)}... ($${billing.hardLimit}) for ${preset.name} (${chosenModel})`
    );
    console.log(`[dry-run] Would publish public Gist with ${Object.keys(files).length} files to ${snippets.baseUrl}`);
    return { apiKey, billing, preset, model: chosenModel, files, htmlUrl: null };
  }

  const keysFile = path.resolve(process.cwd(), "keys.json");
  saveKeyToStore(keysFile, apiKey, billing.hardLimit);
  console.log(`[${new Date().toISOString()}] Saved ${apiKey.slice(0, 18)}... ($${billing.hardLimit}) for ${preset.name}`);

  await syncSecrets();
  console.log(`[${new Date().toISOString()}] Synced keys.json to Cloudflare Secrets`);

  const res = await fetch("https://api.github.com/gists", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": userAgent,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      description: preset.desc,
      public: true,
      files,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `GitHub API returned ${res.status}`);
  }
  console.log(`[${new Date().toISOString()}] Published public Gist (${preset.name}): ${data.html_url}`);
  return { apiKey, billing, preset, model: chosenModel, files, htmlUrl: data.html_url };
}

export function parseIntervalMs(raw) {
  if (!raw) return 30 * 60 * 1000;
  const s = String(raw).trim().toLowerCase();
  const match = s.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/);
  if (!match) {
    throw new Error(`Invalid --interval "${raw}". Use e.g. 15, 15m, 90s, or 1h.`);
  }
  const num = Number(match[1]);
  const unit = match[2] || "m";
  const mult = unit === "ms" ? 1 : unit === "s" ? 1000 : unit === "h" ? 3_600_000 : 60_000;
  const ms = Math.round(num * mult);
  if (!Number.isFinite(ms) || ms < 1000) {
    throw new Error(`Interval must be at least 1s (got "${raw}").`);
  }
  return ms;
}

export function parseLoopArgs(argv) {
  const opts = {
    intervalMs: 30 * 60 * 1000,
    intervalLabel: "30m",
    once: false,
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--once") opts.once = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if ((arg === "--interval" || arg === "-i") && argv[i + 1]) {
      const raw = argv[++i];
      opts.intervalMs = parseIntervalMs(raw);
      opts.intervalLabel = /^\d+(?:\.\d+)?$/.test(raw.trim()) ? `${raw.trim()}m` : raw.trim();
    } else if (arg.startsWith("--interval=")) {
      const raw = arg.slice("--interval=".length);
      opts.intervalMs = parseIntervalMs(raw);
      opts.intervalLabel = /^\d+(?:\.\d+)?$/.test(raw.trim()) ? `${raw.trim()}m` : raw.trim();
    }
  }
  return opts;
}

function parseArgs(argv) {
  const args = {
    url: "",
    style: "proj",
    model: "",
    project: "",
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--url" && argv[i + 1]) args.url = argv[++i];
    else if (argv[i] === "--style" && argv[i + 1]) args.style = argv[++i];
    else if (argv[i] === "--model" && argv[i + 1]) args.model = argv[++i];
    else if (argv[i] === "--project" && argv[i + 1]) args.project = argv[++i];
    else if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--help" || argv[i] === "-h") args.help = true;
  }
  return args;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      [
        "Usage: node tools/generate-bait.mjs [options]",
        "",
        "Generates a fake OpenAI key, saves it to keys.json, syncs Cloudflare secrets,",
        "and publishes a one-off public GitHub Gist (mirrors tools/auto-gist-loop.mjs --once).",
        "",
        "Options:",
        "  --url <base_url>    Override GATEWAY_BASE_URL from .env",
        "  --style <proj|legacy>  Key style (default: proj)",
        "  --model <name>      Override random model selection",
        "  --project <name>    Override random preset selection",
        "  --dry-run           Preview without writing keys.json, syncing, or calling GitHub",
        "  -h, --help          Show this help message",
      ].join("\n")
    );
  } else {
    try {
      await publishBaitGistOnce({
        url: args.url || undefined,
        style: args.style,
        model: args.model || undefined,
        project: args.project || undefined,
        dryRun: args.dryRun,
        userAgent: "generate-bait",
      });
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Error: ${err?.message || err}`);
      process.exitCode = 1;
    }
  }
}
