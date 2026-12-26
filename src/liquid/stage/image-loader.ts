import type { ImageJob, ImageResult } from "./image-worker";

interface Pending {
  job: ImageJob;
  priority: number;
  done: (r: ImageResult) => void;
  sent: boolean;
}

/** Priority queue in front of the decode worker: a fast scroll never waits behind rows already gone. */
export class ImageLoader {
  private worker: Worker | null = null;
  private seq = 1;
  private readonly pending = new Map<number, Pending>();
  private inFlight = 0;

  constructor(private readonly parallel = 10) {}

  private boot(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL("./image-worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<ImageResult>) => {
        const p = this.pending.get(e.data.id);
        this.inFlight--;
        if (p) {
          this.pending.delete(e.data.id);
          p.done(e.data);
        } else e.data.bitmap?.close();
        this.pump();
      };
    }
    return this.worker;
  }

  /** Lower priority number = sooner. Returns a handle for `cancel` / `reprioritise`. */
  load(job: Omit<ImageJob, "id">, priority: number, done: (r: ImageResult) => void): number {
    const id = this.seq++;
    this.pending.set(id, { job: { ...job, url: new URL(job.url, location.href).href, id }, priority, done, sent: false });
    queueMicrotask(this.pump);
    return id;
  }

  reprioritise(id: number, priority: number) {
    const p = this.pending.get(id);
    if (p) p.priority = priority;
  }

  cancel(id: number) {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    if (p.sent) this.worker?.postMessage({ cancel: id }); // the worker still answers, which releases the slot
  }

  private readonly pump = () => {
    while (this.inFlight < this.parallel) {
      let best: Pending | null = null;
      for (const p of this.pending.values()) if (!p.sent && (!best || p.priority < best.priority)) best = p;
      if (!best) return;
      best.sent = true;
      this.inFlight++;
      this.boot().postMessage(best.job);
    }
  };

  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.pending.clear();
    this.inFlight = 0;
  }
}
