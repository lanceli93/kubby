#!/usr/bin/env npx tsx
/**
 * Kubby Packaging Script
 *
 * Assembles the distributable package:
 *   1. Build Next.js standalone
 *   2. Copy static assets + public
 *   3. Download Node.js runtime for target platform
 *   4. Download ffprobe for target platform
 *   5. Build Go launcher
 *   6. Assemble final directory
 *
 * Usage:
 *   npx tsx scripts/package.ts                    # Build for current platform
 *   npx tsx scripts/package.ts --platform darwin-arm64
 *   npx tsx scripts/package.ts --platform win-x64
 *   npx tsx scripts/package.ts --platform linux-x64
 *   npx tsx scripts/package.ts --skip-download    # Skip Node/ffprobe download (use cached)
 *   npx tsx scripts/package.ts --skip-build       # Skip Next.js build (use existing .next/)
 */

import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { createWriteStream } from "fs";
import { pipeline } from "stream/promises";
import { createGunzip } from "zlib";
import { Readable } from "stream";
import { fileURLToPath } from "url";

// ─── Configuration ───────────────────────────────────────────

// Use current Node.js version or override via NODE_VERSION env
const NODE_VERSION = process.env.KUBBY_NODE_VERSION || process.version.replace("v", "");
const __scriptDir = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__scriptDir, "..");
const DIST_DIR = path.join(PROJECT_ROOT, "dist");
const DOWNLOAD_CACHE = path.join(PROJECT_ROOT, ".download-cache");

// Version priority: KUBBY_VERSION env (CI from git tag) > git describe > package.json
function getAppVersion(): string {
  if (process.env.KUBBY_VERSION) return process.env.KUBBY_VERSION;
  try {
    const tag = execSync("git describe --tags --abbrev=0", { encoding: "utf-8", stdio: ["pipe", "pipe", "ignore"] }).trim();
    return tag.startsWith("v") ? tag.slice(1) : tag;
  } catch {}
  return JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, "package.json"), "utf-8")).version;
}
const APP_VERSION = getAppVersion();

type Platform = "darwin-arm64" | "darwin-x64" | "win-x64" | "linux-x64";

interface PlatformConfig {
  nodeUrl: string;
  nodeArchiveType: "tar.gz" | "zip" | "tar.xz";
  nodeDirName: string;
  ffprobeUrl: string;
  ffprobeArchiveType: "zip" | "tar.xz" | "7z";
  ffmpegUrl: string;
  goOs: string;
  goArch: string;
  launcherBin: string;
  ffprobeBin: string;
  ffmpegBin: string;
}

const PLATFORMS: Record<Platform, PlatformConfig> = {
  "darwin-arm64": {
    nodeUrl: `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-darwin-arm64.tar.gz`,
    nodeArchiveType: "tar.gz",
    nodeDirName: `node-v${NODE_VERSION}-darwin-arm64`,
    ffprobeUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffprobe-darwin-arm64.gz",
    ffprobeArchiveType: "zip", // actually .gz, handled specially
    ffmpegUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-darwin-arm64.gz",
    goOs: "darwin",
    goArch: "arm64",
    launcherBin: "kubby",
    ffprobeBin: "ffprobe",
    ffmpegBin: "ffmpeg",
  },
  "darwin-x64": {
    nodeUrl: `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-darwin-x64.tar.gz`,
    nodeArchiveType: "tar.gz",
    nodeDirName: `node-v${NODE_VERSION}-darwin-x64`,
    ffprobeUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffprobe-darwin-x64.gz",
    ffprobeArchiveType: "zip",
    ffmpegUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-darwin-x64.gz",
    goOs: "darwin",
    goArch: "amd64",
    launcherBin: "kubby",
    ffprobeBin: "ffprobe",
    ffmpegBin: "ffmpeg",
  },
  "win-x64": {
    nodeUrl: `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-win-x64.zip`,
    nodeArchiveType: "zip",
    nodeDirName: `node-v${NODE_VERSION}-win-x64`,
    ffprobeUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffprobe-win32-x64.gz",
    ffprobeArchiveType: "zip",
    ffmpegUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64.gz",
    goOs: "windows",
    goArch: "amd64",
    launcherBin: "kubby.exe",
    ffprobeBin: "ffprobe.exe",
    ffmpegBin: "ffmpeg.exe",
  },
  "linux-x64": {
    nodeUrl: `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz`,
    nodeArchiveType: "tar.xz",
    nodeDirName: `node-v${NODE_VERSION}-linux-x64`,
    ffprobeUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffprobe-linux-x64.gz",
    ffprobeArchiveType: "zip",
    ffmpegUrl:
      "https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-linux-x64.gz",
    goOs: "linux",
    goArch: "amd64",
    launcherBin: "kubby",
    ffprobeBin: "ffprobe",
    ffmpegBin: "ffmpeg",
  },
};

// ─── Helpers ─────────────────────────────────────────────────

function run(cmd: string, opts?: { cwd?: string; env?: Record<string, string> }) {
  console.log(`  $ ${cmd}`);
  execSync(cmd, {
    stdio: "inherit",
    cwd: opts?.cwd || PROJECT_ROOT,
    env: { ...process.env, ...opts?.env },
  });
}

