/** The LLM reads untrusted web pages, so its text fields are cleaned before reaching an email. */

const URL_LIKE = /\b(?:https?:\/\/|www\.)\S+/gi;
// Bare domains such as "evil-scholarships.in/apply" (no http:// or www.) can still lure a student.
const DOMAIN_LIKE =
  /\b(?:[a-z0-9-]+\.)+(?:com|in|org|net|co|edu|gov|ac|io|info|xyz|me|app|online|site|club|biz|top|live|shop)\b(?:\/\S*)?/gi;
const CONTROL = /[\u0000-\u001f\u007f]/g;

export function cleanText(v: unknown, max: number): string {
  const s = String(v ?? "")
    .replace(CONTROL, " ")
    .replace(URL_LIKE, "[link removed]")
    .replace(DOMAIN_LIKE, "[link removed]")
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

/**
 * Trust is decided from the domain, not from what the page says about itself.
 * Government and academic domains count as official; everything else is "unclear".
 */
export function hostTrust(host: string): "official" | "unclear" {
  const h = host.toLowerCase();
  const official = [".gov.in", ".nic.in", ".ac.in", ".edu.in", ".gov", ".edu"];
  return official.some((suffix) => h.endsWith(suffix)) ? "official" : "unclear";
}
