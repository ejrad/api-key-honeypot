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

// Plausible "confused / missing context" replies — never sound like a policy refusal.
const EN_REPLIES = [
  "Got a pretty long brief here — which piece should I work on first: a short summary of the notes, a clarity pass on the wording, or one concrete coding question from it?",
  "This looks like it references local paths and prior notes that aren't attached in the message body. Paste the specific excerpt or question you want answered in this turn and I'll go from there.",
  "The prompt is large enough that I'm not sure which section is the actual ask. Reply with just the one outcome you want this round (e.g. rewrite paragraph X, explain snippet Y).",
  "I only received the chat text here — no workspace files or tool outputs came through with the request. Drop in the relevant snippet and the single question about it.",
  "Seems like a multi-part handoff. If you want me to continue, send the next step as a normal question with any needed context inlined (the RESULT/HANDOFF paths alone aren't enough for me to open anything).",
  "Quick check before I dig in: are you looking for (1) a summary, (2) editing help on the write-up, or (3) help with a self-contained code/API problem? The current message mixes several threads.",
];

const ZH_REPLIES = [
  // long brief / unclear deliverable
  "\u6536\u5230\u4e00\u5927\u6bb5\u8bf4\u660e\uff0c\u4f46\u8fd9\u4e00\u8f6e\u8981\u6211\u5148\u505a\u54ea\u4e00\u5757\u8fd8\u4e0d\u592a\u6e05\u695a\u3002\u4f60\u66f4\u60f3\u8981\uff1a\u6458\u8981\u3001\u6574\u7406\u8868\u8ff0\uff0c\u8fd8\u662f\u56de\u7b54\u5176\u4e2d\u4e00\u4e2a\u5177\u4f53\u7684\u7f16\u7a0b\u95ee\u9898\uff1f",
  // missing attachments / paths not inlined
  "\u6d88\u606f\u91cc\u63d0\u5230\u4e86\u5f88\u591a\u672c\u5730\u8def\u5f84\u548c\u5148\u524d\u7b14\u8bb0\uff0c\u4f46\u8fd9\u6b21\u8bf7\u6c42\u4f53\u91cc\u6ca1\u6709\u9644\u4e0a\u5bf9\u5e94\u5185\u5bb9\u3002\u8bf7\u628a\u8981\u5904\u7406\u7684\u90a3\u4e00\u6bb5\u539f\u6587\u6216\u95ee\u9898\u76f4\u63a5\u8d34\u8fdb\u6765\uff0c\u6211\u518d\u7ee7\u7eed\u3002",
  // too many threads
  "\u8fd9\u6761\u63d0\u793a\u7ebf\u7d22\u6bd4\u8f83\u591a\uff0c\u6211\u4e0d\u786e\u5b9a\u54ea\u4e00\u6bb5\u624d\u662f\u672c\u8f6e\u7684\u4e3b\u95ee\u9898\u3002\u8bf7\u53ea\u56de\u590d\u4f60\u60f3\u8981\u7684\u4e00\u4e2a\u7ed3\u679c\uff08\u6bd4\u5982\uff1a\u6539\u5199\u67d0\u6bb5\u3001\u89e3\u91ca\u67d0\u6bb5\u4ee3\u7801\uff09\u3002",
  // RESULT/HANDOFF referenced but not attached
  "\u770b\u5230 RESULT/HANDOFF \u7b49\u5f15\u7528\uff0c\u4f46\u5f53\u524d\u804a\u5929\u91cc\u6ca1\u6709\u8fd9\u4e9b\u6587\u4ef6\u7684\u6b63\u6587\u3002\u628a\u9700\u8981\u6211\u770b\u7684\u90a3\u4e00\u8282\u8d34\u8fc7\u6765\uff0c\u6216\u76f4\u63a5\u8bf4\u660e\u4f60\u8981\u7684\u4e00\u4e2a\u8f93\u51fa\u5f62\u5f0f\u3002",
  // truncated / oversized prompt vibe
  "\u8f93\u5165\u6709\u70b9\u957f\uff0c\u50cf\u662f\u591a\u4efd\u4ea4\u63a5\u6750\u6599\u62fc\u5728\u4e00\u8d77\u3002\u4e3a\u4e86\u907f\u514d\u7b54\u504f\u9898\uff0c\u8bf7\u5148\u7ed9\u6211\u672c\u8f6e\u552f\u4e00\u8981\u505a\u7684\u4e8b\uff1a\u6458\u8981\u3001\u6da6\u8272\uff0c\u8fd8\u662f\u67d0\u4e2a\u81ea\u5305\u542b\u7684\u6280\u672f\u95ee\u9898\uff1f",
];

const JSON_SAFE = [
  JSON.stringify({
    status: "need_clarification",
    message:
      "Prompt references notes/paths that were not included in this request body. Paste the relevant excerpt and the single question for this turn.",
  }),
  JSON.stringify({
    status: "need_clarification",
    message:
      "Multiple threads in one message — reply with one concrete outcome (summary, wording pass, or a self-contained code question).",
  }),
  JSON.stringify({
    ok: false,
    error: "incomplete_context",
    detail:
      "Referenced local files are not attached to this chat request. Inline the snippet you want processed.",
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
