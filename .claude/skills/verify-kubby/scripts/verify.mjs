#!/usr/bin/env node
// Drives the real app the way a person does. --help for use.
import fs from "node:fs";
import path from "node:path";
import { ADMIN, BASE, LOG, VIEWER, WORK, build, doctor, down, up } from "./server.mjs";
import { launch, signIn, ok } from "./lib.mjs";
import { EXPECT } from "./fixtures.mjs";
import { cinema, tv, photos, music, separation } from "./checks/library.mjs";
import { player } from "./checks/player.mjs";
import { access } from "./checks/access.mjs";

// separation is last: it deletes the photo library
const FEATURES = { access, cinema, tv, photos, music, player, separation };
const HELP = `node .claude/skills/verify-kubby/scripts/verify.mjs [feature…] [options]

features  ${Object.keys(FEATURES).join(", ")} (default: all)
--build   make a production build first
--keep    leave the server running afterwards, to look around (${BASE}, ${ADMIN.username} / ${ADMIN.password})
--doctor  only say whether this checkout can be driven
--down    stop a server left by --keep

exit code 0 all passed, 1 a check failed, 2 the app could not be driven
evidence  .verify/out/*.jpg and .verify/out/report.json; server log .verify/server.log
env       VERIFY_PORT (3190), VERIFY_GPU=1 (draw WebGL on the graphics card), FFMPEG_PATH`;

const args = process.argv.slice(2), has = (f) => args.includes(f), wanted = args.filter((a) => !a.startsWith("--"));
const unknown = [...wanted.filter((w) => !FEATURES[w]), ...args.filter((a) => a.startsWith("--") && !["--build", "--keep", "--doctor", "--down", "--help"].includes(a))];
if (has("--help") || unknown.length) { console.log(unknown.length ? `unknown: ${unknown.join(", ")}\n\n${HELP}` : HELP); process.exit(unknown.length ? 2 : 0); }
if (has("--down")) { await down(); process.exit(0); }

/** First start, as a person would do it after installing: an admin, four libraries, a second user. */
async function setUp(browser) {
  const r = await fetch(`${BASE}/api/setup/complete`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...ADMIN, locale: "en" }) });
  ok(r.ok, `first start answered ${r.status}`);
  const me = await signIn(browser, ADMIN), libraries = {};
  for (const [type, name, folder] of [["movie", "V Films", "films"], ["tvshow", "V Shows", "tv"], ["photo", "V Photos", "photos"], ["music", "V Music", "music"]]) {
    const { status, body } = await me.api("/api/libraries", { method: "POST", data: { name, type, folderPaths: [path.join(WORK, "library", folder)] } });
    ok(status === 201, `adding ${name} answered ${status}`);
    libraries[type] = body.id;
    await me.scan(body.id);
  }
  ok((await me.api("/api/users", { method: "POST", data: { ...VIEWER, isAdmin: false } })).status < 300, "adding a second user failed");
  const films = await me.get("/api/movies?limit=100"), shows = await me.get("/api/tv?limit=100");
  const show = shows.find((s) => s.title === EXPECT.show);
  ok(show, "the show is not in the library after the scan");
  return {
    browser, me, viewer: await signIn(browser, VIEWER), libraries, show,
    episodes: (await me.get(`/api/tv/${show.id}`)).seasons.flatMap((s) => s.episodes),
    film: (t) => { const f = (films.movies ?? films.items ?? films).find((m) => m.title === t); ok(f, `"${t}" is not in the library`); return f; },
  };
}

if (has("--build")) build();
const ill = await doctor();
if (ill.length) { console.error(`cannot drive this checkout:\n- ${ill.join("\n- ")}`); process.exit(2); }
if (has("--doctor")) { console.log("ready"); process.exit(0); }

const results = [];
let browser, code = 0;
try {
  await up();
  browser = await launch();
  const world = await setUp(browser);
  for (const feature of Object.keys(FEATURES).filter((f) => !wanted.length || wanted.includes(f))) {
    for (const [name, run, known] of FEATURES[feature]) {
      const from = Date.now();
      world.me.errors.length = 0;
      let error = null;
      try {
        await run(world);
        ok(!world.me.errors.length, `the page or the server failed on the way: ${[...new Set(world.me.errors)].join("; ")}`);
      } catch (e) {
        error = e.message.split("\n").slice(0, 3).join(" ");
        await world.me.shot(`FAILED-${feature}-${name.replace(/\W+/g, "-").slice(0, 50)}`).catch(() => {});
      }
      // A known bug fails without turning the run red, but only with the error it is known for; once it passes, its mark has to go
      const state = !error ? (known ? "fixed?" : "pass") : known && error.includes(known.error) ? "known" : "FAIL";
      if (state === "FAIL" || state === "fixed?") code = 1;
      results.push({ feature, name, state, seconds: (Date.now() - from) / 1000, error, bug: known?.bug });
      console.log(`${state.padEnd(6)} ${feature}: ${name} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
      if (error) console.log(`       ${error}${state === "known" ? `\n       docs/bugs.md: ${known.bug}` : ""}`);
      if (process.env.GITHUB_ACTIONS && (state === "FAIL" || state === "fixed?")) console.log(`::error title=${`${feature}: ${name}`.replace(/:/g, "%3A").replace(/,/g, "%2C")}::${(error ?? "a known bug seems fixed: remove its mark").replace(/%/g, "%25").replace(/\n/g, "%0A")}`);
      if (state === "fixed?") console.log(`       this known bug no longer happens: remove its mark in checks/ and its entry in docs/bugs.md ("${known.bug}")`);
      await world.me.page.goto("about:blank");
    }
  }
  const n = (s) => results.filter((r) => r.state === s).length;
  console.log(`\n${n("pass")} passed, ${n("FAIL")} failed, ${n("known")} known bugs${n("fixed?") ? `, ${n("fixed?")} known bugs that seem fixed` : ""}`);
} catch (e) {
  code = 2;
  console.error(`could not drive the app: ${e.message}\nserver log: ${LOG}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::error title=could not drive the app::${e.message.slice(0, 1500).replace(/%/g, "%25").replace(/\n/g, "%0A")}`);
} finally {
  await browser?.close();
  if (has("--keep")) console.log(`still running: ${BASE} (${ADMIN.username} / ${ADMIN.password}); stop with --down`);
  else await down();
  fs.mkdirSync(path.join(WORK, "out"), { recursive: true });
  fs.writeFileSync(path.join(WORK, "out/report.json"), JSON.stringify(results, null, 2));
}
process.exit(code);
