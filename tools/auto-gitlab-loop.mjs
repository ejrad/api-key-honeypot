import { parseLoopArgs } from "./generate-bait.mjs";
import { publishGitLabBaitOnce } from "./publish-gitlab-bait.mjs";

const opts = parseLoopArgs(process.argv.slice(2));

if (opts.help) {
  console.log(
    [
      "Usage: node tools/auto-gitlab-loop.mjs [options]",
      "",
      "Options:",
      "  -i, --interval <dur>  Upload interval (default: 30m; accepts 15, 15m, 90s, 1h)",
      "  --once                Publish once and exit",
      "  --dry-run             Preview without writing keys.json, syncing, or calling GitLab",
      "  -h, --help            Show this help message",
    ].join("\n")
  );
  process.exit(0);
}

async function tick() {
  try {
    await publishGitLabBaitOnce({ dryRun: opts.dryRun });
  } catch (err) {
    console.error(`[${new Date().toISOString()}] Error: ${err?.message || err}`);
    if (opts.once) process.exitCode = 1;
  }
}

await tick();

if (!opts.once) {
  console.log(`Auto-GitLab loop active. Next snippet upload in ${opts.intervalLabel} (Ctrl+C to stop).`);
  setInterval(tick, opts.intervalMs);
}
