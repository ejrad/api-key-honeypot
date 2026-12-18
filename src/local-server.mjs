import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import {
  buildChatCompletionResponse,
  buildChatCompletionStream,
  buildRateLimitResponse,
  buildResponsesApiResponse,
  buildResponsesApiStream,
  constantTimeEqual,
  extractAuthKey,
  normalizeHeaders,
  parseKeyLimits,
  parseRequestBody,
  routeOpenAIRequest,
} from "./openai-mock.mjs";
import { applyPromptGuard } from "./prompt-guard.mjs";
import { createRateLimiter } from "./rate-limit.mjs";
import { buildBlockedIpResponse, isIpBlocked } from "./blocked-ips.mjs";

function materializeGuardResult(result, parsed, mode) {
  const reply = result._guardReply;
  if (!reply) return result;
  const json = result._guardJson || parsed?.json || {};
  if (result._guardIsResponses) {
    if (result._guardIsStream || parsed?.isStream) {
      return {
        ...result,
        body: buildResponsesApiStream(json, mode, reply),
        responseText: reply,
        usedFallback: false,
      };
    }
    return {
      ...result,
      body: JSON.stringify(buildResponsesApiResponse(json, mode, reply)),
      responseText: reply,
      usedFallback: false,
    };
  }
  if (result._guardIsStream || parsed?.isStream) {
    return {
      ...result,
      body: buildChatCompletionStream(json, mode, reply),
      responseText: reply,
      usedFallback: false,
    };
  }
  return {
    ...result,
    body: JSON.stringify(buildChatCompletionResponse(json, mode, reply)),
    responseText: reply,
    usedFallback: false,
  };
}

const MAX_BODY_BYTES = 512 * 1024;

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      if (size < MAX_BODY_BYTES) {
        const remaining = MAX_BODY_BYTES - size;
        chunks.push(chunk.subarray(0, remaining));
        size += chunk.length;
      }
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(""));
  });
}

function readJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8");
  return raw
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

export function createHoneypotServer({
  logFile = path.resolve(process.cwd(), "logs/requests.jsonl"),
  adminToken = process.env.ADMIN_TOKEN || "",
  responseMode = process.env.RESPONSE_MODE || "smart",
  rateLimitMax = Number(process.env.RATE_LIMIT_MAX || 20),
  rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 10_000),
  allowedKeys = (process.env.ALLOWED_KEYS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
  keyLimits = parseKeyLimits(process.env.KEY_LIMITS),
} = {}) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const rateLimiter = createRateLimiter({
    maxRequests: rateLimitMax,
    windowMs: rateLimitWindowMs,
  });

  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

    if (url.pathname.startsWith("/_internal/")) {
      if (!adminToken) {
        res.writeHead(503, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "ADMIN_TOKEN not configured" }));
        return;
      }
      const provided = extractAuthKey(req.headers);
      if (!provided || !constantTimeEqual(provided, adminToken)) {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }

      const entries = readJsonl(logFile).reverse();
      if (url.pathname === "/_internal/stats") {
        const uniqueIps = new Set(entries.map((e) => e.ip).filter(Boolean)).size;
        const uniqueKeys = new Set(entries.map((e) => e.api_key).filter(Boolean)).size;
        const aiPrompts = entries.filter(
          (e) => e.path.includes("chat/completions") || e.path.includes("/responses")
        ).length;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            totals: {
              total_requests: entries.length,
              unique_ips: uniqueIps,
              unique_keys: uniqueKeys,
              ai_prompt_requests: aiPrompts,
            },
          })
        );
        return;
      }

      if (url.pathname === "/_internal/logs") {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 1000);
        const offset = Math.max(Number(url.searchParams.get("offset") || 0), 0);
        const slice = entries.slice(offset, offset + limit);
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ count: slice.length, limit, offset, logs: slice }));
        return;
      }

      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    const headersObj = normalizeHeaders(req.headers);
    const clientIp = headersObj["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
    if (isIpBlocked(clientIp, process.env.BLOCKED_IPS)) {
      const blocked = buildBlockedIpResponse("gpt-4o");
      res.writeHead(blocked.status, blocked.headers);
      res.end(blocked.body);
      return;
    }
    const rate = rateLimiter.check(clientIp);
    if (!rate.allowed) {
      const limited = buildRateLimitResponse("gpt-4o", rate.retryAfterSec);
      res.writeHead(limited.status, limited.headers);
      res.end(limited.body);
      return;
    }

    const bodyText =
      req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS"
        ? await readBody(req)
        : "";

    const parsed = parseRequestBody(bodyText);

    const entry = {
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      method: req.method,
      path: url.pathname + url.search,
      ip: headersObj["x-forwarded-for"] || req.socket.remoteAddress || null,
      country: null,
      city: null,
      asn: null,
      as_org: null,
      user_agent: headersObj["user-agent"] || null,
      api_key: extractAuthKey(req.headers),
      model: parsed.model,
      is_stream: parsed.isStream ? 1 : 0,
      messages_preview: parsed.messagesPreview,
      headers_json: JSON.stringify(headersObj),
      body_text: bodyText || null,
    };

    let result = routeOpenAIRequest(req.method || "GET", url.pathname, parsed, responseMode, {
      apiKey: entry.api_key,
      allowedKeys,
      keyLimits,
    });
    const guard = applyPromptGuard(result, bodyText, parsed);
    if (guard.guarded) {
      result = materializeGuardResult(guard.result, parsed, responseMode);
    }
    entry.response_status = result.status;
    entry.response_text = result.responseText || null;
    entry.response_preview =
      typeof result.body === "string" ? result.body.slice(0, 2000) : "[SSE stream]";

    fs.appendFileSync(logFile, JSON.stringify(entry) + "\n", "utf8");

    res.writeHead(result.status, result.headers);

    if (result.body instanceof ReadableStream) {
      Readable.fromWeb(result.body).pipe(res);
    } else {
      res.end(result.body);
    }
  });
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const logFile = process.env.LOG_FILE || path.resolve(process.cwd(), "logs/requests.jsonl");
  const server = createHoneypotServer({ logFile });
  server.listen(port, () => {
    console.log(`Honeypot server listening on http://localhost:${port}`);
    console.log(`Logging requests to ${logFile}`);
  });
}
