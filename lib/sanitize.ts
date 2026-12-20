/** The LLM reads untrusted web pages, so its text fields are cleaned before reaching an email. */

const URL_LIKE = /\b(?:https?:\/\/|www\.)\S+/gi;
const CONTROL = /[\u0000-\u001f\u007f]/g;

export function cleanText(v: unknown, max: number): string {
  const s = String(v ?? "")
    .replace(CONTROL, " ")
    .replace(URL_LIKE, "[link removed]")
    .replace(/\s+/g, " ")
    .trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}

/** Returns a normalised http(s) URL, or null if it is anything else. */
export function safeUrl(u: unknown): string | null {
  try {
    const url = new URL(String(u));
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function hostOf(u: string): string {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
