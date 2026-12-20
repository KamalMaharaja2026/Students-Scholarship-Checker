/** Normalise the student record so inconsistent storage formats don't silently drop signals. */

const TRUE_VALUES = new Set(["true", "yes", "y", "1", "t"]);
const FALSE_VALUES = new Set(["false", "no", "n", "0", "f", "none"]); // empty string = unknown, not false

/** Returns true/false, or undefined when the value is missing or not recognised. */
export function toBool(v: unknown): boolean | undefined {
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v === 1 ? true : v === 0 ? false : undefined;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (TRUE_VALUES.has(s)) return true;
    if (FALSE_VALUES.has(s)) return false;
  }
  return undefined;
}

/** Parses 250000, "250000", "2,50,000", "Rs. 250000" or "2.5 lakh". NaN-safe: returns undefined if unusable. */
export function toNumber(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string") {
    const m = v.match(/-?\d[\d,]*(?:\.\d+)?/);
    if (!m) return undefined;
    let n = Number(m[0].replace(/,/g, ""));
    if (/\b(lakhs?|lacs?)\b/i.test(v)) n *= 100_000; // "2.5 lakh"
    else if (/\bcrores?\b/i.test(v)) n *= 10_000_000;
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

const FLAG_FIELDS = ["first_graduate", "govt_school", "disability", "orphan_or_lost_parent", "hostel"] as const;
const NUMBER_FIELDS = ["cgpa", "class12_percentile", "family_income", "year"] as const;

/** Only these fields ever leave our servers (to the LLM). No name, admission number or email. */
const LLM_FIELDS = [
  "course",
  "department",
  "year",
  "cgpa",
  "class12_percentile",
  "family_income",
  "category",
  "state",
  "gender",
  "first_graduate",
  "govt_school",
  "disability",
  "orphan_or_lost_parent",
  "hostel",
] as const;

export type Profile = Record<string, string | number | boolean | undefined>;

export function normalizeProfile(record: Record<string, unknown>): Profile {
  const out: Profile = {};
  for (const f of LLM_FIELDS) {
    const raw = record[f];
    if (raw === undefined || raw === null) continue;
    if ((FLAG_FIELDS as readonly string[]).includes(f)) {
      const b = toBool(raw);
      if (b === undefined) console.warn(`Unrecognised value for flag field "${f}"`);
      else out[f] = b;
    } else if ((NUMBER_FIELDS as readonly string[]).includes(f)) {
      const n = toNumber(raw);
      if (n === undefined) console.warn(`Unrecognised number format for "${f}"`);
      else out[f] = n;
    } else {
      out[f] = String(raw).trim();
    }
  }
  return out;
}

export function isValidEmail(v: unknown): v is string {
  return typeof v === "string" && v.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(v.trim());
}
