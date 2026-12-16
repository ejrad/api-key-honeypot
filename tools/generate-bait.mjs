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
