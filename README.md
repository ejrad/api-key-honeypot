# OpenAI API Key Honeypot (100% Free Stack)

An OpenAI-compatible honeypot server + bait generator + log analyzer. It pretends to be an OpenAI API endpoint (`/v1/models`, `/v1/chat/completions` with both JSON and SSE streaming, `/v1/responses`, `/v1/completions`, `/v1/embeddings`, `/v1/dashboard/billing/*`), logs every request and full conversation payload, and runs with **zero external dependencies** on 100% free services.

---

## Where to Get the Free Services

You do not need a credit card for this stack:

1. **Cloudflare Workers + Cloudflare D1** (Honeypot Server + SQLite Database)
   - Sign up: https://dash.cloudflare.com/sign-up
   - **Workers Free Tier**: 100,000 requests/day, no cold-start sleep, includes free `*.workers.dev` HTTPS subdomain and free GeoIP/ASN metadata (`request.cf`).
   - **D1 Free Tier**: 5 GB storage, 100,000 row writes/day, 5M row reads/day (easily handles ~37,000+ requests/week).
2. **GitHub Gist** (Where to "leak" the fake key + base URL)
   - Sign up / create a public Gist: https://gist.github.com/
   - Automated scanners continuously monitor public GitHub Gists and repositories for `sk-proj-...` / `sk-...` tokens paired with `OPENAI_BASE_URL` / `base_url`.

### Free Alternatives (if you don't want Cloudflare)
- **Local / Self-hosted on Oracle Cloud Always Free** (24 GB ARM VM forever free: https://www.oracle.com/cloud/free/) + `node src/local-server.mjs` behind a free **Cloudflare Tunnel** (`cloudflared`).
- **Vercel Hobby** (https://vercel.com) or **Deno Deploy** (https://deno.com/deploy) + **Turso** (https://turso.tech) or **Supabase** (https://supabase.com) free Postgres tier.

---

## Quick Start: Deploy to Cloudflare (Free)

### 1. Log in with Wrangler
```bash
npx wrangler login
```

### 2. Create the free D1 database & apply the schema
```bash
npx wrangler d1 create honeypot-logs
```
Copy the `database_id` printed in the output and paste it into `wrangler.toml` replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`.

Then initialize the table:
```bash
npx wrangler d1 execute honeypot-logs --remote --file=./schema.sql
```

### 3. Set your private admin token (protects `/_honeypot/logs` and `/_honeypot/stats`)
```bash
npx wrangler secret put ADMIN_TOKEN
```
Enter a strong random password/token when prompted.

### 4. Deploy
```bash
npx wrangler deploy
```
Wrangler will print your live URL, e.g. `https://openai-api-honeypot.<your-subdomain>.workers.dev`.

---

## Plant the Bait (GitHub Gist)

Generate a realistic fake key and copy-pasteable bait snippets pointing to your Worker URL:

```bash
node tools/generate-bait.mjs --url https://openai-api-honeypot.<your-subdomain>.workers.dev/v1
```

Go to https://gist.github.com/, create a **Public Gist** (for example `.env` or `ai_client.py`), paste one of the generated snippets, and publish it.

> **Tip:** Generate a different fake key for each place you post bait so you can tell which leak source attracted which scanner or tool.

---

## Inspect & Analyze Captured Traffic

### From your deployed Cloudflare Worker:
```bash
# Summary + only AI prompt/conversation requests (filters out /v1/models healthchecks)
node tools/analyze-logs.mjs \
  --url https://openai-api-honeypot.<your-subdomain>.workers.dev \
  --token YOUR_ADMIN_TOKEN \
  --only-chat
```

### Or query the Worker endpoints directly:
```bash
curl -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  https://openai-api-honeypot.<your-subdomain>.workers.dev/_honeypot/stats

curl -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  "https://openai-api-honeypot.<your-subdomain>.workers.dev/_honeypot/logs?only_chat=1&limit=50"
```

---

## Run & Test Locally

```bash
# Start local honeypot on http://localhost:8787 (logs to logs/requests.jsonl)
ADMIN_TOKEN=dev-secret npm start

# Analyze local logs
npm run analyze

# Run test suite
npm test
```

## Safety Notes
- This server **never** calls a real LLM and **never** executes attacker prompts—it only returns static OpenAI-shaped responses and records the incoming HTTP requests.
- Keep `ADMIN_TOKEN` secret so scanners probing `/_honeypot/*` receive `401 Unauthorized`.
- Do not post real credentials or internal company URLs in your bait.
