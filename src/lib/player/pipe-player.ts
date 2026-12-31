import { PIPE_OFFSET } from "@/lib/playback/types";
import { firstPicture, initLength, mimeOfInit, stampDuration } from "./mp4";

/**
 * Plays a pipe (lib/playback/pipe.ts) in a <video>. Outside, the element is an
 * ordinary one: its times are the times of the film and setting `currentTime`
 * is how to jump. In here, a time without data opens the pipe again from there.
 */

const AHEAD = 90; // seconds to have in store
const BEHIND = 60;
const NEAR = 6; // the pipe will be there sooner than a new one
const QUEUE = 2 * 1024 * 1024;

export interface PipePlayerOptions {
  url: (start: number) => string;
  duration: number;
  onFail: (kind: "media" | "network", message: string) => void;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class PipePlayer {
  private media = new MediaSource();
  private objectUrl = URL.createObjectURL(this.media);
  private buffer: SourceBuffer | null = null;
  private mime = "";
  private run = 0; // counts pipes; an older one stops when it sees a newer
  private abort: AbortController | null = null;
  private active = false;
  private from = 0;
  /** How far the pipe has got. Where it began may be thrown out by then. */
  private head = 0;
  private landed = false;
  private failures = 0;
  private openedAt = 0;
  private later: ReturnType<typeof setTimeout> | undefined;
  private timer: ReturnType<typeof setInterval>;
  private dead = false;
  /** Where to pick up after a reload: left alone the decoder waits for the next key frame, with the sound going on. */
  private resume: number | null = null;
  /** The next jump, to this time, may end on the key frame before it. */
  rough: number | null = null;

  constructor(
    private video: HTMLVideoElement,
    private o: PipePlayerOptions,
    at: number,
  ) {
    this.media.addEventListener(
      "sourceopen",
      () => {
        if (this.dead) return;
        if (o.duration > 0) this.media.duration = o.duration;
        this.open(at);
      },
      { once: true },
    );
    video.addEventListener("seeking", this.check);
    video.addEventListener("timeupdate", this.check);
    this.timer = setInterval(this.check, 500);
    video.src = this.objectUrl;
    if (at > 0) video.currentTime = at;
  }

  destroy() {
    this.dead = true;
    this.run++;
    this.abort?.abort();
    clearTimeout(this.later);
    clearInterval(this.timer);
    this.video.removeEventListener("seeking", this.check);
    this.video.removeEventListener("timeupdate", this.check);
    URL.revokeObjectURL(this.objectUrl);
  }

  /** Another sound track or size: what is in store is of no use any more. */
  async reload(url: PipePlayerOptions["url"]) {
    this.o.url = url;
    this.run++;
    this.abort?.abort();
    this.active = false;
    const at = this.video.currentTime;
    const run = this.run;
    if (this.buffer) {
      await this.settled();
      if (run !== this.run) return;
      try {
        if (this.media.readyState === "open") this.buffer.abort();
        this.buffer.remove(0, Infinity);
        await this.settled();
      } catch {
        // being closed
      }
    }
    if (run !== this.run) return;
    this.resume = at;
    this.open(at);
  }

  private range(t: number): [number, number] | null {
    const b = this.buffer?.buffered;
    for (let i = 0; b && i < b.length; i++) if (t >= b.start(i) - 0.1 && t < b.end(i)) return [b.start(i), b.end(i)];
    return null;
  }

  private advance(): number {
    return (this.head = this.range(this.head - 0.05)?.[1] ?? this.head);
  }

  has(t: number): boolean {
    return this.range(t) !== null;
  }

  private settled(): Promise<void> {
    const b = this.buffer;
    return !b?.updating ? Promise.resolve() : new Promise((r) => b.addEventListener("updateend", () => r(), { once: true }));
  }

  /** Is there data at the current time, or on its way? If not, get it. */
  private check = () => {
    if (this.dead || !this.buffer) return;
    const { video } = this;
    const t = video.currentTime;
    const here = this.range(t);
    const head = this.advance();

    // a picture that starts a moment after the sound, or a hole in the file
    if (!here && !(this.active && !this.landed)) {
      const b = this.buffer.buffered;
      for (let i = 0; i < b.length; i++)
        if (b.start(i) > t && b.start(i) - t < 1) {
          video.currentTime = b.start(i) + 0.01;
          return;
        }
    }

    const end = here?.[1] ?? t;
    if (this.active && (here ? Math.abs(head - end) < 0.5 : t >= this.from - 0.5 && t - head < NEAR)) return;
    if (end - t > 20 || (this.o.duration > 0 && end > this.o.duration - 0.5) || (this.media.readyState === "ended" && here)) return;
    // a finger that keeps moving opens one pipe, not twenty
    clearTimeout(this.later);
    const wait = 180 - (performance.now() - this.openedAt);
    if (wait > 0) this.later = setTimeout(this.check, wait);
    else this.open(end);
  };

  private open(from: number) {
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    const run = ++this.run;
    this.from = this.head = Math.max(0, from);
    this.active = true;
    this.landed = false;
    this.openedAt = performance.now();
    void this.pump(run, abort).catch(async (error: unknown) => {
      if (run !== this.run) return;
      this.active = false;
      if (error instanceof DOMException && error.name !== "AbortError" && error.name !== "NetworkError") return this.o.onFail("media", error.message);
      if (++this.failures > 6) return this.o.onFail("network", String(error));
      await sleep(500 * this.failures);
      if (run === this.run) this.open(this.range(this.video.currentTime)?.[1] ?? this.video.currentTime);
    });
  }

  private async pump(run: number, abort: AbortController) {
    const response = await fetch(this.o.url(this.from), { signal: abort.signal });
    if (run !== this.run) return;
    if (!response.ok || !response.body) {
      if (response.status >= 500 && response.status !== 503) {
        this.active = false;
        this.run++;
        return this.o.onFail("media", (await response.json().catch(() => null))?.error ?? `HTTP ${response.status}`);
      }
      throw new Error(`HTTP ${response.status}`);
    }
    const reader = response.body.getReader();
    let head = new Uint8Array(0);
    let queue: Uint8Array[] = [];
    let queued = 0;

    const flush = async () => {
      if (!queued) return;
      const all = new Uint8Array(queued);
      let at = 0;
      for (const part of queue) {
        all.set(part, at);
        at += part.length;
      }
      queue = [];
      queued = 0;
      await this.append(all, run);
    };

    // The first bytes say what is in it
    for (;;) {
      const { done, value } = await reader.read();
      if (run !== this.run) return;
      if (done) throw new Error("empty stream");
      const more = new Uint8Array(head.length + value.length);
      more.set(head);
      more.set(value, head.length);
      head = more;
      const n = initLength(head);
      if (!n) continue;
      const mime = mimeOfInit(head.subarray(0, n));
      stampDuration(head.subarray(0, n), this.o.duration || 36_000);
      await this.prepare(mime);
      if (run !== this.run) return;
      queue.push(head);
      queued = head.length;
      const first = firstPicture(head);
      if (first !== null) {
        // Copied video starts at the key frame before; the rest of the way there would have to be decoded unseen
        const start = first - PIPE_OFFSET, { video } = this;
        if (this.rough !== null && video.seeking && Math.abs(video.currentTime - this.rough) < 0.1 && start < this.rough && this.rough - start < 20) {
          this.from = this.head = start;
          video.currentTime = start + 0.001;
        }
      }
      this.rough = null;
      break;
    }

    let writing: Promise<void> = flush().then(() => this.land(run));
    let broken: unknown = null;
    writing.catch((e) => (broken = e));
    let ready = false; // the last append is through
    void writing.then(() => (ready = true), () => {});
    for (;;) {
      if (broken) throw broken;
      if (run !== this.run) return;
      const here = this.range(this.video.currentTime);
      if (here && here[1] - this.video.currentTime > AHEAD) {
        await sleep(300);
        continue;
      }
      const { done, value } = await reader.read();
      if (run !== this.run) return;
      if (value) {
        queue.push(value);
        queued += value.length;
      }
      if (ready || done || queued > QUEUE) {
        await writing;
        if (run !== this.run) return;
        ready = false;
        writing = flush().then(() => this.land(run));
        writing.then(() => (ready = true), (e) => (broken = e));
      }
      if (done) break;
    }
    await writing;
    if (run !== this.run) return;
    this.active = false;
    const end = this.advance();
    if (this.o.duration > 0 && end < this.o.duration - 5 && end > this.from + 1) return this.open(end); // it broke off
    this.o.duration = Math.max(end, 0.1); // no more to come, whatever the library says
    if (this.media.readyState === "open") this.media.endOfStream();
  }

  private async prepare(mime: string) {
    if (!this.buffer) {
      if (!MediaSource.isTypeSupported(mime)) throw new DOMException(`not supported: ${mime}`, "NotSupportedError");
      this.buffer = this.media.addSourceBuffer(mime);
      this.buffer.timestampOffset = -PIPE_OFFSET;
      this.mime = mime;
      return;
    }
    await this.settled();
    if (this.media.readyState === "open") this.buffer.abort(); // half a fragment of the pipe before
    if (mime !== this.mime) {
      this.buffer.changeType(mime);
      this.mime = mime;
    }
    this.buffer.timestampOffset = -PIPE_OFFSET;
  }

  private async append(bytes: Uint8Array<ArrayBuffer>, run: number) {
    for (;;) {
      await this.settled();
      if (run !== this.run || !this.buffer) return;
      if (this.video.error) throw new DOMException(this.video.error.message, "EncodingError");
      try {
        this.buffer.appendBuffer(bytes);
        await this.settled();
        return;
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== "QuotaExceededError") throw error;
        // Full. The browser has already thrown out what it can spare behind. Removing more by hand takes whole
        // groups of frames, the one being played with them, so only what is well out of the way goes.
        const t = this.video.currentTime;
        const b = this.buffer.buffered;
        const here = this.range(t);
        const other = Array.from({ length: b.length }, (_, i) => [b.start(i), b.end(i)] as const).find(([s, e]) => !here || e < here[0] || s > here[1]);
        if (other && here) this.buffer.remove(other[0], other[1]);
        else if (b.length && b.start(0) < t - 45) this.buffer.remove(b.start(0), t - 35);
        else await sleep(250);
      }
    }
  }

  private land(run: number) {
    if (run !== this.run || !this.buffer) return;
    const { video } = this;
    const here = this.range(this.from) ?? this.range(this.from + 1);
    if (here && !this.landed) this.head = Math.max(this.head, here[1]);
    this.advance();
    if (here && !this.landed) {
      this.landed = true;
      this.failures = 0;
      if (this.resume !== null && Math.abs(video.currentTime - this.resume) < 5) video.currentTime = this.resume;
      this.resume = null;
    }
    const b = this.buffer.buffered;
    if (b.length && !this.buffer.updating && video.currentTime - b.start(0) > BEHIND * 2 && this.range(video.currentTime)?.[0] === b.start(0)) this.buffer.remove(b.start(0), video.currentTime - BEHIND);
  }
}
