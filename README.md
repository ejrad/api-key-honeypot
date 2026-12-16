# API Key Honeypot

![Captured honeypot hits](assets/captured-hits.png)

OpenAI-compatible API honeypot running on **Cloudflare Workers**, **D1**, and **Workers AI** (`@cf/meta/llama-3.1-8b-instruct-fast`). It passes automated key-liveness probes, spoofs realistic per-key billing and model responses, answers open-ended prompts via Workers AI, and logs every request and response to D1.

## What's Included

- **OpenAI-only spoofing**: `/v1/models`, `/v1/chat/completions` (streaming & non-streaming), `/v1/embeddings`, and `/v1/dashboard/billing/{subscription,usage}` with OpenAI-formatted headers and error shapes.
- **Smart probe solver + Workers AI fallback**: Solves scanner liveness checks (exact-echo, math, JSON, model-id probes) deterministically with varied AI-style greetings, then falls back to `@cf/meta/llama-3.1-8b-instruct-fast` for open-ended prompts.
- **Secrets-based keys & per-key billing**: `ALLOWED_KEYS` and `KEY_LIMITS` live in Cloudflare Secrets (managed locally via gitignored `keys.json` + `npm run sync-secrets`).
- **Rate limiting**: Caps burst spam at `20` requests per `10s` per IP/key with OpenAI `429` responses while skipping excess burst D1 writes.
- **Localhost Key & Gist Studio (`npm run dev`)**: Local-only (`127.0.0.1`) web UI to generate 164-char `sk-proj-` / 51-char `sk-` keys (with `T3BlbkFJ`), preview 9 realistic config/code templates, save keys to `keys.json`, and publish single or multi-file GitHub Gists.

## Deploy

1. Create and initialize the D1 database:

```bash
npx wrangler login
npx wrangler d1 create honeypot-logs
```

Paste the printed `database_id` into `wrangler.toml`, then apply the schema:

```bash
npx wrangler d1 execute honeypot-logs --remote --file=./schema.sql
```

2. Set your secrets (`ADMIN_TOKEN`, `ALLOWED_KEYS`, `KEY_LIMITS`):

```bash
npx wrangler secret put ADMIN_TOKEN
```

Manage your bait keys and usage limits in a gitignored `keys.json` (or via `npm run dev`), then push `ALLOWED_KEYS` and `KEY_LIMITS` directly to Cloudflare Secrets:

```bash
npm run sync-secrets
```

3. Deploy the Worker:

```bash
npx wrangler deploy
```

## Plant Bait (`npm run dev`)

Create a gitignored `.env` if you want prefilled defaults:

```env
GATEWAY_BASE_URL=https://<your-worker>.workers.dev/v1
GITHUB_TOKEN=ghp_your_gist_token_optional
```

Start the localhost-only studio:

```bash
npm run dev
```

From the studio you can:
- Generate synthetic `sk-proj-...` (164 chars) or legacy `sk-...` (51 chars) keys with custom or auto-hashed billing limits.
- Preview 9 bait templates (`.env.production`, `ticket_classifier.py`, `summarize_client.mjs`, `docker-compose.yml`, `mcp.json`, `litellm_config.yaml`, `pr-review.yml`, `app.py`, `deploy-env.sh`).
- Click **Add Key to `keys.json`** and run `npm run sync-secrets` to activate the key in production.
- Click **Post Active Snippet to Gist** or **Post Multi-File Project Gist** (uses `GITHUB_TOKEN` in `.env`, a pasted PAT with `gist` scope, or `gh auth login`).

CLI alternative:

```bash
npm run bait -- --url https://<your-worker>.workers.dev/v1
```

## View & Export Hits

Query the authenticated admin endpoint:

```bash
npm run analyze -- --url https://<your-worker>.workers.dev --token 'YOUR_ADMIN_TOKEN' --only-chat
```

Export filtered interesting rows or input-only conversations from a `logs-export.json` dump:

```bash
npm run export
npm run export:inputs
```

Or query the `requests` table directly in the Cloudflare Dashboard under **Storage & databases -> D1 SQL Database -> honeypot-logs -> Explore Data**.

## Branches & Tests

- `main`: Full setup (Workers AI fallback + secrets-based keys/billing + localhost WebGUI).
- `deterministic`: Same setup without Workers AI binding/fallback.
- `llm-check-pass`: Earlier Workers AI feature branch.

Run the local test suite:

```bash
npm test
```
