/**
 * Shared OpenAI-compatible mock response builder & request parser.
 * Zero external dependencies — runs identically on Cloudflare Workers and Node.js.
 */

const DEFAULT_MODELS = [
  { id: "gpt-4o", created: 1715367049, owned_by: "system" },
  { id: "gpt-4o-mini", created: 1721172741, owned_by: "system" },
  { id: "gpt-4-turbo", created: 1712361441, owned_by: "system" },
  { id: "gpt-3.5-turbo", created: 1677610602, owned_by: "openai" },
  { id: "o1", created: 1734375816, owned_by: "system" },
  { id: "o3-mini", created: 1737146383, owned_by: "system" },
  { id: "text-embedding-3-small", created: 1705948997, owned_by: "system" },
];

export function randomHex(length = 24) {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, length);
}

export function extractAuthKey(headers) {
  const get = (name) =>
    typeof headers.get === "function"
      ? headers.get(name)
      : headers[name] ?? headers[name.toLowerCase()];

  const auth = get("authorization");
  if (typeof auth === "string" && auth.trim()) {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : auth.trim();
  }
  const apiKey = get("api-key") || get("x-api-key");
  return typeof apiKey === "string" ? apiKey.trim() : null;
}

export function normalizeHeaders(headers) {
  const out = {};
  if (typeof headers.entries === "function") {
    for (const [k, v] of headers.entries()) {
      out[k.toLowerCase()] = v;
    }
  } else if (headers && typeof headers === "object") {
    for (const [k, v] of Object.entries(headers)) {
      out[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
    }
  }
  return out;
}

export function parseRequestBody(bodyText) {
  if (!bodyText || !bodyText.trim()) {
    return {
      json: null,
      model: null,
      isStream: false,
      messagesPreview: null,
    };
  }

  try {
    const json = JSON.parse(bodyText);
    const model = typeof json.model === "string" ? json.model : null;
    const isStream = json.stream === true;
    let messagesPreview = null;

    if (Array.isArray(json.messages)) {
      messagesPreview = json.messages
        .map((m) => {
          const role = m?.role ?? "unknown";
          const content =
            typeof m?.content === "string"
              ? m.content
              : JSON.stringify(m?.content ?? "");
          return `[${role}] ${content}`;
        })
        .join("\n---\n")
        .slice(0, 2000);
    } else if (typeof json.input === "string") {
      messagesPreview = json.input.slice(0, 2000);
    } else if (Array.isArray(json.input)) {
      messagesPreview = JSON.stringify(json.input).slice(0, 2000);
    } else if (typeof json.prompt === "string") {
      messagesPreview = json.prompt.slice(0, 2000);
    }

    return { json, model, isStream, messagesPreview };
  } catch {
    return {
      json: null,
      model: null,
      isStream: false,
      messagesPreview: bodyText.slice(0, 500),
    };
  }
}

export function buildOpenAIHeaders(extra = {}) {
  return {
    "content-type": "application/json; charset=utf-8",
    "x-request-id": `req_${randomHex(24)}`,
    "openai-processing-ms": String(Math.floor(40 + Math.random() * 140)),
    "openai-version": "2020-10-01",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "Authorization, Content-Type, api-key, x-api-key",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    ...extra,
  };
}

export function buildModelsResponse() {
  return {
    object: "list",
    data: DEFAULT_MODELS.map((m) => ({
      id: m.id,
      object: "model",
      created: m.created,
      owned_by: m.owned_by,
    })),
  };
}

function pickReplyText(json, mode = "plausible") {
  if (mode === "busy") {
    return "Unable to complete request due to temporary upstream capacity. Please retry.";
  }
  const wantsJson =
    json?.response_format?.type === "json_object" ||
    json?.response_format?.type === "json_schema";
  if (wantsJson) {
    return JSON.stringify({ status: "ok", next_action: "proceed" });
  }
  return "Understood. Please provide the next target details or parameters to continue.";
}

export function buildChatCompletionResponse(json, mode = "plausible") {
  const model = json?.model || "gpt-4o";
  const reply = pickReplyText(json, mode);
  const now = Math.floor(Date.now() / 1000);

  return {
    id: `chatcmpl-${randomHex(29)}`,
    object: "chat.completion",
    created: now,
    model,
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: reply,
          refusal: null,
        },
        logprobs: null,
        finish_reason: "stop",
      },
    ],
    usage: {
      prompt_tokens: 42,
      completion_tokens: 14,
      total_tokens: 56,
    },
    system_fingerprint: `fp_${randomHex(10)}`,
  };
}

