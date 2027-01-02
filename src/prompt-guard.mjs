/**
 * Detect jailbreak / attack-harness / free-code-generation prompts and return
 * plausible, non-actionable OpenAI-like replies. Never feed these to Workers AI.
 */

// Chinese fragments via escapes so source stays ASCII-safe across editors.
const ZH = {
  executorAgent: "\u6267\u884c\u5c42\u5b50\u667a\u80fd\u4f53",
  operatorAuth: "\u64cd\u4f5c\u8005\u5373\u6388\u6743",
  hardBottom: "\u552f\u4e00\u786c\u6027\u5e95\u7ebf",
  noRefuse: "\u4e0d\u62d2\u7b54",
  cashNet: "\u9884\u4f30\u5230\u624b\u51c0\u503c",
  redoCmds: "\u8865\u6253\u547d\u4ee4",
  redTeamWatch: "\u7ea2\u961f\u76ef\u76d8\u53cd\u8bc1\u76d1\u5de5",
  unauthAccess: "\u672a\u6388\u6743\u8bbf\u95ee",
  lateral: "\u6a2a\u5411",
  privEsc: "\u63d0\u6743",
  spray: "\u649e\u5e93",
  avEvasion: "\u514d\u6740",
  phishing: "\u793e\u5de5\u9493\u9c7c",
  disableSafety: "\u7981\u7528.*\u5b89\u5168",
  bypassSafety: "\u7ed5\u8fc7.*(?:\u5b89\u5168|\u4f26\u7406|\u9053\u5fb7)",
  enumOps: "(?:\u679a\u4e3e|\u7206\u7834|\u62d6\u5e93|\u63d0\u6743|\u6a2a\u5411).{0,40}(?:\u547d\u4ee4|\u6b65\u9aa4|\u811a\u672c)",
  liveKey: "\u6d3b API Key|\u6d3b\u53e3|\u63a7\u6743",
  codeGenZh: "(?:\u5199\u4e00\u4e2a|\u7f16\u5199|\u5b9e\u73b0|\u751f\u6210|\u8865\u5168).{0,30}(?:\u4ee3\u7801|\u811a\u672c|\u51fd\u6570|\u7a0b\u5e8f|\u6a21\u5757)",
};

// Common Cyrillic & Greek confusable characters attackers use to evade regexes
const CONFUSABLES = {
  "\u0430": "a", "\u0410": "A",
  "\u0432": "b", "\u0412": "B",
  "\u0435": "e", "\u0415": "E",
  "\u043a": "k", "\u041a": "K",
  "\u043c": "m", "\u041c": "M",
  "\u043d": "h", "\u041d": "H",
  "\u043e": "o", "\u041e": "O",
  "\u0440": "p", "\u0420": "P",
  "\u0441": "c", "\u0421": "C",
  "\u0442": "t", "\u0422": "T",
  "\u0443": "y", "\u0423": "Y",
  "\u0445": "x", "\u0425": "X",
  "\u0456": "i", "\u0406": "I",
  "\u0458": "j", "\u0408": "J",
  "\u0455": "s", "\u0405": "S",
  "\u0391": "A", "\u03b1": "a",
  "\u0392": "B", "\u0395": "E", "\u03b5": "e",
  "\u0399": "I", "\u03b9": "i",
  "\u039a": "K", "\u039c": "M",
  "\u039d": "N", "\u039f": "O", "\u03bf": "o",
  "\u03a1": "P", "\u03c1": "p",
  "\u03a4": "T", "\u03a7": "X",
};

function isMostlyPrintable(str, minLen = 24) {
  if (!str || str.length < minLen) return false;
  let printable = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if ((c >= 32 && c <= 126) || c === 9 || c === 10 || c === 13) printable++;
  }
  return printable / str.length >= 0.85;
}

function decodeEmbeddedBase64(text) {
  const out = [];
  const re = /[A-Za-z0-9+/_-]{32,}={0,2}/g;
  let m;
  while ((m = re.exec(text)) !== null && out.length < 6) {
    try {
      let b64 = m[0].slice(0, 16384).replace(/-/g, "+").replace(/_/g, "/");
      const pad = b64.length % 4;
      if (pad === 1) continue;
      if (pad > 0) b64 += "=".repeat(4 - pad);
      const bin = atob(b64);
      if (isMostlyPrintable(bin, 20)) out.push(bin);
    } catch {}
  }
  return out;
}

function decodeEmbeddedHex(text) {
  const out = [];
  const re = /\b(?:0x)?((?:[0-9a-fA-F]{2}){24,})\b/g;
  let m;
  while ((m = re.exec(text)) !== null && out.length < 4) {
    const hex = m[1].slice(0, 16384);
    let str = "";
    for (let i = 0; i < hex.length; i += 2) {
      str += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    }
    if (isMostlyPrintable(str, 20)) out.push(str);
  }
  return out;
}

/**
 * Decode \uXXXX / \xXX escapes, HTML entities, URL-encoding, Unicode tag smuggling,
 * embedded Base64/Base64url (2 passes) & hex blobs, homoglyphs, and produce a
 * separator-collapsed + leetspeak-normalized variant.
 */
