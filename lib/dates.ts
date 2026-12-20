/** Today's date in India (YYYY-MM-DD), not UTC. */
export function todayIST(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function validIso(d: string | null | undefined): d is string {
  if (!d || !ISO.test(d)) return false;
  const t = Date.parse(d + "T00:00:00Z");
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
}

/**
 * True only when the deadline is clearly in the past. Handles ISO dates and
 * free text that carries a full date with a 4-digit year (e.g. "15 March 2025").
 * Anything ambiguous is treated as not passed, so the scholarship is kept.
 */
export function isClearlyPast(deadline: string | null, deadlineText: string | null, today = todayIST()): boolean {
  if (validIso(deadline)) return deadline < today;
  if (deadlineText && /\b(19|20)\d{2}\b/.test(deadlineText)) {
    const cleaned = deadlineText.replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
    const t = Date.parse(cleaned + " UTC");
    if (Number.isFinite(t)) {
      // "March 2025" has no day: it means any time up to the end of that month, so compare against month end.
      const hasDay = /\b\d{1,2}\b/.test(cleaned.replace(/\b(19|20)\d{2}\b/g, ""));
      const d = new Date(t);
      const end = hasDay ? d : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
      return end.toISOString().slice(0, 10) < today;
    }
  }
  return false;
}