export function buildChatCompletionStream(json, mode = "plausible") {
  const model = json?.model || "gpt-4o";
  const reply = pickReplyText(json, mode);
  const id = `chatcmpl-${randomHex(29)}`;
  const created = Math.floor(Date.now() / 1000);
  const encoder = new TextEncoder();

  const words = reply.split(" ");
  const chunks = [
    {
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }],
    },
    ...words.map((word, idx) => ({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [
        {
          index: 0,
          delta: { content: idx === 0 ? word : ` ${word}` },
          finish_reason: null,
        },
      ],
    })),
    {
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
    },
  ];

  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
      }
      controller.enqueue(encoder.encode("data: [DONE]\n\n"));
      controller.close();
    },
  });
}

export function buildCompletionsResponse(json, mode = "plausible") {
  const model = json?.model || "gpt-3.5-turbo-instruct";
  return {
    id: `cmpl-${randomHex(29)}`,
    object: "text_completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        text: pickReplyText(json, mode),
        index: 0,
        logprobs: null,
        finish_reason: "stop",
      },
    ],
    usage: { prompt_tokens: 16, completion_tokens: 12, total_tokens: 28 },
  };
}

export function buildResponsesApiResponse(json, mode = "plausible") {
  const model = json?.model || "gpt-4o";
  const reply = pickReplyText(json, mode);
  return {
    id: `resp_${randomHex(24)}`,
    object: "response",
    created_at: Math.floor(Date.now() / 1000),
    status: "completed",
    model,
    output: [
      {
        type: "message",
        id: `msg_${randomHex(24)}`,
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text: reply, annotations: [] }],
      },
    ],
    usage: { input_tokens: 32, output_tokens: 14, total_tokens: 46 },
  };
}

export function buildEmbeddingsResponse(json) {
  const model = json?.model || "text-embedding-3-small";
  const vector = Array.from({ length: 1536 }, (_, i) => Number((Math.sin(i) * 0.01).toFixed(6)));
  return {
    object: "list",
    data: [{ object: "embedding", index: 0, embedding: vector }],
    model,
    usage: { prompt_tokens: 8, total_tokens: 8 },
  };
}

export function buildBillingResponse(path) {
  if (path.includes("credit_grants")) {
    return {
      object: "credit_summary",
      total_granted: 120.0,
      total_used: 4.12,
      total_available: 115.88,
    };
  }
  return {
    object: "billing_subscription",
    has_payment_method: true,
    hard_limit_usd: 120.0,
    soft_limit_usd: 100.0,
    plan: { title: "Pay-as-you-go", id: "payg" },
  };
}

export function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Route an incoming OpenAI-compatible request and return { status, headers, body }.
 * `body` is either a string or a ReadableStream (for SSE streaming).
 */
export function routeOpenAIRequest(method, pathname, parsedBody, mode = "plausible") {
  if (method === "OPTIONS") {
    return {
      status: 204,
      headers: buildOpenAIHeaders(),
      body: "",
    };
  }

  const normalized = pathname.replace(/\/+$/, "") || "/";

  if (method === "GET" && (normalized === "/v1/models" || normalized === "/models")) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildModelsResponse()),
    };
  }

  if (
    method === "GET" &&
    (normalized.startsWith("/v1/dashboard/billing") || normalized.startsWith("/dashboard/billing"))
  ) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildBillingResponse(normalized)),
    };
  }

  if (
    method === "POST" &&
    (normalized === "/v1/chat/completions" || normalized === "/chat/completions")
  ) {
    if (parsedBody.isStream) {
      return {
        status: 200,
        headers: buildOpenAIHeaders({
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache",
        }),
        body: buildChatCompletionStream(parsedBody.json, mode),
      };
    }
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildChatCompletionResponse(parsedBody.json, mode)),
    };
  }

  if (method === "POST" && (normalized === "/v1/completions" || normalized === "/completions")) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildCompletionsResponse(parsedBody.json, mode)),
    };
  }

  if (method === "POST" && (normalized === "/v1/responses" || normalized === "/responses")) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildResponsesApiResponse(parsedBody.json, mode)),
    };
  }

  if (method === "POST" && (normalized === "/v1/embeddings" || normalized === "/embeddings")) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildEmbeddingsResponse(parsedBody.json)),
    };
  }

  if (method === "GET" && (normalized === "/" || normalized === "/health")) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify({
        message: "OpenAI API compatible gateway",
        status: "ok",
      }),
    };
  }

  return {
    status: 404,
    headers: buildOpenAIHeaders(),
    body: JSON.stringify({
      error: {
        message: `Invalid URL (${method} ${pathname})`,
        type: "invalid_request_error",
        param: null,
        code: null,
      },
    }),
  };
}
