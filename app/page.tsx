"use client";

import { useState } from "react";

type Match = {
  name: string;
  url: string;
  verdict: "eligible" | "likely_eligible" | "uncertain" | "not_eligible";
  score: number;
  reason: string;
  ruleQuote: string;
  deadline: string | null;
  deadlineText: string | null;
  siteTrust: "official" | "reputable" | "unclear" | "suspicious";
};
type Done = {
  dryRun: boolean;
  message: string;
  email?: { to: string; subject: string; body: string };
  studentName?: string;
  matches?: Match[];
  unchecked?: number;
};

const VERDICT: Record<Match["verdict"], string> = {
  eligible: "Eligible",
  likely_eligible: "Likely eligible",
  uncertain: "Check the rules",
  not_eligible: "Not eligible",
};

export default function Home() {
  const [admissionNo, setAdmissionNo] = useState("");
  const [operatorKey, setOperatorKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [result, setResult] = useState<Done | null>(null);
  const [problem, setProblem] = useState("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setLog([]);
    setResult(null);
    setProblem("");
    let finished = false; // saw a "done" or "error" event
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admissionNo, operatorKey: operatorKey || undefined }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setProblem(data.error || "Something went wrong. Please try again later.");
        finished = true;
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "progress") setLog((l) => [...l, ev.message]);
          else if (ev.type === "error") {
            finished = true;
            setProblem(ev.message);
          } else if (ev.type === "done") {
            finished = true;
            setResult(ev);
          }
        }
      }
    } catch {
      // handled below: no done/error event means the run did not finish
    } finally {
      if (!finished) {
        setProblem("The run did not finish, for example because it timed out. Please try again in a few minutes.");
      }
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>ScholarScout</h1>
      <p className="lead">Enter your admission number. We search for scholarships, check them against your record and show you the list here.</p>
      <form onSubmit={onSubmit}>
        <input
          value={admissionNo}
          onChange={(e) => setAdmissionNo(e.target.value)}
          placeholder="Admission number"
          aria-label="Admission number"
          required
          maxLength={32}
        />
        <button disabled={busy || !admissionNo.trim()}>{busy ? "Working..." : "Find scholarships"}</button>
      </form>
      <details style={{ marginTop: 12 }}>
        <summary>Operator</summary>
        <input
          type="password"
          value={operatorKey}
          onChange={(e) => setOperatorKey(e.target.value)}
          placeholder="Operator key (shows the dry-run email)"
          aria-label="Operator key"
          autoComplete="off"
          style={{ width: "100%", marginTop: 8 }}
        />
      </details>

      {log.length > 0 && (
        <ul className="log">
          {log.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
      {problem && <div className="box error">{problem}</div>}
      {result && (
        <div className="box">
          {result.studentName && <h2>Scholarships for {result.studentName}</h2>}
          <p>{result.message}</p>
          {result.matches &&
            (result.matches.length === 0 ? (
              <p>No matching scholarships were found this time.</p>
            ) : (
              <ol>
                {result.matches.map((m) => (
                  <li key={m.url} style={{ marginBottom: 14 }}>
                    <strong>{m.name}</strong> ({VERDICT[m.verdict]}, {Math.round(m.score)}%)
                    {m.siteTrust === "official" ? " – official site" : ""}
                    <div>{m.reason}</div>
                    {m.ruleQuote && <div><em>Rule: “{m.ruleQuote}”</em></div>}
                    <div>
                      Deadline: {m.deadline ?? m.deadlineText ?? "not stated, check the page"}
                    </div>
                    <a href={m.url} target="_blank" rel="noopener noreferrer">{m.url}</a>
                  </li>
                ))}
              </ol>
            ))}
          {!!result.unchecked && (
            <p>{result.unchecked} page(s) could not be checked in time, so this list may be incomplete.</p>
          )}
          {result.email && (
            <>
              <span className="label">dry run, not sent</span>
              <div><strong>To:</strong> {result.email.to}</div>
              <div><strong>Subject:</strong> {result.email.subject}</div>
              <pre>{result.email.body}</pre>
            </>
          )}
        </div>
      )}
    </main>
  );
}