function ensureDir(dir: string) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDirRecursive(src: string, dest: string) {
  // verbatimSymlinks: true is REQUIRED. Node's cpSync defaults to resolving
  // relative symlinks to absolute paths, which is exactly what bakes a
  // build-machine path (e.g. /Users/runner/... on CI) into the bundle's
  // .next/node_modules/<pkg>-<hash> links and 500s every route on user
  // machines. Preserving links verbatim keeps the bundle relocatable; the
  // in-bundle relative targets set by fixStandaloneSymlinks() then survive
  // both the assemble copy AND the later DMG-staging copy.
  fs.cpSync(src, dest, { recursive: true, verbatimSymlinks: true });
}

async function downloadFile(url: string, dest: string): Promise<void> {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
    console.log(`  [cached] ${path.basename(dest)}`);
    return;
  }
  console.log(`  Downloading ${url}...`);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
  if (!res.body) throw new Error(`No response body for ${url}`);
  ensureDir(path.dirname(dest));
  const arrayBuf = await res.arrayBuffer();
  fs.writeFileSync(dest, new Uint8Array(arrayBuf));
  console.log(`  Saved to ${dest} (${(arrayBuf.byteLength / 1024 / 1024).toFixed(1)} MB)`);
}

// Download a .gz file and decompress it to dest
async function downloadAndGunzip(url: string, cachePath: string, dest: string, skipDownload: boolean): Promise<void> {
  if (!skipDownload) {
    await downloadFile(url, cachePath);
  } else if (!fs.existsSync(cachePath)) {
    throw new Error(`--skip-download specified but cache missing: ${cachePath}`);
  }

  ensureDir(path.dirname(dest));
  const input = fs.createReadStream(cachePath);
  const gunzip = createGunzip();
  const output = createWriteStream(dest);
  await pipeline(input, gunzip, output);
}

function detectPlatform(): Platform {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  switch (process.platform) {
    case "darwin":
      return `darwin-${arch}` as Platform;
    case "win32":
      return "win-x64";
    case "linux":
      return "linux-x64";
    default:
      throw new Error(`Unsupported platform: ${process.platform}`);
  }
}

// ─── Version Sync ────────────────────────────────────────────

function syncVersionToAllFiles() {
  console.log(`\n[version] Syncing version ${APP_VERSION} to all platform files...`);
  const v4 = APP_VERSION.includes(".") && APP_VERSION.split(".").length === 3
    ? `${APP_VERSION}.0`
    : APP_VERSION;

  // 1. installer/windows/kubby.nsi
  const nsiPath = path.join(PROJECT_ROOT, "installer", "windows", "kubby.nsi");
  if (fs.existsSync(nsiPath)) {
    let nsi = fs.readFileSync(nsiPath, "utf-8");
    nsi = nsi.replace(/!define VERSION ".*?"/, `!define VERSION "${APP_VERSION}"`);
    nsi = nsi.replace(/VIProductVersion ".*?"/, `VIProductVersion "${v4}"`);
    fs.writeFileSync(nsiPath, nsi);
    console.log(`  Updated ${nsiPath}`);
  }

  // 2. launcher/winres/winres.json
  const winresPath = path.join(PROJECT_ROOT, "launcher", "winres", "winres.json");
  if (fs.existsSync(winresPath)) {
    const winres = JSON.parse(fs.readFileSync(winresPath, "utf-8"));
    winres.RT_MANIFEST["#1"]["0409"].identity.version = v4;
    winres.RT_VERSION["#1"]["0000"].fixed.file_version = v4;
    winres.RT_VERSION["#1"]["0000"].fixed.product_version = v4;
    winres.RT_VERSION["#1"]["0000"].info["0409"].FileVersion = v4;
    winres.RT_VERSION["#1"]["0000"].info["0409"].ProductVersion = v4;
    fs.writeFileSync(winresPath, JSON.stringify(winres, null, 2) + "\n");
    console.log(`  Updated ${winresPath}`);
  }

  // 3. launcher/assets/Info.plist
  const plistPath = path.join(PROJECT_ROOT, "launcher", "assets", "Info.plist");
  if (fs.existsSync(plistPath)) {
    let plist = fs.readFileSync(plistPath, "utf-8");
    plist = plist.replace(
      /(<key>CFBundleVersion<\/key>\s*<string>).*?(<\/string>)/,
      `$1${APP_VERSION}$2`
    );
    plist = plist.replace(
      /(<key>CFBundleShortVersionString<\/key>\s*<string>).*?(<\/string>)/,
      `$1${APP_VERSION}$2`
    );
    fs.writeFileSync(plistPath, plist);
    console.log(`  Updated ${plistPath}`);
  }
}

// ─── Build Steps ─────────────────────────────────────────────

function buildNextjs() {
  console.log("\n[1/6] Building Next.js standalone...");
  run("npm run build");
}

function findStandaloneRoot(): string {
  // Next.js standalone mirrors the project path under .next/standalone/
  const standaloneBase = path.join(PROJECT_ROOT, ".next", "standalone");

  // Find the directory containing both server.js AND node_modules/
  // (to avoid matching stale copies in dist/)
  function findServerJS(dir: string): string | null {
    const hasServerJS = fs.existsSync(path.join(dir, "server.js"));
    const hasNodeModules = fs.existsSync(path.join(dir, "node_modules"));
    if (hasServerJS && hasNodeModules) {
      return dir;
    }
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name !== "node_modules" && entry.name !== ".next" && entry.name !== "dist") {
        const found = findServerJS(path.join(dir, entry.name));
        if (found) return found;
      }
    }
    return null;
  }

  const root = findServerJS(standaloneBase);
  if (!root) {
    throw new Error("Could not find server.js + node_modules in .next/standalone/");
  }
  return root;
}

