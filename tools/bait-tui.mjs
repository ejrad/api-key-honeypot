#!/usr/bin/env node
/**
 * Interactive btop-style Terminal UI for GitHub Gist & Hugging Face bait publishing.
 * Supports mouse clicks (SGR 1006) and keyboard shortcuts with zero external dependencies.
 *
 * Usage:
 *   node tools/bait-tui.mjs
 *   npm run bait:ui
 */

import path from "node:path";
import { execFile } from "node:child_process";
import { pathToFileURL } from "node:url";
import { PRESETS, MODELS, publishBaitGistOnce } from "./generate-bait.mjs";
import { publishHfBaitOnce } from "./publish-hf-bait.mjs";
import { publishGitLabBaitOnce } from "./publish-gitlab-bait.mjs";

const ESC = "\x1b";
const ANSI = {
  altScreenOn: `${ESC}[?1049h`,
  altScreenOff: `${ESC}[?1049l`,
  cursorHide: `${ESC}[?25l`,
  cursorShow: `${ESC}[?25h`,
  mouseOn: `${ESC}[?1000h${ESC}[?1006h`,
  mouseOff: `${ESC}[?1006l${ESC}[?1000l`,
  clear: `${ESC}[2J${ESC}[H`,
  reset: `${ESC}[0m`,
  bold: `${ESC}[1m`,
  dim: `${ESC}[2m`,
  cyan: `${ESC}[36m`,
  green: `${ESC}[32m`,
  yellow: `${ESC}[33m`,
  red: `${ESC}[31m`,
  brightRed: `${ESC}[38;5;196m`,
  crimson: `${ESC}[38;5;160m`,
  magenta: `${ESC}[35m`,
  blue: `${ESC}[34m`,
  bgSelected: `${ESC}[48;5;124m${ESC}[97m`,
  bgBtn: `${ESC}[48;5;237m${ESC}[97m`,
  bgBtnActive: `${ESC}[48;5;196m${ESC}[97m${ESC}[1m`,
  bgBtnWarn: `${ESC}[43m${ESC}[30m`,
};

