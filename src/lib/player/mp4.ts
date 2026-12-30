/** Just enough MP4 to know what codecs a stream carries: SourceBuffers want to be told before the first byte. */

const name = (d: DataView, at: number) => String.fromCharCode(d.getUint8(at), d.getUint8(at + 1), d.getUint8(at + 2), d.getUint8(at + 3));
const hex = (n: number) => n.toString(16).padStart(2, "0");

function* boxes(d: DataView, from: number, to: number): Generator<{ type: string; start: number; end: number }> {
  let at = from;
  while (at + 8 <= to) {
    const size = d.getUint32(at);
    const end = size === 0 ? to : at + size;
    if (size === 1 || size < 8 && size !== 0 || end > to) return;
    yield { type: name(d, at + 4), start: at + 8, end };
    at = end;
  }
}

function child(d: DataView, box: { start: number; end: number }, ...path: string[]): { start: number; end: number } | null {
  let here: { start: number; end: number } | null = box;
  for (const type of path) {
    let found: { start: number; end: number } | null = null;
    for (const b of boxes(d, here.start, here.end)) if (b.type === type) { found = b; break; }
    if (!found) return null;
    here = found;
  }
  return here;
}

/** Length of an MPEG-4 descriptor: 7 bits per byte. */
function descriptor(d: DataView, at: number): { tag: number; body: number } {
  let p = at + 1;
  while (d.getUint8(p) & 0x80) p++;
  return { tag: d.getUint8(at), body: p + 1 };
}

function codec(d: DataView, type: string, entry: { start: number; end: number }, video: boolean): string | null {
  const inner = { start: entry.start + (video ? 78 : 28), end: entry.end };
  const box = (t: string) => child(d, inner, t);
  if (type === "avc1" || type === "avc3") {
    const c = box("avcC");
    return c && `${type}.${hex(d.getUint8(c.start + 1))}${hex(d.getUint8(c.start + 2))}${hex(d.getUint8(c.start + 3))}`;
  }
  if (type === "hvc1" || type === "hev1") {
    const c = box("hvcC");
    if (!c) return null;
    const p = d.getUint8(c.start + 1);
    let compat = d.getUint32(c.start + 2);
    let flipped = 0;
    for (let i = 0; i < 32; i++, compat >>>= 1) flipped = ((flipped << 1) | (compat & 1)) >>> 0;
    const constraints: string[] = [];
    for (let i = 0; i < 6; i++) constraints.push(d.getUint8(c.start + 6 + i).toString(16).toUpperCase());
    while (constraints.length && constraints.at(-1) === "0") constraints.pop();
    return [type, `${["", "A", "B", "C"][p >> 6]}${p & 31}`, flipped.toString(16).toUpperCase(), `${p & 32 ? "H" : "L"}${d.getUint8(c.start + 12)}`, ...constraints].join(".");
  }
  if (type === "av01") {
    const c = box("av1C");
    if (!c) return null;
    const a = d.getUint8(c.start + 1), b = d.getUint8(c.start + 2);
    const depth = b & 64 ? (a >> 5 === 2 && b & 32 ? 12 : 10) : 8;
    return `av01.${a >> 5}.${String(a & 31).padStart(2, "0")}${b & 128 ? "H" : "M"}.${String(depth).padStart(2, "0")}`;
  }
  if (type === "vp09" || type === "vp08") {
    const c = box("vpcC");
    if (!c) return type === "vp08" ? "vp8" : null;
    const two = (n: number) => String(n).padStart(2, "0");
    return `${type}.${two(d.getUint8(c.start + 4))}.${two(d.getUint8(c.start + 5))}.${two(d.getUint8(c.start + 6) >> 4)}`;
  }
  if (type === "mp4a") {
    const c = box("esds");
    if (!c) return "mp4a.40.2";
    let at = c.start + 4;
    const es = descriptor(d, at);
    if (es.tag === 3) {
      const flags = d.getUint8(es.body + 2);
      at = es.body + 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x20 ? 2 : 0);
      const config = descriptor(d, at);
      const object = d.getUint8(config.body);
      if (object !== 0x40) return `mp4a.${hex(object).toUpperCase()}`;
      const info = descriptor(d, config.body + 13);
      const kind = info.tag === 5 ? d.getUint8(info.body) >> 3 : 2;
      return `mp4a.40.${kind || 2}`;
    }
    return "mp4a.40.2";
  }
  return { "ac-3": "ac-3", "ec-3": "ec-3", fLaC: "flac", Opus: "opus", ".mp3": "mp3" }[type] ?? null;
}

