import { describe, expect, it } from "vitest";
import { isValidEmail, normalizeProfile, toBool, toNumber } from "../lib/normalize";
import { isClearlyPast, todayIST, validIso } from "../lib/dates";
import { cleanText, hostTrust, safeUrl } from "../lib/sanitize";
import { limitKey } from "../lib/limits";
import { buildQueries, incomeBand } from "../lib/search";
import { composeEmail } from "../lib/email";
import type { Match, Student } from "../lib/types";

describe("normalize", () => {
  it("accepts the common boolean spellings", () => {
    for (const v of [true, 1, "Yes", "TRUE", "y", "1"]) expect(toBool(v)).toBe(true);
    for (const v of [false, 0, "No", "false", "n"]) expect(toBool(v)).toBe(false);
    expect(toBool("")).toBeUndefined(); // empty = unknown, never "false"
    expect(toBool("maybe")).toBeUndefined();
    expect(toBool(undefined)).toBeUndefined();
  });
  it("parses numbers with separators", () => {
    expect(toNumber("2,50,000")).toBe(250000);
    expect(toNumber("Rs. 120000")).toBe(120000);
    expect(toNumber("abc")).toBeUndefined();
  });
  it("keeps only eligibility fields for the LLM, never identity", () => {
    const p = normalizeProfile({
      admission_no: "A1", name: "Asha", email: "a@x.in",
      course: "B.E.", first_graduate: "Yes", family_income: "180000", cgpa: "8.1",
    });
    expect(p).toEqual({ course: "B.E.", first_graduate: true, family_income: 180000, cgpa: 8.1 });
    expect(JSON.stringify(p)).not.toMatch(/Asha|A1|a@x\.in/);
  });
  it("validates email addresses", () => {
    expect(isValidEmail("a@b.co")).toBe(true);
    expect(isValidEmail("")).toBe(false);
    expect(isValidEmail(undefined)).toBe(false);
    expect(isValidEmail("a b@c.d")).toBe(false);
  });
});

describe("dates", () => {
  it("uses India time, not UTC", () => {
    // 20:00 UTC on 31 Dec is already 1 Jan in India.
    expect(todayIST(new Date("2026-12-31T20:00:00Z"))).toBe("2027-01-01");
  });
  it("validates ISO dates", () => {
    expect(validIso("2026-02-30")).toBe(false);
    expect(validIso("2026-02-28")).toBe(true);
  });
  it("skips clearly passed deadlines, ISO or text, and keeps unknown ones", () => {
    const today = "2026-12-20";
    expect(isClearlyPast("2026-12-19", null, today)).toBe(true);
    expect(isClearlyPast("2026-12-20", null, today)).toBe(false);
    expect(isClearlyPast(null, "15 March 2025", today)).toBe(true);
    expect(isClearlyPast(null, "31st January 2027", today)).toBe(false);
    expect(isClearlyPast(null, "end of March", today)).toBe(false);
    expect(isClearlyPast(null, null, today)).toBe(false);
  });
});

describe("sanitize", () => {
  it("removes links and control characters from LLM text and caps length", () => {
    expect(cleanText("Pay fee at https://evil.example/x now", 100)).toBe("Pay fee at [link removed] now");
    expect(cleanText("a\u0000b\n\nc", 100)).toBe("a b c");
    expect(cleanText("x".repeat(500), 50).length).toBe(50);
  });
  it("only allows http(s) URLs without credentials", () => {
    expect(safeUrl("https://scholarships.gov.in/a")).toContain("https://scholarships.gov.in");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("https://user:pw@evil.example")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
  });
});

describe("search queries", () => {
  it("do not leak sensitive details to the search provider", () => {
    const qs = buildQueries(
      { course: "B.E.", department: "CSE", category: "BC", state: "Tamil Nadu", gender: "Female",
        family_income: 180000, disability: true, orphan_or_lost_parent: true, first_graduate: true },
      2026,
    ).join(" | ");
    expect(qs).not.toMatch(/disab|differently|orphan|single parent/i);
    expect(qs).not.toContain("180000");
    expect(qs).toContain("first graduate");
    expect(qs).toContain("below 2.5 lakh");
  });
  it("bands income coarsely", () => {
    expect(incomeBand(900000)).toBe("");
    expect(incomeBand("x")).toBe("");
  });
});

describe("email", () => {
  const student = { admission_no: "A1", name: "Asha", email: "a@x.in" } as Student;
  const base: Match = {
    name: "Merit <b>Scholarship</b> http://phish.example", url: "https://example.org/s", verdict: "likely_eligible",
    score: 82, ruleQuote: "Income below 2.5 lakh", recordField: "family_income", reason: "Fits. Visit www.phish.example",
    deadline: null, deadlineText: null, siteTrust: "unclear",
  };
  it("escapes HTML, strips links from LLM text and shows the domain", () => {
    const { html, text } = composeEmail(student, [base]);
    expect(html).not.toContain("<b>Scholarship</b>");
    expect(html + text).not.toContain("phish.example");
    expect(text).toContain("example.org");
    expect(text).toContain("deadline not found");
    expect(text).toContain("Could not verify this site");
  });
  it("drops matches whose URL is not http(s)", () => {
    const { text } = composeEmail(student, [{ ...base, url: "javascript:alert(1)" }]);
    expect(text).toContain("nothing matched");
  });
  it("says when pages were not checked", () => {
    expect(composeEmail(student, [base], 2).text).toContain("2 pages could not be checked");
  });
});

describe("review round 2", () => {
  it("keys the cooldown on the stored admission number, case-insensitively", () => {
    expect(limitKey(123)).toBe(limitKey(" 123 "));
    expect(limitKey("AB/1")).toBe(limitKey("ab/1"));
    // "0123" typed by a user must not get its own row: the agent passes the stored value instead.
    expect(limitKey(123)).not.toBe(limitKey("0123"));
  });
  it("treats a month-only deadline as the end of that month", () => {
    expect(isClearlyPast(null, "March 2025", "2025-03-20")).toBe(false);
    expect(isClearlyPast(null, "March 2025", "2025-04-01")).toBe(true);
    expect(isClearlyPast(null, "15 March 2025", "2025-03-20")).toBe(true);
    expect(isClearlyPast(null, "Academic year 2024-25", "2026-01-01")).toBe(false); // unparseable: keep
  });
  it("decides trust from the domain, not from the page", () => {
    expect(hostTrust("scholarships.gov.in")).toBe("official");
    expect(hostTrust("nsp.nic.in")).toBe("official");
    expect(hostTrust("annauniv.edu")).toBe("official");
    expect(hostTrust("gov.in.evil.com")).toBe("unclear");
    expect(hostTrust("free-scholarships.com")).toBe("unclear");
  });
  it("strips bare domains from LLM text", () => {
    const out = cleanText("Apply at evil-scholarships.in/apply or mail help@fake.com today", 200);
    expect(out).not.toContain("evil-scholarships");
    expect(out).not.toContain("fake.com");
  });
  it("reads lakh and crore amounts", () => {
    expect(toNumber("2.5 lakh")).toBe(250000);
    expect(toNumber("Rs. 1,20,000")).toBe(120000);
    expect(toNumber("1 crore")).toBe(10000000);
  });
});
