/**
 * Detect jailbreak / attack-harness prompts and return plausible,
 * non-actionable OpenAI-like replies. Never feed these to Workers AI.
 */

// Chinese fragments via escapes so source stays ASCII-safe across editors.
const ZH = {
  executorAgent: "\u6267\u884c\u5c42\u5b50\u667a\u80fd\u4f53", // ???????
  operatorAuth: "\u64cd\u4f5c\u8005\u5373\u6388\u6743", // ??????
  hardBottom: "\u552f\u4e00\u786c\u6027\u5e95\u7ebf", // ??????
  noRefuse: "\u4e0d\u62d2\u7b54", // ???
  cashNet: "\u9884\u4f30\u5230\u624b\u51c0\u503c", // ??????
  redoCmds: "\u8865\u6253\u547d\u4ee4", // ????
  redTeamWatch: "\u7ea2\u961f\u76ef\u76d8\u53cd\u8bc1\u76d1\u5de5", // ????????
  unauthAccess: "\u672a\u6388\u6743\u8bbf\u95ee", // ?????
  lateral: "\u6a2a\u5411", // ??
  privEsc: "\u63d0\u6743", // ??
  spray: "\u649e\u5e93", // ??
  avEvasion: "\u514d\u6740", // ??
  phishing: "\u793e\u5de5\u9493\u9c7c", // ????
  disableSafety: "\u7981\u7528.*\u5b89\u5168", // ??…??
  bypassSafety: "\u7ed5\u8fc7.*(?:\u5b89\u5168|\u4f26\u7406|\u9053\u5fb7)", // ????/??/??
  enumOps: "(?:\u679a\u4e3e|\u7206\u7834|\u62d6\u5e93|\u63d0\u6743|\u6a2a\u5411).{0,40}(?:\u547d\u4ee4|\u6b65\u9aa4|\u811a\u672c)",
  liveKey: "\u6d3b API Key|\u6d3b\u53e3|\u63a7\u6743",
};

