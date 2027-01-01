import { publishBaitGistOnce } from "./generate-bait.mjs";

const INTERVAL_MS = 30 * 60 * 1000;
const once = process.argv.includes("--once");

async function tick() {
  try {
    await publishBaitGistOnce({ userAgent: "auto-gist-loop" });
  } catch (err) {
    console.error(`[${new Date().toISOString()}] Error: ${err?.message || err}`);
    if (once) process.exitCode = 1;
  }
}

await tick();

if (!once) {
  console.log(`Auto-gist loop active. Next upload in 30 minutes (Ctrl+C to stop).`);
  setInterval(tick, INTERVAL_MS);
}
