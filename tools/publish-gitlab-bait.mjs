#!/usr/bin/env node
/**
 * Generate realistic fake OpenAI API keys + bait snippets and publish a
 * public GitLab Snippet (up to 10 files per snippet).
 *
 * Usage:
 *   node tools/publish-gitlab-bait.mjs
 *   node tools/publish-gitlab-bait.mjs --dry-run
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

const DEFAULT_GITLAB_API = "https://gitlab.com/api/v4";
const MAX_GITLAB_SNIPPET_FILES = 10;

export async function publishGitLabBaitOnce({
  url,
  style = "proj",
  model,
  project,
  dryRun = false,
  fetchImpl = globalThis.fetch,
} = {}) {
  const env = loadBaitEnv();
  const gitlabToken = process.env.GITLAB_TOKEN || env.GITLAB_TOKEN || "";
  const gitlabApi = (process.env.GITLAB_API_URL || env.GITLAB_API_URL || DEFAULT_GITLAB_API).replace(/\/+$/, "");
  const baseUrl = url || process.env.GATEWAY_BASE_URL || env.GATEWAY_BASE_URL || "";

  if (!baseUrl) {
    throw new Error("Missing GATEWAY_BASE_URL in .env or --url");
  }
  if (!dryRun && !gitlabToken) {
    throw new Error("Missing GITLAB_TOKEN in .env (GitLab Personal Access Token with api scope)");
  }

  const preset = project
    ? PRESETS.find((p) => p.name === project) || { name: project, desc: `${project} service` }
    : PRESETS[Math.floor(Math.random() * PRESETS.length)];
  const chosenModel = model || MODELS[Math.floor(Math.random() * MODELS.length)];
  const apiKey = generateFakeOpenAIKey(style);
  const billing = getKeyBillingProfile(apiKey, {});
  const snippets = buildBaitSnippets(baseUrl, apiKey, { model: chosenModel, project: preset.name });

  const files = [];
  for (const [key, filename] of Object.entries(FILENAMES)) {
    if (snippets[key] && files.length < MAX_GITLAB_SNIPPET_FILES) {
      files.push({ file_path: filename, content: snippets[key] });
    }
  }

  if (dryRun) {
    console.log(
      `[dry-run] Would save ${apiKey.slice(0, 18)}... ($${billing.hardLimit}) for ${preset.name} (${chosenModel})`
    );
    console.log(
      `[dry-run] Would publish public GitLab snippet with ${files.length} files to ${snippets.baseUrl}`
    );
    return { apiKey, billing, preset, model: chosenModel, files, webUrl: null };
  }

  const keysFile = path.resolve(process.cwd(), "keys.json");
  saveKeyToStore(keysFile, apiKey, billing.hardLimit);
  console.log(`[${new Date().toISOString()}] Saved ${apiKey.slice(0, 18)}... ($${billing.hardLimit}) for ${preset.name}`);

  await syncSecrets();
  console.log(`[${new Date().toISOString()}] Synced keys.json to Cloudflare Secrets`);

  const res = await fetchImpl(`${gitlabApi}/snippets`, {
    method: "POST",
    headers: {
      "PRIVATE-TOKEN": gitlabToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: `${preset.name} (${chosenModel})`,
      description: preset.desc,
      visibility: "public",
      files,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.message || data?.error || `GitLab API returned ${res.status}`);
  }

  const webUrl = data.web_url || data.http_url_to_repo || "";
  console.log(`[${new Date().toISOString()}] Published public GitLab snippet (${preset.name}): ${webUrl}`);
  return { apiKey, billing, preset, model: chosenModel, files, webUrl };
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
        "Usage: node tools/publish-gitlab-bait.mjs [options]",
        "",
        "Generates a fake OpenAI key, saves it to keys.json, syncs Cloudflare secrets,",
        "and publishes a one-off public GitLab Snippet.",
        "",
        "Options:",
        "  --url <base_url>       Override GATEWAY_BASE_URL from .env",
        "  --style <proj|legacy>  Key style (default: proj)",
        "  --model <name>         Override random model selection",
        "  --project <name>       Override random preset selection",
        "  --dry-run              Preview without writing keys.json, syncing, or calling GitLab",
        "  -h, --help             Show this help message",
      ].join("\n")
    );
  } else {
    try {
      await publishGitLabBaitOnce({
        url: args.url || undefined,
        style: args.style,
        model: args.model || undefined,
        project: args.project || undefined,
        dryRun: args.dryRun,
      });
    } catch (err) {
      console.error(`[${new Date().toISOString()}] Error: ${err?.message || err}`);
      process.exitCode = 1;
    }
  }
}
