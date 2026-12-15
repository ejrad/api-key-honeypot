#!/usr/bin/env node
/**
 * Generate realistic fake OpenAI API keys + bait snippets for GitHub Gists / repos.
 * Usage:
 *   node tools/generate-bait.mjs --url https://your-honeypot.workers.dev/v1
 *   node tools/generate-bait.mjs --url https://your-honeypot.workers.dev/v1 --format env
 */

import { pathToFileURL } from "node:url";
import path from "node:path";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function randomToken(len) {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

export function generateFakeOpenAIKey(style = "proj") {
  if (style === "legacy") {
    return `sk-${randomToken(48)}`;
  }
  return `sk-proj-${randomToken(48)}${randomToken(24)}`;
}

export function buildBaitSnippets(baseUrl, apiKey) {
  const cleanUrl = baseUrl.replace(/\/+$/, "");
  const v1Url = cleanUrl.endsWith("/v1") ? cleanUrl : `${cleanUrl}/v1`;

  return {
    apiKey,
    baseUrl: v1Url,
    env: [
      `# Production AI gateway configuration`,
      `OPENAI_API_KEY=${apiKey}`,
      `OPENAI_BASE_URL=${v1Url}`,
      `OPENAI_MODEL=gpt-4o`,
    ].join("\n"),
    python: [
      `from openai import OpenAI`,
      ``,
      `client = OpenAI(`,
      `    api_key="${apiKey}",`,
      `    base_url="${v1Url}",`,
      `)`,
      ``,
      `resp = client.chat.completions.create(`,
      `    model="gpt-4o",`,
      `    messages=[{"role": "user", "content": "Health check"}],`,
      `)`,
      `print(resp.choices[0].message.content)`,
    ].join("\n"),
    js: [
      `import OpenAI from "openai";`,
      ``,
      `const client = new OpenAI({`,
      `  apiKey: "${apiKey}",`,
      `  baseURL: "${v1Url}",`,
      `});`,
      ``,
      `const res = await client.chat.completions.create({`,
      `  model: "gpt-4o",`,
      `  messages: [{ role: "user", content: "Health check" }],`,
      `});`,
      `console.log(res.choices[0].message.content);`,
    ].join("\n"),
  };
}

function parseArgs(argv) {
  const args = { url: "https://your-honeypot.workers.dev/v1", format: "all", style: "proj" };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--url" && argv[i + 1]) args.url = argv[++i];
    else if (argv[i] === "--format" && argv[i + 1]) args.format = argv[++i];
    else if (argv[i] === "--style" && argv[i + 1]) args.style = argv[++i];
  }
  return args;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const key = generateFakeOpenAIKey(args.style);
  const snippets = buildBaitSnippets(args.url, key);

  console.log(`Generated Fake Key: ${snippets.apiKey}`);
  console.log(`Target Base URL:    ${snippets.baseUrl}\n`);

  if (args.format === "env" || args.format === "all") {
    console.log("--- .env ---");
    console.log(snippets.env + "\n");
  }
  if (args.format === "python" || args.format === "all") {
    console.log("--- config.py ---");
    console.log(snippets.python + "\n");
  }
  if (args.format === "js" || args.format === "all") {
    console.log("--- client.mjs ---");
    console.log(snippets.js + "\n");
  }
}
