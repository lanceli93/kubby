// node scripts/vendor-jassub.mjs   after changing the version of jassub.
// Its worker loads its WebAssembly glue by an address it is told at run time;
// Turbopack turns that import into an error. So the worker is bundled here and
// served as it is, with the files it asks for next to it.
import { build } from "esbuild";
import fs from "node:fs";

const from = "node_modules/jassub/", to = "public/vendor/jassub/";
fs.rmSync(to, { recursive: true, force: true });
fs.mkdirSync(to, { recursive: true });
await build({ entryPoints: [`${from}dist/worker/worker.js`], outfile: `${to}worker.js`, bundle: true, format: "esm", minify: true, target: "es2022", legalComments: "none" });
for (const f of ["jassub-worker.js", "jassub-worker.wasm", "jassub-worker-modern.js", "jassub-worker-modern.wasm"]) fs.copyFileSync(`${from}dist/wasm/${f}`, to + f);
fs.copyFileSync(`${from}LICENSE`, `${to}LICENSE`);
fs.writeFileSync(`${to}VERSION`, JSON.parse(fs.readFileSync(`${from}package.json`, "utf-8")).version + "\n");
