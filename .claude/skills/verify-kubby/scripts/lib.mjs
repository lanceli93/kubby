// A signed-in browser and the few things checks ask of it.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { BASE, WORK } from "./server.mjs";

const OUT = path.join(WORK, "out");

/** Headless Chromium. GPU flags for a machine that has one; without them WebGL runs on the CPU, slower. */
export const launch = () => chromium.launch({
  channel: "chromium",
  args: ["--autoplay-policy=no-user-gesture-required", ...(process.env.VERIFY_GPU ? ["--use-gl=angle", "--use-angle=gl-egl", "--ignore-gpu-blocklist"] : ["--enable-unsafe-swiftshader"])],
});

export function ok(value, message) {
  if (!value) throw new Error(message);
}
export function same(actual, expected, what) {
  const [a, e] = [actual, expected].map((v) => JSON.stringify(v));
  if (a !== e) throw new Error(`${what}: expected ${e}, got ${a}`);
}

/** One person using Kubby: a browser context signed in through the login page. */
export async function signIn(browser, user) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: "en-US", baseURL: BASE });
  // Sound may play from an element outside the page; keep hold of whatever starts
  await context.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    window.__playing = new Set();
    HTMLMediaElement.prototype.play = function () { window.__playing.add(this); return play.call(this); };
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.locator("input").nth(0).fill(user.username);
  await page.locator("input").nth(1).fill(user.password);
  await page.keyboard.press("Enter");
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  return new Person(context, page);
}

export class Person {
  errors = [];
  constructor(context, page) {
    this.context = context;
    this.page = page;
    page.on("pageerror", (e) => this.errors.push(`page error: ${e.message.slice(0, 200)}`));
    page.on("response", (r) => { if (r.status() >= 500) this.errors.push(`${r.status()} ${r.url().replace(BASE, "")}`); });
  }

  async api(url, { method = "GET", data } = {}) {
    const r = await this.context.request.fetch(url, { method, data });
    const text = await r.text();
    let body = text;
    try { body = JSON.parse(text); } catch {}
    return { status: r.status(), body };
  }
  async get(url) {
    const { status, body } = await this.api(url);
    ok(status === 200, `GET ${url} answered ${status}`);
    return body;
  }

  /** Scans a library to the end. A scan that breaks off still answers 200, with the error in its last line. */
  async scan(id, skipped = 0) {
    const text = String((await this.api(`/api/libraries/${id}/scan`, { method: "POST" })).body);
    const last = JSON.parse(text.trim().split("\n\n").at(-1).replace(/^data: /, ""));
    ok(last.done && last.skippedCount === skipped, `the scan did not go through: ${JSON.stringify(last)}`);
  }

  /** Waits until fn, run again and again, gives something truthy; says what it saw last when it does not. */
  async until(fn, what, seconds = 20) {
    const end = Date.now() + seconds * 1000;
    let last;
    for (;;) {
      try { last = await fn(); if (last) return last; } catch (e) { last = e.message.split("\n")[0]; }
      if (Date.now() > end) throw new Error(`${what} (waited ${seconds} s, last: ${JSON.stringify(last)})`);
      await this.page.waitForTimeout(150);
    }
  }

  async shot(name) {
    fs.mkdirSync(OUT, { recursive: true });
    await this.page.screenshot({ path: path.join(OUT, `${name}.jpg`), type: "jpeg", quality: 75 });
  }

  /** The video on the page: its clock, and what is really painted (a black frame has light near 0). */
  video() {
    return this.page.evaluate(() => {
      const v = document.querySelector("video");
      if (!v) return null;
      const c = Object.assign(document.createElement("canvas"), { width: 32, height: 18 }), g = c.getContext("2d");
      g.drawImage(v, 0, 0, 32, 18);
      const d = g.getImageData(0, 0, 32, 18).data;
      let light = 0, print = 0;
      for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; light += l / 576; print = (print * 31 + Math.round(l)) >>> 0; }
      return { time: v.currentTime, light: Math.round(light), print, paused: v.paused, width: v.videoWidth, error: v.error?.message ?? null };
    });
  }

  /** The proof that a video plays: the clock runs, the picture is not black, and the picture changes. */
  async plays(what) {
    const first = await this.until(async () => { const v = await this.video(); return v && v.width > 0 && !v.paused && v.light > 8 && v.time > 0 ? v : null; }, `${what}: no picture`);
    const later = await this.until(async () => { const v = await this.video(); return v && v.time > first.time + 0.8 && v.light > 8 && v.print !== first.print ? v : null; }, `${what}: the picture does not move`);
    return later;
  }
}
