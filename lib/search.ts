import type { Candidate, Student } from "./types";
import { SearchFailedError } from "./types";

const str = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/** Build search queries from the student's profile. Plain code, no LLM. */
export function buildQueries(s: Student, year = new Date().getFullYear()): string[] {
  const course = str(s.course) || "engineering";
  const dept = str(s.department);
  const category = str(s.category);
  const state = str(s.state) || "Tamil Nadu";
  const gender = str(s.gender);
  const income = Number(s.family_income);

  const flags: string[] = [];
  if (s.first_graduate === true) flags.push("first graduate");
  if (s.govt_school === true) flags.push("government school");
  if (s.disability === true) flags.push("differently abled");
  if (s.orphan_or_lost_parent === true) flags.push("orphan or single parent");

  const incomeText = Number.isFinite(income) && income > 0 ? `family income ${income} rupees` : "";

  const queries = [
    `scholarship ${course} ${dept} students ${category} category ${state} ${year}`,
    `scholarship ${gender} ${course} students ${incomeText} India ${year}`,
    flags.length
      ? `scholarship for ${flags.join(" ")} ${course} students ${state} ${year}`
      : `central government scholarship ${course} students India ${year}`,
  ];
  return queries.map((q) => q.replace(/\s+/g, " ").trim());
}

type TavilyResult = { url: string; title: string; content?: string; raw_content?: string | null };

export async function tavilySearch(query: string): Promise<Candidate[]> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) throw new SearchFailedError("TAVILY_API_KEY is not set");
  let res: Response;
  try {
    res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 5,
        include_raw_content: "text",
      }),
      signal: AbortSignal.timeout(15000),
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
