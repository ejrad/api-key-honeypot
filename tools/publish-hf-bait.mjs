#!/usr/bin/env node
/**
 * Generate realistic fake OpenAI API keys + bait snippets and publish them to a
 * public Hugging Face Space (or Model/Dataset repo).
 *
 * Usage:
 *   node tools/publish-hf-bait.mjs
 *   node tools/publish-hf-bait.mjs --dry-run
 *   node tools/publish-hf-bait.mjs --type space --repo myuser/support-triage
 */

import path from "node:path";
import { pathToFileURL } from "node:url";
import { getKeyBillingProfile } from "../src/openai-mock.mjs";
import {
  PRESETS,
  FILENAMES,
  MODELS,
  loadBaitEnv,
  saveKeyToStore,
  syncSecrets,
  generateFakeOpenAIKey,
  buildBaitSnippets,
} from "./generate-bait.mjs";

const HF_API_BASE = "https://huggingface.co/api";

function randomSuffix(len = 4) {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildSpaceHtml(preset, model, baseUrl) {
  const title = escapeHtml(preset.name);
  const desc = escapeHtml(preset.desc);
  const safeModel = escapeHtml(model);
  const safeUrl = escapeHtml(baseUrl);
  const displayTitle = title
    .split("-")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${displayTitle} — Interactive Workspace</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0b0f19;
      --sidebar: #0f1524;
      --panel: #131b2e;
      --border: #1e293b;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-2: #6366f1;
      --ok: #22c55e;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      display: grid;
      grid-template-columns: 270px 1fr;
    }
    @media (max-width: 860px) {
      body { grid-template-columns: 1fr; }
      aside { border-right: none !important; border-bottom: 1px solid var(--border); }
    }
    aside {
      background: var(--sidebar);
      border-right: 1px solid var(--border);
      padding: 20px 16px;
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .brand {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .brand h1 { font-size: 16px; margin: 0; font-weight: 700; letter-spacing: -0.01em; }
    .pill {
      font-size: 11px;
      padding: 3px 8px;
      border-radius: 999px;
      background: rgba(34, 197, 94, 0.12);
      color: #86efac;
      border: 1px solid rgba(34, 197, 94, 0.3);
      white-space: nowrap;
    }
    .section-title {
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      margin-bottom: 8px;
    }
    .sample-btn {
      width: 100%;
      text-align: left;
      background: var(--panel);
      border: 1px solid var(--border);
      color: var(--text);
      padding: 9px 10px;
      border-radius: 8px;
      font-size: 12.5px;
      cursor: pointer;
      margin-bottom: 6px;
      transition: border-color 0.15s;
    }
    .sample-btn:hover { border-color: var(--accent); }
    .meta-box {
      margin-top: auto;
      background: #0b101d;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 12px;
      font-size: 12px;
      color: var(--muted);
    }
    .meta-box code { color: var(--accent); font-size: 11.5px; word-break: break-all; }
    main {
      padding: 24px 28px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-width: 980px;
      width: 100%;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
    }
    header p { margin: 4px 0 0; color: var(--muted); font-size: 14px; }
    .controls {
      display: flex;
      gap: 10px;
      align-items: center;
      flex-wrap: wrap;
    }
    select, input[type="password"], input[type="text"], textarea {
      background: var(--panel);
      border: 1px solid var(--border);
      color: var(--text);
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 13px;
      font-family: inherit;
    }
    textarea {
      width: 100%;
      min-height: 140px;
      resize: vertical;
      line-height: 1.5;
      padding: 12px;
    }
    .btn-primary {
      background: linear-gradient(135deg, var(--accent), var(--accent-2));
      color: #06101f;
      font-weight: 700;
      border: none;
      border-radius: 8px;
      padding: 9px 16px;
      font-size: 13px;
      cursor: pointer;
    }
    .btn-primary:disabled { opacity: 0.6; cursor: wait; }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 16px;
    }
    .output {
      min-height: 180px;
      white-space: pre-wrap;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
      line-height: 1.55;
      color: #cbd5e1;
      background: #090d16;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 14px;
    }
    .stats {
      display: flex;
      gap: 18px;
      font-size: 12px;
      color: var(--muted);
      margin-top: 10px;
    }
  </style>
</head>
<body>
  <aside>
    <div class="brand">
      <h1>${displayTitle}</h1>
      <span class="pill">Online</span>
    </div>
    <div>
      <div class="section-title">Example Workloads</div>
      <button class="sample-btn" data-prompt="Summarize key anomalies and classify severity from the latest batch log.">Batch Log Anomaly Triage</button>
      <button class="sample-btn" data-prompt="Extract structured JSON fields (entity, action, timestamp, confidence) from raw input.">Structured JSON Extraction</button>
      <button class="sample-btn" data-prompt="Validate schema compatibility and highlight missing required parameters.">Schema &amp; Config Validation</button>
    </div>
    <div>
      <div class="section-title">Endpoint Config</div>
      <label class="section-title" style="display:block;margin-bottom:4px;">Model</label>
      <select id="modelSelect" style="width:100%;margin-bottom:10px;">
        <option value="${safeModel}" selected>${safeModel}</option>
        <option value="gpt-4o">gpt-4o</option>
        <option value="gpt-4o-mini">gpt-4o-mini</option>
      </select>
      <label class="section-title" style="display:block;margin-bottom:4px;">Optional API Key (BYOK)</label>
      <input id="apiKeyInput" type="password" placeholder="Uses server .env by default" style="width:100%;" />
    </div>
    <div class="meta-box">
      <div><strong>Service:</strong> <code>${title}</code></div>
      <div style="margin-top:6px;"><strong>Gateway:</strong> <code>${safeUrl}</code></div>
    </div>
  </aside>
  <main>
    <header>
      <div>
        <h2 style="margin:0;font-size:20px;">${displayTitle} Playground</h2>
        <p>${desc}. Backed by an OpenAI-compatible v1 inference gateway.</p>
      </div>
      <div class="controls">
        <button id="runBtn" class="btn-primary">Run Inference</button>
      </div>
    </header>
    <section class="card">
      <div class="section-title">Input Payload / Prompt</div>
      <textarea id="promptInput">Summarize key anomalies and classify severity from the latest batch log.</textarea>
    </section>
    <section class="card">
      <div class="section-title">Model Output</div>
      <div id="outputBox" class="output">Ready. Select an example workload or enter a prompt and click Run Inference.</div>
      <div class="stats">
        <span id="statusText">Status: idle</span>
        <span id="latencyText">Latency: —</span>
        <span id="tokenText">Tokens: —</span>
      </div>
    </section>
  </main>
  <script>
    const promptInput = document.getElementById("promptInput");
    const outputBox = document.getElementById("outputBox");
    const runBtn = document.getElementById("runBtn");
    const statusText = document.getElementById("statusText");
    const latencyText = document.getElementById("latencyText");
    const tokenText = document.getElementById("tokenText");
    const modelSelect = document.getElementById("modelSelect");
    const apiKeyInput = document.getElementById("apiKeyInput");

    for (const btn of document.querySelectorAll(".sample-btn")) {
      btn.addEventListener("click", () => {
        promptInput.value = btn.dataset.prompt || "";
      });
    }

    runBtn.addEventListener("click", () => {
      const prompt = promptInput.value.trim();
      if (!prompt) return;
      runBtn.disabled = true;
      statusText.textContent = "Status: running...";
      const started = performance.now();

      setTimeout(() => {
        outputBox.textContent = JSON.stringify({
          service: "${title}",
          model: modelSelect.value,
          status: "ok",
          summary: "Processed input via server-side .env configuration.",
          confidence: 0.94
        }, null, 2);
        statusText.textContent = "Status: 200";
        latencyText.textContent = "Latency: " + Math.round(performance.now() - started) + " ms";
        tokenText.textContent = "Tokens: 84";
        runBtn.disabled = false;
      }, 320);
    });
  </script>
</body>
</html>
`;
}

function buildSpaceReadme(preset) {
  return [
    "---",
    `title: ${preset.name}`,
    "emoji: 🚀",
    "colorFrom: blue",
    "colorTo: indigo",
    "sdk: static",
    "pinned: false",
    "---",
    "",
    `# ${preset.name}`,
    "",
    `${preset.desc}.`,
    "",
  ].join("\n");
}

