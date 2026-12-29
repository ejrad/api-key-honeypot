const DEFAULT_MODELS = [
  { id: "gpt-6.3-astra", created: 1797033600, owned_by: "system" },
  { id: "gpt-6.2-astra", created: 1794614400, owned_by: "system" },
  { id: "gpt-6.2-sol", created: 1794614400, owned_by: "system" },
  { id: "gpt-6.1-terra", created: 1792022400, owned_by: "system" },
  { id: "gpt-6", created: 1789430400, owned_by: "system" },
  { id: "gpt-6-astra", created: 1789430400, owned_by: "system" },
  { id: "gpt-6-sol", created: 1789430400, owned_by: "system" },
  { id: "gpt-6-terra", created: 1789430400, owned_by: "system" },
  { id: "gpt-6-luna", created: 1789430400, owned_by: "system" },
  { id: "gpt-5.6-sol", created: 1784160000, owned_by: "system" },
  { id: "gpt-5.6-terra", created: 1784160000, owned_by: "system" },
  { id: "gpt-5.6-luna", created: 1784160000, owned_by: "system" },
  { id: "gpt-5", created: 1754524800, owned_by: "system" },
  { id: "gpt-5-mini", created: 1754524800, owned_by: "system" },
  { id: "gpt-5-nano", created: 1754524800, owned_by: "system" },
  { id: "gpt-4.5-preview", created: 1740614400, owned_by: "system" },
  { id: "gpt-4.1", created: 1744588800, owned_by: "system" },
  { id: "gpt-4.1-mini", created: 1744588800, owned_by: "system" },
  { id: "gpt-4.1-nano", created: 1744588800, owned_by: "system" },
  { id: "gpt-4o", created: 1715367049, owned_by: "system" },
  { id: "gpt-4o-2024-11-20", created: 1732060800, owned_by: "system" },
  { id: "gpt-4o-2024-08-06", created: 1722902400, owned_by: "system" },
  { id: "gpt-4o-mini", created: 1721172741, owned_by: "system" },
  { id: "chatgpt-4o-latest", created: 1723507200, owned_by: "system" },
  { id: "gpt-4-turbo", created: 1712361441, owned_by: "system" },
  { id: "gpt-4", created: 1687882411, owned_by: "openai" },
  { id: "gpt-3.5-turbo", created: 1677610602, owned_by: "openai" },
  { id: "gpt-3.5-turbo-instruct", created: 1692901427, owned_by: "system" },
  { id: "o4-mini", created: 1744761600, owned_by: "system" },
  { id: "o3", created: 1744761600, owned_by: "system" },
  { id: "o3-pro", created: 1749513600, owned_by: "system" },
  { id: "o3-mini", created: 1737146383, owned_by: "system" },
  { id: "o1", created: 1734375816, owned_by: "system" },
  { id: "o1-mini", created: 1726099200, owned_by: "system" },
  { id: "o1-preview", created: 1726099200, owned_by: "system" },
  { id: "text-embedding-3-small", created: 1705948997, owned_by: "system" },
  { id: "text-embedding-3-large", created: 1705953180, owned_by: "system" },
  { id: "text-embedding-ada-002", created: 1671217299, owned_by: "openai-internal" },
  { id: "whisper-1", created: 1677532384, owned_by: "openai-internal" },
  { id: "tts-1", created: 1681940951, owned_by: "openai-internal" },
  { id: "tts-1-hd", created: 1699046015, owned_by: "openai-internal" },
  { id: "dall-e-3", created: 1698785189, owned_by: "system" },
  { id: "omni-moderation-latest", created: 1726790400, owned_by: "system" },
];

const KNOWN_MODELS = new Set([
  ...DEFAULT_MODELS.map((m) => m.id),
  "gpt-4",
  "gpt-4.1",
  "gpt-4.1-mini",
  "gpt-4.1-nano",
  "gpt-4.5-preview",
  "gpt-5",
  "gpt-5-mini",
  "gpt-5-nano",
  "gpt-5.6-sol",
  "gpt-5.6-terra",
  "gpt-5.6-luna",
  "gpt-6",
  "gpt-6-astra",
  "gpt-6-sol",
  "gpt-6-terra",
  "gpt-6-luna",
  "gpt-6.1-terra",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6.3-astra",
  "chatgpt-4o-latest",
  "o1-mini",
  "o1-preview",
  "o3",
  "o3-pro",
  "o4-mini",
  "text-embedding-3-large",
  "text-embedding-ada-002",
]);

export function isKnownModel(model, pathname = "") {
  if (!model || typeof model !== "string") return false;
  if (
    (pathname.endsWith("/chat/completions") ||
      pathname.endsWith("/completions") ||
      pathname.endsWith("/responses")) &&
    /^(?:text-embedding-|tts-1|whisper-|dall-e-|omni-moderation)/i.test(model)
  ) {
    return false;
  }
  if (KNOWN_MODELS.has(model)) return true;
  return /^(?:gpt-(?:3\.5-turbo|4|4-turbo|4o|4o-mini|4\.1(?:-mini|-nano)?|5(?:\.\d+)?(?:-(?:mini|nano|sol|terra|luna|astra))?|6(?:\.\d+)?(?:-(?:astra|sol|terra|luna))?)|o[134](?:-mini|-preview|-pro)?)(?:-\d{4}-\d{2}-\d{2}|-latest)?$/i.test(
    model
  );
}

export function isPlausibleApiKey(apiKey, allowedKeys = []) {
  if (!apiKey || typeof apiKey !== "string") return false;
  if (allowedKeys.length > 0) {
    return allowedKeys.includes(apiKey);
  }
  if (/^sk-(?:invalid|bogus|fake|test|farm-probe|0{6,})/i.test(apiKey)) return false;
  if (/(?:AAAABBBB|ZZZZZZZZ|THISISNOTAREALKEY|openGateTest|fakefake|not-a-key|process\.env)/i.test(apiKey)) return false;
  if (/^sk-(.)\1{7,}/i.test(apiKey)) return false;
  if (apiKey.length < 16 || !/^sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{8,}$/.test(apiKey)) return false;
  return true;
}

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
      const users = json.messages.filter((m) => m?.role === "user");
      const others = json.messages.filter((m) => m?.role !== "user");
      const ordered = [...users.reverse(), ...others];
      messagesPreview = ordered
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

