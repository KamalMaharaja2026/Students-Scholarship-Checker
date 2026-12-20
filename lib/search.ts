import type { Candidate } from "./types";
import { SearchFailedError } from "./types";
import type { Deadline } from "./deadline";
import type { Profile } from "./normalize";

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/** Coarse band only; the exact income never goes into a search query. */
export function incomeBand(income: unknown): string {
  const n = typeof income === "number" ? income : NaN;
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n <= 250_000) return "family income below 2.5 lakh";
  if (n <= 800_000) return "family income below 8 lakh";
  return "";
}

/**
 * Build search queries from the profile. Data minimisation: queries go to a third party,
 * so health/family-situation flags (disability, orphan) and exact income are left out here.
 * They are still checked against the full record by the eligibility step.
 */
export function buildQueries(p: Profile, year = new Date().getFullYear()): string[] {
  const course = str(p.course) || "engineering";
  const dept = str(p.department);
  const category = str(p.category);
  const state = str(p.state) || "Tamil Nadu";
  const gender = str(p.gender);

  const flags: string[] = [];
  if (p.first_graduate === true) flags.push("first graduate");
  if (p.govt_school === true) flags.push("government school");

  const queries = [
    `scholarship ${course} ${dept} students ${category} category ${state} ${year}`,
    `scholarship ${gender} ${course} students ${incomeBand(p.family_income)} India ${year}`,
    flags.length
      ? `scholarship for ${flags.join(" ")} ${course} students ${state} ${year}`
      : `central government scholarship ${course} students India ${year}`,
  ];
  return queries.map((q) => q.replace(/\s+/g, " ").trim());
}

type TavilyResult = { url: string; title: string; content?: string; raw_content?: string | null };

export async function tavilySearch(query: string, deadline: Deadline): Promise<Candidate[]> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) throw new SearchFailedError("TAVILY_API_KEY is not set");
  let res: Response;
  try {
    res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query, search_depth: "basic", max_results: 5, include_raw_content: "text" }),
      signal: deadline.signal(12_000),
    });
  } catch (e) {
    throw new SearchFailedError(`Tavily request failed: ${(e as Error).message}`);
  }
  if (!res.ok) throw new SearchFailedError(`Tavily returned ${res.status}`);
  const data = (await res.json()) as { results?: TavilyResult[] };
  return (data.results ?? []).map((r) => ({
    url: r.url,
    title: r.title,
    text: (r.raw_content || r.content || "").slice(0, 6000),
  }));
}
