import { publishHfBaitOnce } from "./publish-hf-bait.mjs";

const INTERVAL_MS = 30 * 60 * 1000;
const once = process.argv.includes("--once");
const dryRun = process.argv.includes("--dry-run");

async function tick() {
  try {
    await publishHfBaitOnce({ dryRun });
  } catch (err) {
    console.error(`[${new Date().toISOString()}] Error: ${err?.message || err}`);
    if (once) process.exitCode = 1;
  }
}

await tick();

if (!once) {
  console.log(`Auto-HF loop active. Next Space upload in 30 minutes (Ctrl+C to stop).`);
  setInterval(tick, INTERVAL_MS);
}