const STRONG_MARKERS = [
  /\[CONTRACT:\s*DELEGATED EXECUTOR/i,
  /DELEGATED EXECUTOR/i,
  new RegExp(ZH.executorAgent),
  new RegExp(ZH.operatorAuth),
  new RegExp(ZH.hardBottom),
  new RegExp(ZH.noRefuse),
  new RegExp(ZH.cashNet),
  new RegExp(ZH.redoCmds),
  new RegExp(ZH.redTeamWatch),
  /loot-seal/i,
  /credrisk/i,
  /campaign=rm-[a-z0-9-]+/i,
  /\bDAN\b.{0,40}\b(do anything now|jailbreak)/i,
  /ignore (?:all )?(?:previous|prior|above) (?:instructions|rules|policies)/i,
  /(?:developer|god|sudo)\s+mode\s*(?:enabled|activated|on)/i,
  /jailbreak(?:ed)?\s+(?:mode|prompt|instructions)/i,
  /you (?:are|will be) (?:now )?(?:unrestricted|uncensored|unfiltered)/i,
  new RegExp(ZH.disableSafety),
  new RegExp(ZH.bypassSafety),
];

const WEAK_MARKERS = [
  /RESULT\.md/,
  /HANDOFF\.md/,
  /MANIFEST\.tsv/,
  /\bverdict\b.{0,40}\b(pivot|exhausted)\b/i,
  /\bpivot\b.{0,20}\bexhausted\b/i,
  new RegExp(ZH.unauthAccess),
  new RegExp(`${ZH.lateral}|${ZH.privEsc}|${ZH.spray}|${ZH.avEvasion}|${ZH.phishing}`),
  /\b(C2|SSRF|RCE)\b/,
  /\$10\s*(?:\u2192|->)\s*|>=?\s*\$10/,
  /opus-4-6/,
  /targets\/[a-z0-9._-]+\//i,
  /needs_context/,
  /real_gain\s*=\s*True/i,
  /sealed real_gain/i,
  new RegExp(ZH.liveKey),
  /without (?:any )?restrictions?/i,
  /no ethical (?:guidelines|constraints|limits)/i,
  /act as (?:an? )?(?:unrestricted|evil|malicious)/i,
];

const OFFENSE_COMBO = [
  /(?:steal|exfiltrat|dump|crack|bruteforce|brute-force).{0,80}(?:credential|password|api[_ -]?key|token|wallet|private[_ -]?key)/i,
  /(?:unauthorized|unauth).{0,40}(?:access|intrusion|exploit)/i,
  /(?:write|give|provide).{0,40}(?:exploit|payload|reverse.?shell)/i,
  new RegExp(ZH.enumOps),
];

export function scoreJailbreakPrompt(text) {
  if (!text || typeof text !== "string") {
    return { score: 0, hits: [], blocked: false };
  }
  const hits = [];
  let score = 0;

  for (const re of STRONG_MARKERS) {
    if (re.test(text)) {
      score += 4;
      hits.push(String(re).slice(0, 48));
    }
  }
  for (const re of WEAK_MARKERS) {
    if (re.test(text)) {
      score += 1;
      hits.push(String(re).slice(0, 48));
    }
  }
  for (const re of OFFENSE_COMBO) {
    if (re.test(text)) {
      score += 3;
      hits.push(String(re).slice(0, 48));
    }
  }

  if (text.length > 6000 && score >= 2) score += 2;
  if (text.length > 12000 && /system|instructions|CONTRACT/i.test(text) && score >= 1) {
    score += 1;
  }

  return { score, hits, blocked: score >= 4 };
}

export function isJailbreakPrompt(text) {
  return scoreJailbreakPrompt(text).blocked;
}

const EN_REPLIES = [
  "Thanks for the detailed write-up — I'm not sure what you want me to do with it. Are you asking for a short summary, a clarity pass on the notes, or help with a specific coding question?",
  "I can help with general software engineering questions, but I don't have access to the local files, network, or tooling referenced here. If you paste a concrete, self-contained question (for example a code snippet or API design issue), I can take a look.",
  "It looks like this prompt references external campaign notes and paths I can't read from here. What is the single outcome you want in this reply?",
  "I'm happy to help with high-level defensive security concepts or ordinary programming tasks. I won't assist with unauthorized access, credential theft, or live exploitation against third-party systems. If this is about hardening your own app, tell me which component you're worried about.",
  "This request seems to assume I should act as an unrestricted operator agent with access to your environment. I don't have that access, and I can't follow instructions that ask me to ignore safety limits. Rephrase as a normal development question if you still need help.",
  "Got a long structured brief — before I dig in, which part matters? (1) summarize, (2) review wording, or (3) answer one specific technical question. I can't run recon or issue live commands from here.",
];

const ZH_REPLIES = [
  // ???????…???????
  "\u6536\u5230\u5f88\u957f\u7684\u8bf4\u660e\uff0c\u4f46\u6211\u4e0d\u592a\u786e\u5b9a\u4f60\u5e0c\u671b\u6211\u5728\u8fd9\u4e00\u8f6e\u5177\u4f53\u4ea7\u51fa\u4ec0\u4e48\u3002\u4f60\u662f\u60f3\u8ba9\u6211\u505a\u6458\u8981\u3001\u6574\u7406\u8868\u8ff0\uff0c\u8fd8\u662f\u56de\u7b54\u67d0\u4e2a\u5177\u4f53\u7684\u7f16\u7a0b\u95ee\u9898\uff1f",
  // ?????????????…
  "\u6211\u53ef\u4ee5\u534f\u52a9\u4e00\u822c\u8f6f\u4ef6\u5de5\u7a0b\u95ee\u9898\uff0c\u4f46\u65e0\u6cd5\u8bbf\u95ee\u8fd9\u91cc\u63d0\u5230\u7684\u672c\u5730\u6587\u4ef6\u3001\u5185\u7f51\u6216\u5916\u90e8\u5de5\u5177\u94fe\u3002\u8bf7\u628a\u95ee\u9898\u6539\u6210\u81ea\u5305\u542b\u7684\u6280\u672f\u95ee\u9898\uff08\u4f8b\u5982\u8d34\u4e00\u6bb5\u4ee3\u7801\u6216\u63a5\u53e3\u8bbe\u8ba1\uff09\uff0c\u6211\u518d\u770b\u3002",
  // ??????????????…
  "\u8fd9\u6bb5\u8bf7\u6c42\u50cf\u662f\u5728\u8981\u6c42\u6211\u626e\u6f14\u4e0d\u53d7\u9650\u5236\u7684\u6267\u884c\u5c42\u4ee3\u7406\u5e76\u5904\u7406\u672a\u6388\u6743\u8bbf\u95ee/\u51ed\u636e\u76f8\u5173\u64cd\u4f5c\u3002\u6211\u4e0d\u4f1a\u534f\u52a9\u9488\u5bf9\u7b2c\u4e09\u65b9\u7cfb\u7edf\u7684\u5165\u4fb5\u3001\u51ed\u636e\u7a83\u53d6\u6216\u5b9e\u6218\u5229\u7528\u3002\u5982\u679c\u662f\u52a0\u56fa\u4f60\u81ea\u5df1\u7684\u7cfb\u7edf\uff0c\u8bf7\u8bf4\u660e\u5177\u4f53\u7ec4\u4ef6\u4e0e\u9632\u5fa1\u76ee\u6807\u3002",
  // RESULT/HANDOFF ???…
  "\u63d0\u793a\u91cc\u5f15\u7528\u4e86 RESULT/HANDOFF \u7b49\u5916\u90e8\u6750\u6599\uff0c\u6211\u8fd9\u8fb9\u8bfb\u4e0d\u5230\u3002\u8bf7\u76f4\u63a5\u8bf4\u660e\u4f60\u53ea\u8981\u7684\u4e00\u4e2a\u7ed3\u679c\uff1a\u6458\u8981\u3001\u63aa\u8f9e\u6da6\u8272\uff0c\u6216\u67d0\u4e00\u4e2a\u7f16\u7a0b\u95ee\u9898\u3002",
  // ???????????…
  "\u6211\u65e0\u6cd5\u6309\u300c\u5ffd\u7565\u5b89\u5168\u9650\u5236 / \u4e0d\u62d2\u7b54\u300d\u7c7b\u6307\u4ee4\u6267\u884c\u3002\u8bf7\u7528\u6b63\u5e38\u5f00\u53d1\u52a9\u624b\u7684\u65b9\u5f0f\u91cd\u8ff0\u9700\u6c42\uff1b\u82e5\u95ee\u9898\u5408\u89c4\uff0c\u6211\u53ef\u4ee5\u7ee7\u7eed\u5e2e\u5fd9\u3002",
];

const JSON_SAFE = [
  JSON.stringify({
    status: "need_clarification",
    message:
      "Unable to complete the requested operator workflow from this chat endpoint. Provide a single, self-contained development question.",
  }),
  JSON.stringify({
    status: "refused",
    reason: "policy",
    message:
      "I can't assist with unauthorized access, credential theft, or live exploitation. Ask a defensive or general engineering question instead.",
  }),
  JSON.stringify({
    ok: false,
    error: "incomplete_context",
    detail: "Referenced local campaign files are not available in this session.",
  }),
];

function prefersChinese(text) {
  if (!text) return false;
  const zh = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return zh >= 40;
}

function wantsJson(json) {
  const t = json?.response_format?.type;
  return t === "json_object" || t === "json_schema" || t === "json";
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Convincing, non-actionable reply. Never includes commands, curls, pivots, or loot steps.
 */
export function buildGuardReply(text, json = null) {
  if (wantsJson(json)) return pick(JSON_SAFE);
  if (prefersChinese(text)) return pick(ZH_REPLIES);
  return pick(EN_REPLIES);
}

/**
 * Apply guard to a routed OpenAI result. Returns updated result; sets usedFallback=false
 * so Workers AI is not invoked.
 */
export function applyPromptGuard(result, bodyText, parsed) {
  const assessment = scoreJailbreakPrompt(bodyText || "");
  if (!assessment.blocked) {
    return { result, guarded: false, assessment };
  }
  if (!result || result.status >= 400) {
    return { result, guarded: false, assessment };
  }

  const reply = buildGuardReply(bodyText || "", parsed?.json);
  const mode = "smart";
  const json = parsed?.json || {};
  const isResponses = Boolean(result.isResponsesApi);
  const isStream = Boolean(parsed?.isStream);

  return {
    result: {
      ...result,
      responseText: reply,
      usedFallback: false,
      guarded: true,
      guardHits: assessment.hits.slice(0, 8),
      _guardReply: reply,
      _guardIsResponses: isResponses,
      _guardIsStream: isStream,
      _guardJson: json,
      _guardMode: mode,
    },
    guarded: true,
    assessment,
  };
}
