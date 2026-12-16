// Subtitle language normalization: file-name tokens (external) and ffprobe
// language tags (embedded) both map onto one small BCP-47-ish vocabulary.

const LANG_CODES: Record<string, string> = {
  // Chinese (unspecified script)
  zh: "zh", chi: "zh", zho: "zh", chinese: "zh", cn: "zh", 中文: "zh", 中: "zh", 国语: "zh", 國語: "zh",
  // Simplified
  chs: "zh-Hans", sc: "zh-Hans", "zh-cn": "zh-Hans", "zh-hans": "zh-Hans", "zh-sg": "zh-Hans",
  zhcn: "zh-Hans", gb: "zh-Hans", gbk: "zh-Hans", 简: "zh-Hans", 简体: "zh-Hans", 简中: "zh-Hans",
  简体中文: "zh-Hans", 中文简体: "zh-Hans",
  // Traditional
  cht: "zh-Hant", tc: "zh-Hant", "zh-tw": "zh-Hant", "zh-hk": "zh-Hant", "zh-hant": "zh-Hant",
  zhtw: "zh-Hant", big5: "zh-Hant", 繁: "zh-Hant", 繁体: "zh-Hant", 繁體: "zh-Hant", 繁中: "zh-Hant",
  繁体中文: "zh-Hant", 繁體中文: "zh-Hant", 中文繁体: "zh-Hant", 中文繁體: "zh-Hant",
  // Others
  en: "en", eng: "en", english: "en", 英: "en", 英文: "en", 英语: "en",
  ja: "ja", jp: "ja", jpn: "ja", japanese: "ja", 日: "ja", 日文: "ja", 日语: "ja",
  ko: "ko", kor: "ko", korean: "ko", 韩: "ko", 韩文: "ko", 韓文: "ko",
  fr: "fr", fre: "fr", fra: "fr", french: "fr",
  de: "de", ger: "de", deu: "de", german: "de",
  es: "es", spa: "es", spanish: "es",
  ru: "ru", rus: "ru", russian: "ru",
  it: "it", ita: "it", italian: "it",
  pt: "pt", por: "pt", portuguese: "pt", "pt-br": "pt-BR", ptbr: "pt-BR",
  th: "th", tha: "th", thai: "th",
  vi: "vi", vie: "vi", vietnamese: "vi",
  ar: "ar", ara: "ar", arabic: "ar",
  nl: "nl", dut: "nl", nld: "nl", dutch: "nl",
  pl: "pl", pol: "pl", polish: "pl",
  sv: "sv", swe: "sv", swedish: "sv",
  no: "no", nor: "no", nob: "no", norwegian: "no",
  da: "da", dan: "da", danish: "da",
  fi: "fi", fin: "fi", finnish: "fi",
  tr: "tr", tur: "tr", turkish: "tr",
  he: "he", heb: "he", hebrew: "he",
  id: "id", ind: "id", indonesian: "id",
  ms: "ms", may: "ms", msa: "ms", malay: "ms",
  uk: "uk", ukr: "uk", ukrainian: "uk",
  cs: "cs", cze: "cs", ces: "cs", czech: "cs",
  hu: "hu", hun: "hu", hungarian: "hu",
  el: "el", gre: "el", ell: "el", greek: "el",
  hin: "hi", hindi: "hi",
};

const LANG_NAMES: Record<string, string> = {
  zh: "中文", "zh-Hans": "简体中文", "zh-Hant": "繁體中文",
  en: "English", ja: "日本語", ko: "한국어", fr: "Français", de: "Deutsch",
  es: "Español", ru: "Русский", it: "Italiano", pt: "Português", "pt-BR": "Português (Brasil)",
  th: "ไทย", vi: "Tiếng Việt", ar: "العربية", nl: "Nederlands", pl: "Polski",
  sv: "Svenska", no: "Norsk", da: "Dansk", fi: "Suomi", tr: "Türkçe", he: "עברית",
  id: "Bahasa Indonesia", ms: "Bahasa Melayu", uk: "Українська", cs: "Čeština",
  hu: "Magyar", el: "Ελληνικά", hi: "हिन्दी",
};

const CJK_RE = /[㐀-鿿]/;

/** Map one lowercase token to a normalized language, or null. */
export function lookupLanguage(token: string): string | null {
  const t = token.toLowerCase();
  return LANG_CODES[t] ?? null;
}

/**
 * Languages packed into one CJK token such as "简英" / "中英双语" / "繁日".
 * Returns [] for non-CJK tokens or when nothing is recognized.
 */
export function cjkTokenLanguages(token: string): string[] {
  if (!CJK_RE.test(token)) return [];
  const direct = LANG_CODES[token];
  if (direct) return [direct];
  const out: string[] = [];
  // Chinese script first (primary), then any other languages mentioned.
  if (token.includes("简")) out.push("zh-Hans");
  else if (token.includes("繁")) out.push("zh-Hant");
  else if (token.includes("中") || token.includes("国") || token.includes("國")) out.push("zh");
  if (token.includes("英")) out.push("en");
  if (token.includes("日")) out.push("ja");
  if (token.includes("韩") || token.includes("韓")) out.push("ko");
  return out;
}

/** Normalize an ffprobe stream language tag ("chi", "eng", "und", ...). */
export function normalizeProbeLanguage(lang: string | null | undefined, title?: string | null): string | null {
  if (!lang) return refineChinese(null, title);
  const t = lang.trim().toLowerCase();
  if (!t || t === "und" || t === "unk" || t === "mis" || t === "zxx" || t === "mul") {
    return refineChinese(null, title);
  }
  const hit = LANG_CODES[t] ?? LANG_CODES[t.split(/[-_]/)[0]] ?? t;
  return refineChinese(hit, title);
}

// Embedded tracks are usually just "chi" — the stream title tells the script.
function refineChinese(lang: string | null, title?: string | null): string | null {
  if (lang && lang !== "zh") return lang;
  const s = (title || "").toLowerCase();
  if (/简|simplified|\bchs\b|\bsc\b|zh-?hans|zh-?cn|\bgb\b/.test(s)) return "zh-Hans";
  if (/繁|traditional|\bcht\b|\btc\b|zh-?hant|zh-?tw|zh-?hk|big5/.test(s)) return "zh-Hant";
  if (!lang && /中文|chinese/.test(s)) return "zh";
  return lang;
}

export function languageDisplayName(lang: string): string {
  return LANG_NAMES[lang] ?? lang;
}