function assembleServer(outputDir: string) {
  console.log("\n[2/6] Assembling server directory...");

  const serverDir = path.join(outputDir, "server");
  const standaloneRoot = findStandaloneRoot();
  ensureDir(serverDir);

  console.log(`  Standalone root: ${standaloneRoot}`);

  // Only copy essential files from standalone (skip project config, docs, etc.)
  const essentials = ["server.js", "package.json", "node_modules", ".next"];
  for (const name of essentials) {
    const src = path.join(standaloneRoot, name);
    if (fs.existsSync(src)) {
      copyDirRecursive(src, path.join(serverDir, name));
      console.log(`  Copied ${name}`);
    }
  }

  // Copy static assets (not included in standalone by default)
  const staticSrc = path.join(PROJECT_ROOT, ".next", "static");
  const staticDest = path.join(serverDir, ".next", "static");
  if (fs.existsSync(staticSrc)) {
    copyDirRecursive(staticSrc, staticDest);
    console.log("  Copied .next/static/");
  }

  // Copy public directory
  const publicSrc = path.join(PROJECT_ROOT, "public");
  const publicDest = path.join(serverDir, "public");
  if (fs.existsSync(publicSrc)) {
    copyDirRecursive(publicSrc, publicDest);
    console.log("  Copied public/");
  }

  // NOTE: demo-assets/ is intentionally NOT bundled here. Demo Mode downloads
  // its media pack on demand from a GitHub release (see src/lib/demo/
  // fetch-assets.ts), so the installer stays lean for the majority who skip it.

  // Re-point Turbopack's external-package symlinks into the bundle. See
  // fixStandaloneSymlinks() for why this is required for the app to boot.
  fixStandaloneSymlinks(serverDir);
}

// Next.js/Turbopack emits its serverExternalPackages (better-sqlite3, sharp, …)
// as symlinks under .next/node_modules/<pkg>-<hash> pointing at the build host's
// node_modules. Those targets live OUTSIDE the copied server/ dir, and on CI
// fs.cpSync resolves the relative link to an absolute build-machine path
// (e.g. /Users/runner/work/kubby/...), which exists on no user's machine — so
// require() throws "Cannot find module 'better-sqlite3-<hash>'" and every route
// 500s. The real packages ARE bundled at server/node_modules/<pkg>, so we
// repoint each link there via an in-bundle relative path that resolves anywhere.
// No-op on platforms/builds where these symlinks don't exist (e.g. Windows).
function fixStandaloneSymlinks(serverDir: string) {
  const nmDir = path.join(serverDir, ".next", "node_modules");
  if (!fs.existsSync(nmDir)) return;

  let fixed = 0;
  for (const entry of fs.readdirSync(nmDir, { withFileTypes: true })) {
    if (!entry.isSymbolicLink()) continue;
    const linkPath = path.join(nmDir, entry.name);

    // Derive the real package name from the link target. Take everything after
    // the last "node_modules/" so scoped packages (@img/sharp) survive too.
    const target = fs.readlinkSync(linkPath);
    const marker = "node_modules/";
    const idx = target.replace(/\\/g, "/").lastIndexOf(marker);
    const pkgRel = idx >= 0 ? target.replace(/\\/g, "/").slice(idx + marker.length) : path.basename(target);

    const realPkg = path.join(serverDir, "node_modules", pkgRel);
    if (!fs.existsSync(realPkg)) {
      console.warn(`  WARNING: ${entry.name} -> ${pkgRel} but server/node_modules/${pkgRel} is missing; leaving link as-is`);
      continue;
    }

    // Link sits at server/.next/node_modules/, real pkg at server/node_modules/,
    // so the relative path back is ../../node_modules/<pkg>. POSIX separators
    // (this code only runs on mac/linux, where these symlinks exist).
    const relTarget = path.posix.join("..", "..", "node_modules", ...pkgRel.split("/"));
    fs.rmSync(linkPath);
    fs.symlinkSync(relTarget, linkPath);
    console.log(`  Re-pointed ${entry.name} -> ${relTarget}`);
    fixed++;
  }
  if (fixed > 0) console.log(`  Fixed ${fixed} standalone external-package symlink(s)`);
}

// Map platform to npm/prebuild naming
const NATIVE_PLATFORM_MAP: Record<Platform, { npm: string; prebuildOs: string; prebuildArch: string }> = {
  "darwin-arm64": { npm: "darwin-arm64", prebuildOs: "darwin", prebuildArch: "arm64" },
  "darwin-x64": { npm: "darwin-x64", prebuildOs: "darwin", prebuildArch: "x64" },
  "win-x64": { npm: "win32-x64", prebuildOs: "win32", prebuildArch: "x64" },
  "linux-x64": { npm: "linux-x64", prebuildOs: "linux", prebuildArch: "x64" },
};

function isSharpPkgComplete(pkgDir: string, npmPlatform: string): boolean {
  const libDir = path.join(pkgDir, "lib");
  if (!fs.existsSync(libDir)) return false;
  const files = fs.readdirSync(libDir);
  if (npmPlatform.startsWith("win32")) {
    // Windows: need .node + .dll files in the same lib/ directory
    const hasNode = files.some(f => f.endsWith(".node"));
    const hasDll = files.some(f => f.endsWith(".dll"));
    return hasNode && hasDll;
  }
  // Mac/Linux: .node file is enough in sharp pkg; dylib lives in separate libvips pkg
  return files.some(f => f.endsWith(".node") || f.endsWith(".dylib") || f.endsWith(".so"));
}

