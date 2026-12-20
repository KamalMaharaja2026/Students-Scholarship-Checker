export type Student = {
  admission_no: string;
  name: string;
  email: string;
  [field: string]: unknown;
};

export type Candidate = {
  url: string;
  title: string;
  text: string;
};

export type Verdict = "eligible" | "likely_eligible" | "uncertain" | "not_eligible";
export type SiteTrust = "official" | "reputable" | "unclear" | "suspicious";

export type Match = {
  name: string;
  url: string;
  verdict: Verdict;
  score: number; // 0-100
  ruleQuote: string;
  recordField: string;
  reason: string;
  deadline: string | null; // YYYY-MM-DD
  deadlineText: string | null;
  siteTrust: SiteTrust;
};

export type ProgressEvent =
  | { type: "progress"; message: string }
  | { type: "error"; message: string }
  | {
      type: "done";
      sent: boolean;
      dryRun: boolean;
      message: string;
      // Only ever present for an operator, in dry-run mode.
      email?: { to: string; subject: string; body: string };
      // Shown on the page to every visitor (owner's decision: results are public by admission number).
      studentName?: string;
      matches?: Match[];
      unchecked?: number; // pages that could not be checked in time, so the list may be incomplete
    };

export class SearchFailedError extends Error {}
export class LlmUnavailableError extends Error {}
export class BusyError extends Error {}
