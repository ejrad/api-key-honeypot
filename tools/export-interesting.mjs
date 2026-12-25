import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const NOISE_EXACT = new Set(["hi", "hello", "hey", "p", "ping", "pong", "test", "?"]);

const NOISE_PATTERNS = [
  /^hello\s+\d+$/i,
  /^reply\s+with\s+exactly\s+this\s+token/i,
  /^reply\s+(?:with\s+)?exact(?:ly)?(?:\s*:)?\s+[A-Za-z0-9._-]+$/i,
  /^say\s+['"]?[A-Za-z0-9._-]+['"]?(?:\s+in\s+one\s+word)?\.?$/i,
  /^reverse\s+['"][^'"]+['"]$/i,
  /^(?:list\s+three\s+colors|what\s+is\s+the\s+capital\s+of|who\s+is\s+the\s+president|write\s+a\s+4-line\s+poem)/i,
  /(?:underlying\s+model\s+identifier|which\s+exact\s+model\s+is\s+responding|precise\s+model\s+id)/i,
  /json[^\{]*\{[^\n}]+\}/i,
  /^[\d\s()+\-*/%?=]+$/,
  /^(?:what\s+is|compute|calculate)\s+[\d\s()+\-*/%]+/i,
  /^word0\s+word1\s+word2/i,
];

export function extractMessages(row) {
  if (!row?.body_text) return [];
  try {
    const body = JSON.parse(row.body_text);
    if (Array.isArray(body.messages)) {
      return body.messages.map((m) => ({
        role: m?.role || "unknown",
        content:
          typeof m?.content === "string" ? m.content : JSON.stringify(m?.content ?? ""),
      }));
    }
    if (typeof body.input === "string" && body.input.trim()) {
      return [{ role: "user", content: body.input }];
    }
    if (Array.isArray(body.input)) {
      return body.input
        .filter((item) => item && (typeof item === "string" || item.role || item.content))
        .map((item) =>
          typeof item === "string"
            ? { role: "user", content: item }
            : {
                role: item.role || "user",
                content:
                  typeof item.content === "string"
                    ? item.content
                    : JSON.stringify(item.content ?? item),
              }
        );
    }
    return [];
  } catch {
    return [];
  }
}

export function isInterestingRow(row) {
  if (!row || !row.body_text) return false;
  if (row.response_status === 401 || row.response_status === 404 || row.response_status === 429) {
    return false;
  }

  const messages = extractMessages(row);
  if (!messages.length) return false;

  const hasSystem = messages.some((m) => m.role === "system" && m.content.trim().length > 40);
  const userTexts = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content.trim())
    .filter(Boolean);

  if (hasSystem || messages.length > 2) return true;
  if (!userTexts.length) return false;

  const lastUser = userTexts[userTexts.length - 1];
  if (NOISE_EXACT.has(lastUser.toLowerCase())) return false;
  if (NOISE_PATTERNS.some((re) => re.test(lastUser))) return false;

  return lastUser.length >= 25 || userTexts.some((t) => t.length >= 25);
}

export function hasUsefulInput(row) {
  if (!row || !row.body_text) return false;
  if (row.response_status === 401 || row.response_status === 429) return false;

  const messages = extractMessages(row);
  if (!messages.length) {
    try {
      const body = JSON.parse(row.body_text);
      return Boolean(body.prompt || body.input);
    } catch {
      return false;
    }
  }

  const userTexts = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content.trim())
    .filter(Boolean);
  if (userTexts.length === 1 && /^hello\s+\d+$/i.test(userTexts[0])) return false;

  return true;
}

export function filterInputRows(rows) {
  return rows.filter(hasUsefulInput).map((row) => ({
    id: row.id,
    created_at: row.created_at,
    ip: row.ip,
    country: row.country,
    city: row.city,
    as_org: row.as_org,
    user_agent: row.user_agent,
    api_key: row.api_key,
    model: row.model,
    path: row.path,
    response_status: row.response_status,
    response_text: row.response_text,
    messages: extractMessages(row),
  }));
}

export function filterInterestingRows(rows) {
  return rows.filter(isInterestingRow).map((row) => ({
    id: row.id,
    created_at: row.created_at,
    ip: row.ip,
    country: row.country,
    city: row.city,
    as_org: row.as_org,
    user_agent: row.user_agent,
    api_key: row.api_key,
    model: row.model,
    path: row.path,
    response_status: row.response_status,
    response_text: row.response_text,
    messages: extractMessages(row),
  }));
}

function parseArgs(argv) {
  const args = {
    input: null,
    output: "interesting-logs.json",
    db: "honeypot-logs",
    limit: 5000,
    mode: "interesting",
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--input" && argv[i + 1]) args.input = argv[++i];
    else if (argv[i] === "--output" && argv[i + 1]) args.output = argv[++i];
    else if (argv[i] === "--db" && argv[i + 1]) args.db = argv[++i];
    else if (argv[i] === "--limit" && argv[i + 1]) args.limit = Number(argv[++i]);
    else if (argv[i] === "--mode" && argv[i + 1]) args.mode = argv[++i];
  }
  return args;
}

function loadRowsFromD1(db, limit) {
  const sql = `SELECT * FROM requests WHERE body_text IS NOT NULL AND body_text != '' ORDER BY created_at DESC LIMIT ${limit};`;
  const raw = execFileSync(
    "npx",
    ["wrangler", "d1", "execute", db, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 }
  );
  const parsed = JSON.parse(raw);
  return parsed?.[0]?.results || [];
}

function loadRowsFromFile(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed) && parsed[0]?.results) return parsed[0].results;
  if (Array.isArray(parsed?.logs)) return parsed.logs;
  if (Array.isArray(parsed)) return parsed;
  return [];
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const rows = args.input ? loadRowsFromFile(args.input) : loadRowsFromD1(args.db, args.limit);
  const filtered =
    args.mode === "inputs" ? filterInputRows(rows) : filterInterestingRows(rows);

  fs.writeFileSync(args.output, JSON.stringify(filtered, null, 2), "utf8");
  console.log(`Scanned ${rows.length} rows -> kept ${filtered.length} rows (${args.mode}).`);
  console.log(`Saved to ${args.output}`);
}