// Read the exact @img/* versions that the packaged app's sharp pins in its
// optionalDependencies. Native @img packages are version-locked to the sharp
// JS wrapper (the native format() shape must match), so we must install the
// EXACT pinned version — never npm "latest", which drifts and breaks require().
// Prefer the standalone copy shipped in the package; fall back to the workspace.
function readSharpOptionalDeps(outputDir: string): Record<string, string> {
  const candidates = [
    path.join(outputDir, "server", "node_modules", "sharp", "package.json"),
    path.join(PROJECT_ROOT, "node_modules", "sharp", "package.json"),
  ];
  for (const pkgJson of candidates) {
    if (fs.existsSync(pkgJson)) {
      const parsed = JSON.parse(fs.readFileSync(pkgJson, "utf-8")) as {
        optionalDependencies?: Record<string, string>;
      };
      console.log(`  Reading sharp optionalDependencies from ${pkgJson}`);
      return parsed.optionalDependencies || {};
    }
  }
  console.warn("  WARNING: could not locate sharp package.json to read @img versions");
  return {};
}

async function swapNativeModules(platform: Platform, outputDir: string, skipDownload: boolean) {
  const hostPlatform = detectPlatform();
  const native = NATIVE_PLATFORM_MAP[platform];
  const hostNative = NATIVE_PLATFORM_MAP[hostPlatform];
  const serverNodeModules = path.join(outputDir, "server", "node_modules");

  const isSamePlatform = native.npm === hostNative.npm;

  if (isSamePlatform) {
    console.log("  Native modules match host platform, checking sharp completeness...");
  } else {
    console.log(`  Swapping native modules: ${hostNative.npm} → ${native.npm}`);

    // --- sharp: remove host platform packages ---
    const hostSharpDir = path.join(serverNodeModules, `@img/sharp-${hostNative.npm}`);
    const hostSharpLibvipsDir = path.join(serverNodeModules, `@img/sharp-libvips-${hostNative.npm}`);

    if (fs.existsSync(hostSharpDir)) {
      fs.rmSync(hostSharpDir, { recursive: true });
      console.log(`  Removed @img/sharp-${hostNative.npm}`);
    }
    if (fs.existsSync(hostSharpLibvipsDir)) {
      fs.rmSync(hostSharpLibvipsDir, { recursive: true });
      console.log(`  Removed @img/sharp-libvips-${hostNative.npm}`);
    }
  }

  // --- sharp: ensure target packages are COMPLETE (DLLs/dylibs included) ---
  // Next.js standalone (@vercel/nft) only traces .node files, missing .dll/.dylib files.
  // We re-download the full package from npm if it's missing, incomplete, or the
  // wrong version. Versions come from sharp's own optionalDependencies (exact,
  // e.g. "0.34.5") so the native binary matches the JS wrapper.
  const sharpOptionalDeps = readSharpOptionalDeps(outputDir);
  const targetSharpPkg = `@img/sharp-${native.npm}`;
  const targetLibvipsPkg = `@img/sharp-libvips-${native.npm}`;

  for (const pkg of [targetSharpPkg, targetLibvipsPkg]) {
    const pkgDir = path.join(serverNodeModules, pkg);
    const pinnedVersion = sharpOptionalDeps[pkg];

    // Only install @img packages that sharp actually references. On win32 the
    // libvips DLLs ship inside @img/sharp-win32-x64/lib/, so sharp does NOT list
    // a separate @img/sharp-libvips-win32-* package — installing latest here
    // leaves a stray package sharp never loads. On mac/linux the libvips package
    // IS listed and IS required, so it gets installed below.
    if (!pinnedVersion) {
      if (fs.existsSync(pkgDir)) {
        // Requirement 5: remove a stray package sharp doesn't list.
        fs.rmSync(pkgDir, { recursive: true });
        console.log(`  Removed stray ${pkg} (not in sharp optionalDependencies)`);
      } else {
        console.log(`  Skipping ${pkg} (not in sharp optionalDependencies)`);
      }
      continue;
    }

    if (fs.existsSync(pkgDir)) {
      const installedVersion = fs.existsSync(path.join(pkgDir, "package.json"))
        ? (JSON.parse(fs.readFileSync(path.join(pkgDir, "package.json"), "utf-8")).version as string)
        : undefined;
      if (installedVersion === pinnedVersion && isSharpPkgComplete(pkgDir, native.npm)) {
        console.log(`  ${pkg}@${pinnedVersion} already present and complete, skipping`);
        continue;
      }
      const reason = installedVersion !== pinnedVersion
        ? `version ${installedVersion ?? "unknown"} ≠ pinned ${pinnedVersion}`
        : "incomplete";
      console.log(`  ${pkg} ${reason}, re-downloading...`);
      fs.rmSync(pkgDir, { recursive: true });
    }

    const tarballUrl = await getNpmTarballUrl(pkg, pinnedVersion);
    if (!tarballUrl) {
      console.warn(`  WARNING: Could not find ${pkg}@${pinnedVersion} on npm`);
      continue;
    }
    // Version-suffix the cache filename so a stale "latest" tarball can't be reused.
    const cachePath = path.join(DOWNLOAD_CACHE, `${pkg.replace("/", "-")}-${pinnedVersion}.tgz`);
    if (!skipDownload) {
      await downloadFile(tarballUrl, cachePath);
    }
    if (fs.existsSync(cachePath)) {
      const extractDir = path.join(DOWNLOAD_CACHE, "npm-extract");
      if (fs.existsSync(extractDir)) fs.rmSync(extractDir, { recursive: true });
      ensureDir(extractDir);
      execSync(`tar xzf "${cachePath}" -C "${extractDir}"`, { stdio: "ignore" });
      const extractedPkgDir = path.join(extractDir, "package");
      ensureDir(path.dirname(pkgDir));
      if (fs.existsSync(extractedPkgDir)) {
        copyDirRecursive(extractedPkgDir, pkgDir);
        console.log(`  Installed ${pkg}@${pinnedVersion}`);
      }
      fs.rmSync(extractDir, { recursive: true });
    }
  }

  if (isSamePlatform) return;

  // --- better-sqlite3 ---
  // Download prebuilt .node binary for target platform
  const bs3Dir = path.join(serverNodeModules, "better-sqlite3");
  if (fs.existsSync(bs3Dir)) {
    const bs3Version = JSON.parse(fs.readFileSync(path.join(bs3Dir, "package.json"), "utf-8")).version;
    // better-sqlite3 prebuild URL format:
    // https://github.com/JoshuaWise/better-sqlite3/releases/download/v{ver}/better-sqlite3-v{ver}-node-v{abi}-{os}-{arch}.tar.gz
    const nodeABI = process.versions.modules; // e.g. "127"
    const prebuildName = `better-sqlite3-v${bs3Version}-node-v${nodeABI}-${native.prebuildOs}-${native.prebuildArch}.tar.gz`;
    const prebuildUrl = `https://github.com/JoshuaWise/better-sqlite3/releases/download/v${bs3Version}/${prebuildName}`;
    const prebuildCache = path.join(DOWNLOAD_CACHE, prebuildName);

    if (!skipDownload) {
      try {
        await downloadFile(prebuildUrl, prebuildCache);
      } catch (e) {
        console.warn(`  WARNING: Could not download better-sqlite3 prebuild: ${e}`);
      }
    }

    if (fs.existsSync(prebuildCache)) {
      // Extract and replace the .node file
      const extractDir = path.join(DOWNLOAD_CACHE, "bs3-extract");
      if (fs.existsSync(extractDir)) fs.rmSync(extractDir, { recursive: true });
      ensureDir(extractDir);
      execSync(`tar xzf "${prebuildCache}" -C "${extractDir}"`, { stdio: "ignore" });
      // The prebuild tarball contains build/Release/better_sqlite3.node
      const srcNode = path.join(extractDir, "build", "Release", "better_sqlite3.node");
      if (fs.existsSync(srcNode)) {
        // Replace in top-level node_modules
        const destNode = path.join(bs3Dir, "build", "Release", "better_sqlite3.node");
        ensureDir(path.dirname(destNode));
        fs.cpSync(srcNode, destNode);

        // Also replace in .next/node_modules/ (Next.js standalone copies native modules there too)
        const dotNextNodeModules = path.join(serverNodeModules, "..", ".next", "node_modules");
        if (fs.existsSync(dotNextNodeModules)) {
          const entries = fs.readdirSync(dotNextNodeModules);
          for (const entry of entries) {
            if (entry.startsWith("better-sqlite3")) {
              const innerNode = path.join(dotNextNodeModules, entry, "build", "Release", "better_sqlite3.node");
              if (fs.existsSync(innerNode)) {
                fs.cpSync(srcNode, innerNode);
                console.log(`  Replaced .next/node_modules/${entry} binary`);
              }
            }
          }
        }

        console.log(`  Replaced better-sqlite3 binary (${native.npm})`);
      }
      fs.rmSync(extractDir, { recursive: true });
    }
  }
}