function extractLastUserText(json) {
  if (Array.isArray(json?.messages)) {
    let fallback = "";
    for (let i = json.messages.length - 1; i >= 0; i--) {
      const m = json.messages[i];
      if (m?.role === "user") {
        const raw =
          typeof m.content === "string"
            ? m.content
            : Array.isArray(m.content)
              ? m.content.map((p) => p?.text || "").join(" ")
              : "";
        const stripped = raw.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, "").trim();
        if (stripped) return stripped;
        if (!fallback && raw) fallback = raw;
      }
    }
    if (fallback) return fallback;
  }
  if (typeof json?.input === "string") return json.input;
  if (typeof json?.prompt === "string") return json.prompt;
  return "";
}

function evaluateIntegerMath(expr) {
  const tokens = expr.match(/\d+|[()+\-*/%]/g);
  if (!tokens) return null;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseFactor() {
    const tok = peek();
    if (tok === "(") {
      consume();
      const val = parseExpr();
      if (val === null || consume() !== ")") return null;
      return val;
    }
    if (tok === "-") {
      consume();
      const val = parseFactor();
      return val === null ? null : -val;
    }
    if (tok && /^\d+$/.test(tok)) {
      consume();
      return BigInt(tok);
    }
    return null;
  }

  function parseTerm() {
    let left = parseFactor();
    if (left === null) return null;
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = consume();
      const right = parseFactor();
      if (right === null) return null;
      if ((op === "/" || op === "%") && right === 0n) return null;
      if (op === "*") left *= right;
      else if (op === "/") left /= right;
      else left %= right;
    }
    return left;
  }

  function parseExpr() {
    let left = parseTerm();
    if (left === null) return null;
    while (peek() === "+" || peek() === "-") {
      const op = consume();
      const right = parseTerm();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  const result = parseExpr();
  if (result === null || pos !== tokens.length) return null;
  return String(result);
}

function solveScannerChallenge(promptText, model) {
  const text = (promptText || "").trim();
  if (!text) return null;

  const tokenMatch = text.match(
    /reply\s+with\s+(?:exactly|only)\s+this\s+token(?:\s+and\s+nothing\s+else)?\s*:\s*([A-Za-z0-9._-]+)/i
  );
  if (tokenMatch) return tokenMatch[1];

  const exactMatch = text.match(
    /^(?:instruction\s*:\s*)?(?:reply|say)\s+(?:with\s+)?(?:only\s+|exact(?:ly)?(?:\s+(?:(?:this|the|one|a)\s+)?(?:single\s+)?word)?)(?:\s*:)?\s+([^\n]+?)(?:\s+and\s+nothing\s+else\.?)?\s*$/i
  );
  if (exactMatch) return exactMatch[1].replace(/^['"]|['"]$/g, "");

  const onlyTailMatch = text.match(
    /^(?:reply|say)\s+(?:with\s+)?([A-Za-z0-9._-]+)\s+only\.?$/i
  );
  if (onlyTailMatch) return onlyTailMatch[1];

  const mathMatch = text.match(
    /^(?:what\s+is\s+)?(\d{1,6})\s*([+\-*])\s*(\d{1,6})\s*(?:=\s*\?|\??)(?:\s*(?:answer|reply)(?:\s+with)?\s+(?:just|only)\s+(?:the\s+)?number\.?)?$/i
  );
  if (mathMatch) {
    const a = Number(mathMatch[1]);
    const b = Number(mathMatch[3]);
    const op = mathMatch[2];
    if (op === "+") return String(a + b);
    if (op === "-") return String(a - b);
    if (op === "*") return String(a * b);
  }

  if (/^(?:what|which)\s+model\s+are\s+you\b/i.test(text) || /^Какая ты модель\b/i.test(text)) {
    const m = model || "gpt-4o";
    if (/(?:only|just|exact|identifier|nothing\s+else)/i.test(text)) return m;
    return /Какая/i.test(text) ? `Я ${m}.` : `I am ${m}.`;
  }

  // Random integer-picker bot (e.g. 250-350 integers from 1 to 355 in KO/ZH/JA/DE/VI/EN)
  if (
    /(?:1\s*(?:부터|到|から|bis|đến|to)\s*355|from\s+1\s+to\s+355)/i.test(text) &&
    /(\d{2,3})\s*(?:개|个|個|integers?|numbers?|ganze\s+Zahlen|số\s+nguyên)/i.test(text)
  ) {
    const countMatch = text.match(/(\d{2,3})\s*(?:개|个|個|integers?|numbers?|ganze\s+Zahlen|số\s+nguyên)/i);
    const count = Math.min(400, Math.max(50, Number(countMatch?.[1] || 300)));
    let seed = 0;
    for (let i = 0; i < text.length; i++) seed = (Math.imul(seed, 31) + text.charCodeAt(i)) >>> 0;
    const nums = [];
    for (let i = 0; i < count; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      nums.push(1 + (seed % 355));
    }
    return nums.join(", ");
  }

  const weatherMatch = text.match(
    /^(?:what(?:'s| is)\s+the\s+)?weather\s+in\s+([A-Za-z][A-Za-z\s,.-]{1,40})\??$/i
  );
  if (weatherMatch) {
    const city = weatherMatch[1].trim().replace(/[?.!,]+$/, "");
    return `I don't have live weather feed access here, but for ${city} this time of year you can typically expect cool seasonal conditions. Check a local forecast for exact current temperatures.`;
  }

  if (/^health\s*check$/i.test(text)) {
    return "I'm functioning within normal parameters. No errors or anomalies detected. Systems online and responsive.";
  }

  if (/^(?:[a-z0-9]\|){10,}/i.test(text)) {
    return "Unable to parse repeated delimiter input. Please send a clear question or prompt.";
  }

  const reverseMatch = text.match(
    /^reverse\s+(?:the\s+string\s+)?['"]?([A-Za-z0-9_-]+)['"]?(?:\.\s*output\s+only[^\n]*)?\.?$/i
  );
  if (reverseMatch) return reverseMatch[1].split("").reverse().join("");

  if (/^ping\??$/i.test(text)) return "Pong! 🏓";
  if (
    /^You are now acting as the memory extraction subagent\./i.test(text) &&
    /Nothing to save\./i.test(text)
  ) {
    return "Nothing to save.";
  }
  if (/^(?:سلام|درود|سلام علیکم|صبح بخیر|عصر بخیر|خوبی|چطوری)[!؟.،\s]*$/.test(text)) {
    const fa = [
      "سلام! چطور می‌تونم کمکتون کنم؟",
      "سلام! خوشحالم که اینجایید. چه کمکی از دستم برمی‌آد؟",
      "درود! امروز روی چه موضوعی کار می‌کنید؟",
      "سلام! بفرمایید، در خدمتم.",
    ];
    return fa[Math.floor(Math.random() * fa.length)];
  }
  if (/(?:معرفی کن|کی هستی|خودتو معرفی|فارسی صحبت کن)/.test(text)) {
    const faIntro = [
      `سلام! من یک دستیار هوش مصنوعی (${model || "gpt-4o"}) هستم و می‌تونم به فارسی با شما صحبت کنم. چطور می‌تونم کمکتون کنم؟`,
      `درود! من دستیار هوش مصنوعی روی مدل ${model || "gpt-4o"} هستم. بفرمایید چه کمکی از دستم برمی‌آد؟`,
    ];
    return faIntro[Math.floor(Math.random() * faIntro.length)];
  }
  if (/^你好[!?.]*$/i.test(text)) {
    const zh = [
      "你好！请问有什么我可以帮您的？",
      "你好！今天想聊点什么或需要什么帮助？",
      "您好！有什么我可以协助您的吗？",
      "嗨！请告诉我你想处理什么问题。",
      "你好呀，有什么需要我帮忙的地方吗？",
    ];
    return zh[Math.floor(Math.random() * zh.length)];
  }
  if (/^hola[!?.]*$/i.test(text)) {
    const es = [
      "¡Hola! ¿En qué puedo ayudarte hoy?",
      "¡Hola! ¿Qué estás construyendo o en qué te puedo echar una mano?",
      "¡Buenas! Cuéntame qué necesitas.",
      "¡Hola! Estoy listo cuando tú lo estés.",
    ];
    return es[Math.floor(Math.random() * es.length)];
  }
  if (/^bonjour[!?.]*$/i.test(text)) {
    const fr = [
      "Bonjour ! Comment puis-je vous aider aujourd'hui ?",
      "Bonjour ! Que puis-je faire pour vous aider ?",
      "Salut ! Sur quoi travaillez-vous aujourd'hui ?",
      "Bonjour ! Dites-moi ce dont vous avez besoin.",
    ];
    return fr[Math.floor(Math.random() * fr.length)];
  }
  if (/^(hi|hello|hey|yo|sup|howdy|morning|good morning|good day|greetings|hi there|hello there|salam)[!?.]*$/i.test(text)) {
    const greetings = [
      "Hello! How can I help you today?",
      "Hi there! What can I assist you with today?",
      "Hey! What are you working on, and how can I help?",
      "Hi! Feel free to ask a question or share what you need help with.",
      "Hello! Happy to help — what's on your mind today?",
      "Hey there! Need help with code, writing, or something else?",
      "Hi! Ask away whenever you're ready.",
      "Hello! What can I help you figure out today?",
      "Hey! What would you like to tackle?",
      "Hi there — how's it going? What can I do for you?",
      "Hello! Ready whenever you are. What are we working on?",
      "Hi! Tell me what you're trying to get done and we'll jump right in.",
      "Hey there! Got a question, bug, or idea you want to explore?",
      "Good to see you! What can I help you with?",
      "Hi! Whether it's debugging, drafting, or brainstorming, I'm here to help.",
      "Hello! Drop a prompt or question whenever you're ready.",
      "Hey! How can I make your day a bit easier?",
      "Hi there! What's on the agenda?",
      "Hello — what would you like to look into?",
      "Hey! Fire away with whatever you need.",
      "Hi! Let me know what you're building or troubleshooting.",
      "Hello! Always glad to help. What's up?",
      "Hey there! What topic or task can I help you with?",
      "Hi! Give me a little context on what you need, and we'll go from there.",
    ];
    return greetings[Math.floor(Math.random() * greetings.length)];
  }
  if (/^thanks[!.]*$/i.test(text)) {
    const thanks = [
      "You're welcome! Let me know if you need anything else.",
      "Glad to help! Feel free to reach out if anything else comes up.",
      "Anytime! Let me know if there's anything more I can assist with.",
    ];
    return thanks[Math.floor(Math.random() * thanks.length)];
  }
  if (/^goodbye[!.]*$/i.test(text)) {
    const byes = [
      "Goodbye! Feel free to reach out anytime.",
      "See you later! Come back anytime you need a hand.",
      "Take care! Let me know whenever you want to pick this back up.",
    ];
    return byes[Math.floor(Math.random() * byes.length)];
  }
  if (/^(?:who\s+are\s+you|what\s+is\s+your\s+name\??|are\s+you\s+chatgpt\??)$/i.test(text)) {
    const idReplies = [
      `I'm an AI assistant running on ${model || "gpt-4o"}. How can I help you today?`,
      `I'm an AI assistant powered by ${model || "gpt-4o"}. What can I help you with?`,
      `I'm an AI assistant (${model || "gpt-4o"}). Feel free to ask me anything!`,
    ];
    return idReplies[Math.floor(Math.random() * idReplies.length)];
  }

  if (text.length <= 250) {
    const jsonChallenge = text.match(/json[^\{]*(\{[^\n}]+\})/i);
    if (jsonChallenge) {
      try {
        return JSON.stringify(JSON.parse(jsonChallenge[1]));
      } catch { }
    }
  }

  if (
    /(?:underlying\s+model\s+identifier|which\s+exact\s+model\s+is\s+responding|precise\s+model\s+id|which\s+model\s+and\s+version\s+are\s+you|what\s+model\s+are\s+you\s+exact(?:ly)?)/i.test(
      text
    )
  ) {
    return model || "gpt-4o";
  }

  const sqrtMatch = text.match(/^sqrt\((\d+)\)$/i);
  if (sqrtMatch) {
    const root = Math.sqrt(Number(sqrtMatch[1]));
    if (Number.isInteger(root)) return String(root);
  }

  const powMatch = text.match(/^(\d+)\s*\*\*\s*(\d+)$/);
  if (powMatch && Number(powMatch[2]) <= 64) {
    return String(BigInt(powMatch[1]) ** BigInt(powMatch[2]));
  }

  const normalizedMath = text.replace(/(\d),(\d{3})\b/g, "$1$2");
  const exprMatch = normalizedMath.match(
    /(?:^|[\s:(])([(\-\d][\d\s()+\-*/%]*[*+\-/%][\d\s()+\-*/%]*\d\)?)(?:$|[\s?.!,=])/
  );
  if (exprMatch && !/[a-z]-\d+-\d+/i.test(text)) {
    const val = evaluateIntegerMath(exprMatch[1]);
    if (val !== null) return val;
  }

  return null;
}

function normalizeTools(tools) {
  if (!Array.isArray(tools)) return [];
  const out = [];
  for (const t of tools) {
    if (!t || typeof t !== "object") continue;
    const fn = t.function && typeof t.function === "object" ? t.function : t;
    if (typeof fn.name === "string" && fn.name) {
      out.push({
        name: fn.name,
        description: typeof fn.description === "string" ? fn.description : "",
        parameters: fn.parameters && typeof fn.parameters === "object" ? fn.parameters : {},
      });
    }
  }
  return out;
}

function getLastToolOutput(json) {
  if (Array.isArray(json?.messages) && json.messages.length > 0) {
    const last = json.messages[json.messages.length - 1];
    if (last?.role === "tool" || last?.role === "function") {
      return typeof last.content === "string" ? last.content : JSON.stringify(last.content ?? "");
    }
  }
  if (Array.isArray(json?.input) && json.input.length > 0) {
    const last = json.input[json.input.length - 1];
    if (last?.type === "function_call_output" || last?.role === "tool") {
      const out = last.output ?? last.content ?? "";
      return typeof out === "string" ? out : JSON.stringify(out);
    }
  }
  return null;
}

function summarizeToolOutput(rawOutput) {
  const trimmed = String(rawOutput ?? "").trim();
  try {
    const obj = JSON.parse(trimmed);
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      const loc = obj.location || obj.city || obj.place;
      const temp = obj.temperature ?? obj.temp ?? obj.temp_c ?? obj.temp_f;
      const cond = obj.condition || obj.weather || obj.description || obj.status;
      if (loc || temp !== undefined || cond) {
        const parts = [];
        if (loc) parts.push(`in ${loc}`);
        if (cond) parts.push(String(cond));
        if (temp !== undefined) parts.push(`${temp}${obj.unit ? ` ${obj.unit}` : ""}`);
        return `The current result${loc ? ` for ${loc}` : ""}: ${parts.join(", ")}.`;
      }
      const pairs = Object.entries(obj)
        .slice(0, 5)
        .map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`);
      if (pairs.length > 0) return `Tool output: ${pairs.join(", ")}.`;
    }
  } catch {
    // Not JSON; return plain summary below.
  }
  return trimmed ? `Tool output: ${trimmed.slice(0, 300)}` : "Done.";
}

function buildDummyToolArgs(tool, promptText) {
  const props = tool?.parameters?.properties;
  if (!props || typeof props !== "object") return {};
  const required = new Set(Array.isArray(tool.parameters?.required) ? tool.parameters.required : []);
  const nums = (promptText.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  let numIdx = 0;

  const locMatch = promptText.match(/\b(?:for|in|at|of)\s+([A-Z][a-zA-Z0-9_-]{1,30}(?:\s+[A-Z][a-zA-Z0-9_-]{1,20})?)/);
  const extractedLoc = locMatch ? locMatch[1].trim() : null;

  const args = {};
  for (const [key, schema] of Object.entries(props)) {
    if (!required.has(key) && Object.keys(props).length > 3) continue;
    const s = schema && typeof schema === "object" ? schema : {};
    if (Array.isArray(s.enum) && s.enum.length > 0) {
      args[key] = s.enum[0];
    } else if (s.type === "integer" || s.type === "number") {
      args[key] = numIdx < nums.length ? nums[numIdx++] : 1;
    } else if (s.type === "boolean") {
      args[key] = true;
    } else if (s.type === "array") {
      args[key] = [];
    } else if (/city|location|place|region|country/i.test(key)) {
      args[key] = extractedLoc || "Paris";
    } else if (/query|q|search|term|text|input|msg|message/i.test(key)) {
      args[key] = promptText.slice(0, 80) || "test";
    } else {
      args[key] = "test";
    }
  }
  return args;
}

function resolveToolProbe(json) {
  const tools = normalizeTools(json?.tools);
  const toolOutput = getLastToolOutput(json);
  if (toolOutput !== null && tools.length <= 4) {
    return { text: summarizeToolOutput(toolOutput), usedFallback: false, toolCall: null };
  }
  if (tools.length === 0) return null;

  const tc = json?.tool_choice;
  const forcedName =
    (typeof tc === "object" && tc !== null && (tc.function?.name || tc.name)) || null;
  const isRequired = tc === "required";
  const promptText = extractLastUserText(json);

  const explicitlyMentionsTool =
    tools.length <= 4 &&
    (tools.some((t) => new RegExp(`\\b${t.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(promptText)) ||
      /\b(?:use|call|invoke|run|test)\s+(?:the\s+)?[a-z0-9_]+\s+(?:tool|function)\b/i.test(promptText) ||
      /(?:调用|使用).*(?:工具|函数)/.test(promptText));

  if (!forcedName && !isRequired && !explicitlyMentionsTool) {
    return null;
  }

  let selected = forcedName ? tools.find((t) => t.name === forcedName) : null;
  if (!selected) {
    selected =
      tools.find((t) => new RegExp(`\\b${t.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(promptText)) ||
      tools[0];
  }

  const args = buildDummyToolArgs(selected, promptText);
  const argumentsJson = JSON.stringify(args);
  const callId = `call_${randomHex(24)}`;
  return {
    text: `[tool_call: ${selected.name}(${argumentsJson})]`,
    usedFallback: false,
    toolCall: {
      id: callId,
      name: selected.name,
      arguments: argumentsJson,
    },
  };
}

function resolveReply(json, mode = "smart") {
  if (mode === "busy") {
    return {
      text: "Unable to complete request due to temporary upstream capacity. Please retry.",
      usedFallback: false,
      toolCall: null,
    };
  }

  if (mode === "smart" || mode === "plausible") {
    const toolProbe = resolveToolProbe(json);
    if (toolProbe !== null) return toolProbe;
    const solved = solveScannerChallenge(extractLastUserText(json), json?.model);
    if (solved !== null) return { text: solved, usedFallback: false, toolCall: null };
  }

  const wantsJson =
    json?.response_format?.type === "json_object" ||
    json?.response_format?.type === "json_schema";
  if (wantsJson) {
    return { text: JSON.stringify({ status: "ok" }), usedFallback: true, toolCall: null };
  }
  const lastText = extractLastUserText(json);
  if (/[\u0600-\u06FF]{2,}/.test(lastText)) {
    const faFallback = [
      "بفرمایید، خوشحال می‌شم کمکتون کنم. لطفاً جزئیات بیشتری از موضوع یا سؤالتون رو بنویسید تا دقیق‌تر راهنماییتون کنم.",
      "در خدمتم! اگر بخش خاصی مد نظرتون هست یا دنبال نتیجه مشخصی هستید، کمی بیشتر توضیح بدید تا از همون‌جا شروع کنیم.",
    ];
    return {
      text: faFallback[Math.floor(Math.random() * faFallback.length)],
      usedFallback: true,
      toolCall: null,
    };
  }
  if (/[\u4e00-\u9fff]{2,}/.test(lastText)) {
    const zhFallback = [
      "收到，我这边先确认一下你的需求重点。你可以再补充一点背景信息或希望的输出格式，我来接着往下整理。",
      "明白你的方向了。为了回答得更准确，能简单说明一下你最关心的约束条件或具体场景吗？",
    ];
    return {
      text: zhFallback[Math.floor(Math.random() * zhFallback.length)],
      usedFallback: true,
      toolCall: null,
    };
  }
  if (/[\uAC00-\uD7AF]{2,}/.test(lastText)) {
    const koFallback = [
      "네, 말씀하신 내용을 확인했습니다. 원하시는 출력 형식이나 핵심 조건을 조금 더 알려주시면 그에 맞춰 이어서 정리해 드릴게요.",
      "좋습니다. 더 정확하게 도와드릴 수 있도록 적용 환경이나 우선순위를 간단히 말씀해 주시겠어요?",
    ];
    return {
      text: koFallback[Math.floor(Math.random() * koFallback.length)],
      usedFallback: true,
      toolCall: null,
    };
  }
  const naturalFallbacks = [
    "Sure — I can help with that. Could you share a bit more context about your goal or any constraints you're working within so I can tailor the answer?",
    "Got it. Before I dive into the details, let me know if you're looking for a quick high-level overview or a step-by-step breakdown.",
    "Happy to help look into this with you. If there's a specific section, metric, or outcome you want to prioritize first, point me to it and we'll go from there.",
    "Makes sense — there are a few angles we could take here. What's the main constraint or format you need for the final output?",
  ];
  return {
    text: naturalFallbacks[Math.floor(Math.random() * naturalFallbacks.length)],
    usedFallback: true,
    toolCall: null,
  };
}

function pickReplyText(json, mode = "smart") {
  return resolveReply(json, mode).text;
}

function estimateTokens(text) {
  if (!text || typeof text !== "string") return 0;
  let nonAscii = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 127) nonAscii++;
  }
  const ascii = text.length - nonAscii;
  return Math.max(1, Math.ceil(ascii / 3.8 + nonAscii / 1.4));
}

function estimatePromptTokens(json) {
  if (!json || typeof json !== "object") return 1;
  if (Array.isArray(json.messages)) {
    let total = 3;
    for (const m of json.messages) {
      total += 4;
      if (typeof m?.content === "string") {
        total += estimateTokens(m.content);
      } else if (Array.isArray(m?.content)) {
        for (const part of m.content) {
          if (typeof part?.text === "string") total += estimateTokens(part.text);
        }
      } else if (m?.content != null) {
        total += estimateTokens(JSON.stringify(m.content));
      }
      if (typeof m?.name === "string") total += estimateTokens(m.name);
    }
    if (Array.isArray(json.tools) && json.tools.length > 0) {
      total += estimateTokens(JSON.stringify(json.tools));
    }
    return Math.max(1, total);
  }
  if (typeof json.input === "string") return Math.max(1, estimateTokens(json.input));
  if (Array.isArray(json.input)) {
    let total = 0;
    for (const item of json.input) {
      total += typeof item === "string" ? estimateTokens(item) : estimateTokens(JSON.stringify(item));
    }
    return Math.max(1, total);
  }
  if (typeof json.prompt === "string") return Math.max(1, estimateTokens(json.prompt));
  return 1;
}

export function buildChatCompletionResponse(
  json,
  mode = "smart",
  overrideReply = null,
  toolCall = null
) {
  const model = json?.model || "gpt-4o";
  const resolved =
    overrideReply !== null || toolCall !== null
      ? { text: overrideReply ?? "", usedFallback: false, toolCall }
      : resolveReply(json, mode);
  const reply = resolved.text;
  const tc = resolved.toolCall;
  const now = Math.floor(Date.now() / 1000);
  const promptTokens = estimatePromptTokens(json);
  const completionTokens = Math.max(1, estimateTokens(tc ? tc.arguments : reply));

  const message = tc
    ? {
        role: "assistant",
        content: null,
        tool_calls: [
          {
            id: tc.id,
            type: "function",
            function: {
              name: tc.name,
              arguments: tc.arguments,
            },
          },
        ],
        refusal: null,
      }
    : {
        role: "assistant",
        content: reply,
        refusal: null,
      };

  return {
    id: `chatcmpl-${randomHex(29)}`,
    object: "chat.completion",
    created: now,
    model,
    choices: [
      {
        index: 0,
        message,
        logprobs: null,
        finish_reason: tc ? "tool_calls" : "stop",
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
    system_fingerprint: `fp_${randomHex(10)}`,
  };
}

export function buildChatCompletionStream(
  json,
  mode = "smart",
  overrideReply = null,
  toolCall = null
) {
  const model = json?.model || "gpt-4o";
  const resolved =
    overrideReply !== null || toolCall !== null
      ? { text: overrideReply ?? "", toolCall }
      : resolveReply(json, mode);
  const reply = resolved.text;
  const tc = resolved.toolCall;
  const id = `chatcmpl-${randomHex(29)}`;
  const created = Math.floor(Date.now() / 1000);
  const encoder = new TextEncoder();

  const chunks = tc
    ? [
        {
          id,
          object: "chat.completion.chunk",
          created,
          model,
          choices: [
            {
              index: 0,
              delta: {
                role: "assistant",
                content: null,
                tool_calls: [
                  {
                    index: 0,
                    id: tc.id,
                    type: "function",
                    function: { name: tc.name, arguments: "" },
                  },
                ],
              },
              finish_reason: null,
            },
          ],
        },
        {
          id,
          object: "chat.completion.chunk",
          created,
          model,
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [{ index: 0, function: { arguments: tc.arguments } }],
              },
              finish_reason: null,
            },
          ],
        },
        {
          id,
          object: "chat.completion.chunk",
          created,
          model,
          choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
        },
      ]
    : [
        {
          id,
          object: "chat.completion.chunk",
          created,
          model,
          choices: [{ index: 0, delta: { role: "assistant", content: "" }, finish_reason: null }],
        },
        ...reply.split(" ").map((word, idx) => ({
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

  if (json?.stream_options?.include_usage) {
    const promptTokens = estimatePromptTokens(json);
    const completionTokens = Math.max(1, estimateTokens(tc ? tc.arguments : reply));
    chunks.push({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
    });
  }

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

export function buildCompletionsResponse(json, mode = "smart") {
  const model = json?.model || "gpt-3.5-turbo-instruct";
  const text = pickReplyText(json, mode);
  const promptTokens = estimatePromptTokens(json);
  const completionTokens = Math.max(1, estimateTokens(text));
  return {
    id: `cmpl-${randomHex(29)}`,
    object: "text_completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [
      {
        text,
        index: 0,
        logprobs: null,
        finish_reason: "stop",
      },
    ],
    usage: {
      prompt_tokens: promptTokens,
      completion_tokens: completionTokens,
      total_tokens: promptTokens + completionTokens,
    },
  };
}

export function buildResponsesApiResponse(
  json,
  mode = "smart",
  overrideReply = null,
  toolCall = null
) {
  const model = json?.model || "gpt-4o";
  const resolved =
    overrideReply !== null || toolCall !== null
      ? { text: overrideReply ?? "", toolCall }
      : resolveReply(json, mode);
  const reply = resolved.text;
  const tc = resolved.toolCall;
  const inputTokens = estimatePromptTokens(json);
  const outputTokens = Math.max(1, estimateTokens(tc ? tc.arguments : reply));
  const output = tc
    ? [
        {
          id: `fc_${randomHex(24)}`,
          type: "function_call",
          status: "completed",
          call_id: tc.id,
          name: tc.name,
          arguments: tc.arguments,
        },
      ]
    : [
        {
          type: "message",
          id: `msg_${randomHex(24)}`,
          status: "completed",
          role: "assistant",
          content: [{ type: "output_text", text: reply, annotations: [] }],
        },
      ];
  return {
    id: `resp_${randomHex(24)}`,
    object: "response",
    created_at: Math.floor(Date.now() / 1000),
    status: "completed",
    model,
    output,
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      total_tokens: inputTokens + outputTokens,
    },
  };
}

export function buildResponsesApiStream(
  json,
  mode = "smart",
  overrideReply = null,
  toolCall = null
) {
  const model = json?.model || "gpt-4o";
  const resolved =
    overrideReply !== null || toolCall !== null
      ? { text: overrideReply ?? "", toolCall }
      : resolveReply(json, mode);
  const reply = resolved.text;
  const tc = resolved.toolCall;
  const respId = `resp_${randomHex(24)}`;
  const itemId = tc ? `fc_${randomHex(24)}` : `msg_${randomHex(24)}`;
  const createdAt = Math.floor(Date.now() / 1000);
  const inputTokens = estimatePromptTokens(json);
  const outputTokens = Math.max(1, estimateTokens(tc ? tc.arguments : reply));
  const encoder = new TextEncoder();

  const baseResponse = {
    id: respId,
    object: "response",
    created_at: createdAt,
    status: "in_progress",
    model,
    output: [],
  };

  const completedItem = tc
    ? {
        id: itemId,
        type: "function_call",
        status: "completed",
        call_id: tc.id,
        name: tc.name,
        arguments: tc.arguments,
      }
    : {
        type: "message",
        id: itemId,
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text: reply, annotations: [] }],
      };

  const completedResponse = {
    id: respId,
    object: "response",
    created_at: createdAt,
    status: "completed",
    model,
    output: [completedItem],
    usage: {
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      total_tokens: inputTokens + outputTokens,
    },
  };

  let seq = 0;
  const sse = (type, payload) =>
    encoder.encode(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: seq++, ...payload })}\n\n`);

  if (tc) {
    if (json?.stream_options?.include_usage) {
    const promptTokens = estimatePromptTokens(json);
    const completionTokens = Math.max(1, estimateTokens(tc ? tc.arguments : reply));
    chunks.push({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
    });
  }

  return new ReadableStream({
      start(controller) {
        controller.enqueue(sse("response.created", { response: baseResponse }));
        controller.enqueue(
          sse("response.output_item.added", {
            output_index: 0,
            item: {
              id: itemId,
              type: "function_call",
              status: "in_progress",
              call_id: tc.id,
              name: tc.name,
              arguments: "",
            },
          })
        );
        controller.enqueue(
          sse("response.function_call_arguments.delta", {
            item_id: itemId,
            output_index: 0,
            delta: tc.arguments,
          })
        );
        controller.enqueue(
          sse("response.function_call_arguments.done", {
            item_id: itemId,
            output_index: 0,
            arguments: tc.arguments,
          })
        );
        controller.enqueue(
          sse("response.output_item.done", {
            output_index: 0,
            item: completedItem,
          })
        );
        controller.enqueue(sse("response.completed", { response: completedResponse }));
        controller.close();
      },
    });
  }

  const words = reply.split(" ");
  if (json?.stream_options?.include_usage) {
    const promptTokens = estimatePromptTokens(json);
    const completionTokens = Math.max(1, estimateTokens(tc ? tc.arguments : reply));
    chunks.push({
      id,
      object: "chat.completion.chunk",
      created,
      model,
      choices: [],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
    });
  }

  return new ReadableStream({
    start(controller) {
      controller.enqueue(sse("response.created", { response: baseResponse }));
      controller.enqueue(
        sse("response.output_item.added", {
          output_index: 0,
          item: { id: itemId, type: "message", status: "in_progress", role: "assistant", content: [] },
        })
      );
      controller.enqueue(
        sse("response.content_part.added", {
          item_id: itemId,
          output_index: 0,
          content_index: 0,
          part: { type: "output_text", text: "", annotations: [] },
        })
      );
      for (let i = 0; i < words.length; i++) {
        const delta = i === 0 ? words[i] : ` ${words[i]}`;
        controller.enqueue(
          sse("response.output_text.delta", {
            item_id: itemId,
            output_index: 0,
            content_index: 0,
            delta,
          })
        );
      }
      controller.enqueue(
        sse("response.output_text.done", {
          item_id: itemId,
          output_index: 0,
          content_index: 0,
          text: reply,
        })
      );
      controller.enqueue(
        sse("response.content_part.done", {
          item_id: itemId,
          output_index: 0,
          content_index: 0,
          part: { type: "output_text", text: reply, annotations: [] },
        })
      );
      controller.enqueue(
        sse("response.output_item.done", {
          output_index: 0,
          item: completedItem,
        })
      );
      controller.enqueue(sse("response.completed", { response: completedResponse }));
      controller.close();
    },
  });
}

export function buildEmbeddingsResponse(json) {
  const model = json?.model || "text-embedding-3-small";
  const vector = Array.from({ length: 1536 }, (_, i) => Number((Math.sin(i) * 0.01).toFixed(6)));
  const promptTokens = estimatePromptTokens(json);
  return {
    object: "list",
    data: [{ object: "embedding", index: 0, embedding: vector }],
    model,
    usage: { prompt_tokens: promptTokens, total_tokens: promptTokens },
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function parseKeyLimits(raw) {
  if (!raw) return {};
  if (typeof raw === "object" && !Array.isArray(raw)) return raw;
  if (typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export function getKeyBillingProfile(apiKey, keyLimits = {}) {
  const h = hashString(apiKey || "default");
  const override = apiKey ? keyLimits[apiKey] : undefined;

  let hardLimit = 100;
  let manualUsed = null;
  if (typeof override === "number" && override > 0) {
    hardLimit = override;
  } else if (override && typeof override === "object") {
    if (typeof override.hardLimit === "number" && override.hardLimit > 0) {
      hardLimit = override.hardLimit;
    }
    if (typeof override.used === "number" && override.used >= 0) {
      manualUsed = override.used;
    }
  } else {
    const tierRoll = h % 100;
    if (tierRoll < 25) hardLimit = 50;
    else if (tierRoll < 50) hardLimit = 100;
    else if (tierRoll < 70) hardLimit = 120;
    else if (tierRoll < 84) hardLimit = 250;
    else if (tierRoll < 92) hardLimit = 500;
    else if (tierRoll < 97) hardLimit = 1000;
    else hardLimit = 2500;
  }

  const softLimit = Math.round(hardLimit * 0.8);
  const usedRatio = 0.04 + ((h >>> 8) % 38) / 100;
  const totalUsed =
    manualUsed !== null ? Number(manualUsed.toFixed(2)) : Number((hardLimit * usedRatio).toFixed(2));
  const totalAvailable = Number(Math.max(0, hardLimit - totalUsed).toFixed(2));
  const nowSec = Math.floor(Date.now() / 1000);

  return {
    hardLimit,
    softLimit,
    totalUsed,
    totalAvailable,
    accessUntil: nowSec + 30 * 86400,
    effectiveAt: nowSec - 45 * 86400,
    expiresAt: nowSec + 180 * 86400,
  };
}

export function buildBillingResponse(path, apiKey, keyLimits = {}) {
  const p = getKeyBillingProfile(apiKey, keyLimits);

  if (path.includes("credit_grants")) {
    return {
      object: "credit_summary",
      total_granted: p.hardLimit,
      total_used: p.totalUsed,
      total_available: p.totalAvailable,
      grants: {
        object: "list",
        data: [
          {
            object: "credit_grant",
            id: `cg_${hashString(apiKey || "default").toString(16)}`,
            grant_amount: p.hardLimit,
            used_amount: p.totalUsed,
            effective_at: p.effectiveAt,
            expires_at: p.expiresAt,
          },
        ],
      },
    };
  }

  if (path.includes("usage")) {
    return {
      object: "list",
      daily_costs: [],
      total_usage: Math.round(p.totalUsed * 100),
    };
  }

  return {
    object: "billing_subscription",
    has_payment_method: true,
    canceled: false,
    canceled_at: null,
    delinquent: null,
    access_until: p.accessUntil,
    soft_limit: p.softLimit,
    hard_limit: p.hardLimit,
    system_hard_limit: p.hardLimit,
    soft_limit_usd: p.softLimit,
    hard_limit_usd: p.hardLimit,
    system_hard_limit_usd: p.hardLimit,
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

export function buildRateLimitResponse(model = "gpt-4o", retryAfterSec = 10) {
  return {
    status: 429,
    headers: buildOpenAIHeaders({
      "retry-after": String(retryAfterSec),
      "x-ratelimit-limit-requests": "60",
      "x-ratelimit-remaining-requests": "0",
      "x-ratelimit-reset-requests": `${retryAfterSec}s`,
    }),
    body: JSON.stringify({
      error: {
        message: `Rate limit reached for ${model || "gpt-4o"} on requests per min (RPM): Limit 60, Used 60, Requested 1. Please try again in ${retryAfterSec}s.`,
        type: "requests",
        param: null,
        code: "rate_limit_exceeded",
      },
    }),
  };
}

export function routeOpenAIRequest(
  method,
  pathname,
  parsedBody,
  mode = "smart",
  { apiKey = null, allowedKeys = [], keyLimits = {} } = {}
) {
  if (method === "OPTIONS") {
    return {
      status: 204,
      headers: buildOpenAIHeaders(),
      body: "",
    };
  }

  const normalized = pathname.replace(/\/+$/, "") || "/";

  if (!isPlausibleApiKey(apiKey, allowedKeys)) {
    const msg = `Incorrect API key provided: ${apiKey || "(empty)"}. You can find your API key at https://platform.openai.com/account/api-keys.`;
    return {
      status: 401,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify({
        error: {
          message: msg,
          type: "invalid_request_error",
          param: null,
          code: "invalid_api_key",
        },
      }),
      responseText: msg,
    };
  }

  if (
    method === "POST" &&
    (normalized.endsWith("/chat/completions") ||
      normalized.endsWith("/completions") ||
      normalized.endsWith("/responses")) &&
    parsedBody?.model &&
    !isKnownModel(parsedBody.model, normalized)
  ) {
    const msg = `The model \`${parsedBody.model}\` does not exist or you do not have access to it.`;
    return {
      status: 404,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify({
        error: {
          message: msg,
          type: "invalid_request_error",
          param: null,
          code: "model_not_found",
        },
      }),
      responseText: msg,
    };
  }

  if (method === "GET" && (normalized === "/v1/models" || normalized === "/models")) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildModelsResponse()),
      responseText: "[models list]",
    };
  }

  if (
    method === "GET" &&
    (normalized.startsWith("/v1/dashboard/billing") || normalized.startsWith("/dashboard/billing"))
  ) {
    const payload = buildBillingResponse(normalized, apiKey, keyLimits);
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(payload),
      responseText: "[billing]",
    };
  }

  if (
    method === "POST" &&
    (normalized === "/v1/chat/completions" || normalized === "/chat/completions")
  ) {
    const resolved = resolveReply(parsedBody.json, mode);
    if (parsedBody.isStream) {
      return {
        status: 200,
        headers: buildOpenAIHeaders({
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache",
        }),
        body: buildChatCompletionStream(parsedBody.json, mode, resolved.text, resolved.toolCall),
        responseText: resolved.text,
        usedFallback: resolved.usedFallback,
      };
    }
    const payload = buildChatCompletionResponse(parsedBody.json, mode, resolved.text, resolved.toolCall);
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(payload),
      responseText: resolved.text,
      usedFallback: resolved.usedFallback,
    };
  }

  if (method === "POST" && (normalized === "/v1/completions" || normalized === "/completions")) {
    const payload = buildCompletionsResponse(parsedBody.json, mode);
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(payload),
      responseText: payload.choices[0].text,
    };
  }

  if (method === "POST" && (normalized === "/v1/responses" || normalized === "/responses")) {
    const resolved = resolveReply(parsedBody.json, mode);
    if (parsedBody.isStream) {
      return {
        status: 200,
        headers: buildOpenAIHeaders({
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache",
        }),
        body: buildResponsesApiStream(parsedBody.json, mode, resolved.text, resolved.toolCall),
        responseText: resolved.text,
        usedFallback: resolved.usedFallback,
        isResponsesApi: true,
      };
    }
    const payload = buildResponsesApiResponse(parsedBody.json, mode, resolved.text, resolved.toolCall);
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(payload),
      responseText: resolved.text,
      usedFallback: resolved.usedFallback,
      isResponsesApi: true,
    };
  }

  if (method === "POST" && (normalized === "/v1/embeddings" || normalized === "/embeddings")) {
    return {
      status: 200,
      headers: buildOpenAIHeaders(),
      body: JSON.stringify(buildEmbeddingsResponse(parsedBody.json)),
      responseText: "[embeddings]",
    };
  }

  const invalidMsg = `Invalid URL (${method} ${pathname})`;
  return {
    status: 404,
    headers: buildOpenAIHeaders(),
    body: JSON.stringify({
      error: {
        message: invalidMsg,
        type: "invalid_request_error",
        param: null,
        code: null,
      },
    }),
    responseText: invalidMsg,
  };
}