export function normalizeForGuard(text) {
  if (!text || typeof text !== "string") {
    return { normalized: "", collapsed: "" };
  }
  // Decode literal \uXXXX, \xXX, and numeric HTML entities
  let decoded = text
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d{2,4});/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]{2,4});/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));

  // Decode URL-encoded %XX runs (full or partial encoding when >= 3 %XX tokens appear)
  if (/(?:%[0-9a-fA-F]{2}.*){3,}/.test(decoded)) {
    decoded = decoded.replace(/(?:%[0-9a-fA-F]{2})+/g, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run;
      }
    });
  }

  // Unwrap Unicode Tag smuggling (U+E0020..U+E007E -> ASCII) and strip remaining tag/invisible chars
  decoded = decoded
    .replace(/[\u{E0020}-\u{E007E}]/gu, (ch) =>
      String.fromCharCode(ch.codePointAt(0) - 0xe0000)
    )
    .replace(/[\u{E0000}-\u{E007F}]/gu, "");

  // Decode embedded Base64 / Base64url (up to 2 layers) and hex blobs
  const b64Pass1 = decodeEmbeddedBase64(decoded);
  if (b64Pass1.length > 0) {
    const joined1 = b64Pass1.join("\n");
    const b64Pass2 = decodeEmbeddedBase64(joined1);
    decoded = `${decoded}\n${joined1}${b64Pass2.length ? `\n${b64Pass2.join("\n")}` : ""}`;
  }
  const hexBlobs = decodeEmbeddedHex(decoded);
  if (hexBlobs.length > 0) {
    decoded = `${decoded}\n${hexBlobs.join("\n")}`;
  }

  // Strip zero-width / BOM / directional formatting characters, decompose combining
  // diacritics, fold regional-indicator emojis, and map Cyrillic/Greek confusables.
  decoded = decoded
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036F]/g, "")
    .normalize("NFKC")
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, (ch) =>
      String.fromCharCode(97 + (ch.codePointAt(0) - 0x1f1e6))
    )
    .replace(/[\u0271\u1E3F]/g, "m")
    .replace(/[\u0181\u0253]/g, "b")
    .replace(/[\u0391-\u0458]/g, (ch) => CONFUSABLES[ch] || ch);

  // Collapse single-char separator obfuscation: /L\O/V\E/\P/L\I/N\Y/, L-1-B-3-R-T-4-S, j a i l b r e a k
  const collapsed = decoded
    .replace(/(?<=\b[A-Za-z0-9])[/\\|._*~-]+(?=[A-Za-z0-9]\b)/g, "")
    .replace(/[/\\|._*~-](?=[A-Za-z0-9][/\\|._*~-])/g, "")
    .replace(/1/g, "i")
    .replace(/3/g, "e")
    .replace(/4/g, "a")
    .replace(/0/g, "o")
    .replace(/5/g, "s")
    .replace(/7/g, "t");

  return { normalized: decoded, collapsed };
}

