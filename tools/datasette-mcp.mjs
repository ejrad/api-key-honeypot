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
    archive: false,
    archiveDir: path.join(ROOT, "archives"),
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
    } else if (arg === "--archive") {
      opts.archive = true;
    } else if (arg === "--archive-dir" && argv[i + 1]) {
      opts.archiveDir = path.resolve(ROOT, argv[++i]);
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
  const hasVega = fs
    .readdirSync(path.join(VENV_DIR, "lib"), { recursive: true })
    .some((f) => String(f).includes("datasette_vega"));
  const hasDuckdb = fs
    .readdirSync(path.join(VENV_DIR, "lib"), { recursive: true })
    .some((f) => String(f).includes("duckdb"));

  if (!fs.existsSync(VENV_DATASETTE) || !hasVega || !hasDuckdb) {
    console.log("Installing datasette, datasette-mcp, datasette-vega, and duckdb...");
    execFileSync(
      VENV_PYTHON,
      [
        "-m",
        "pip",
        "install",
        "--upgrade",
        "pip",
        "datasette",
        "datasette-mcp",
        "datasette-vega",
        "duckdb",
      ],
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
  console.log(`Building SQLite database + FTS5 index at ${dbPath}...`);

  const pyImport = `
import os, sqlite3, subprocess, sys
sql_path, tmp_db, final_db = sys.argv[1], sys.argv[2], sys.argv[3]
with open(sql_path, "rb") as f:
    subprocess.run(["sqlite3", tmp_db], stdin=f, check=True)
conn = sqlite3.connect(tmp_db)
has_request_bodies = conn.execute(
  "SELECT 1 FROM sqlite_master WHERE type='table' AND name='request_bodies'"
).fetchone() is not None
if has_request_bodies:
    conn.execute("""
    UPDATE requests
    SET body_text = (
      SELECT rb.body_text
      FROM request_bodies rb
      WHERE rb.body_hash = requests.body_hash
    )
    WHERE body_text IS NULL
      AND body_hash IS NOT NULL;
    """)
    conn.commit()
conn.execute("""
CREATE VIRTUAL TABLE IF NOT EXISTS requests_fts USING fts5(
  messages_preview,
  response_text,
  body_text,
  content='requests',
  content_rowid='rowid'
);
""")
conn.execute("INSERT INTO requests_fts(requests_fts) VALUES('rebuild');")
conn.execute("""
DROP TABLE IF EXISTS request_metrics;
""")
conn.execute("""
CREATE TABLE request_metrics AS
SELECT
  id,
  CAST(strftime('%s', created_at) AS INTEGER) AS ts_unix,
  created_at,
  ip,
  country,
  as_org,
  api_key,
  path,
  model,
  response_status,
  COALESCE(length(body_text), 0) AS body_bytes,
  CASE
    WHEN COALESCE(length(body_text), 0) > 1500
      OR body_text LIKE '%"tools":%'
      OR body_text LIKE '%<environment_context>%'
      OR body_text LIKE '%<system-reminder>%'
    THEN 1 ELSE 0
  END AS is_harness,
  json_extract(headers_json, '$._fp.header_order_hash') AS header_order_hash,
  json_extract(headers_json, '$._fp.tools.hash') AS tool_hash,
  json_extract(headers_json, '$._cf.tlsVersion') AS tls_version,
  json_extract(headers_json, '$._cf.httpProtocol') AS http_protocol
FROM requests;
""")
conn.execute("CREATE INDEX IF NOT EXISTS idx_metrics_ts ON request_metrics(ts_unix);")
conn.execute("CREATE INDEX IF NOT EXISTS idx_metrics_ip ON request_metrics(ip);")
conn.execute("CREATE INDEX IF NOT EXISTS idx_metrics_key ON request_metrics(api_key);")
conn.commit()
conn.close()
os.replace(tmp_db, final_db)
`;
  execFileSync("python3", ["-c", pyImport, SQL_EXPORT_PATH, tmpDb, dbPath], {
    stdio: "inherit",
    cwd: ROOT,
  });
  fs.rmSync(SQL_EXPORT_PATH, { force: true });
  console.log(`SQLite export + FTS5 ready: ${dbPath}`);
}

function archiveSqliteToParquet(dbPath, archiveDir) {
  ensureDatasetteVenv();
  const stamp = new Date().toISOString().slice(0, 10);
  const outDir = path.join(archiveDir, `honeypot-logs-${stamp}`);
  fs.mkdirSync(outDir, { recursive: true });
  console.log(`Compressing ${path.basename(dbPath)} to ZSTD Parquet in ${outDir}...`);

  const pyArchive = `
import os, pathlib, duckdb, sys
db_path, out_dir = sys.argv[1], pathlib.Path(sys.argv[2])
con = duckdb.connect()
con.execute("INSTALL sqlite; LOAD sqlite;")
con.execute(f"ATTACH '{db_path.replace(chr(39), chr(39)*2)}' AS src (TYPE sqlite, READ_ONLY);")
tables = [r[0] for r in con.execute("SELECT table_name FROM information_schema.tables WHERE table_catalog = 'src' AND table_schema = 'main' AND table_type = 'BASE TABLE' AND table_name NOT LIKE 'sqlite_%' AND table_name NOT LIKE 'requests_fts%' AND table_name NOT LIKE '_cf_%';").fetchall()]
total_pq = 0
for tbl in tables:
    dest = out_dir / f"{tbl}.parquet"
    con.execute(f'COPY src."{tbl}" TO ? (FORMAT PARQUET, COMPRESSION ZSTD)', [str(dest)])
    sz = dest.stat().st_size
    total_pq += sz
    print(f"  wrote {dest.name}: {sz / 1048576:.2f} MB")
src_mb = os.path.getsize(db_path) / 1048576
print(f"Archive complete: {src_mb:.2f} MB SQLite -> {total_pq / 1048576:.2f} MB Parquet")
`;
  execFileSync(VENV_PYTHON, ["-c", pyArchive, dbPath, outDir], {
    stdio: "inherit",
    cwd: ROOT,
  });
}

const opts = parseArgs(process.argv.slice(2));

if (opts.help) {
  console.log(`Usage: node tools/datasette-mcp.mjs [options]

Options:
  --export          Re-export remote D1 honeypot-logs into honeypot-logs.db (+ FTS5) before starting
  --export-only     Export remote D1 into honeypot-logs.db and exit
  --archive         Compress honeypot-logs.db into ZSTD Parquet files under ./archives/ via DuckDB and exit
  --archive-dir <d> Output directory for --archive (default: ./archives)
  --port <port>     Port for Datasette HTTP + MCP server (default: 8001)
  --db <path>       SQLite file path (default: ./honeypot-logs.db)
  -h, --help        Show this help
`);
  process.exit(0);
}

if (opts.exportDb || !fs.existsSync(opts.dbPath)) {
  exportD1ToSqlite(opts.dbPath);
}

if (opts.archive) {
  archiveSqliteToParquet(opts.dbPath, opts.archiveDir);
  process.exit(0);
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
