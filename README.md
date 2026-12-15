# API Key Honeypot

![Captured honeypot hits](assets/captured-hits.png)

Fake OpenAI-compatible API that logs every request to Cloudflare D1. Runs on 100% free services.

## Free Services Used
- **Cloudflare Workers + D1**: https://dash.cloudflare.com/sign-up
- **GitHub Gist**: https://gist.github.com/

## Deploy

```bash
npx wrangler login
npx wrangler d1 create honeypot-logs
```

Paste the printed `database_id` into `wrangler.toml`, then run:

```bash
npx wrangler d1 execute honeypot-logs --remote --file=./schema.sql
npx wrangler secret put ADMIN_TOKEN
npx wrangler deploy
```

## Plant Bait

```bash
node tools/generate-bait.mjs --url https://<your-worker>.workers.dev/v1
```

Paste one of the generated snippets into a **Public Gist** on GitHub.

## View Hits

```bash
node tools/analyze-logs.mjs --url https://<your-worker>.workers.dev --token 'YOUR_ADMIN_TOKEN' --only-chat
```

Or check the `requests` table directly in the Cloudflare Dashboard under **D1 SQL Database -> honeypot-logs -> Explore Data**.
