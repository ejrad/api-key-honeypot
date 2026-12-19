import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";

const ROOT = process.cwd();
const VENV_DIR = path.join(ROOT, ".venv-datasette");
const BIN_DIR = path.join(VENV_DIR, process.platform === "win32" ? "Scripts" : "bin");
const VENV_PYTHON = path.join(BIN_DIR, process.platform === "win32" ? "python.exe" : "python");
const VENV_DATASETTE = path.join(
  BIN_DIR,
  process.platform === "win32" ? "datasette.exe" : "datasette"
);
const CONFIG_PATH = path.join(ROOT, "datasette.yml");
const SQL_EXPORT_PATH = path.join(ROOT, "logs-export.sql");

function parseArgs(argv) {
  const opts = {
    exportDb: false,
    exportOnly: false,
    help: false,
    port: Number(process.env.DATASETTE_PORT || 8001),
    dbPath: path.join(ROOT, "honeypot-logs.db"),
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--export") opts.exportDb = true;
    else if (arg === "--export-only") {
      opts.exportDb = true;
      opts.exportOnly = true;
    } else if (arg === "--port" && argv[i + 1]) {
      opts.port = Number(argv[++i]);
    } else if (arg === "--db" && argv[i + 1]) {
      opts.dbPath = path.resolve(ROOT, argv[++i]);
    }
  }
  return opts;
}

function ensureDatasetteVenv() {
  if (!fs.existsSync(VENV_PYTHON)) {
    console.log(`Creating Python venv at ${VENV_DIR}...`);
    execFileSync("python3", ["-m", "venv", VENV_DIR], { stdio: "inherit" });
  }
  if (!fs.existsSync(VENV_DATASETTE)) {
    console.log("Installing datasette and datasette-mcp...");
    execFileSync(
      VENV_PYTHON,
      ["-m", "pip", "install", "--upgrade", "pip", "datasette", "datasette-mcp"],
      { stdio: "inherit" }
    );
  }
}

function exportD1ToSqlite(dbPath) {
  console.log("Exporting remote D1 database (honeypot-logs) to logs-export.sql...");
  execFileSync(
    "npx",
    ["-y", "wrangler", "d1", "export", "honeypot-logs", "--remote", "--output", SQL_EXPORT_PATH],
    { stdio: "inherit", cwd: ROOT }
  );

  const tmpDb = `${dbPath}.tmp`;
  fs.rmSync(tmpDb, { force: true });
  console.log(`Building SQLite database at ${dbPath}...`);

  const pyImport = `
import os, sqlite3, sys
sql_path, tmp_db, final_db = sys.argv[1], sys.argv[2], sys.argv[3]
with open(sql_path, "r", encoding="utf-8", errors="replace") as f:
    sql_text = f.read()
conn = sqlite3.connect(tmp_db)
conn.executescript(sql_text)
conn.commit()
conn.close()
os.replace(tmp_db, final_db)
`;
  execFileSync("python3", ["-c", pyImport, SQL_EXPORT_PATH, tmpDb, dbPath], {
    stdio: "inherit",
    cwd: ROOT,
  });
  console.log(`SQLite export ready: ${dbPath}`);
}

const opts = parseArgs(process.argv.slice(2));

if (opts.help) {
  console.log(`Usage: node tools/datasette-mcp.mjs [options]

Options:
  --export        Re-export remote D1 honeypot-logs into honeypot-logs.db before starting
  --export-only   Export remote D1 into honeypot-logs.db and exit
  --port <port>   Port for Datasette HTTP + MCP server (default: 8001)
  --db <path>     SQLite file path (default: ./honeypot-logs.db)
  -h, --help      Show this help
`);
  process.exit(0);
}

if (opts.exportDb || !fs.existsSync(opts.dbPath)) {
  exportD1ToSqlite(opts.dbPath);
}

if (opts.exportOnly) {
  process.exit(0);
}

ensureDatasetteVenv();

console.log(`Starting Datasette + MCP server...`);
console.log(`  Web UI:       http://127.0.0.1:${opts.port}`);
console.log(`  MCP Endpoint: http://127.0.0.1:${opts.port}/-/mcp`);

const args = [opts.dbPath, "-h", "127.0.0.1", "-p", String(opts.port)];
if (fs.existsSync(CONFIG_PATH)) {
  args.push("-c", CONFIG_PATH);
}

const child = spawn(VENV_DATASETTE, args, { stdio: "inherit", cwd: ROOT });
child.on("exit", (code) => process.exit(code ?? 0));