// Resolve the tarball URL for an EXACT version (never "latest"). @img native
// packages are version-locked to the sharp JS wrapper, so `version` must be the
// exact string sharp pins in optionalDependencies (e.g. "0.34.5"). The
// version-specific endpoint returns the same { dist: { tarball } } shape.
async function getNpmTarballUrl(pkg: string, version: string): Promise<string | null> {
  try {
    const res = await fetch(`https://registry.npmjs.org/${pkg}/${version}`);
    if (!res.ok) return null;
    const data = await res.json() as { dist?: { tarball?: string } };
    return data.dist?.tarball || null;
  } catch {
    return null;
  }
}

async function downloadNode(platform: Platform, outputDir: string, skipDownload: boolean) {
  console.log("\n[3/6] Setting up Node.js runtime...");
  const cfg = PLATFORMS[platform];

  const archiveName = path.basename(new URL(cfg.nodeUrl).pathname);
  const archivePath = path.join(DOWNLOAD_CACHE, archiveName);

  if (!skipDownload) {
    await downloadFile(cfg.nodeUrl, archivePath);
  } else if (!fs.existsSync(archivePath)) {
    throw new Error(`--skip-download specified but cache missing: ${archivePath}`);
  }

  const nodeDir = path.join(outputDir, "node");
  ensureDir(nodeDir);

  // Extract based on archive type
  const extractDir = path.join(DOWNLOAD_CACHE, "node-extract");
  if (fs.existsSync(extractDir)) fs.rmSync(extractDir, { recursive: true });
  ensureDir(extractDir);

  if (cfg.nodeArchiveType === "zip") {
    if (process.platform === "win32") {
      // windows-latest runners no longer ship `unzip`. Use the built-in bsdtar
      // (reads zip) by absolute path — Git's GNU tar may be first on PATH and
      // can't read zip archives.
      const bsdtar = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
      run(`"${bsdtar}" -xf "${archivePath}" -C "${extractDir}"`);
    } else {
      run(`unzip -q "${archivePath}" -d "${extractDir}"`);
    }
  } else if (cfg.nodeArchiveType === "tar.gz") {
    run(`tar xzf "${archivePath}" -C "${extractDir}"`);
  } else if (cfg.nodeArchiveType === "tar.xz") {
    run(`tar xJf "${archivePath}" -C "${extractDir}"`);
  }

  // Copy node binary (and lib for non-Windows)
  const extracted = path.join(extractDir, cfg.nodeDirName);
  if (platform === "win-x64") {
    // Windows: just copy node.exe
    fs.cpSync(path.join(extracted, "node.exe"), path.join(nodeDir, "node.exe"));
  } else {
    // Unix: copy bin/node and lib/
    const binDir = path.join(nodeDir, "bin");
    ensureDir(binDir);
    fs.cpSync(path.join(extracted, "bin", "node"), path.join(binDir, "node"));
    fs.chmodSync(path.join(binDir, "node"), 0o755);
  }

  // Cleanup
  fs.rmSync(extractDir, { recursive: true });
  console.log("  Node.js runtime ready");
}

