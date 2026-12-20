import nodemailer from "nodemailer";
import type { Match, Student } from "./types";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function scoreLabel(score: number): string {
  const level = score >= 70 ? "High" : score >= 40 ? "Medium" : "Low";
  return `${level} (${Math.round(score)}%)`;
}

const deadlineText = (m: Match) =>
  m.deadline ? m.deadline : m.deadlineText ? `${m.deadlineText}` : "deadline not found";

const NOTICE =
  "These results were found by an automated search and checked by an AI. They can be wrong or out of date. " +
  "Always verify the rules and deadline on the official scholarship site before applying.";

export function composeEmail(student: Student, matches: Match[]) {
  const name = String(student.name || "Student");
  if (matches.length === 0) {
    const subject = "ScholarScout: no scholarship matches today";
    const text = `Hi ${name},\n\nWe searched today but nothing matched your profile. Please try again later.\n\n${NOTICE}\n`;
    const html = `<p>Hi ${esc(name)},</p><p>We searched today but nothing matched your profile. Please try again later.</p><p><em>${esc(NOTICE)}</em></p>`;
    return { subject, text, html };
  }

  const subject = `ScholarScout: ${matches.length} scholarship candidate${matches.length === 1 ? "" : "s"} for you`;
  const text =
    `Hi ${name},\n\nHere are scholarships that may fit your profile, best match first.\n\n` +
    matches
      .map(
        (m, i) =>
          `${i + 1}. ${m.name}\n   Match: ${scoreLabel(m.score)} - ${m.verdict.replace("_", " ")}\n` +
          `   Reason: ${m.reason}\n` +
          (m.ruleQuote ? `   Rule on page: "${m.ruleQuote}" (checked against: ${m.recordField || "n/a"})\n` : "") +
          `   Deadline: ${deadlineText(m)}\n   Source: ${m.url}`,
      )
      .join("\n\n") +
    `\n\n${NOTICE}\n`;

  const html =
    `<p>Hi ${esc(name)},</p><p>Here are scholarships that may fit your profile, best match first.</p><ol>` +
    matches
      .map(
        (m) =>
          `<li><p><strong>${esc(m.name)}</strong><br>Match: ${esc(scoreLabel(m.score))} (${esc(m.verdict.replace("_", " "))})<br>` +
          `Reason: ${esc(m.reason)}<br>` +
          (m.ruleQuote
            ? `Rule on page: &ldquo;${esc(m.ruleQuote)}&rdquo; (checked against: ${esc(m.recordField || "n/a")})<br>`
            : "") +
          `Deadline: ${esc(deadlineText(m))}<br>Source: <a href="${esc(m.url)}">${esc(m.url)}</a></p></li>`,
      )
      .join("") +
    `</ol><p><em>${esc(NOTICE)}</em></p>`;
  return { subject, text, html };
}

export const sendingEnabled = () => process.env.SEND_EMAILS === "true";

/** The recipient is always the address stored in MongoDB. */
export async function sendEmail(to: string, mail: { subject: string; text: string; html: string }) {
  const user = process.env.GMAIL_ADDRESS;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass) throw new Error("Gmail credentials are not set");
  const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  await transport.sendMail({ from: `"ScholarScout" <${user}>`, to, ...mail });
}
