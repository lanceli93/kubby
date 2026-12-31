import fs from "fs";
import os from "os";
import path from "path";
import { getTranscodeCacheDir } from "@/lib/paths";
import { isNvdecSupported, type EncoderConfig } from "./hw-accel";

// Everything between decoder and H.264 encoder: size, bit depth, HDR → SDR, interlacing.

export interface FilterInput {
  encoder: EncoderConfig;
  codec: string | null;
  /** of the source, 0 = unknown */
  width: number;
  /** wanted, 0 = as large as sensible */
  maxWidth: number;
  hdr: string | null;
  chroma?: string;
}

/** A width the machine can encode in real time and an H.264 decoder accepts. */
export function outputWidth({ encoder, width, maxWidth, hdr }: FilterInput): number {
  const cores = os.cpus().length;
  const limit = hdr ? (cores <= 4 ? 1280 : 1920) : encoder.isHardware ? 3840 : cores <= 2 ? 1280 : 1920;
  return Math.min(limit, maxWidth || limit, width || limit);
}

/** SMPTE 2084 / HLG in BT.2020 → BT.709, as a .cube file: works in every ffmpeg build and is far cheaper than tone mapping in floats. */
function lut(kind: "pq" | "hlg"): string {
  const file = path.join(getTranscodeCacheDir(), `${kind}-709-v1.cube`);
  if (fs.existsSync(file)) return file;
  const N = 33;
  const [m1, m2, c1, c2, c3] = [2610 / 16384, 2523 / 32, 3424 / 4096, 2413 / 128, 2392 / 128];
  // light in units of 100 nits
  const pq = (e: number) => {
    const p = Math.pow(e, 1 / m2);
    return 100 * Math.pow(Math.max(p - c1, 0) / (c2 - c3 * p), 1 / m1);
  };
  const hlg = (e: number) => (e <= 0.5 ? (e * e) / 3 : (Math.exp((e - 0.55991073) / 0.17883277) + 0.28466892) / 12);
  const hable = (x: number) => (x * (0.15 * x + 0.05) + 0.004) / (x * (0.15 * x + 0.5) + 0.06) - 0.02 / 0.3;
  const WHITE = hable(20);
  const TO_709 = [
    [1.6605, -0.5876, -0.0728],
    [-0.1246, 1.1329, -0.0083],
    [-0.0182, -0.1006, 1.1187],
  ];
  const light = (e: number[]) => {
    if (kind === "pq") return e.map(pq);
    const scene = e.map(hlg);
    const y = 0.2627 * scene[0] + 0.678 * scene[1] + 0.0593 * scene[2];
    return scene.map((v) => 10 * v * Math.pow(y, 0.2)); // a 1000 nit display
  };
  const lines = [`LUT_3D_SIZE ${N}`];
  for (let b = 0; b < N; b++)
    for (let g = 0; g < N; g++)
      for (let r = 0; r < N; r++) {
        const l = light([r, g, b].map((v) => v / (N - 1)));
        const top = Math.max(...l, 1e-6);
        const k = hable(top * 2) / WHITE / top; // on the brightest channel, so hues stay
        lines.push(TO_709.map((row) => Math.pow(Math.min(1, Math.max(0, k * (row[0] * l[0] + row[1] * l[1] + row[2] * l[2]))), 1 / 2.4).toFixed(5)).join(" "));
      }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}`;
  fs.writeFileSync(tmp, lines.join("\n") + "\n");
  fs.renameSync(tmp, file);
  return file;
}

/** A path inside a filter graph: `C:\x` needs its colon escaped twice. */
const inGraph = (file: string) => `'${file.replace(/\\/g, "/").replace(/:/g, "\\:")}'`;

export function toSdr(hdr: string, format: string): string[] {
  return [
    "scale=in_color_matrix=bt2020:flags=fast_bilinear",
    "format=gbrp10le",
    `lut3d=file=${inGraph(lut(hdr === "HLG" ? "hlg" : "pq"))}`,
    "scale=out_color_matrix=bt709:out_range=tv:flags=fast_bilinear",
    `format=${format}`,
  ];
}

/** `input` goes before -i, `filters` into -vf. */
export function videoPath(f: FilterInput): { input: string[]; filters: string; color: string[]; width: number } {
  const width = outputWidth(f);
  const codec = (f.codec ?? "").toLowerCase();
  const interlaced = codec === "mpeg2video" || codec === "vc1";
  const scale = !f.width || width < f.width;
  const color = f.hdr ? ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"] : [];

  // NVDEC has no 4:2:2, and 4:4:4 only for HEVC
  if (f.encoder.hwaccel === "cuda" && isNvdecSupported(codec) && (f.chroma ?? "420") === "420") {
    const size = scale ? `w='min(${width},iw)':h=-2:` : "";
    return {
      input: ["-hwaccel", "cuda", "-hwaccel_output_format", "cuda"],
      filters: [
        ...(interlaced ? ["yadif_cuda=deint=interlaced"] : []),
        ...(f.hdr ? [`scale_cuda=${size}format=p010le`, "hwdownload", "format=p010le", ...toSdr(f.hdr, "yuv420p")] : [`scale_cuda=${size}format=yuv420p`]),
      ].join(","),
      color,
      width,
    };
  }
  return {
    // decoding only, on whatever the machine has; ffmpeg goes on without it if there is nothing
    input: isNvdecSupported(codec) && process.platform !== "linux" ? ["-hwaccel", "auto"] : [],
    filters: [
      ...(interlaced ? ["yadif=deint=interlaced"] : []),
      ...(scale ? [`scale=w='min(${width},iw)':h=-2:flags=fast_bilinear`] : []),
      ...(f.hdr ? toSdr(f.hdr, "yuv420p") : ["format=yuv420p"]),
    ].join(","),
    color,
    width,
  };
}