async function downloadFfprobe(platform: Platform, outputDir: string, skipDownload: boolean) {
  console.log("\n[4/6] Setting up ffprobe...");
  const cfg = PLATFORMS[platform];

  const archiveName = path.basename(new URL(cfg.ffprobeUrl).pathname);
  const archivePath = path.join(DOWNLOAD_CACHE, archiveName);

  const binDir = path.join(outputDir, "bin");
  ensureDir(binDir);
  const ffprobeDest = path.join(binDir, cfg.ffprobeBin);

  // Download and decompress .gz → binary using Node.js zlib
  await downloadAndGunzip(cfg.ffprobeUrl, archivePath, ffprobeDest, skipDownload);

  if (platform !== "win-x64") {
    fs.chmodSync(ffprobeDest, 0o755);
  }

  console.log("  ffprobe ready");
}

async function downloadFfmpeg(platform: Platform, outputDir: string, skipDownload: boolean) {
  console.log("\n[4b/6] Setting up ffmpeg...");
  const cfg = PLATFORMS[platform];

  const archiveName = path.basename(new URL(cfg.ffmpegUrl).pathname);
  const archivePath = path.join(DOWNLOAD_CACHE, archiveName);

  const binDir = path.join(outputDir, "bin");
  ensureDir(binDir);
  const ffmpegDest = path.join(binDir, cfg.ffmpegBin);

  // Download and decompress .gz → binary
  await downloadAndGunzip(cfg.ffmpegUrl, archivePath, ffmpegDest, skipDownload);

  if (platform !== "win-x64") {
    fs.chmodSync(ffmpegDest, 0o755);
  }

  console.log("  ffmpeg ready");
}

function buildLauncher(platform: Platform, outputDir: string) {
  console.log("\n[5/6] Building Go launcher...");
  const cfg = PLATFORMS[platform];
  const launcherDir = path.join(PROJECT_ROOT, "launcher");

  const ldflags = platform === "win-x64" ? '-ldflags "-H=windowsgui"' : "";
  const cgoEnabled = platform === "win-x64" ? "0" : "1";

  const binDest = path.join(outputDir, cfg.launcherBin);

  run(
    `go build ${ldflags} -o "${binDest}" .`,
    {
      cwd: launcherDir,
      env: {
        GOOS: cfg.goOs,
        GOARCH: cfg.goArch,
        CGO_ENABLED: cgoEnabled,
        GOPROXY: "direct",
      },
    }
  );

  if (platform !== "win-x64") {
    fs.chmodSync(binDest, 0o755);
  }

  console.log(`  Launcher built: ${cfg.launcherBin}`);
}

function createMacOSApp(platform: Platform, flatDir: string, distDir: string) {
  if (!platform.startsWith("darwin")) return flatDir;

  console.log("\n[6/7] Creating macOS .app bundle...");
  const cfg = PLATFORMS[platform];

  const appDir = path.join(distDir, "Kubby.app");
  const contentsDir = path.join(appDir, "Contents");
  const macosDir = path.join(contentsDir, "MacOS");
  const resourcesDir = path.join(contentsDir, "Resources");

  // Clean previous .app
  if (fs.existsSync(appDir)) fs.rmSync(appDir, { recursive: true });

  ensureDir(macosDir);
  ensureDir(resourcesDir);

  // Copy Info.plist
  const plistSrc = path.join(PROJECT_ROOT, "launcher", "assets", "Info.plist");
  fs.cpSync(plistSrc, path.join(contentsDir, "Info.plist"));

  // Move launcher binary → Contents/MacOS/
  const launcherSrc = path.join(flatDir, cfg.launcherBin);
  const launcherDest = path.join(macosDir, cfg.launcherBin);
  fs.renameSync(launcherSrc, launcherDest);

  // Move resources → Contents/Resources/
  for (const name of ["server", "node", "bin"]) {
    const src = path.join(flatDir, name);
    if (fs.existsSync(src)) {
      fs.renameSync(src, path.join(resourcesDir, name));
    }
  }

  // Copy pre-generated .icns icon
  const icnsSrc = path.join(PROJECT_ROOT, "launcher", "assets", "kubby.icns");
  if (fs.existsSync(icnsSrc)) {
    fs.cpSync(icnsSrc, path.join(resourcesDir, "kubby.icns"));
    console.log("  Copied kubby.icns");
  }

  // Remove the now-empty flat directory
  try { fs.rmSync(flatDir, { recursive: true }); } catch { /* might not be empty */ }

  console.log(`  Created: ${appDir}`);
  return appDir;
}