function estTime() {
  return new Date().toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour12: true,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function fmtDuration(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function clip(str, len) {
  const s = String(str ?? "");
  return s.length > len ? `${s.slice(0, Math.max(0, len - 1))}…` : s;
}

function linkText(url, maxLen) {
  if (!url || !/^https?:\/\//.test(url)) return `${ANSI.dim}${url || "—"}${ANSI.reset}`;
  const shown = clip(url, maxLen);
  return `${ESC}]8;;${url}${ESC}\\${ANSI.cyan}\x1b[4m${shown}${ANSI.reset}${ESC}]8;;${ESC}\\`;
}

function openExternalUrl(url, state) {
  if (!url || !/^https?:\/\//.test(url)) return;
  execFile("xdg-open", [url], (err) => {
    if (err) pushLog(state, `${ANSI.red}Failed to open URL: ${err.message}${ANSI.reset}`);
  });
  pushLog(state, `Opened ${url}`);
}

export function createTuiState() {
  return {
    dryRun: false,
    style: "proj",
    modelIndex: 0, // 0 = random
    presetIndex: 0, // 0 = random
    presetScroll: 0,
    hfType: "space",
    gist: {
      loopActive: false,
      intervalMin: 30,
      nextRunAt: 0,
      busy: false,
      count: 0,
      lastUrl: "",
    },
    hf: {
      loopActive: false,
      intervalMin: 30,
      nextRunAt: 0,
      busy: false,
      count: 0,
      lastUrl: "",
    },
    gitlab: {
      loopActive: false,
      intervalMin: 30,
      nextRunAt: 0,
      busy: false,
      count: 0,
      lastUrl: "",
    },
    logs: [`[${estTime()}] TUI ready. Click buttons or press keys (g/h/l publish, G/H/L loop, q quit).`],
    hitboxes: [],
  };
}

export function parseSgrMouse(seq) {
  const m = /^\x1b\[<(\d+);(\d+);(\d+)([Mm])$/.exec(seq);
  if (!m) return null;
  return {
    button: Number(m[1]),
    x: Number(m[2]),
    y: Number(m[3]),
    pressed: m[4] === "M",
  };
}

function pushLog(state, msg) {
  state.logs.push(`[${estTime()}] ${msg}`);
  if (state.logs.length > 80) state.logs.shift();
}

export function renderTui(state, cols = 100, rows = 30, nowMs = Date.now()) {
  const w = Math.max(76, cols);
  const h = Math.max(22, rows);
  const hitboxes = [];
  const out = [ANSI.clear];

  const addHit = (x1, y, x2, id, payload = null) => {
    hitboxes.push({ x1, y, x2, id, payload });
  };

  const put = (x, y, text) => {
    out.push(`${ESC}[${y};${x}H${text}`);
  };

  const btn = (x, y, label, id, active = false, payload = null) => {
    const txt = ` ${label} `;
    const style = active ? ANSI.bgBtnActive : ANSI.bgBtn;
    put(x, y, `${style}${txt}${ANSI.reset}`);
    addHit(x, y, x + txt.length - 1, id, payload);
    return x + txt.length + 1;
  };

  const box = (x, y, bw, bh, title, color = ANSI.brightRed) => {
    const inner = Math.max(0, bw - 2);
    const t = title ? ` ◈ ${title} ` : "";
    const topBar = `╭${ANSI.bold}${ANSI.brightRed}${t}${ANSI.reset}${color}${"─".repeat(Math.max(0, inner - t.length))}╮`;
    put(x, y, `${color}${topBar}${ANSI.reset}`);
    for (let r = 1; r < bh - 1; r++) {
      put(x, y + r, `${color}│${ANSI.reset}${" ".repeat(inner)}${color}│${ANSI.reset}`);
    }
    put(x, y + bh - 1, `${color}╰${"─".repeat(inner)}╯${ANSI.reset}`);
  };

  // Top Header
  put(1, 1, `${ANSI.bold}${ANSI.brightRed} ◈ API-KEY HONEYPOT ${ANSI.dim}│${ANSI.reset}${ANSI.bold} BAIT CONTROL ◈${ANSI.reset}`);
  let hx = w - 26;
  hx = btn(hx, 1, state.dryRun ? "DRY-RUN: ON " : "DRY-RUN: OFF", "toggle_dry", state.dryRun);
  btn(hx, 1, "Quit [q]", "quit", false);

  const leftW = Math.floor(w * 0.56);
  const rightX = leftW + 2;
  const rightW = w - rightX + 1;
  const logH = Math.max(6, h - 20);
  const availLeft = h - logH - 2;
  const panelH = Math.max(5, Math.floor(availLeft / 3));
  const hfY = 2 + panelH;
  const glY = 2 + panelH * 2;
  const rightH = panelH * 3;

  // Panel 1: GitHub Gist
  box(1, 2, leftW, panelH, "GitHub Gist (g / G)", ANSI.brightRed);
  const gistStatus = state.gist.busy
    ? `${ANSI.yellow}PUBLISHING...${ANSI.reset}`
    : state.gist.loopActive
      ? `${ANSI.green}LOOP ACTIVE${ANSI.reset} (${fmtDuration(state.gist.nextRunAt - nowMs)})`
      : `${ANSI.dim}IDLE${ANSI.reset}`;
  put(3, 3, `Status: ${gistStatus}   Sent: ${ANSI.bold}${state.gist.count}${ANSI.reset}   Interval: ${ANSI.brightRed}${state.gist.intervalMin}m${ANSI.reset}`);
  put(3, 4, `Last: ${linkText(state.gist.lastUrl, leftW - 10)}`);
  if (/^https?:\/\//.test(state.gist.lastUrl)) {
    addHit(3, 4, leftW - 2, "open_url", state.gist.lastUrl);
  }
  let gx = 3;
  gx = btn(gx, 5, "Publish Now", "gist_now", state.gist.busy);
  gx = btn(gx, 5, state.gist.loopActive ? "Stop Loop" : "Start Loop", "gist_loop", state.gist.loopActive);
  gx = btn(gx, 5, "-5m", "gist_dec");
  btn(gx, 5, "+5m", "gist_inc");

  // Panel 2: Hugging Face
  box(1, hfY, leftW, panelH, "Hugging Face (h / H)", ANSI.crimson);
  const hfStatus = state.hf.busy
    ? `${ANSI.yellow}PUBLISHING...${ANSI.reset}`
    : state.hf.loopActive
      ? `${ANSI.green}LOOP ACTIVE${ANSI.reset} (${fmtDuration(state.hf.nextRunAt - nowMs)})`
      : `${ANSI.dim}IDLE${ANSI.reset}`;
  put(3, hfY + 1, `Status: ${hfStatus}   Sent: ${ANSI.bold}${state.hf.count}${ANSI.reset}   Interval: ${ANSI.brightRed}${state.hf.intervalMin}m${ANSI.reset}`);
  put(3, hfY + 2, `Last: ${linkText(state.hf.lastUrl, leftW - 10)}`);
  if (/^https?:\/\//.test(state.hf.lastUrl)) {
    addHit(3, hfY + 2, leftW - 2, "open_url", state.hf.lastUrl);
  }
  let fx = 3;
  fx = btn(fx, hfY + 3, "Publish Now", "hf_now", state.hf.busy);
  fx = btn(fx, hfY + 3, state.hf.loopActive ? "Stop Loop" : "Start Loop", "hf_loop", state.hf.loopActive);
  fx = btn(fx, hfY + 3, "-5m", "hf_dec");
  fx = btn(fx, hfY + 3, "+5m", "hf_inc");
  for (const t of ["space", "model", "dataset"]) {
    fx = btn(fx, hfY + 3, t, "hf_type", state.hfType === t, t);
  }

  // Panel 3: GitLab Snippets
  box(1, glY, leftW, panelH, "GitLab Snippets (l / L)", ANSI.brightRed);
  const glStatus = state.gitlab.busy
    ? `${ANSI.yellow}PUBLISHING...${ANSI.reset}`
    : state.gitlab.loopActive
      ? `${ANSI.green}LOOP ACTIVE${ANSI.reset} (${fmtDuration(state.gitlab.nextRunAt - nowMs)})`
      : `${ANSI.dim}IDLE${ANSI.reset}`;
  put(3, glY + 1, `Status: ${glStatus}   Sent: ${ANSI.bold}${state.gitlab.count}${ANSI.reset}   Interval: ${ANSI.brightRed}${state.gitlab.intervalMin}m${ANSI.reset}`);
  put(3, glY + 2, `Last: ${linkText(state.gitlab.lastUrl, leftW - 10)}`);
  if (/^https?:\/\//.test(state.gitlab.lastUrl)) {
    addHit(3, glY + 2, leftW - 2, "open_url", state.gitlab.lastUrl);
  }
  let lx = 3;
  lx = btn(lx, glY + 3, "Publish Now", "gitlab_now", state.gitlab.busy);
  lx = btn(lx, glY + 3, state.gitlab.loopActive ? "Stop Loop" : "Start Loop", "gitlab_loop", state.gitlab.loopActive);
  lx = btn(lx, glY + 3, "-5m", "gitlab_dec");
  btn(lx, glY + 3, "+5m", "gitlab_inc");

  // Panel 4: Right Config & Presets
  box(rightX, 2, rightW, rightH, "Config & Presets", ANSI.brightRed);
  let sx = rightX + 2;
  put(sx, 3, `${ANSI.dim}Key:${ANSI.reset}`);
  sx += 5;
  sx = btn(sx, 3, "proj", "style_set", state.style === "proj", "proj");
  btn(sx, 3, "legacy", "style_set", state.style === "legacy", "legacy");

  const modelChoices = ["random", ...MODELS];
  const curModel = modelChoices[state.modelIndex % modelChoices.length];
  let mx = rightX + 2;
  put(mx, 5, `${ANSI.dim}Model:${ANSI.reset}`);
  mx += 7;
  btn(mx, 5, clip(curModel, rightW - 14), "model_next");

  const presetChoices = [{ name: "random" }, ...PRESETS];
  const maxPresets = Math.max(1, rightH - 9);
  if (state.presetIndex < state.presetScroll) state.presetScroll = state.presetIndex;
  if (state.presetIndex >= state.presetScroll + maxPresets) {
    state.presetScroll = state.presetIndex - maxPresets + 1;
  }
  state.presetScroll = Math.max(0, Math.min(state.presetScroll, Math.max(0, presetChoices.length - maxPresets)));
  const startIdx = state.presetScroll;
  const endIdx = Math.min(presetChoices.length, startIdx + maxPresets);
  put(rightX + 2, 7, `${ANSI.dim}Preset (${startIdx + 1}-${endIdx}/${presetChoices.length}):${ANSI.reset}`);
  for (let i = 0; i < endIdx - startIdx; i++) {
    const idx = startIdx + i;
    const py = 8 + i;
    const isSel = state.presetIndex === idx;
    const label = clip(`${isSel ? "▸ " : "  "}${presetChoices[idx].name}`, rightW - 4);
    put(rightX + 2, py, isSel ? `${ANSI.bgSelected}${label.padEnd(rightW - 4)}${ANSI.reset}` : label);
    addHit(rightX + 2, py, rightX + rightW - 3, "preset_set", idx);
  }

  // Panel 4: Live Log Stream
  const logY = 2 + rightH;
  box(1, logY, w, logH, "Activity Log (EST)", ANSI.crimson);
  const visibleLogs = state.logs.slice(-Math.max(1, logH - 2));
  for (let i = 0; i < visibleLogs.length; i++) {
    put(3, logY + 1 + i, clip(visibleLogs[i], w - 4));
  }

  state.hitboxes = hitboxes;
  return out.join("");
}

export function findHitbox(hitboxes, x, y) {
  return hitboxes.find((b) => y === b.y && x >= b.x1 && x <= b.x2) || null;
}

export async function runPublish(state, target) {
  const slot = target === "gist" ? state.gist : target === "hf" ? state.hf : state.gitlab;
  if (slot.busy) return;
  slot.busy = true;

  const modelChoices = ["random", ...MODELS];
  const chosenModel = modelChoices[state.modelIndex % modelChoices.length];
  const presetChoices = [null, ...PRESETS];
  const chosenPreset = presetChoices[state.presetIndex]?.name;

  const origLog = console.log;
  const origErr = console.error;
  console.log = (...args) => pushLog(state, args.join(" "));
  console.error = (...args) => pushLog(state, `${ANSI.red}${args.join(" ")}${ANSI.reset}`);

  try {
    if (target === "gist") {
      const res = await publishBaitGistOnce({
        style: state.style,
        model: chosenModel === "random" ? undefined : chosenModel,
        project: chosenPreset,
        dryRun: state.dryRun,
        userAgent: "bait-tui",
      });
      slot.count += 1;
      slot.lastUrl = res.htmlUrl || "(dry-run)";
    } else if (target === "hf") {
      const res = await publishHfBaitOnce({
        style: state.style,
        model: chosenModel === "random" ? undefined : chosenModel,
        project: chosenPreset,
        type: state.hfType,
        dryRun: state.dryRun,
      });
      slot.count += 1;
      slot.lastUrl = res.url || "(dry-run)";
    } else {
      const res = await publishGitLabBaitOnce({
        style: state.style,
        model: chosenModel === "random" ? undefined : chosenModel,
        project: chosenPreset,
        dryRun: state.dryRun,
      });
      slot.count += 1;
      slot.lastUrl = res.webUrl || "(dry-run)";
    }
  } catch (err) {
    pushLog(state, `${ANSI.red}[${target}] Error: ${err?.message || err}${ANSI.reset}`);
  } finally {
    console.log = origLog;
    console.error = origErr;
    slot.busy = false;
  }
}

export function applyAction(state, id, payload, triggerPublish, nowMs = Date.now()) {
  if (id === "quit") return "quit";
  if (id === "toggle_dry") {
    state.dryRun = !state.dryRun;
    pushLog(state, `Dry-run mode ${state.dryRun ? "ENABLED" : "DISABLED"}.`);
  } else if (id === "gist_now") {
    triggerPublish("gist");
  } else if (id === "hf_now") {
    triggerPublish("hf");
  } else if (id === "gitlab_now") {
    triggerPublish("gitlab");
  } else if (id === "gist_loop") {
    state.gist.loopActive = !state.gist.loopActive;
    state.gist.nextRunAt = state.gist.loopActive ? nowMs + state.gist.intervalMin * 60_000 : 0;
    pushLog(state, `Gist auto-loop ${state.gist.loopActive ? `STARTED (${state.gist.intervalMin}m)` : "STOPPED"}.`);
    if (state.gist.loopActive && !state.gist.busy) triggerPublish("gist");
  } else if (id === "hf_loop") {
    state.hf.loopActive = !state.hf.loopActive;
    state.hf.nextRunAt = state.hf.loopActive ? nowMs + state.hf.intervalMin * 60_000 : 0;
    pushLog(state, `Hugging Face auto-loop ${state.hf.loopActive ? `STARTED (${state.hf.intervalMin}m)` : "STOPPED"}.`);
    if (state.hf.loopActive && !state.hf.busy) triggerPublish("hf");
  } else if (id === "gitlab_loop") {
    state.gitlab.loopActive = !state.gitlab.loopActive;
    state.gitlab.nextRunAt = state.gitlab.loopActive ? nowMs + state.gitlab.intervalMin * 60_000 : 0;
    pushLog(state, `GitLab auto-loop ${state.gitlab.loopActive ? `STARTED (${state.gitlab.intervalMin}m)` : "STOPPED"}.`);
    if (state.gitlab.loopActive && !state.gitlab.busy) triggerPublish("gitlab");
  } else if (id === "gist_inc" || id === "gist_dec") {
    const delta = id === "gist_inc" ? 5 : -5;
    state.gist.intervalMin = Math.max(1, state.gist.intervalMin + delta);
    if (state.gist.loopActive) state.gist.nextRunAt = nowMs + state.gist.intervalMin * 60_000;
  } else if (id === "hf_inc" || id === "hf_dec") {
    const delta = id === "hf_inc" ? 5 : -5;
    state.hf.intervalMin = Math.max(1, state.hf.intervalMin + delta);
    if (state.hf.loopActive) state.hf.nextRunAt = nowMs + state.hf.intervalMin * 60_000;
  } else if (id === "gitlab_inc" || id === "gitlab_dec") {
    const delta = id === "gitlab_inc" ? 5 : -5;
    state.gitlab.intervalMin = Math.max(1, state.gitlab.intervalMin + delta);
    if (state.gitlab.loopActive) state.gitlab.nextRunAt = nowMs + state.gitlab.intervalMin * 60_000;
  } else if (id === "gist_set") {
    state.gist.intervalMin = Number(payload) || 30;
    if (state.gist.loopActive) state.gist.nextRunAt = nowMs + state.gist.intervalMin * 60_000;
  } else if (id === "hf_type") {
    state.hfType = payload;
  } else if (id === "style_set") {
    state.style = payload;
  } else if (id === "model_next") {
    state.modelIndex = (state.modelIndex + 1) % (MODELS.length + 1);
  } else if (id === "preset_set") {
    state.presetIndex = Number(payload) || 0;
  } else if (id === "open_url") {
    openExternalUrl(payload, state);
  }
  return "ok";
}

function startInteractiveTui() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error("bait-tui requires an interactive TTY terminal.");
    process.exit(1);
  }

  const state = createTuiState();
  let cleanedUp = false;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    process.stdout.write(ANSI.mouseOff + ANSI.cursorShow + ANSI.altScreenOff + ANSI.reset);
    if (process.stdin.isTTY) process.stdin.setRawMode(false);
    process.stdin.pause();
  };

  const draw = () => {
    const cols = process.stdout.columns || 100;
    const rows = process.stdout.rows || 30;
    process.stdout.write(renderTui(state, cols, rows));
  };

  const triggerPublish = (target) => {
    runPublish(state, target).then(draw);
    draw();
  };

  process.stdout.write(ANSI.altScreenOn + ANSI.cursorHide + ANSI.mouseOn);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");

  draw();

  const timer = setInterval(() => {
    const now = Date.now();
    if (state.gist.loopActive && !state.gist.busy && now >= state.gist.nextRunAt) {
      state.gist.nextRunAt = now + state.gist.intervalMin * 60_000;
      triggerPublish("gist");
    }
    if (state.hf.loopActive && !state.hf.busy && now >= state.hf.nextRunAt) {
      state.hf.nextRunAt = now + state.hf.intervalMin * 60_000;
      triggerPublish("hf");
    }
    if (state.gitlab.loopActive && !state.gitlab.busy && now >= state.gitlab.nextRunAt) {
      state.gitlab.nextRunAt = now + state.gitlab.intervalMin * 60_000;
      triggerPublish("gitlab");
    }
    draw();
  }, 1000);

  process.stdout.on("resize", draw);

  process.stdin.on("data", (chunk) => {
    const mouse = parseSgrMouse(chunk);
    if (mouse) {
      if (mouse.pressed && (mouse.button === 64 || mouse.button === 65)) {
        const delta = mouse.button === 64 ? -1 : 1;
        state.presetIndex = Math.max(0, Math.min(PRESETS.length, state.presetIndex + delta));
        draw();
        return;
      }
      if (mouse.pressed && mouse.button === 0) {
        const hit = findHitbox(state.hitboxes, mouse.x, mouse.y);
        if (hit && applyAction(state, hit.id, hit.payload, triggerPublish) === "quit") {
          clearInterval(timer);
          cleanup();
          process.exit(0);
        }
        draw();
      }
      return;
    }

    if (chunk === "\u0003" || chunk === "q" || chunk === "Q") {
      clearInterval(timer);
      cleanup();
      process.exit(0);
    } else if (chunk === "g") applyAction(state, "gist_now", null, triggerPublish);
    else if (chunk === "G") applyAction(state, "gist_loop", null, triggerPublish);
    else if (chunk === "h") applyAction(state, "hf_now", null, triggerPublish);
    else if (chunk === "H") applyAction(state, "hf_loop", null, triggerPublish);
    else if (chunk === "l") applyAction(state, "gitlab_now", null, triggerPublish);
    else if (chunk === "L") applyAction(state, "gitlab_loop", null, triggerPublish);
    else if (chunk === "d" || chunk === "D") applyAction(state, "toggle_dry", null, triggerPublish);
    else if (chunk === "m") applyAction(state, "model_next", null, triggerPublish);
    else if (chunk === "s") applyAction(state, "style_set", state.style === "proj" ? "legacy" : "proj", triggerPublish);
    else if (chunk === "t") {
      const order = ["space", "model", "dataset"];
      applyAction(state, "hf_type", order[(order.indexOf(state.hfType) + 1) % order.length], triggerPublish);
    } else if (chunk === "\x1b[A") {
      state.presetIndex = Math.max(0, state.presetIndex - 1);
    } else if (chunk === "\x1b[B") {
      state.presetIndex = Math.min(PRESETS.length, state.presetIndex + 1);
    }
    draw();
  });

  process.on("SIGINT", () => {
    clearInterval(timer);
    cleanup();
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    clearInterval(timer);
    cleanup();
    process.exit(0);
  });
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  startInteractiveTui();
}
