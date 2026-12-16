#!/usr/bin/env node
/**
 * Generate realistic fake OpenAI API keys + bait snippets for GitHub Gists / repos.
 * Usage:
 *   node tools/generate-bait.mjs --url https://your-gateway.workers.dev/v1
 *   node tools/generate-bait.mjs --url https://your-gateway.workers.dev/v1 --format env
 */

import { pathToFileURL } from "node:url";
import path from "node:path";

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
      `APP_NAME=${project}-worker`,
      `APP_ENV=production`,
      `LOG_LEVEL=info`,
      `OPENAI_API_KEY=${apiKey}`,
      `OPENAI_BASE_URL=${v1Url}`,
      `OPENAI_API_BASE=${v1Url}`,
      `OPENAI_MODEL=${model}`,
      `OPENAI_TIMEOUT_SECONDS=30`,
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
      `  ${project}-worker:`,
      `    image: ghcr.io/acme/${project}-worker:latest`,
      `    restart: unless-stopped`,
      `    environment:`,
      `      NODE_ENV: production`,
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
  };
}

function parseArgs(argv) {
  const args = { url: "https://your-gateway.workers.dev/v1", format: "all", style: "proj" };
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
