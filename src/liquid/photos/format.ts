import { useLocale } from "next-intl";

const tag = (locale: string) => (locale === "zh" ? "zh-CN" : locale);

/** Dates and numbers of this area in the language of the page. */
export function useFormat() {
  const l = tag(useLocale());
  const date = (o: Intl.DateTimeFormatOptions) => {
    const f = new Intl.DateTimeFormat(l, o);
    return (ms: number) => f.format(ms);
  };
  const month = date({ year: "numeric", month: "long" });
  const short = date({ year: "numeric", month: "short" });
  const of = (key: string) => new Date(Number(key.slice(0, 4)), Number(key.slice(5)) - 1, 1).getTime();
  return {
    /** "2024-05" → "May 2024" */
    month: (key: string) => month(of(key)),
    monthShort: (key: string) => short(of(key)),
    day: date({ year: "numeric", month: "short", day: "numeric" }),
    longDay: date({ year: "numeric", month: "long", day: "numeric", weekday: "long" }),
    time: date({ hour: "2-digit", minute: "2-digit" }),
    number: (n: number) => n.toLocaleString(l),
  };
}

export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const p = (n: number) => String(n).padStart(2, "0");
  return s < 3600 ? `${Math.floor(s / 60)}:${p(s % 60)}` : `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

export function fileSize(bytes: number): string {
  const kb = bytes / 1024;
  return kb < 1000 ? `${Math.max(1, Math.round(kb))} KB` : kb < 1024e3 ? `${(kb / 1024).toFixed(1)} MB` : `${(kb / 1024 ** 2).toFixed(2)} GB`;
}
