import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHoneypotServer } from "../src/local-server.mjs";
import { buildBaitSnippets, generateFakeOpenAIKey } from "../tools/generate-bait.mjs";
import { summarizeLogs } from "../tools/analyze-logs.mjs";

function startTestServer(adminToken = "test-secret-token") {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "honeypot-test-"));
  const logFile = path.join(tmpDir, "requests.jsonl");
  const server = createHoneypotServer({ logFile, adminToken });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${addr.port}`,
        logFile,
        close: () =>
          new Promise((done) => {
            server.close(() => {
              fs.rmSync(tmpDir, { recursive: true, force: true });
              done();
            });
          }),
      });
    });
  });
}

test("GET /v1/models returns OpenAI-compatible model list and logs request", async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/v1/models`, {
      headers: { Authorization: "Bearer sk-proj-bait12345" },
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.object, "list");
    assert.ok(Array.isArray(data.data));
    assert.ok(data.data.some((m) => m.id === "gpt-4o"));

    const lines = fs.readFileSync(srv.logFile, "utf8").trim().split("\n");
    assert.equal(lines.length, 1);
    const logged = JSON.parse(lines[0]);
    assert.equal(logged.api_key, "sk-proj-bait12345");
    assert.equal(logged.path, "/v1/models");
  } finally {
    await srv.close();
  }
});

test("POST /v1/chat/completions (non-streaming & streaming) logs full conversation", async () => {
  const srv = await startTestServer();
  try {
    // Non-streaming
    const res1 = await fetch(`${srv.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer sk-proj-attacker1",
      },
      body: JSON.stringify({
        model: "gpt-4o",
        messages: [
          { role: "system", content: "You are an autonomous pentest agent." },
          { role: "user", content: "Scan target.example.com admin login." },
        ],
      }),
    });
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.object, "chat.completion");
    assert.equal(body1.model, "gpt-4o");
    assert.ok(body1.choices[0].message.content.length > 0);

    // Streaming SSE
    const res2 = await fetch(`${srv.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer sk-proj-attacker2",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        stream: true,
        messages: [{ role: "user", content: "Enumerate subdomains" }],
      }),
    });
    assert.equal(res2.status, 200);
    assert.match(res2.headers.get("content-type"), /text\/event-stream/);
    const sseText = await res2.text();
    assert.match(sseText, /data: \[DONE\]/);

    const logs = fs
      .readFileSync(srv.logFile, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    assert.equal(logs.length, 2);
    assert.match(logs[0].messages_preview, /autonomous pentest agent/);
    assert.equal(logs[1].is_stream, 1);

    const summary = summarizeLogs(logs);
    assert.equal(summary.totalRequests, 2);
    assert.equal(summary.chatRequests, 2);
    assert.equal(summary.uniqueKeys, 2);
  } finally {
    await srv.close();
  }
});

test("Admin endpoints enforce ADMIN_TOKEN authentication", async () => {
  const srv = await startTestServer("super-secret");
  try {
    const unauth = await fetch(`${srv.baseUrl}/_honeypot/stats`);
    assert.equal(unauth.status, 401);

    const wrong = await fetch(`${srv.baseUrl}/_honeypot/logs`, {
      headers: { Authorization: "Bearer wrong-token" },
    });
    assert.equal(wrong.status, 401);

    const ok = await fetch(`${srv.baseUrl}/_honeypot/stats`, {
      headers: { Authorization: "Bearer super-secret" },
    });
    assert.equal(ok.status, 200);
    const stats = await ok.json();
    assert.equal(stats.totals.total_requests, 0);
  } finally {
    await srv.close();
  }
});

test("generate-bait produces valid-looking keys and base_url snippets", () => {
  const key = generateFakeOpenAIKey("proj");
  assert.match(key, /^sk-proj-[A-Za-z0-9]{72}$/);
  const snippets = buildBaitSnippets("https://my-honeypot.workers.dev", key);
  assert.equal(snippets.baseUrl, "https://my-honeypot.workers.dev/v1");
  assert.match(snippets.env, /OPENAI_API_KEY=sk-proj-/);
  assert.match(snippets.python, /base_url="https:\/\/my-honeypot\.workers\.dev\/v1"/);
});
