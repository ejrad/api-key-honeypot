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
    files["index.html"] = `<!doctype html><html><body><h1>${preset.name}</h1><p>${preset.desc}</p></body></html>\n`;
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
