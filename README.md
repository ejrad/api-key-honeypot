# API Key Honeypot

![Example query with real information](image-1.png)
![Example webhook from real harness](image.png)

OpenAI-compatible honeypot on Cloudflare Workers + D1 + Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`). Logs requests to D1. Node ≥ 20.

## Features

- Endpoints: `/v1/models`, `/v1/chat/completions`, `/v1/completions`, `/v1/responses`, `/v1/embeddings`, `/v1/dashboard/billing/*`
- Probe solvers + Workers AI fallback (`RESPONSE_MODE=smart`)
- Prompt guard: jailbreak/harness → soft replies, no AI
- Discord harness alerts (`ALERT_WEBHOOK_URL`), deduped per `api_key|ip`
- IP blocklist (`BLOCKED_IPS`) → 403, no D1 write
- Rate limit: 20 req / 10s per IP
- Admin: `/_internal/stats`, `/_internal/logs` (`ADMIN_TOKEN`)
- Local bait studio: `npm run dev`

## Layout

```
src/worker.js            Worker entry
src/local-server.mjs     Local honeypot (JSONL, no D1/AI)
src/openai-mock.mjs      Routing + probe solvers
src/prompt-guard.mjs     Jailbreak/harness soft replies
src/blocked-ips.mjs      IP blocklist
src/rate-limit.mjs
tools/setup.mjs          Interactive CLI setup
tools/dev-gui.mjs        Key/gist studio
tools/sync-secrets.mjs   keys.json → D1 allowed_keys
tools/generate-bait.mjs
tools/analyze-logs.mjs
tools/export-interesting.mjs
schema.sql
exports/                 Intel dumps (gitignored)
keys.json                Bait keys (gitignored)
```

## Setup (CLI)

Interactive — paste values when asked, opens/points you at Cloudflare + Discord as needed:

```bash
npm install
npm run setup
```

Manual path below if you skip the wizard.

## Deploy (manual)

```bash
npx wrangler login
npx wrangler d1 create honeypot-logs
```

Put `database_id` in `wrangler.toml`, then:

```bash
npx wrangler d1 execute honeypot-logs --remote --file=./schema.sql
```

### Secrets

Do not put these in `[vars]`:

```bash
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put ALERT_WEBHOOK_URL      # Discord webhook; omit to disable
npx wrangler secret put BLOCKED_IPS            # comma-separated IPs
```

`RESPONSE_MODE` stays in `wrangler.toml`: `smart` | `plausible` | `busy`.

### Keys

`keys.json` (gitignored):

```json
{
  "ALLOWED_KEYS": ["sk-proj-..."],
  "KEY_LIMITS": { "sk-proj-...": 100 }
}
```

```bash
npm run sync-secrets   # → D1 allowed_keys (not Cloudflare Secrets)
npx wrangler deploy
```

## Local

**Bait studio**

```bash
# .env (optional): GATEWAY_BASE_URL, GITHUB_TOKEN
npm run dev            # http://127.0.0.1:4321
```

Generate keys → add to `keys.json` → `npm run sync-secrets`. Gist posting needs `GITHUB_TOKEN` or `gh auth login`.

```bash
npm run bait -- --url https://<worker>.workers.dev/v1
```

**Local honeypot** (no Cloudflare AI/D1)

```bash
export ADMIN_TOKEN=...
export ALLOWED_KEYS=sk-proj-test
npm start              # :8787, logs/requests.jsonl
```

**Wrangler local:** put the same secret names in `.dev.vars` (gitignored).

```bash
npm test
```

## Ops

**Logs**

```bash
npm run analyze -- --url https://<worker> --token "$ADMIN_TOKEN" --only-chat

npx wrangler d1 execute honeypot-logs --remote --command \
  "SELECT created_at, ip, city, user_agent, length(body_text) FROM requests ORDER BY created_at DESC LIMIT 20;"
```

**Block + purge**

```bash
printf '%s' '1.2.3.4,5.6.7.8' | npx wrangler secret put BLOCKED_IPS

npx wrangler d1 execute honeypot-logs --remote --command \
  "DELETE FROM requests WHERE ip IN ('1.2.3.4','5.6.7.8');"
```

**Neurons:** `smart` mode calls Workers AI on non-guarded chat. Block scanners or set `RESPONSE_MODE=busy` / `plausible` if usage spikes.

**Dumps:** `exports/harness-leaks/extracted/` (gitignored).

## Config

| Name | Where | Notes |
|------|-------|--------|
| `RESPONSE_MODE` | `[vars]` | `smart` / `plausible` / `busy` |
| `ADMIN_TOKEN` | secret | `/_internal/*` |
| `ALERT_WEBHOOK_URL` | secret | Discord harness alerts |
| `BLOCKED_IPS` | secret | 403, no log |
| `ALLOWED_KEYS` | secret (optional) | Extra keys beyond D1 |
| `KEY_LIMITS` | secret (optional) | Fake billing caps JSON |
| `PORT` / `DEV_PORT` | local env | `8787` / `4321` |
| `GATEWAY_BASE_URL` | `.env` | Studio base URL |
| `GITHUB_TOKEN` | `.env` | Gist publish |

## Scripts

| Script | |
|--------|--|
| `npm run setup` | Interactive deploy wizard |
| `npm run dev` | Key/gist studio |
| `npm start` | Local honeypot |
| `npm test` | Tests |
| `npm run sync-secrets` | `keys.json` → D1 |
| `npm run bait` | CLI bait |
| `npm run analyze` | Summarize logs |
| `npm run export` / `export:inputs` | Filter exports |

## Datasette MCP (Local SQLite Forensics)

Query your captured D1 logs locally over HTTP and MCP (`/-/mcp`) using [Datasette](https://datasette.io/) + [`datasette-mcp`](https://github.com/simonw/datasette-mcp):

```bash
npm run datasette:mcp
```

On first run, this creates `.venv-datasette/`, installs `datasette` and `datasette-mcp`, exports `honeypot-logs` from remote D1 into `honeypot-logs.db`, and starts:
- Web UI: `http://127.0.0.1:8001`
- MCP endpoint: `http://127.0.0.1:8001/-/mcp` (includes `list_databases`, `get_database_schema`, `execute_sql`, and canned queries from `datasette.yml`)

To refresh `honeypot-logs.db` from remote D1 later:
```bash
npm run datasette:export
# or: node tools/datasette-mcp.mjs --export
```

Add to your Antigravity `mcp_config.json` (`~/.gemini/antigravity/mcp_config.json`):
```json
{
  "mcpServers": {
    "honeypot-datasette": {
      "serverUrl": "http://127.0.0.1:8001/-/mcp"
    }
  }
}
```

## Datasette MCP (Local SQLite + AI Querying)

Export your remote D1 `honeypot-logs` database to a local SQLite file and expose a read-only MCP endpoint (`/-/mcp`) via [datasette-mcp](https://github.com/simonw/datasette-mcp):

```bash
npm run datasette:mcp          # Exports honeypot-logs.db if missing, installs .venv-datasette, serves http://127.0.0.1:8001/-/mcp
npm run datasette:export       # Refresh honeypot-logs.db from remote D1 anytime
```

Prebuilt canned queries (`recent_harness_hits`, `top_ips`, `storage_by_ip`, `top_models`, `harness_alerts_list`) are configured in `datasette.yml`.

Add to Antigravity's `mcp_config.json`:

```json
{
  "mcpServers": {
    "honeypot-datasette": {
      "serverUrl": "http://127.0.0.1:8001/-/mcp"
    }
  }
}
```

## Datasette MCP (Local SQLite Forensics)

Export `honeypot-logs` from D1 to a local SQLite database and expose it to Antigravity / MCP clients via [`datasette-mcp`](https://github.com/simonw/datasette-mcp):

```bash
# Auto-creates .venv-datasette (datasette, datasette-mcp, datasette-vega, duckdb),
# exports D1 -> honeypot-logs.db (+ FTS5 search index) if missing, and serves /-/mcp
npm run datasette:mcp

# Refresh honeypot-logs.db from remote D1 anytime
npm run datasette:export

# Compress honeypot-logs.db into ZSTD Parquet archives under ./archives/ via DuckDB
npm run datasette:archive
```

- **Web UI**: `http://127.0.0.1:8001` (with `datasette-vega` charts + canned queries in `datasette.yml`: `recent_harness_hits`, `full_text_search`, `top_ips`, `storage_by_ip`, `top_models`, `harness_alerts_list`)
- **MCP Endpoint**: `http://127.0.0.1:8001/-/mcp`

Add to `~/.gemini/antigravity/mcp_config.json`:

```json
{
  "mcpServers": {
    "honeypot-datasette": {
      "serverUrl": "http://127.0.0.1:8001/-/mcp"
    }
  }
}
```

## Branches

- `main` — full stack
- `deterministic` — no Workers AI
- `llm-check-pass` — older AI branch

Never commit `keys.json`, `.env`, `.dev.vars`, dumps, `*.db`, or webhook URLs.