function createDMG(appDir: string, distDir: string) {
  if (!appDir.endsWith(".app")) return;

  console.log("\n[7/7] Creating DMG installer...");

  const dmgPath = path.join(distDir, "Kubby.dmg");
  if (fs.existsSync(dmgPath)) fs.unlinkSync(dmgPath);

  // Create a temporary directory for DMG contents
  const dmgStaging = path.join(distDir, ".dmg-staging");
  if (fs.existsSync(dmgStaging)) fs.rmSync(dmgStaging, { recursive: true });
  ensureDir(dmgStaging);

  // Copy .app into staging
  copyDirRecursive(appDir, path.join(dmgStaging, "Kubby.app"));

  // Create a symlink to /Applications (the drag-to-install target)
  fs.symlinkSync("/Applications", path.join(dmgStaging, "Applications"));

  // Copy .icns as volume icon
  const icnsSrc = path.join(PROJECT_ROOT, "launcher", "assets", "kubby.icns");
  if (fs.existsSync(icnsSrc)) {
    fs.cpSync(icnsSrc, path.join(dmgStaging, ".VolumeIcon.icns"));
  }

  // Create read-write DMG first, set volume icon, then convert to compressed
  const dmgRW = path.join(distDir, "Kubby-rw.dmg");
  if (fs.existsSync(dmgRW)) fs.unlinkSync(dmgRW);

  try {
    // Create read-write DMG
    run(`hdiutil create -volname "Kubby" -srcfolder "${dmgStaging}" -ov -format UDRW "${dmgRW}"`);

    // Mount it, set custom icon flag, unmount
    run(`hdiutil attach "${dmgRW}" -mountpoint /tmp/kubby-dmg-mount -nobrowse`);
    try {
      // SetFile -a C sets the "custom icon" flag on the volume
      execSync(`SetFile -a C /tmp/kubby-dmg-mount`, { stdio: "ignore" });
    } catch { /* SetFile may not be available, icon still works in most cases */ }
    run(`hdiutil detach /tmp/kubby-dmg-mount`);

    // Convert to compressed read-only DMG
    run(`hdiutil convert "${dmgRW}" -format UDZO -o "${dmgPath}"`);
    fs.unlinkSync(dmgRW);

    // Set DMG file icon visible in Finder (via resource fork)
    try {
      const pngSrc = path.join(PROJECT_ROOT, "launcher", "assets", "icon_1024.png");
      const tmpIcon = "/tmp/kubby_tmpicon.png";
      fs.cpSync(pngSrc, tmpIcon);
      execSync(`sips -i "${tmpIcon}"`, { stdio: "ignore" });
      execSync(`DeRez -only icns "${tmpIcon}" > /tmp/kubby_icon.rsrc`, { stdio: "ignore", shell: "/bin/bash" });
      execSync(`Rez -append /tmp/kubby_icon.rsrc -o "${dmgPath}"`, { stdio: "ignore" });
      execSync(`SetFile -a C "${dmgPath}"`, { stdio: "ignore" });
      fs.unlinkSync(tmpIcon);
      fs.unlinkSync("/tmp/kubby_icon.rsrc");
      console.log("  DMG file icon set");
    } catch { /* icon on DMG file is optional */ }

    console.log(`  Created: ${dmgPath} (${(fs.statSync(dmgPath).size / 1024 / 1024).toFixed(1)} MB)`);
  } catch (e) {
    console.error("  DMG creation failed:", e);
    // Fallback: simple DMG without custom icon
    if (!fs.existsSync(dmgPath)) {
      try {
        run(`hdiutil create -volname "Kubby" -srcfolder "${dmgStaging}" -ov -format UDZO "${dmgPath}"`);
      } catch { /* give up */ }
    }
    if (fs.existsSync(dmgRW)) fs.unlinkSync(dmgRW);
  }

  // Cleanup staging
  fs.rmSync(dmgStaging, { recursive: true });
}

