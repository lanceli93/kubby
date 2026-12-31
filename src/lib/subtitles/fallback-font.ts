import fs from "fs";
import os from "os";
import path from "path";

/**
 * For styled subtitles whose font is not in the file: one with Chinese,
 * Japanese and Latin in it that this computer already has. Nothing is shipped
 * (they are 10-20 MB) and nothing is fetched from elsewhere.
 */
const CANDIDATES: Record<string, string[]> = {
  win32: ["msyh.ttc", "msyh.ttf", "Deng.ttf", "simhei.ttf", "simsun.ttc", "arial.ttf"].flatMap((f) => [
    path.join(process.env.WINDIR || "C:\\Windows", "Fonts", f),
    path.join(os.homedir(), "AppData", "Local", "Microsoft", "Windows", "Fonts", f),
  ]),
  darwin: ["/System/Library/Fonts/Hiragino Sans GB.ttc", "/System/Library/Fonts/STHeiti Medium.ttc", "/System/Library/Fonts/Supplemental/Arial Unicode.ttf", "/Library/Fonts/Arial Unicode.ttf", "/System/Library/Fonts/Helvetica.ttc"],
  linux: [
    ...["opentype/noto", "google-noto-cjk", "noto-cjk", "google-noto-sans-cjk-fonts"].map((d) => `/usr/share/fonts/${d}/NotoSansCJK-Regular.ttc`),
    "/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
    "/usr/share/fonts/wqy-microhei/wqy-microhei.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  ],
};

/** The family names (name table, id 1: what libass goes by) of all faces in a font file. */
function families(file: string): string[] {
  const fd = fs.openSync(file, "r");
  try {
    const read = (at: number, length: number) => {
      const b = Buffer.alloc(length);
      fs.readSync(fd, b, 0, length, at);
      return b;
    };
    const head = read(0, 12);
    const faces = head.toString("latin1", 0, 4) === "ttcf" ? Array.from({ length: Math.min(32, head.readUInt32BE(8)) }, (_, i) => read(12 + i * 4, 4).readUInt32BE(0)) : [0];
    return faces.flatMap((face) => {
      const tables = read(face + 12, read(face + 4, 2).readUInt16BE(0) * 16);
      for (let t = 0; t < tables.length; t += 16) {
        if (tables.toString("latin1", t, t + 4) !== "name") continue;
        const names = read(tables.readUInt32BE(t + 8), tables.readUInt32BE(t + 12));
        const text = names.readUInt16BE(4);
        for (let i = 0; i < names.readUInt16BE(2); i++) {
          const r = 6 + i * 12;
          // Windows, Unicode, English
          if (names.readUInt16BE(r) !== 3 || names.readUInt16BE(r + 4) !== 0x409 || names.readUInt16BE(r + 6) !== 1) continue;
          const at = text + names.readUInt16BE(r + 10);
          return [Buffer.from(names.subarray(at, at + names.readUInt16BE(r + 8))).swap16().toString("utf16le")];
        }
      }
      return [];
    });
  } finally {
    fs.closeSync(fd);
  }
}

let found: { family: string; file: string } | null | undefined;

export function fallbackFont(): { family: string; file: string } | null {
  if (found !== undefined) return found;
  for (const file of CANDIDATES[process.platform] ?? CANDIDATES.linux) {
    try {
      const names = families(file);
      const family = names.find((n) => /\b(SC|GB|CN)\b/.test(n)) ?? names[0];
      if (family) return (found = { family, file });
    } catch {
      // not on this computer
    }
  }
  return (found = null);
}