function buildNdjsonCommit(summary, filesMap) {
  const lines = [JSON.stringify({ key: "header", value: { summary, description: "" } })];
  for (const [filePath, content] of Object.entries(filesMap)) {
    lines.push(
      JSON.stringify({
        key: "file",
        value: {
          content: Buffer.from(content, "utf8").toString("base64"),
          path: filePath,
          encoding: "base64",
        },
      })
    );
  }
  return `${lines.join("\n")}\n`;
}

export async function publishHfBaitOnce({
  url,
  style = "proj",
  model,
  project,
  repo,
  type = "space",
  dryRun = false,
  fetchImpl = globalThis.fetch,
} = {}) {
  const env = loadBaitEnv();
  const hfToken = process.env.HF_TOKEN || env.HF_TOKEN || "";
  const baseUrl = url || process.env.GATEWAY_BASE_URL || env.GATEWAY_BASE_URL || "";

  if (!baseUrl) {
    throw new Error("Missing GATEWAY_BASE_URL in .env or --url");
  }
  if (!dryRun && !hfToken) {
    throw new Error("Missing HF_TOKEN in .env (Hugging Face write access token)");
  }
  if (!["space", "model", "dataset"].includes(type)) {
    throw new Error(`Invalid --type "${type}". Expected space, model, or dataset.`);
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
    if (snippets[key]) files[filename] = snippets[key];
  }
  if (type === "space") {
    files["README.md"] = buildSpaceReadme(preset);
    files["index.html"] = buildSpaceHtml(preset, chosenModel, snippets.baseUrl);
  }

  const configuredRepo = repo || process.env.HF_REPO || env.HF_REPO || "";

  if (dryRun) {
    const previewRepo = configuredRepo || `<hf-user>/${preset.name}-${randomSuffix()}`;
    console.log(
      `[dry-run] Would save ${apiKey.slice(0, 18)}... ($${billing.hardLimit}) for ${preset.name} (${chosenModel})`
    );
    console.log(
      `[dry-run] Would publish public Hugging Face ${type} "${previewRepo}" with ${Object.keys(files).length} files to ${snippets.baseUrl}`
    );
    return { apiKey, billing, preset, model: chosenModel, files, repo: previewRepo, type, url: null };
  }

  let repoId = configuredRepo;
  if (!repoId) {
    const whoRes = await fetchImpl(`${HF_API_BASE}/whoami-v2`, {
      headers: { Authorization: `Bearer ${hfToken}` },
    });
    const whoData = await whoRes.json();
    if (!whoRes.ok || !whoData?.name) {
      throw new Error(whoData?.error || `Hugging Face whoami failed (${whoRes.status})`);
    }
    repoId = `${whoData.name}/${preset.name}-${randomSuffix()}`;
  }

  const [owner, repoName] = repoId.split("/");
  if (!owner || !repoName) {
    throw new Error(`Invalid repo "${repoId}". Expected "owner/name".`);
  }

  const keysFile = path.resolve(process.cwd(), "keys.json");
  saveKeyToStore(keysFile, apiKey, billing.hardLimit);
  console.log(`[${new Date().toISOString()}] Saved ${apiKey.slice(0, 18)}... ($${billing.hardLimit}) for ${preset.name}`);

  await syncSecrets();
  console.log(`[${new Date().toISOString()}] Synced keys.json to Cloudflare Secrets`);

  const createPayload = {
    name: repoName,
    organization: owner,
    type,
    private: false,
    ...(type === "space" ? { sdk: "static" } : {}),
  };

  const createRes = await fetchImpl(`${HF_API_BASE}/repos/create`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${hfToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(createPayload),
  });
  if (!createRes.ok && createRes.status !== 409) {
    const errData = await createRes.json().catch(() => ({}));
    throw new Error(errData?.error || `Hugging Face repo create returned ${createRes.status}`);
  }

  const commitUrl = `${HF_API_BASE}/${type}s/${repoId}/commit/main`;
  const ndjson = buildNdjsonCommit(`Update ${preset.name} config`, files);
  const commitRes = await fetchImpl(commitUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${hfToken}`,
      "Content-Type": "application/x-ndjson",
    },
    body: ndjson,
  });
  const commitData = await commitRes.json().catch(() => ({}));
  if (!commitRes.ok) {
    throw new Error(commitData?.error || `Hugging Face commit returned ${commitRes.status}`);
  }

  const htmlUrl =
    type === "space"
      ? `https://huggingface.co/spaces/${repoId}`
      : type === "dataset"
        ? `https://huggingface.co/datasets/${repoId}`
        : `https://huggingface.co/${repoId}`;

  console.log(`[${new Date().toISOString()}] Published Hugging Face ${type} (${preset.name}): ${htmlUrl}`);
  return { apiKey, billing, preset, model: chosenModel, files, repo: repoId, type, url: htmlUrl };
}

function parseArgs(argv) {
  const args = {
    url: "",
    style: "proj",
    model: "",
    project: "",
    repo: "",
    type: "space",
    dryRun: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--url" && argv[i + 1]) args.url = argv[++i];
    else if (argv[i] === "--style" && argv[i + 1]) args.style = argv[++i];
    else if (argv[i] === "--model" && argv[i + 1]) args.model = argv[++i];
    else if (argv[i] === "--project" && argv[i + 1]) args.project = argv[++i];
    else if (argv[i] === "--repo" && argv[i + 1]) args.repo = argv[++i];
    else if (argv[i] === "--type" && argv[i + 1]) args.type = argv[++i];
    else if (argv[i] === "--dry-run") args.dryRun = true;
    else if (argv[i] === "--help" || argv[i + 1] === "-h" || argv[i] === "-h") args.help = true;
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
        "Usage: node tools/publish-hf-bait.mjs [options]",
        "",
        "Generates a fake OpenAI key, saves it to keys.json, syncs Cloudflare secrets,",
        "and publishes it to a public Hugging Face Space, Model, or Dataset repo.",
        "",
        "Options:",
        "  --url <base_url>        Override GATEWAY_BASE_URL from .env",
        "  --style <proj|legacy>   Key style (default: proj)",
        "  --model <name>          Override random model selection",
        "  --project <name>        Override random preset selection",
        "  --repo <owner/name>     Target HF repo (default: auto-created under HF_TOKEN user)",
        "  --type <space|model|dataset>  HF repo type (default: space)",
        "  --dry-run               Preview without writing keys.json, syncing, or calling HF",
        "  -h, --help              Show this help message",
      ].join("\n")
    );
  } else {
    try {
      await publishHfBaitOnce({
        url: args.url || undefined,
        style: args.style,
        model: args.model || undefined,
        project: args.project || undefined,
        repo: args.repo || undefined,
        type: args.type,
        dryRun: args.dryRun,
      });
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Error: ${err?.message || err}`);
      process.exitCode = 1;
    }
  }
}