/** Length of everything up to and including `moov`, 0 while it is not all there. */
export function initLength(bytes: Uint8Array): number {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  while (at + 8 <= bytes.length) {
    const size = d.getUint32(at);
    if (size < 8) return 0;
    if (name(d, at + 4) === "moov") return at + size <= bytes.length ? at + size : 0;
    at += size;
  }
  return 0;
}

/**
 * Writes a duration into the header, in place. ffmpeg cannot know it when it
 * writes to a pipe and leaves it at zero, which Chrome takes for a live
 * broadcast: it then decodes on one thread, to have each picture out as early
 * as possible, and falls behind on anything demanding.
 */
export function stampDuration(init: Uint8Array, seconds: number) {
  const d = new DataView(init.buffer, init.byteOffset, init.byteLength);
  const head = child(d, { start: 0, end: init.length }, "moov", "mvhd");
  if (!head) return;
  const long = d.getUint8(head.start) === 1;
  const scale = d.getUint32(head.start + (long ? 20 : 12));
  const ticks = Math.round(seconds * scale);
  if (long) d.setBigUint64(head.start + 24, BigInt(ticks));
  else d.setUint32(head.start + 16, Math.min(ticks, 0xfffffffe));
}

/** `video/mp4; codecs="…"` of an initialization segment. */
export function mimeOfInit(init: Uint8Array): string {
  const d = new DataView(init.buffer, init.byteOffset, init.byteLength);
  const all = { start: 0, end: init.length };
  const codecs: string[] = [];
  const moov = child(d, all, "moov");
  if (moov)
    for (const trak of boxes(d, moov.start, moov.end)) {
      if (trak.type !== "trak") continue;
      const handler = child(d, trak, "mdia", "hdlr");
      const stsd = child(d, trak, "mdia", "minf", "stbl", "stsd");
      if (!handler || !stsd) continue;
      const video = name(d, handler.start + 8) === "vide";
      for (const entry of boxes(d, stsd.start + 8, stsd.end)) {
        const c = codec(d, entry.type, entry, video);
        codecs.push(c ?? entry.type);
        break;
      }
    }
  return `video/mp4; codecs="${codecs.join(",")}"`;
}

/** Time of the first picture in the first fragment, in seconds as written; null = not all there yet, or no picture. */
export function firstPicture(bytes: Uint8Array): number | null {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const all = { start: 0, end: bytes.length };
  const moov = child(d, all, "moov");
  const moof = child(d, all, "moof");
  if (!moov || !moof) return null;
  for (const trak of boxes(d, moov.start, moov.end)) {
    if (trak.type !== "trak") continue;
    const handler = child(d, trak, "mdia", "hdlr");
    const head = child(d, trak, "tkhd");
    const media = child(d, trak, "mdia", "mdhd");
    if (!handler || !head || !media || name(d, handler.start + 8) !== "vide") continue;
    const id = d.getUint32(head.start + (d.getUint8(head.start) ? 20 : 12));
    const scale = d.getUint32(media.start + (d.getUint8(media.start) ? 20 : 12));
    for (const traf of boxes(d, moof.start, moof.end)) {
      if (traf.type !== "traf") continue;
      const tfhd = child(d, traf, "tfhd"), tfdt = child(d, traf, "tfdt"), trun = child(d, traf, "trun");
      if (!tfhd || !tfdt || !trun || d.getUint32(tfhd.start + 4) !== id) continue;
      const decoded = d.getUint8(tfdt.start) ? Number(d.getBigUint64(tfdt.start + 4)) : d.getUint32(tfdt.start + 4);
      const flags = d.getUint32(trun.start) & 0xffffff;
      const sample = trun.start + 8 + (flags & 1 ? 4 : 0) + (flags & 4 ? 4 : 0);
      const shift = flags & 0x800 ? d.getInt32(sample + (flags & 0x100 ? 4 : 0) + (flags & 0x200 ? 4 : 0) + (flags & 0x400 ? 4 : 0)) : 0;
      return (decoded + shift) / scale;
    }
  }
  return null;
}
