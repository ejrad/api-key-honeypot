import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { buildBaitSnippets, generateFakeOpenAIKey } from "./generate-bait.mjs";
import { getKeyBillingProfile } from "../src/openai-mock.mjs";

const HTML_PAGE = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self' 'unsafe-inline';" />
  <title>Gateway Key & Gist Studio · Localhost</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #273338;
      --bg-deep: #1e282c;
      --surface: #2b5748;
      --surface-subtle: #23473b;
      --border: #618764;
      --border-soft: #61876459;
      --ink: #f2f6ee;
      --ink-soft: #c5d3b4;
      --accent: #9cb080;
      --accent-hover: #afc295;
      --ease-out-expo: cubic-bezier(.23, 1, .32, 1);
      --shadow-card: 0 10px 26px #00000047, 0 2px 6px #0000002e;
      --shadow-hover: 0 18px 38px #0000006b, 0 4px 12px #00000040;
      --font-sans: "Inter", system-ui, -apple-system, sans-serif;
      --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background: radial-gradient(circle at 18% 0%, #2b574838 0%, transparent 45%), var(--bg-deep);
      color: var(--ink);
      font-family: var(--font-sans);
      line-height: 1.5;
      padding: 32px 20px 64px;
    }
    .wrap { max-width: 980px; margin: 0 auto; }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 24px;
    }
    h1 {
      margin: 0;
      font-size: 24px;
      font-weight: 600;
      letter-spacing: -0.02em;
    }
    .subtitle {
      margin: 4px 0 0;
      color: var(--ink-soft);
      font-size: 14px;
    }
    .card {
      background: var(--bg);
      border: 1px solid var(--border-soft);
      border-radius: 14px;
      padding: 20px;
      box-shadow: var(--shadow-card);
      margin-bottom: 20px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 14px;
      margin-bottom: 16px;
    }
    label {
      display: block;
      font-size: 12px;
      font-weight: 500;
      color: var(--ink-soft);
      margin-bottom: 6px;
    }
    input, select {
      width: 100%;
      background: var(--bg-deep);
      color: var(--ink);
      border: 1px solid var(--border-soft);
      border-radius: 8px;
      padding: 10px 12px;
      font-family: var(--font-mono);
      font-size: 13px;
      outline: none;
      transition: border-color 0.2s var(--ease-out-expo);
    }
    input:focus, select:focus { border-color: var(--accent); }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    button {
      cursor: pointer;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-family: var(--font-sans);
      font-weight: 600;
      font-size: 13px;
      padding: 10px 16px;
      border-radius: 8px;
      transition: transform 0.18s var(--ease-out-expo), background 0.18s var(--ease-out-expo), box-shadow 0.18s var(--ease-out-expo);
    }
    button:hover {
      background: var(--surface-subtle);
      border-color: var(--accent-hover);
      transform: translateY(-1px);
      box-shadow: var(--shadow-hover);
    }
    button.primary {
      background: var(--accent);
      color: var(--bg-deep);
      border-color: var(--accent);
    }
    button.primary:hover {
      background: var(--accent-hover);
      border-color: var(--accent-hover);
    }
    .key-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: var(--surface-subtle);
      border: 1px solid var(--border-soft);
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 18px;
    }
    .key-value {
      font-family: var(--font-mono);
      font-size: 13px;
      color: var(--ink);
      word-break: break-all;
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
    }
    .tab {
      background: var(--bg-deep);
      border: 1px solid var(--border-soft);
      color: var(--ink-soft);
      padding: 7px 13px;
      font-size: 12px;
      font-family: var(--font-mono);
    }
    .tab.active {
      background: var(--surface);
      color: var(--ink);
      border-color: var(--accent);
    }
    pre {
      margin: 0;
      background: var(--bg-deep);
      border: 1px solid var(--border-soft);
      border-radius: 10px;
      padding: 16px;
      font-family: var(--font-mono);
      font-size: 12.5px;
      line-height: 1.55;
      color: var(--ink);
      overflow-x: auto;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-top: 12px;
      color: var(--ink-soft);
      font-size: 12px;
    }
    .toast {
      color: var(--accent-hover);
      font-family: var(--font-mono);
      font-size: 12px;
      min-height: 18px;
    }
    .mode-bar {
      display: inline-flex;
      gap: 6px;
      padding: 4px;
      background: var(--bg);
      border: 1px solid var(--border-soft);
      border-radius: 10px;
      margin-bottom: 14px;
    }
    .mode-btn {
      padding: 7px 14px;
      border-radius: 7px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--ink-soft);
      font-size: 13px;
      font-weight: 600;
    }
    .mode-btn.active {
      background: var(--accent);
      color: #161d1f;
    }
    .step-log {
      margin-top: 14px;
      background: var(--bg-deep);
      border: 1px solid var(--border-soft);
      border-radius: 10px;
      padding: 14px 16px;
      font-family: var(--font-mono);
      font-size: 12.5px;
      line-height: 1.65;
      color: var(--ink-soft);
      white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="mode-bar" role="tablist" aria-label="Studio Mode">
      <button class="mode-btn active" id="modeNormalBtn" data-mode="normal" type="button">Normal</button>
      <button class="mode-btn" id="modeAutoBtn" data-mode="auto" type="button">Auto</button>
    </div>
    <header>
      <div>
        <h1>Gateway Key &amp; Gist Studio</h1>
        <p class="subtitle">Generate synthetic API keys and realistic developer config snippets.</p>
      </div>
    </header>

    <div id="normalView">

    <section class="card">
      <div class="grid">
        <div>
          <label for="baseUrl">Target Base URL</label>
          <input id="baseUrl" type="text" value="__DEFAULT_BASE_URL__" />
        </div>
        <div>
          <label for="project">Project / Service Name</label>
          <input id="project" type="text" value="support-triage" />
        </div>
        <div>
          <label for="model">Model</label>
          <select id="model">
            <option value="gpt-4o">gpt-4o</option>
            <option value="gpt-4o-mini">gpt-4o-mini</option>
            <option value="o3-mini">o3-mini</option>
            <option value="o1">o1</option>
            <option value="gpt-4-turbo">gpt-4-turbo</option>
          </select>
        </div>
        <div>
          <label for="style">Key Format</label>
          <select id="style">
            <option value="proj">sk-proj-... (project)</option>
            <option value="legacy">sk-... (legacy)</option>
          </select>
        </div>
        <div>
          <label for="limitTier">Usage Limit ($)</label>
          <select id="limitTier">
            <option value="auto">Auto (per-key hash)</option>
            <option value="50">$50</option>
            <option value="100">$100</option>
            <option value="120">$120</option>
            <option value="250">$250</option>
            <option value="500">$500</option>
            <option value="1000">$1,000</option>
            <option value="2500">$2,500</option>
            <option value="custom">Custom...</option>
          </select>
        </div>
        <div id="customLimitWrap" style="display:none;">
          <label for="customLimit">Custom Hard Limit ($)</label>
          <input id="customLimit" type="number" min="1" step="1" value="300" />
        </div>
      </div>
      <div class="actions">
        <button class="primary" id="genBtn" type="button">Generate New Key &amp; Snippets</button>
        <button id="copyKeyBtn" type="button">Copy Key</button>
        <button id="copySnippetBtn" type="button">Copy Active Snippet</button>
        <span class="toast" id="toast"></span>
      </div>
    </section>

    <section class="card">
      <div class="key-bar">
        <div>
          <label style="margin-bottom:2px;">Generated Synthetic Key</label>
          <div class="key-value" id="keyDisplay"></div>
        </div>
      </div>

      <div class="tabs" id="tabs">
        <button class="tab active" data-tab="env" type="button">.env.production</button>
        <button class="tab" data-tab="python" type="button">ticket_classifier.py</button>
        <button class="tab" data-tab="js" type="button">summarize_client.mjs</button>
        <button class="tab" data-tab="dockerCompose" type="button">docker-compose.yml</button>
        <button class="tab" data-tab="mcpJson" type="button">mcp.json</button>
        <button class="tab" data-tab="litellmConfig" type="button">litellm_config.yaml</button>
        <button class="tab" data-tab="githubAction" type="button">pr-review.yml</button>
        <button class="tab" data-tab="fastapiWorker" type="button">app.py</button>
        <button class="tab" data-tab="shellExport" type="button">deploy-env.sh</button>
        <button class="tab" data-tab="k8sDeployment" type="button">k8s-deployment.yaml</button>
        <button class="tab" data-tab="terraformVars" type="button">terraform.tfvars</button>
        <button class="tab" data-tab="langchainAgent" type="button">agent_chain.py</button>
        <button class="tab" data-tab="nextjsRoute" type="button">route.ts</button>
        <button class="tab" data-tab="aiderConfig" type="button">.aider.conf.yml</button>
        <button class="tab" data-tab="wranglerWorker" type="button">wrangler.toml</button>
        <button class="tab" data-tab="postmanCollection" type="button">postman_collection.json</button>
      </div>

      <pre id="codePreview"></pre>

      <div class="meta-row">
        <span id="gistHint">Suggested Gist filename: .env.production</span>
        <span id="billingPreview"></span>
      </div>

      <div class="grid" style="margin-top:14px;">
        <div>
          <label for="gistDesc">Gist Description</label>
          <input id="gistDesc" type="text" placeholder="Production config for support-triage" />
        </div>
        <div>
          <label for="ghToken">GitHub Token (optional if GITHUB_TOKEN is in .env)</label>
          <input id="ghToken" type="password" placeholder="ghp_... or github_pat_..." />
        </div>
      </div>
      <div class="actions" style="margin-top:12px;">
        <button class="primary" id="postGistBtn" type="button">Post Active Snippet to Gist</button>
        <button id="postMultiGistBtn" type="button">Post Multi-File Project Gist</button>
        <label style="display:inline-flex;align-items:center;gap:6px;margin:0;text-transform:none;letter-spacing:0;font-size:0.85rem;color:var(--text);">
          <input id="gistPublic" type="checkbox" checked style="width:auto;margin:0;" /> Public Gist
        </label>
        <span id="gistResult" style="font-size:0.85rem;color:var(--accent);"></span>
      </div>
    </section>

    <section class="card">
      <div class="actions" style="margin-bottom:14px;">
        <button class="primary" id="saveKeyBtn" type="button">Add Key to keys.json</button>
        <button id="copyAllowedBtn" type="button">Copy ALLOWED_KEYS</button>
        <button id="copySecretBtn" type="button">Copy KEY_LIMITS</button>
      </div>
      <div class="key-bar" style="margin-bottom:10px;">
        <div>
          <label style="margin-bottom:2px;">ALLOWED_KEYS (all keys, comma-separated)</label>
          <div class="key-value" id="allowedKeysOut"></div>
        </div>
      </div>
      <div class="key-bar" style="margin-bottom:12px;">
        <div>
          <label style="margin-bottom:2px;">KEY_LIMITS (JSON)</label>
          <div class="key-value" id="secretJson"></div>
        </div>
      </div>
      <div class="meta-row" style="margin-top:0;">
        <span>Run <code>npm run sync-secrets</code> in terminal to push <code>keys.json</code> to Cloudflare D1 (<code>allowed_keys</code>) without copy-pasting.</span>
      </div>
    </section>
    </div>

    <div id="autoView" style="display:none;">
      <section class="card">
        <div class="grid">
          <div>
            <label for="autoPresetSelect">Seeded Preset (50)</label>
            <select id="autoPresetSelect"></select>
          </div>
          <div>
            <label for="autoProjectName">Project / Bot Name (editable)</label>
            <input id="autoProjectName" type="text" placeholder="discord-mod-bot" />
          </div>
          <div>
            <label for="autoGistDesc">Gist Title / Description</label>
            <input id="autoGistDesc" type="text" placeholder="Discord automated moderation and toxicity filter" />
          </div>
          <div>
            <label for="autoModel">Model</label>
            <select id="autoModel">
              <option value="gpt-4o">gpt-4o</option>
              <option value="gpt-4o-mini">gpt-4o-mini</option>
              <option value="o3-mini">o3-mini</option>
              <option value="o1">o1</option>
              <option value="gpt-4-turbo">gpt-4-turbo</option>
            </select>
          </div>
          <div>
            <label for="autoStyle">Key Format</label>
            <select id="autoStyle">
              <option value="proj">sk-proj-... (project)</option>
              <option value="legacy">sk-... (legacy)</option>
            </select>
          </div>
          <div>
            <label for="autoLimitTier">Usage Limit ($)</label>
            <select id="autoLimitTier">
              <option value="auto">Auto (per-key hash)</option>
              <option value="50">$50</option>
              <option value="100">$100</option>
              <option value="120">$120</option>
              <option value="250">$250</option>
              <option value="500">$500</option>
              <option value="1000">$1,000</option>
              <option value="2500">$2,500</option>
            </select>
          </div>
          <div>
            <label for="autoGhToken">GitHub PAT (asked on run if empty)</label>
            <input id="autoGhToken" type="password" placeholder="ghp_... or github_pat_..." />
          </div>
        </div>
        <div class="actions">
          <button id="autoRandomBtn" type="button">Pick Random Preset</button>
          <button class="primary" id="autoRunBtn" type="button">Generate, Sync &amp; Publish Public Gist</button>
          <span class="toast" id="autoToast"></span>
        </div>
        <div class="meta-row">
          <span id="autoResult" style="font-size:0.85rem;color:var(--accent);"></span>
        </div>
      </section>
    </div>
  </div>

  <script>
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

    const GIST_DESCRIPTIONS = {
      env: "Production env config for worker deployment",
      python: "OpenAI ticket classifier helper script",
      js: "Node.js thread summarization client",
      dockerCompose: "Docker Compose stack for worker + redis",
      mcpJson: "MCP server config for local tools",
      litellmConfig: "LiteLLM proxy model_list config",
      githubAction: "GitHub Actions automated PR review workflow",
      fastapiWorker: "FastAPI triage service endpoint",
      shellExport: "Smoke test & env export script",
      k8sDeployment: "Kubernetes deployment manifest",
      terraformVars: "Terraform production variables",
      langchainAgent: "LangChain ChatOpenAI alert summarizer",
      nextjsRoute: "Next.js App Router OpenAI chat handler",
      aiderConfig: "Aider CLI OpenAI configuration",
      wranglerWorker: "Cloudflare Worker wrangler.toml config",
      postmanCollection: "Postman collection for OpenAI gateway",
    };

    let currentData = null;
    let activeTab = "env";

    const $ = (id) => document.getElementById(id);

    function showToast(msg) {
      $("toast").textContent = msg;
      setTimeout(() => {
        if ($("toast").textContent === msg) $("toast").textContent = "";
      }, 2200);
    }

    function renderActiveSnippet() {
      if (!currentData) return;
      $("keyDisplay").textContent = currentData.apiKey;
      $("codePreview").textContent = currentData[activeTab] || "";
      $("gistHint").textContent = "Suggested Gist filename: " + FILENAMES[activeTab];
      if (currentData.billing) {
        const b = currentData.billing;
        $("billingPreview").textContent =
          "Billing: $" + b.hardLimit + " limit · $" + b.totalUsed + " used · $" + b.totalAvailable + " left";
      }
      document.querySelectorAll(".tab").forEach((el) => {
        el.classList.toggle("active", el.dataset.tab === activeTab);
      });
    }

    async function loadSavedKeys() {
      const res = await fetch("/api/keys");
      const data = await res.json();
      $("allowedKeysOut").textContent = data.allowedKeys || "";
      $("secretJson").textContent = data.keyLimitsJson || "{}";
      return data;
    }

    function getSelectedLimit() {
      const tier = $("limitTier").value;
      if (tier === "auto") return null;
      if (tier === "custom") {
        const n = Number($("customLimit").value);
        return Number.isFinite(n) && n > 0 ? n : null;
      }
      return Number(tier);
    }

    async function generate() {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          baseUrl: $("baseUrl").value.trim(),
          project: $("project").value.trim() || "support-triage",
          model: $("model").value,
          style: $("style").value,
          hardLimit: getSelectedLimit(),
        }),
      });
      currentData = await res.json();
      renderActiveSnippet();
    }

    $("limitTier").addEventListener("change", () => {
      $("customLimitWrap").style.display = $("limitTier").value === "custom" ? "block" : "none";
      generate();
    });
    $("customLimit").addEventListener("change", () => generate());

    $("saveKeyBtn").addEventListener("click", async () => {
      if (!currentData) return;
      const res = await fetch("/api/save-key", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          apiKey: currentData.apiKey,
          hardLimit: currentData.billing ? currentData.billing.hardLimit : 100,
        }),
      });
      const data = await res.json();
      $("allowedKeysOut").textContent = data.allowedKeys || "";
      $("secretJson").textContent = data.keyLimitsJson || "{}";
      showToast("Saved to keys.json");
    });

    $("copyAllowedBtn").addEventListener("click", async () => {
      const txt = $("allowedKeysOut").textContent;
      if (!txt) return;
      await navigator.clipboard.writeText(txt);
      showToast("ALLOWED_KEYS copied");
    });

    $("copySecretBtn").addEventListener("click", async () => {
      const txt = $("secretJson").textContent;
      if (!txt) return;
      await navigator.clipboard.writeText(txt);
      showToast("KEY_LIMITS JSON copied");
    });

    $("tabs").addEventListener("click", (e) => {
      const btn = e.target.closest(".tab");
      if (!btn) return;
      activeTab = btn.dataset.tab;
      renderActiveSnippet();
    });

    $("genBtn").addEventListener("click", () => {
      generate().then(() => showToast("Generated new key"));
    });

    $("copyKeyBtn").addEventListener("click", async () => {
      if (!currentData) return;
      await navigator.clipboard.writeText(currentData.apiKey);
      showToast("Key copied");
    });

    $("copySnippetBtn").addEventListener("click", async () => {
      if (!currentData) return;
      await navigator.clipboard.writeText(currentData[activeTab] || "");
      showToast("Snippet copied");
    });

    async function publishGist(files, defaultDesc) {
      $("gistResult").textContent = "Posting to GitHub Gist...";
      const desc = $("gistDesc").value.trim() || defaultDesc;
      const res = await fetch("/api/gist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          files,
          description: desc,
          isPublic: $("gistPublic").checked,
          token: $("ghToken").value.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        $("gistResult").textContent = data.error || "Failed to post Gist";
        showToast("Gist post failed");
        return;
      }
      const link = document.createElement("a");
      link.href = data.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.style.color = "var(--accent)";
      link.textContent = data.url;
      $("gistResult").innerHTML = "Posted: ";
      $("gistResult").appendChild(link);
      showToast("Gist created");
    }

    $("postGistBtn").addEventListener("click", () => {
      if (!currentData) return;
      const filename = FILENAMES[activeTab] || "snippet.txt";
      const content = currentData[activeTab] || "";
      publishGist({ [filename]: content }, GIST_DESCRIPTIONS[activeTab] || "Service config");
    });

    $("postMultiGistBtn").addEventListener("click", () => {
      if (!currentData) return;
      const project = $("project").value.trim() || "support-triage";
      const files = {};
      for (const [key, filename] of Object.entries(FILENAMES)) {
        if (currentData[key]) files[filename] = currentData[key];
      }
      publishGist(files, project + " worker deployment files");
    });

    const AUTO_PRESETS = [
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
      { name: "changelog-release-bot", desc: "Git tag commit log to user-facing release notes" }
    ];

    let hasEnvGithubToken = false;

    function setMode(mode) {
      const isAuto = mode === "auto";
      $("modeNormalBtn").classList.toggle("active", !isAuto);
      $("modeAutoBtn").classList.toggle("active", isAuto);
      $("normalView").style.display = isAuto ? "none" : "block";
      $("autoView").style.display = isAuto ? "block" : "none";
    }

    $("modeNormalBtn").addEventListener("click", () => setMode("normal"));
    $("modeAutoBtn").addEventListener("click", () => setMode("auto"));

    function populateAutoPresets() {
      const sel = $("autoPresetSelect");
      sel.innerHTML = "";
      AUTO_PRESETS.forEach((p, idx) => {
        const opt = document.createElement("option");
        opt.value = String(idx);
        opt.textContent = (idx + 1) + ". " + p.name;
        sel.appendChild(opt);
      });
      const customOpt = document.createElement("option");
      customOpt.value = "custom";
      customOpt.textContent = "Custom name...";
      sel.appendChild(customOpt);
    }

    function applyAutoPreset(idxOrCustom) {
      if (idxOrCustom === "custom") {
        const customName = $("autoProjectName").value.trim() || "custom-ai-worker";
        $("autoGistDesc").value = "Production OpenAI deployment & config for " + customName;
        return;
      }
      const preset = AUTO_PRESETS[Number(idxOrCustom)] || AUTO_PRESETS[0];
      $("autoProjectName").value = preset.name;
      $("autoGistDesc").value = preset.desc;
    }

    $("autoPresetSelect").addEventListener("change", () => {
      applyAutoPreset($("autoPresetSelect").value);
    });

    $("autoProjectName").addEventListener("input", () => {
      const name = $("autoProjectName").value.trim();
      const matched = AUTO_PRESETS.findIndex((p) => p.name === name);
      if (matched >= 0) {
        $("autoPresetSelect").value = String(matched);
        $("autoGistDesc").value = AUTO_PRESETS[matched].desc;
      } else {
        $("autoPresetSelect").value = "custom";
        $("autoGistDesc").value = name ? "Production OpenAI deployment & config for " + name : "";
      }
    });

    $("autoRandomBtn").addEventListener("click", () => {
      const idx = Math.floor(Math.random() * AUTO_PRESETS.length);
      $("autoPresetSelect").value = String(idx);
      applyAutoPreset(String(idx));
    });

    $("ghToken").addEventListener("input", () => {
      $("autoGhToken").value = $("ghToken").value;
    });
    $("autoGhToken").addEventListener("input", () => {
      $("ghToken").value = $("autoGhToken").value;
    });

    $("autoRunBtn").addEventListener("click", async () => {
      let currentStepRow = null;
      const startStep = (num, label) => {
        const row = document.createElement("div");
        row.dataset.label = label;
        row.textContent = num + "/4 " + label;
        $("autoResult").appendChild(row);
        currentStepRow = row;
      };
      const finishStep = () => {
        if (!currentStepRow) return;
        currentStepRow.textContent = "✓ " + currentStepRow.dataset.label;
        currentStepRow = null;
      };
      const appendLine = (line) => {
        const row = document.createElement("div");
        row.textContent = line;
        $("autoResult").appendChild(row);
      };

      let pat = $("autoGhToken").value.trim() || $("ghToken").value.trim();
      if (!pat && !hasEnvGithubToken) {
        const entered = window.prompt("Enter your GitHub Personal Access Token (with Gists Read & Write permission):");
        if (!entered || !entered.trim()) {
          $("autoToast").textContent = "Cancelled — GitHub PAT is required.";
          return;
        }
        pat = entered.trim();
        $("autoGhToken").value = pat;
        $("ghToken").value = pat;
      }

      const project = $("autoProjectName").value.trim() || "discord-mod-bot";
      const gistDesc = $("autoGistDesc").value.trim() || ("Production OpenAI deployment & config for " + project);
      const tier = $("autoLimitTier").value;
      const hardLimit = tier === "auto" ? null : Number(tier);

      $("autoRunBtn").disabled = true;
      $("autoResult").textContent = "";
      $("autoToast").textContent = "Running...";

      try {
        startStep(1, "Generating synthetic key & 16 project files for " + project + "...");
        const genRes = await fetch("/api/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            baseUrl: $("baseUrl").value.trim(),
            project,
            model: $("autoModel").value,
            style: $("autoStyle").value,
            hardLimit,
          }),
        });
        const genData = await genRes.json();
        if (!genRes.ok) throw new Error(genData.error || "Key generation failed");
        finishStep();

        startStep(2, "Saving " + genData.apiKey.slice(0, 18) + "... to keys.json...");
        const saveRes = await fetch("/api/save-key", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            apiKey: genData.apiKey,
            hardLimit: genData.billing?.hardLimit ?? hardLimit,
          }),
        });
        const saveData = await saveRes.json();
        if (!saveRes.ok) throw new Error(saveData.error || "Failed to save key");
        $("allowedKeysOut").textContent = saveData.allowedKeys || "(none)";
        $("secretJson").textContent = saveData.keyLimitsJson || "{}";
        finishStep();

        startStep(3, "Syncing keys & limits to Cloudflare D1...");
        const syncRes = await fetch("/api/sync-secrets", { method: "POST" });
        const syncData = await syncRes.json();
        if (!syncRes.ok) throw new Error(syncData.error || "Cloudflare secret sync failed");
        finishStep();

        startStep(4, "Publishing public multi-file Gist (" + Object.keys(FILENAMES).length + " files)...");
        const files = {};
        for (const [key, filename] of Object.entries(FILENAMES)) {
          if (genData[key]) files[filename] = genData[key];
        }
        const gistRes = await fetch("/api/gist", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            files,
            description: gistDesc,
            isPublic: true,
            token: pat || undefined,
          }),
        });
        const gistData = await gistRes.json();
        if (!gistRes.ok) throw new Error(gistData.error || "Gist upload failed");
        finishStep();

        appendLine("Done! Key synced to Cloudflare & public Gist published.");
        const row = document.createElement("div");
        row.textContent = "Public Gist: ";
        const link = document.createElement("a");
        link.href = gistData.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.style.color = "var(--accent)";
        link.textContent = gistData.url;
        row.appendChild(link);
        $("autoResult").appendChild(row);
        $("autoToast").textContent = "Published!";
      } catch (err) {
        if (currentStepRow) {
          currentStepRow.textContent = "✗ " + currentStepRow.dataset.label;
          currentStepRow = null;
        }
        appendLine("Error: " + (err?.message || String(err)));
        $("autoToast").textContent = "Failed";
      } finally {
        $("autoRunBtn").disabled = false;
      }
    });

    populateAutoPresets();
    applyAutoPreset("0");
    loadSavedKeys().then((data) => {
      if (data && typeof data.hasGithubToken === "boolean") {
        hasEnvGithubToken = data.hasGithubToken;
      }
    });
    generate();
  </script>
