import nodemailer from "nodemailer";
import type { Match, SiteTrust, Student } from "./types";
import { cleanText, hostOf, safeUrl } from "./sanitize";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function scoreLabel(score: number): string {
  const level = score >= 70 ? "High" : score >= 40 ? "Medium" : "Low";
  return `${level} (${Math.round(score)}%)`;
}

const TRUST_LABEL: Record<SiteTrust, string> = {
  official: "Looks like an official site",
  reputable: "Reputable site",
  unclear: "Could not verify this site, check it carefully",
  suspicious: "Suspicious site", // filtered out before this point; kept for completeness
};

const NOTICE =
  "These results were found by an automated search and checked by an AI. They can be wrong or out of date. " +
  "Always verify the rules and deadline on the official scholarship site before applying.";

type Clean = {
  name: string;
  url: string;
  host: string;
  verdict: string;
  score: number;
  reason: string;
  ruleQuote: string;
  recordField: string;
  deadline: string;
  trust: string;
};

/** Everything that came from an LLM reading a web page is cleaned here, right before the email. */
export function cleanMatch(m: Match): Clean | null {
  const url = safeUrl(m.url);
  if (!url) return null;
  return {
    name: cleanText(m.name, 120) || hostOf(url),
    url,
    host: hostOf(url),
    verdict: m.verdict.replace("_", " "),
    score: Math.max(0, Math.min(100, Number(m.score) || 0)),
    reason: cleanText(m.reason, 400),
    ruleQuote: cleanText(m.ruleQuote, 300),
    recordField: cleanText(m.recordField, 60),
    deadline: m.deadline || cleanText(m.deadlineText, 60) || "deadline not found",
    trust: TRUST_LABEL[m.siteTrust] ?? TRUST_LABEL.unclear,
  };
}

export function composeEmail(student: Student, matches: Match[], unchecked = 0) {
  const name = cleanText(student.name, 80) || "Student";
  const items = matches.map(cleanMatch).filter((x): x is Clean => x !== null);
  const partial = unchecked > 0 ? `${unchecked} page${unchecked === 1 ? "" : "s"} could not be checked, so this list may be incomplete.` : "";

  if (items.length === 0) {
    const subject = "ScholarScout: no scholarship matches today";
    const text = `Hi ${name},\n\nWe searched today but nothing matched your profile. Please try again later.\n\n${partial ? partial + "\n\n" : ""}${NOTICE}\n`;
    const html = `<p>Hi ${esc(name)},</p><p>We searched today but nothing matched your profile. Please try again later.</p>${partial ? `<p>${esc(partial)}</p>` : ""}<p><em>${esc(NOTICE)}</em></p>`;
    return { subject, text, html };
  }

  const subject = `ScholarScout: ${items.length} scholarship candidate${items.length === 1 ? "" : "s"} for you`;
  const text =
    `Hi ${name},\n\nHere are scholarships that may fit your profile, best match first.\n\n` +
    items
      .map(
        (m, i) =>
          `${i + 1}. ${m.name}\n   Match: ${scoreLabel(m.score)} - ${m.verdict}\n   Reason: ${m.reason}\n` +
          (m.ruleQuote ? `   Rule on page: "${m.ruleQuote}" (checked against: ${m.recordField || "n/a"})\n` : "") +
          `   Deadline: ${m.deadline}\n   Source: ${m.host} (${m.trust})\n   ${m.url}`,
      )
      .join("\n\n") +
    `\n\n${partial ? partial + "\n\n" : ""}${NOTICE}\n`;

  const html =
    `<p>Hi ${esc(name)},</p><p>Here are scholarships that may fit your profile, best match first.</p><ol>` +
    items
      .map(
        (m) =>
          `<li><p><strong>${esc(m.name)}</strong><br>Match: ${esc(scoreLabel(m.score))} (${esc(m.verdict)})<br>` +
          `Reason: ${esc(m.reason)}<br>` +
          (m.ruleQuote ? `Rule on page: &ldquo;${esc(m.ruleQuote)}&rdquo; (checked against: ${esc(m.recordField || "n/a")})<br>` : "") +
          `Deadline: ${esc(m.deadline)}<br>Source: <a href="${esc(m.url)}">${esc(m.host)}</a> (${esc(m.trust)})<br>${esc(m.url)}</p></li>`,
      )
      .join("") +
    `</ol>${partial ? `<p>${esc(partial)}</p>` : ""}<p><em>${esc(NOTICE)}</em></p>`;
  return { subject, text, html };
}

const SEND_CAP_MS = 15_000;
export const sendingEnabled = () => process.env.SEND_EMAILS === "true";

/** The recipient is always the address stored in MongoDB. */
export async function sendEmail(to: string, mail: { subject: string; text: string; html: string }) {
  const user = process.env.GMAIL_ADDRESS;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) throw new Error("Gmail credentials are not set");
  const transport = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
  });
  // Hard cap so the send can never push the request past maxDuration.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("email send timed out")), SEND_CAP_MS);
  });
  try {
    await Promise.race([transport.sendMail({ from: `"ScholarScout" <${user}>`, to, ...mail }), cap]);
  } finally {
    clearTimeout(timer);
  }
}