function createWindowsInstaller(flatDir: string, distDir: string) {
  console.log("\n[6/6] Creating Windows installer (NSIS)...");

  const nsiScript = path.join(PROJECT_ROOT, "installer", "windows", "kubby.nsi");
  if (!fs.existsSync(nsiScript)) {
    console.warn("  NSIS script not found, skipping installer creation");
    return;
  }

  // Find makensis binary — choco installs NSIS but may not update PATH in the same session
  let makensis = "makensis";
  if (process.platform === "win32") {
    const chocoPath = "C:\\Program Files (x86)\\NSIS\\makensis.exe";
    if (fs.existsSync(chocoPath)) {
      makensis = `"${chocoPath}"`;
    } else {
      try {
        execSync("where makensis", { stdio: "ignore" });
      } catch {
        console.warn("  makensis not found. Install via: choco install nsis");
        return;
      }
    }
  } else {
    try {
      execSync("which makensis", { stdio: "ignore" });
    } catch {
      console.warn("  makensis not found. Install via: brew install nsis");
      return;
    }
  }

  // Run makensis from project root; INPUTDIR points to the flat build dir
  // -NOCD prevents makensis from changing to the .nsi file's directory
  const relFlatDir = path.relative(PROJECT_ROOT, flatDir);
  run(`${makensis} -NOCD -DINPUTDIR="${relFlatDir}" "${path.relative(PROJECT_ROOT, nsiScript)}"`);

  // OutFile in .nsi may resolve relative to the .nsi directory or cwd depending
  // on NSIS version/platform. Check both locations and move to dist/ if needed.
  const exePath = path.join(distDir, "KubbySetup.exe");
  if (!fs.existsSync(exePath)) {
    const altPath = path.join(path.dirname(nsiScript), "dist", "KubbySetup.exe");
    if (fs.existsSync(altPath)) {
      fs.renameSync(altPath, exePath);
      console.log(`  Moved KubbySetup.exe from ${altPath} to ${exePath}`);
    } else {
      console.warn("  WARNING: KubbySetup.exe not found at expected locations");
    }
  }
  if (fs.existsSync(exePath)) {
    console.log(`  Created: ${exePath} (${(fs.statSync(exePath).size / 1024 / 1024).toFixed(1)} MB)`);
  }
}

function finalReport(outputDir: string) {
  console.log("\n[6/6] Package complete!");
  console.log(`  Output: ${outputDir}`);

  // Calculate total size
  let totalSize = 0;
  function calcSize(dir: string) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        calcSize(fullPath);
      } else {
        totalSize += fs.statSync(fullPath).size;
      }
    }
  }
  calcSize(outputDir);

  console.log(`  Total size: ${(totalSize / 1024 / 1024).toFixed(1)} MB`);
  console.log("\n  Directory structure:");

  // Show top-level contents
  const entries = fs.readdirSync(outputDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(outputDir, entry.name);
    if (entry.isDirectory()) {
      let dirSize = 0;
      calcSize(fullPath);
      console.log(`    ${entry.name}/`);
    } else {
      const size = fs.statSync(fullPath).size;
      console.log(`    ${entry.name} (${(size / 1024 / 1024).toFixed(1)} MB)`);
    }
  }
}

// ─── Main ────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const skipDownload = args.includes("--skip-download");
  const skipBuild = args.includes("--skip-build");

  let platform: Platform;
  const platformFlag = args.indexOf("--platform");
  if (platformFlag >= 0 && args[platformFlag + 1]) {
    platform = args[platformFlag + 1] as Platform;
  } else {
    platform = detectPlatform();
  }

  if (!PLATFORMS[platform]) {
    console.error(`Unknown platform: ${platform}`);
    console.error(`Available: ${Object.keys(PLATFORMS).join(", ")}`);
    process.exit(1);
  }

  console.log(`\nKubby Packaging Script`);
  console.log(`  Platform: ${platform}`);
  console.log(`  Version: ${APP_VERSION}`);
  console.log(`  Node.js: v${NODE_VERSION}`);
  console.log(`  Project: ${PROJECT_ROOT}`);

  // Sync version from package.json to all platform-specific files
  syncVersionToAllFiles();

  const outputDir = path.join(DIST_DIR, `kubby-${platform}`);

  // Clean previous build
  if (fs.existsSync(outputDir)) {
    fs.rmSync(outputDir, { recursive: true });
  }
  ensureDir(outputDir);
  ensureDir(DOWNLOAD_CACHE);

  // Run build steps
  if (!skipBuild) {
    buildNextjs();
  } else {
    console.log("\n[1/7] Skipping Next.js build (--skip-build)");
  }
  assembleServer(outputDir);
  await swapNativeModules(platform, outputDir, skipDownload);
  await downloadNode(platform, outputDir, skipDownload);
  await downloadFfprobe(platform, outputDir, skipDownload);
  await downloadFfmpeg(platform, outputDir, skipDownload);
  buildLauncher(platform, outputDir);

  // Platform-specific installer
  let finalDir = outputDir;
  if (platform.startsWith("darwin")) {
    finalDir = createMacOSApp(platform, outputDir, DIST_DIR);
    createDMG(finalDir, DIST_DIR);
  } else if (platform === "win-x64") {
    createWindowsInstaller(outputDir, DIST_DIR);
  }
  finalReport(platform.startsWith("darwin") ? finalDir : outputDir);

  // Print final output path
  if (platform.startsWith("darwin")) {
    const dmgPath = path.join(DIST_DIR, "Kubby.dmg");
    console.log(`\nDone! Distribute: ${fs.existsSync(dmgPath) ? dmgPath : finalDir}`);
  } else if (platform === "win-x64") {
    const exePath = path.join(DIST_DIR, "KubbySetup.exe");
    console.log(`\nDone! Distribute: ${fs.existsSync(exePath) ? exePath : outputDir}`);
  } else {
    console.log(`\nDone! To test: cd ${outputDir} && ./${PLATFORMS[platform].launcherBin}`);
  }
}

main().catch((e) => {
  console.error("\nFatal error:", e);
  process.exit(1);
});
