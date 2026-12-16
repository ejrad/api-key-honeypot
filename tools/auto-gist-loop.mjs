import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { buildBaitSnippets, generateFakeOpenAIKey } from "./generate-bait.mjs";
import { getKeyBillingProfile } from "../src/openai-mock.mjs";

const INTERVAL_MS = 30 * 60 * 1000;

const PRESETS = [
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

const FILENAMES = {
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

const MODELS = ["gpt-4o", "gpt-4o-mini", "o3-mini", "gpt-4-turbo", "gpt-6.3-astra"];

function loadEnv() {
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

function saveKeyToStore(keysFile, apiKey, hardLimit) {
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

function syncSecrets() {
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

async function runOnce() {
  const { token, baseUrl } = loadEnv();
  if (!token) {
    throw new Error("Missing GITHUB_TOKEN (or GH_TOKEN / GITHUB_PAT) in .env");
  }

  const preset = PRESETS[Math.floor(Math.random() * PRESETS.length)];
  const model = MODELS[Math.floor(Math.random() * MODELS.length)];
  const apiKey = generateFakeOpenAIKey("proj");
  const billing = getKeyBillingProfile(apiKey, {});
  const snippets = buildBaitSnippets(baseUrl, apiKey, { model, project: preset.name });

  const keysFile = path.resolve(process.cwd(), "keys.json");
  saveKeyToStore(keysFile, apiKey, billing.hardLimit);
  console.log(`[${new Date().toISOString()}] Saved ${apiKey.slice(0, 18)}... ($${billing.hardLimit}) for ${preset.name}`);

  await syncSecrets();
  console.log(`[${new Date().toISOString()}] Synced keys.json to Cloudflare Secrets`);

  const files = {};
  for (const [key, filename] of Object.entries(FILENAMES)) {
    if (snippets[key]) files[filename] = { content: snippets[key] };
  }

  const res = await fetch("https://api.github.com/gists", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "auto-gist-loop",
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
}

const once = process.argv.includes("--once");

async function tick() {
  try {
    await runOnce();
  } catch (err) {
    console.error(`[${new Date().toISOString()}] Error: ${err?.message || err}`);
    if (once) process.exitCode = 1;
  }
}

await tick();

if (!once) {
  console.log(`Auto-gist loop active. Next upload in 30 minutes (Ctrl+C to stop).`);
  setInterval(tick, INTERVAL_MS);
}
