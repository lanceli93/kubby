// The instance under test: this checkout's build, its own port, an empty data directory every time.
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { makeMedia } from "./fixtures.mjs";

export const REPO = path.resolve(import.meta.dirname, "../../../..");
export const WORK = path.join(REPO, ".verify");
export const PORT = Number(process.env.VERIFY_PORT ?? 3190);
export const BASE = `http://127.0.0.1:${PORT}`;
export const ADMIN = { username: "verify-admin", password: "verify-admin" };
export const VIEWER = { username: "verify-viewer", password: "verify-viewer" };
const PID = path.join(WORK, "server.pid");
export const LOG = path.join(WORK, "server.log");
const at = (...p) => path.join(WORK, ...p);

const pidOf = () => { try { const pid = Number(fs.readFileSync(PID, "utf8")); process.kill(pid, 0); return pid; } catch { return null; } };
const answers = () => fetch(`${BASE}/login`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false);

/** Newest change below a directory, for "is the build older than the source?" */
function newest(dir) {
  let t = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) t = Math.max(t, fs.statSync(path.join(e.parentPath, e.name)).mtimeMs);
  return t;
}

/** Is this instance worth driving? Read-only; an empty list means yes. */
export async function doctor() {
  const bad = [];
  const build = path.join(REPO, ".next/BUILD_ID");
  if (!fs.existsSync(build)) bad.push("no production build: run with --build");
  else {
    const built = fs.statSync(build).mtimeMs;
    if (["src", "public"].some((d) => fs.existsSync(path.join(REPO, d)) && newest(path.join(REPO, d)) > built)) bad.push("the build is older than the source: run with --build");
  }
  try { execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-version"], { stdio: "ignore" }); } catch { bad.push("ffmpeg is not on the PATH"); }
  if (!pidOf() && (await answers())) bad.push(`port ${PORT} belongs to another process: set VERIFY_PORT`);
  return bad;
}

export function build() {
  console.log("building…");
  fs.mkdirSync(WORK, { recursive: true });
  const log = at("build.log"), out = fs.openSync(log, "w");
  try {
    execFileSync(process.execPath, [path.join(REPO, "node_modules/next/dist/bin/next"), "build"], { cwd: REPO, stdio: ["ignore", out, out], env: { ...process.env, NODE_ENV: "production" } });
  } catch {
    console.error(`the build failed; end of ${log}:\n${fs.readFileSync(log, "utf8").slice(-3000)}`);
    process.exit(2);
  }
}

export async function up() {
  await down();
  if (makeMedia(at("media"))) console.log("made the sample media");
  for (const d of ["data", "tmp", "library", "out"]) fs.rmSync(at(d), { recursive: true, force: true });
  // Kubby answers 500 when its data directory is missing (docs/bugs.md), so it is made here
  for (const d of ["data", "tmp", "out"]) fs.mkdirSync(at(d), { recursive: true });
  // Scans write into media folders and checks delete things: work on a copy
  fs.cpSync(at("media"), at("library"), { recursive: true });
  const log = fs.openSync(LOG, "w");
  const child = spawn(process.execPath, [path.join(REPO, "node_modules/next/dist/bin/next"), "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: REPO, detached: true, stdio: ["ignore", log, log],
    env: { ...process.env, NODE_ENV: "production", KUBBY_DATA_DIR: at("data"), TMPDIR: at("tmp"), AUTH_SECRET: randomBytes(32).toString("hex"), AUTH_TRUST_HOST: "true", AUTH_URL: BASE,
      VERIFY_PICTURE: at("library/photos/photo-red.jpg"), NODE_OPTIONS: `--import ${pathToFileURL(path.join(import.meta.dirname, "fake-tmdb.mjs"))}` },
  });
  child.unref();
  fs.writeFileSync(PID, String(child.pid));
  for (let i = 0; i < 60; i++) {
    if (await answers()) return;
    if (!pidOf()) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`the server did not start; ${LOG}:\n${fs.readFileSync(LOG, "utf8").slice(-1500)}`);
}

/** Stops only what up() started. The evidence in .verify/out stays. */
export async function down() {
  const pid = pidOf();
  if (pid) {
    try { process.kill(-pid, "SIGTERM"); } catch {}
    for (let i = 0; i < 20 && pidOf(); i++) await new Promise((r) => setTimeout(r, 250));
    if (pidOf()) process.kill(-pid, "SIGKILL");
  }
  fs.rmSync(PID, { force: true });
}

/** ffmpeg processes this server has running right now. */
export function ffmpegCount() {
  const rows = execFileSync("ps", ["-eo", "pid=,ppid=,stat=,comm="]).toString().trim().split("\n").map((l) => l.trim().split(/\s+/));
  const family = new Set([String(pidOf())]);
  for (let grew = true; grew; ) { grew = false; for (const [pid, parent] of rows) if (family.has(parent) && !family.has(pid)) { family.add(pid); grew = true; } }
  return rows.filter(([pid, , stat, ...name]) => family.has(pid) && !stat.startsWith("Z") && /ffmpeg$/.test(name.join(" "))).length;
}