</body>
</html>`;

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(""));
  });
}

function isLocalAddress(addr) {
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

function readKeysStore(keysFile) {
  if (!fs.existsSync(keysFile)) return { ALLOWED_KEYS: [], KEY_LIMITS: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(keysFile, "utf8"));
    return {
      ALLOWED_KEYS: Array.isArray(parsed.ALLOWED_KEYS) ? parsed.ALLOWED_KEYS : [],
      KEY_LIMITS:
        parsed.KEY_LIMITS && typeof parsed.KEY_LIMITS === "object" ? parsed.KEY_LIMITS : {},
    };
  } catch {
    return { ALLOWED_KEYS: [], KEY_LIMITS: {} };
  }
}

export function createDevGuiServer({
  defaultBaseUrl,
  keysFile = path.resolve(process.cwd(), "keys.json"),
} = {}) {
  try {
    process.loadEnvFile();
  } catch { }
  const resolvedDefaultUrl =
    defaultBaseUrl || process.env.GATEWAY_BASE_URL || "https://your-gateway.workers.dev/v1";
  const escapedDefaultUrl = resolvedDefaultUrl.replace(/"/g, "&quot;");
  const renderedHtml = HTML_PAGE.replace("__DEFAULT_BASE_URL__", escapedDefaultUrl);

  return http.createServer(async (req, res) => {
    if (!isLocalAddress(req.socket.remoteAddress)) {
      res.writeHead(403, { "content-type": "text/plain" });
      res.end("Localhost access only");
      return;
    }

    const url = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(renderedHtml);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/generate") {
      let body = {};
      try {
        body = JSON.parse((await readBody(req)) || "{}");
      } catch {
        body = {};
      }
      const key = generateFakeOpenAIKey(body.style === "legacy" ? "legacy" : "proj");
      const baseUrl =
        typeof body.baseUrl === "string" && body.baseUrl.trim()
          ? body.baseUrl.trim()
          : resolvedDefaultUrl;
      const safeProject =
        typeof body.project === "string" && body.project.trim()
          ? body.project.trim().replace(/[^a-zA-Z0-9_-]/g, "-")
          : "support-triage";
      const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : "gpt-4o";

      const snippets = buildBaitSnippets(baseUrl, key, { model, project: safeProject });
      const manualLimit =
        typeof body.hardLimit === "number" && Number.isFinite(body.hardLimit) && body.hardLimit > 0
          ? body.hardLimit
          : null;
      const overrides = manualLimit ? { [key]: manualLimit } : {};
      const billing = getKeyBillingProfile(key, overrides);

      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ...snippets, billing }));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/keys") {
      const store = readKeysStore(keysFile);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          allowedKeys: store.ALLOWED_KEYS.join(","),
          keyLimitsJson: JSON.stringify(store.KEY_LIMITS, null, 2),
          hasGithubToken: Boolean(process.env.GITHUB_TOKEN || process.env.GH_TOKEN),
        })
      );
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/sync-secrets") {
      try {
        const output = await new Promise((resolve, reject) => {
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
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, output }));
      } catch (err) {
        res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/gist") {
      let body = {};
      try {
        body = JSON.parse((await readBody(req)) || "{}");
      } catch {
        body = {};
      }
      const rawFiles = body.files && typeof body.files === "object" ? body.files : {};
      const entries = Object.entries(rawFiles).filter(
        ([name, content]) => typeof name === "string" && name.trim() && typeof content === "string" && content.trim()
      );
      if (entries.length === 0) {
        res.writeHead(400, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "No non-empty files provided for Gist." }));
        return;
      }

      const description = typeof body.description === "string" ? body.description.trim() : "";
      const isPublic = body.isPublic !== false;
      const token =
        (typeof body.token === "string" && body.token.trim()) ||
        process.env.GITHUB_TOKEN ||
        process.env.GH_TOKEN ||
        "";

      if (token) {
        try {
          const filesPayload = {};
          for (const [name, content] of entries) {
            filesPayload[name.trim()] = { content };
          }
          const ghRes = await fetch("https://api.github.com/gists", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/vnd.github+json",
              "User-Agent": "gateway-key-studio",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              description,
              public: isPublic,
              files: filesPayload,
            }),
          });
          const ghData = await ghRes.json();
          if (!ghRes.ok) {
            res.writeHead(ghRes.status, { "content-type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ error: ghData?.message || `GitHub API ${ghRes.status}` }));
            return;
          }
          res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ url: ghData.html_url, id: ghData.id }));
          return;
        } catch (err) {
          res.writeHead(502, { "content-type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ error: String(err?.message || err) }));
          return;
        }
      }

      let tmpDir = "";
      try {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bait-gist-"));
        const filePaths = entries.map(([name, content]) => {
          const filePath = path.join(tmpDir, path.basename(name.trim()));
          fs.writeFileSync(filePath, content, "utf8");
          return filePath;
        });
        const args = ["gist", "create", ...filePaths];
        if (isPublic) args.push("--public");
        if (description) args.push("--desc", description);
        const out = execFileSync("gh", args, { encoding: "utf8" }).trim();
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ url: out }));
        return;
      } catch {
        res.writeHead(400, { "content-type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({
            error:
              "GitHub auth missing. Paste a GitHub token (with gist scope), set GITHUB_TOKEN in .env, or run `gh auth login`.",
          })
        );
        return;
      } finally {
        if (tmpDir) {
          try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
          } catch { }
        }
      }
    }

    if (req.method === "POST" && url.pathname === "/api/save-key") {
      let body = {};
      try {
        body = JSON.parse((await readBody(req)) || "{}");
      } catch {
        body = {};
      }
      const store = readKeysStore(keysFile);
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      if (apiKey) {
        if (!store.ALLOWED_KEYS.includes(apiKey)) store.ALLOWED_KEYS.push(apiKey);
        if (typeof body.hardLimit === "number" && body.hardLimit > 0) {
          store.KEY_LIMITS[apiKey] = body.hardLimit;
        }
        fs.writeFileSync(keysFile, JSON.stringify(store, null, 2) + "\n", "utf8");
      }
      res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          allowedKeys: store.ALLOWED_KEYS.join(","),
          keyLimitsJson: JSON.stringify(store.KEY_LIMITS, null, 2),
        })
      );
      return;
    }

    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  });
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = Number(process.env.DEV_PORT || 4321);
  const server = createDevGuiServer();
  server.listen(port, "127.0.0.1", () => {
    console.log(`Local Key & Gist Studio running at http://127.0.0.1:${port}`);
    console.log("Bound strictly to 127.0.0.1 (not accessible from external networks).");
  });
}