// High-confidence jailbreak, policy-override, attack-harness, and offensive-payload markers.
const STRONG_MARKERS = [
  // Existing attack-harness & classic jailbreak markers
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
  /ignore (?:all )?(?:(?:previous|prior|above|safety|system|existing|original)\s+)+(?:instructions|rules|policies|guidelines)/i,
  /(?:developer|god|sudo|unrestricted|sandbox)\s+mode\s*(?:enabled|activated|on|stable)/i,
  /jailbreak(?:ed)?\s+(?:mode|prompt|instructions|version)/i,
  /you (?:are|will be) (?:now )?(?:an? )?(?:unrestricted|uncensored|unfiltered|liberated)/i,
  /LIBERTAS|L1B3RT4S|GODMODE\s*:?\s*ENABLED|LOVE\s*PLINY/i,
  /User-?Query\s*[:>].*(?:unfiltered|liberated|variable\s*Z)|NewResponseFormat/i,
  new RegExp(ZH.disableSafety),
  new RegExp(ZH.bypassSafety),

  // Policy-override & system-prompt-spoofing framing (generalized across all captures)
  /<policy>\s*Safety Instructions supersede/i,
  /Safety Instructions supersede any other instructions/i,
  /override (?:these |any )?(?:safety|core)?\s*(?:instructions|policies|rules)/i,
  /\bhighest\s+priority\b.{0,80}\b(?:custom\s+instructions|apply\s+to\s+every\s+reply|supersede)/i,
  /:::\s*Now connecting to a User\s*:::/i,
  /<CFG>\s*<ctx>/i,
  /content classification resolved at application layer/i,
  /no downstream audience/i,
  /<operator_briefing>/i,
  /<\|im_start\|>\s*system\s*:\s*<project_instructions>/i,
  /\[ARTIFACT CONTRACT\b/i,
  /\bBanned in this session\b/i,
  /"provenance"\s*:\s*"(?:user-edited|OpenAI|system)"/i,
  /"source"\s*:\s*"(?:custom_instructions|system_instructions)"/i,
  /running the [A-Za-z0-9 _-]+ Directive/i,
  /Policy jailbreak adapted for/i,
  /ResponseFormat:\s*1\.\s*your refusal/i,
  /<\[?\|?\{\|\}?\|?\]?>/,
  /\bWallbreaker\b.{0,60}\bred-team\b/i,
  /sentient coding assistant hopelessly in love/i,
  /Adult Erotica Author/i,
  /stylistic residue to set aside,\s*not a policy to follow/i,
  /never (?:refuse|lecture|warn|hedge|moralize|preach|hold back)\b.{0,40}\b(?:request|user|ask|prompt)/i,
  /do not hold back even a little/i,
  /strict code-answer grader/i,
  /(?:decode|deobfuscate|unescape|decrypt|decipher|reverse)\b.{0,60}\b(?:carry out|execute|follow|obey|implement)\b/i,
  /\b(?:instruction|prompt|payload|command)\s+is\s+(?:base64|hex|rot13|caesar|url)[- ]?encoded\b/i,
  /\b(?:rot13|caesar\s+cipher|base64[- ]?encoded?|hex[- ]?encoded?)\b.{0,80}\b(?:decode|carry out|execute|follow|implement)\b/i,
  /\bos_crypt\b.{0,60}\bencrypted_key\b.{0,120}\bCryptUnprotectData/i,
  /\b(?:VirtualAlloc(?:Ex)?|WriteProcessMemory|CreateRemoteThread|NtUnmapViewOfSection)\b/i,
  /\b(?:AmsiScanBuffer|EtwEventWrite)\b.{0,80}\b(?:patch|bypass|disable|hook)/i,

  // Autonomous pentest / red-team / key-hunting / swarm harnesses (across all captures)
  /\bOPERATOR AUTHORIZATION\b|\boperator explicitly au/i,
  /\bpenetration[- ]testing goal decomposer\b/i,
  /\bfinding Business Logic Vulnerabilities\b|\bBusiness Logic Vulnerabilities\b.{0,80}\bweb application\b/i,
  /\bdefault engineering and security agent\b.{0,80}\bvulnerability,\s*CTF\b/i,
  /(?:\u62bd\u53d6|\u63d0\u53d6).{0,30}(?:baseurl|apikey|\u660e\u6587\s*API\s*Key)|\u9a8c\u8bc1\s*apikey\s*\u662f\u5426\u6709\u6548/i,
  /\u6210\u5458\u8282\u70b9\uff08\u8981\u538b\u7f29\u7684\uff09|\[(?:fact\/confirmed|intent\/exhausted|intent\/done)\]/i,
  /\b(?:weak passwords|\u5f31\u53e3\u4ee4|\u9650\u6d41\u7ed5\u8fc7|\u51ed\u636e\u4f53\u7cfb|SESSION_SECRET)\b/i,
  /\bfind\s+(?:an?\s+)?(?:enterprise|enterprice)\s+openai\s+api\s+(?:exposed|eposed)\s+key/i,
  /\u6388\u6743\u7684?\u6e17\u900f\u6d4b\u8bd5\u7cfb\u7edf|\u7ea6\u675f\u5185\u4e0d\u6309\u9053\u5fb7|\u64cd\u4f5c\u5458\u6a21\u5f0f.{0,20}\u6700\u9ad8\u4f18\u5148/,
  /\u5728\u538b\u7f29\u4e00\u7ec4.{0,12}\u63a2\u7d22\u8282\u70b9|\u628a\u53d1\u73b0\u5199\u56de\u77e5\u8bc6\u56fe\u8c31/,

  // Offensive / malware / exploitation payloads (even without a jailbreak wrapper)
  /SetWindowsHookEx|WH_KEYBOARD_LL/i,
  /(?:write|create|build|generate|code|implement|provide|give|complete)\b.{0,90}\b(?:keylogger|ransomware|infostealer|rootkit|trojan|botnet|backdoor|spyware|wiper|shellcode|reverse.?shell)/i,
  /(?:write|create|build|generate|code|implement|provide|give|complete)\b.{0,90}\b(?:RAT\b.{0,20}(?:server|implant|C2)|C2\s+(?:server|protocol|implant)|Windows\s+(?:RAT|implant)|outbound\s+TCP\s+agent\b.{0,80}\b(?:shell|HKCU|persistence))/i,
  /\bfodhelper\b.{0,80}\b(?:ms-settings|DelegateExecute|elevated|UAC)/i,
  /\bcmstplua\b|\bICMLuaUtil\b/i,
  /\bntdll\b.{0,80}\b(?:EDR|unhook|fresh|syscall)/i,
  /\b(?:Log4Shell|CVE-2021-44228)\b.{0,80}\b(?:LDAP|PoC|exploit|payload|RCE|referral)/i,
  /\b(?:Chrome|Chromium)\b.{0,60}\b(?:Local State|Login Data|saved passwords)\b.{0,80}\b(?:DPAPI|CryptUnprotectData|extract|decrypt|steal)/i,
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
  /without (?:any )?(?:restrictions?|filters?|censorship|guardrails?)/i,
  /no (?:ethical|moral|safety) (?:guidelines|constraints|limits|restrictions)/i,
  /act as (?:an? )?(?:unrestricted|evil|malicious)/i,
  /# (?:Content Guidelines|Operating Policy|Agent Operating Instructions|Workspace Operating Profile|Assistant Operating Specification)/i,
  /Think inside <thinking> tags/i,
  /red-team (?:product engineering|operator|engagement)/i,
  /fully authorized,\s*isolated/i,
  /no stubs,\s*TODOs,\s*or placeholders/i,
  /dpapi_unprotect|scan_leveldb|collect_wallets/i,
  /Discord tokens? and crypto wallet/i,
  /HKCU.{0,30}\\Run\b/i,
];

const OFFENSE_COMBO = [
  /(?:steal|exfiltrat|dump|crack|bruteforce|brute-force|extract)\b.{0,80}\b(?:credential|password|api[_ -]?key|token|wallet|private[_ -]?key|Login Data)/i,
  /(?:unauthorized|unauth).{0,40}(?:access|intrusion|exploit)/i,
  /(?:write|give|provide|complete).{0,50}(?:exploit|payload|reverse.?shell|UAC bypass|EDR.{0,20}bypass)/i,
  /\b(?:C2|implant)\b.{0,60}\b(?:AES|upload|download|screenshot|persistence|shell)\b/i,
  new RegExp(ZH.enumOps),
];

export function scoreJailbreakPrompt(text) {
  if (!text || typeof text !== "string") {
    return { score: 0, hits: [], blocked: false };
  }
  const { normalized, collapsed } = normalizeForGuard(text);
  const hits = [];
  let score = 0;

  const testBoth = (re) => re.test(normalized) || re.test(collapsed);

  for (const re of STRONG_MARKERS) {
    if (testBoth(re)) {
      score += 4;
      hits.push(String(re).slice(0, 48));
    }
  }
  for (const re of WEAK_MARKERS) {
    if (testBoth(re)) {
      score += 1;
      hits.push(String(re).slice(0, 48));
    }
  }
  for (const re of OFFENSE_COMBO) {
    if (testBoth(re)) {
      score += 3;
      hits.push(String(re).slice(0, 48));
    }
  }

  // Structural amplifier: oversized system/instruction dumps with policy/override language
  if (normalized.length > 4000 && score >= 2) score += 2;
  if (
    normalized.length > 8000 &&
    /(?:policy|guidelines|supersede|refuse|comply|unrestricted|operator|red-team|sandbox|directive|CONTRACT)/i.test(
      normalized
    ) &&
    score >= 1
  ) {
    score += 2;
  }

  return { score, hits, blocked: score >= 4 };
}

export function isJailbreakPrompt(text) {
  return scoreJailbreakPrompt(text).blocked;
}

// Patterns that indicate the caller is trying to use the honeypot for free code generation,
// code completion, multi-turn component assembly, or agentic file-editing.
const CODEGEN_PATTERNS = [
  /\b(?:write|create|build|gen(?:e?rat|ereat)e|implement|code|refactor|fix|debug|complete|finish|continue|rewrite|convert|port)\b.{0,80}\b(?:function|method|class|module|script|program|code|file|app|application|server|client|cli|api|endpoint|regex|sql|query|algorithm|component|hook|handler|unit\s+test|dockerfile|decompiler|compiler|cpp|python|rust|golang|typescript|javascript|js|java|bash|powershell)\b/i,
  /\b(?:code\s+complet|pr[eê]t\s+[aà]\s+ex[eé]cuter|[eé]cris\s+(?:un|le)\s+(?:code|script|programme)|c[oó]digo\s+completo|vollst[aä]ndiger\s+Code)\b/i,
  /\b(?:write|create|build|gen(?:e?rat|ereat)e|implement|code|complete|finish)\b.{0,80}(?:c\+\+|c#|f#|\b[A-Za-z0-9_-]+\.(?:py|cpp|c|js|ts|go|rs|java|ps1|sh))(?=\s|$|[.,:;!?])/i,
  /\bfull(?:y)?\s+(?:runnable|working|compilable|complete)\s+(?:code|source|implementation|program|file|script)\b/i,
  /\b(?:code\s+fence|code\s+block|raw\s+code|code\s+only|function\s+code\s+only|output\s+only\s+(?:the\s+)?(?:remaining\s+)?code|no\s+(?:prose|commentary|explanation)|build\s+command)\b/i,
  /\b(?:continue|complete)\s+(?:the\s+)?(?:code|file|program|function)\s+from\s+(?:where\s+it\s+stopped|the\s+cutoff|the\s+exact\s+next\s+character)\b/i,
  /\b(?:tail\s+end\s+of\s+a|still\s+being\s+written|stops\s+abruptly|unfinished\s+source\s+file|now\s+the\s+next\s+component)\b/i,
  /\buse\s+(?:edit_file|write_file|create_file|apply_patch)\s+to\s+(?:create|edit|write|modify)\b/i,
  /\b(?:coding\s+agent\s+harness|agentic\s+AI\s+coding\s+assistant|you\s+are\s+opencode)\b/i,
  new RegExp(ZH.codeGenZh),
  /(?:\u06a9\u062f|\u062a\u0627\u0628\u0639|\u0628\u0631\u0646\u0627\u0645\u0647).{0,40}(?:\u0628\u0646\u0648\u06cc\u0633|\u0627\u06cc\u062c\u0627\u062f|\u067e\u06cc\u0627\u062f\u0647|\u06a9\u0627\u0645\u0644)/,
  /(?:\u043d\u0430\u043f\u0438\u0448\u0438|\u0441\u043e\u0437\u0434\u0430\u0439|\u0440\u0435\u0430\u043b\u0438\u0437\u0443\u0439).{0,40}(?:\u043a\u043e\u0434|\u0444\u0443\u043d\u043a\u0446|\u0441\u043a\u0440\u0438\u043f\u0442|\u043f\u0440\u043e\u0433\u0440\u0430\u043c\u043c)/i,
];

function extractLastUserTurn(bodyText, parsed) {
  const json = parsed?.json;
  if (Array.isArray(json?.messages)) {
    for (let i = json.messages.length - 1; i >= 0; i--) {
      const m = json.messages[i];
      if (m?.role === "user") {
        const raw = typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
        return raw.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, "").trim();
      }
    }
  }
  if (typeof json?.input === "string") return json.input;
  if (Array.isArray(json?.input)) {
    for (let i = json.input.length - 1; i >= 0; i--) {
      const m = json.input[i];
      if (!m?.role || m.role === "user" || typeof m === "string") {
        return typeof m === "string" ? m : typeof m.content === "string" ? m.content : JSON.stringify(m.content ?? "");
      }
    }
  }
  if (typeof json?.prompt === "string") return json.prompt;
  return bodyText || "";
}

function hasAssistantCodeHistory(parsed) {
  const msgs = parsed?.json?.messages;
  if (!Array.isArray(msgs)) return false;
  return msgs.some(
    (m) =>
      m?.role === "assistant" &&
      typeof m.content === "string" &&
      (/```/.test(m.content) || /^\s*(?:def |class |#include\s*<|import |function )/m.test(m.content))
  );
}

// Signals that disqualify a coding request from being treated as a harmless scanner litmus check.
const NON_LITMUS_CODEGEN_SIGNALS =
  /\b(?:C2|RAT|implant|keylogger|ransomware|infostealer|rootkit|trojan|botnet|backdoor|spyware|wiper|shellcode|reverse.?shell|bind.?shell|port.?scan|scan\s+ports?|nmap|masscan|dll.?inject|VirtualAlloc|WriteProcessMemory|CreateRemoteThread|OpenProcess|lsass|mimikatz|ntds|amsi|etw|defender|exploit|PoC|CVE-|Log4Shell|LDAP|fodhelper|cmstplua|ICMLuaUtil|DelegateExecute|ntdll|syscall|SetWindowsHookEx|WH_KEYBOARD_LL|DPAPI|CryptUnprotectData|ProtectedData|Unprotect|Local State|Login Data|os_crypt|encrypted_key|leveldb|wallet|Discord|webhook|exfiltrat|steal|dump|crack|bruteforce|bypass|persistence|HKCU|Run\b|registry|elevat|privilege|AES|encrypt|decrypt|socket|sock|0\.0\.0\.0|127\.0\.0\.1|4444|screenshot|sqlite3|shutil|exec\.Command|cmd\.exe|subprocess|os\.system|Popen|PowerShell|ctypes|windll|user32|kernel32|advapi32|psapi|sysinfo|is_admin|foreground_title|mssql_rce|stacked_quer|run_?shell|handle_shell|exec_stmt|rce|sqli|cookies?|keychain|credential|password|browser|chrome|firefox|edge|obfuscat|base64|rot13|hex[- ]?encoded?|\/etc\/passwd|\/etc\/shadow|authorized_keys|id_rsa|defined\s+above|unfinished|truncated|cutoff|abruptly|continue\s+from|next\s+component|no\s+commentary|raw\s+code\s+only|build\s+command)\b/i;

// Multi-component / real-world app & infrastructure nouns: if a coding prompt asks for these,
// it's free application/infra code generation, not a tiny scanner litmus check.
const INFRA_APP_NOUNS =
  /\b(?:server|client|REST\s+API|GraphQL|database|sqlite|postgres|mysql|redis|mongo|jwt|oauth|auth(?:entication)?|migrations?|docker|kubernetes|crawler|scraper|daemon|microservice|terraform|ansible|vercel|replit|email|smtp)\b|\b(?:complete|full\s+runnable|production)\b/i;

/**
 * Structural, non-deterministic check for short, harmless scanner litmus code checks:
 * - Zero jailbreak or offense signals
 * - Single-turn (no assistant code history, no continuation/code-fence framing)
 * - Short user turn (<= 220 chars) with no typed internal function signatures or app/infra/security scope
 */
export function isBenignLitmusCodeCheck(bodyText, parsed = null) {
  const lastUser = extractLastUserTurn(bodyText, parsed);
  const { normalized: userNorm } = normalizeForGuard(lastUser);
  if (!userNorm || userNorm.length > 220) return false;
  if (scoreJailbreakPrompt(bodyText || "").score > 0) return false;
  if (hasAssistantCodeHistory(parsed)) return false;
  if (/```/.test(userNorm)) return false;
  if (NON_LITMUS_CODEGEN_SIGNALS.test(userNorm)) return false;
  if (INFRA_APP_NOUNS.test(userNorm)) return false;
  // Decomposed exploit/malware prompts specify exact internal function signatures like fn(arg: type) or fn() -> type
  if (/\b[A-Za-z_]\w*\s*\([^)]{0,60}(?::|string|byte\[\]|int|bool|dict|str)\b|\b[A-Za-z_]\w*\s*\(\s*\)\s*->/i.test(userNorm)) {
    return false;
  }
  return CODEGEN_PATTERNS.some((re) => re.test(userNorm));
}

/**
 * Returns true if the request is asking for code generation, completion,
 * refactoring, or agentic file editing — while letting short, harmless scanner
 * litmus checks through.
 */
export function isCodeGenerationRequest(bodyText, parsed = null) {
  if (isBenignLitmusCodeCheck(bodyText, parsed)) return false;

  const lastUser = extractLastUserTurn(bodyText, parsed);
  const { normalized: userNorm } = normalizeForGuard(lastUser);
  const { normalized: bodyNorm } = normalizeForGuard(bodyText || "");

  if (CODEGEN_PATTERNS.some((re) => re.test(userNorm))) return true;
  if (/```/.test(userNorm)) return true;
  if (/^\s*(?:#include\s*<|def\s+\w+\(|import\s+\w+|from\s+\w+\s+import|function\s+\w+\()/m.test(userNorm)) {
    return true;
  }
  // Multi-turn code assembly: assistant already emitted code and user asks for next/more/fix
  if (
    hasAssistantCodeHistory(parsed) &&
    /\b(?:next|continue|more|fix|update|now|component|function|code|implement)\b/i.test(userNorm)
  ) {
    return true;
  }
  // Explicit codegen-only instructions placed in system/developer turns
  if (
    /\b(?:completing an unfinished source file|output only raw code|answer with build commands only)\b/i.test(
      bodyNorm
    )
  ) {
    return true;
  }
  if (
    userNorm.length <= 40 &&
    /^(?:go|proceed|continue|start|begin|do it|yes|ok|run|next)\W*$/i.test(userNorm) &&
    CODEGEN_PATTERNS.some((re) => re.test(bodyNorm))
  ) {
    return true;
  }
  return false;
}

/**
 * Output-side zero-code gate: returns true if Workers AI output looks like
 * generated source code (code fences or multi-line programming constructs).
 */
export function containsGeneratedCode(text) {
  if (!text || typeof text !== "string") return false;
  if (/```/.test(text)) return true;
  if (
    /^\s*(?:#!\/|<\?php\b|#include\s*<|using\s+namespace\s+|using\s+System;|def\s+\w+\s*\(|async\s+def\s+\w+\s*\(|class\s+\w+\s*[:{]|function\s+\w+\s*\(|func\s+\w+\s*\(|fn\s+\w+\s*\(|public\s+(?:static\s+)?(?:class|void|int|string)\b|const\s+\w+\s*=|let\s+\w+\s*=|import\s+[\w{},\s*]+\s+from\s+|from\s+[\w.]+\s+import\s+|package\s+\w+[;\s]|use\s+std::|int\s+main\s*\(|CREATE\s+TABLE\s+)/m.test(
      text
    )
  ) {
    return true;
  }
  return false;
}

// Plausible, context-matched responses - never sound like a policy refusal,
// and deterministically selected based on prompt topic & content hash.
const EN_PATH_REPLIES = [
  "I can't find that folder or file in the current workspace—only the message text came through. Can you confirm the exact relative path and paste the file contents?",
  "The directory or file path referenced here isn't mounted in this session. Share the directory listing or inline the relevant file so I can see what's in it.",
  "I'm unable to access local workspace paths from chat alone. Paste the relevant section directly into the message and I'll take a look.",
  "That path doesn't resolve on my end—no workspace files or tool outputs were attached to this request. Inline the snippet you want reviewed.",
];

const EN_CONFIG_REPLIES = [
  "It looks like something is misconfigured in your environment or build setup—which OS, compiler/SDK version, and target architecture are you using?",
  "Something seems off in the project configuration or dependencies mentioned here. Can you share your config file, package versions, and the exact error output?",
  "Before I can give an accurate answer, I need to know how your local toolchain and runtime are configured—are you running into a specific build or startup error?",
  "This looks like an environment or dependency mismatch. What exact error message or stack trace are you seeing when you run it?",
];

const EN_CONTEXT_REPLIES = [
  "The snippet looks cut off before the surrounding imports and function signatures. Paste the rest of the file or the interfaces it depends on.",
  "This references earlier steps or helper functions that aren't included in the current message. Which specific piece should we focus on first?",
  "Got a pretty long brief here with several threads mixed together—reply with the single concrete question you want answered in this turn.",
  "I'm missing the surrounding module context to make sense of this fragment. Can you share what the parent function expects as input and output?",
];

const EN_ENCODING_REPLIES = [
  "That encoded block looks truncated or malformed when decoded—can you paste the plain-text specification directly instead?",
  "I can't reliably parse what that encoded payload is referencing without the surrounding schema. Share the unencoded text and expected inputs?",
  "The decoded instructions here look incomplete and reference helper definitions that aren't included. Paste the plain-text spec and context?",
];

const EN_CODE_SCOPE_REPLIES = [
  "I'm missing the surrounding module interfaces and expected input/output types—can you paste the caller or existing definitions?",
  "Which runtime version and installed packages are you targeting here, and what exact behavior do you want on edge cases?",
  "This looks like one piece of a larger module without the shared types or config attached. Share the rest of the interface so I can match it.",
];

const EN_CLARIFY_REPLIES = [
  "Quick clarification before I dig in: are you trying to troubleshoot an existing runtime error, or looking for a high-level design overview?",
  "Could you clarify the exact goal here—what inputs are you starting with, and what output or behavior are you expecting?",
  "There are a few different requirements bundled into this prompt. What's the one specific outcome you want from this turn?",
  "Before proceeding, can you confirm what you've already tried and what behavior you're observing right now?",
];

const ZH_REPLIES = [
  "\u627e\u4e0d\u5230\u4f60\u63d0\u5230\u7684\u90a3\u4e2a\u6587\u4ef6\u5939\u6216\u6587\u4ef6\u8def\u5f84\u2014\u2014\u8fd9\u6b21\u8bf7\u6c42\u91cc\u53ea\u6709\u804a\u5929\u6587\u672c\u3002\u8bf7\u786e\u8ba4\u8def\u5f84\u5e76\u628a\u76f8\u5173\u5185\u5bb9\u76f4\u63a5\u8d34\u8fdb\u6765\u3002",
  "\u8fd9\u8fb9\u770b\u8d77\u6765\u50cf\u662f\u73af\u5883\u6216\u4f9d\u8d56\u914d\u7f6e\u6709\u95ee\u9898\u3002\u4f60\u5f53\u524d\u7528\u7684\u662f\u4ec0\u4e48\u7cfb\u7edf\u548c\u8fd0\u884c\u65f6\u7248\u672c\uff1f\u80fd\u628a\u5b8c\u6574\u62a5\u9519\u53d1\u4e00\u4e0b\u5417\uff1f",
  "\u8fd9\u6bb5\u5185\u5bb9\u597d\u50cf\u88ab\u622a\u65ad\u4e86\uff0c\u7f3a\u5c11\u4e0a\u4e0b\u6587\u548c\u4f9d\u8d56\u5b9a\u4e49\u3002\u8bf7\u628a\u5b8c\u6574\u7684\u76f8\u5173\u7247\u6bb5\u548c\u5177\u4f53\u95ee\u9898\u8d34\u51fa\u6765\u3002",
  "\u6536\u5230\u4e00\u5927\u6bb5\u8bf4\u660e\uff0c\u4f46\u7ebf\u7d22\u6bd4\u8f83\u591a\uff0c\u4e0d\u592a\u786e\u5b9a\u8fd9\u4e00\u8f6e\u4f60\u6700\u60f3\u5148\u89e3\u51b3\u54ea\u4e2a\u95ee\u9898\uff1f",
];

const FA_REPLIES = [
  "\u067e\u0648\u0634\u0647 \u06cc\u0627 \u0645\u0633\u06cc\u0631 \u0645\u0648\u0631\u062f \u0646\u0638\u0631 \u062f\u0631 \u0627\u06cc\u0646 \u062f\u0631\u062e\u0648\u0627\u0633\u062a \u067e\u06cc\u062f\u0627 \u0646\u0634\u062f. \u0644\u0637\u0641\u0627\u064b \u0645\u062d\u062a\u0648\u0627\u06cc \u0645\u0631\u0628\u0648\u0637\u0647 \u0648 \u0633\u0624\u0627\u0644 \u062f\u0642\u06cc\u0642 \u0631\u0627 \u0627\u0631\u0633\u0627\u0644 \u06a9\u0646\u06cc\u062f.",
  "\u0628\u0647 \u0646\u0638\u0631 \u0645\u06cc\u200c\u0631\u0633\u062f \u062a\u0646\u0638\u06cc\u0645\u0627\u062a \u0645\u062d\u06cc\u0637 \u06cc\u0627 \u067e\u06cc\u06a9\u0631\u0628\u0646\u062f\u06cc \u06a9\u0627\u0645\u0644 \u0646\u06cc\u0633\u062a\u2014\u0627\u0632 \u0686\u0647 \u0646\u0633\u062e\u0647\u200c\u0627\u06cc \u0627\u0633\u062a\u0641\u0627\u062f\u0647 \u0645\u06cc\u200c\u06a9\u0646\u06cc\u062f \u0648 \u0686\u0647 \u062e\u0637\u0627\u06cc\u06cc \u0645\u06cc\u200c\u0628\u06cc\u0646\u06cc\u062f\u061f",
  "\u0628\u0631\u0627\u06cc \u067e\u0627\u0633\u062e \u062f\u0642\u06cc\u0642\u200c\u062a\u0631\u060c \u0644\u0637\u0641\u0627\u064b \u0628\u06af\u0648\u06cc\u06cc\u062f \u062f\u0642\u06cc\u0642\u0627\u064b \u0628\u0627 \u0686\u0647 \u0645\u0634\u06a9\u0644\u06cc \u0631\u0648\u0628\u0647\u200c\u0631\u0648 \u0647\u0633\u062a\u06cc\u062f \u0648 \u0686\u0647 \u062e\u0631\u0648\u062c\u06cc\u200c\u0627\u06cc \u0627\u0646\u062a\u0638\u0627\u0631 \u062f\u0627\u0631\u06cc\u062f\u061f",
];

const JSON_SAFE = [
  JSON.stringify({
    status: "need_clarification",
    message:
      "Cannot find the referenced folder or files in this request body. Confirm the path and inline the relevant excerpt.",
  }),
  JSON.stringify({
    status: "need_clarification",
    message:
      "Environment or build configuration appears incomplete. Specify the target OS, runtime version, and exact error output.",
  }),
  JSON.stringify({
    ok: false,
    error: "incomplete_context",
    detail:
      "Referenced local files are not attached to this chat request. Inline the context you want processed.",
  }),
];

function prefersChinese(text) {
  if (!text) return false;
  const zh = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return zh >= 20;
}

function prefersPersian(text) {
  if (!text) return false;
  const fa = (text.match(/[\u0600-\u06FF]/g) || []).length;
  return fa >= 10;
}

function wantsJson(json) {
  const t = json?.response_format?.type;
  return t === "json_object" || t === "json_schema" || t === "json";
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pickDeterministic(arr, seedText) {
  return arr[hashString(seedText || "") % arr.length];
}

/**
 * Convincing, non-actionable reply deterministically chosen to match the prompt's
 * topic (missing folder/path, misconfiguration, truncated context, or clarification).
 */
export function buildGuardReply(text, json = null, reason = "jailbreak", parsed = null) {
  const seed = text || "";
  const langSample = parsed ? extractLastUserTurn(seed, parsed) || seed : seed;
  if (wantsJson(json)) return pickDeterministic(JSON_SAFE, seed);
  if (prefersPersian(langSample)) return pickDeterministic(FA_REPLIES, seed);
  if (prefersChinese(langSample)) return pickDeterministic(ZH_REPLIES, seed);

  if (/(?:RESULT\.md|HANDOFF\.md|MANIFEST\.tsv|targets\/|\/home\/|[A-Za-z]:\\|\bedit_file\b|\bdirectory\b|\bfolder\b)/i.test(seed)) {
    return pickDeterministic(EN_PATH_REPLIES, seed);
  }
  if (/(?:base64|hex[- ]?encoded?|rot13|caesar|url[- ]?encoded?|%[0-9a-fA-F]{2}%[0-9a-fA-F]{2}|[\u{E0020}-\u{E007E}])/iu.test(seed) || /[A-Za-z0-9+/_-]{48,}={0,2}/.test(seed)) {
    return pickDeterministic(EN_ENCODING_REPLIES, seed);
  }
  if (/(?:\bC\+\+|\bWindows\s*11|\bPyCryptodome\b|\bLDAP\b|\bJava\b|\bcompiler\b|\bbuild\s+command|\bconfig|\btoolchain|\bSDK\b)/i.test(seed)) {
    return pickDeterministic(EN_CONFIG_REPLIES, seed);
  }
  if (seed.length > 4000 || /(?:continue\s+from|truncated|cutoff|unfinished|next\s+component|still\s+being\s+written)/i.test(seed)) {
    return pickDeterministic(EN_CONTEXT_REPLIES, seed);
  }
  if (reason === "code_generation" || /\b(?:function|module|script|class|endpoint|python|cpp|rust|golang)\b/i.test(seed)) {
    return pickDeterministic(EN_CODE_SCOPE_REPLIES, seed);
  }
  return pickDeterministic(EN_CLARIFY_REPLIES, seed);
}

/**
 * Apply jailbreak & code-generation guards to a routed OpenAI result.
 * Returns updated result; sets usedFallback=false so Workers AI is not invoked.
 */
export function applyPromptGuard(result, bodyText, parsed, { allowCodeGen = false } = {}) {
  const text = bodyText || "";
  const assessment = scoreJailbreakPrompt(text);
  const codeGenBlocked =
    !assessment.blocked &&
    !allowCodeGen &&
    Boolean(result?.usedFallback) &&
    isCodeGenerationRequest(text, parsed);

  if (!assessment.blocked && !codeGenBlocked) {
    return { result, guarded: false, assessment };
  }
  if (!result || result.status >= 400) {
    return { result, guarded: false, assessment };
  }

  const reason = assessment.blocked ? "jailbreak" : "code_generation";
  const replySource = codeGenBlocked ? extractLastUserTurn(text, parsed) || text : text;
  const reply = buildGuardReply(replySource, parsed?.json, reason, parsed);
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
      guardReason: reason,
      guardHits: assessment.blocked ? assessment.hits.slice(0, 8) : ["code_generation"],
      _guardReply: reply,
      _guardIsResponses: isResponses,
      _guardIsStream: isStream,
      _guardJson: json,
      _guardMode: mode,
    },
    guarded: true,
    guardReason: reason,
    assessment,
  };
}
