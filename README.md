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

## Branches

- `main` — full stack
- `deterministic` — no Workers AI
- `llm-check-pass` — older AI branch

Never commit `keys.json`, `.env`, `.dev.vars`, dumps, or webhook URLs.
