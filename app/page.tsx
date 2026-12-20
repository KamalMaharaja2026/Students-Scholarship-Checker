"use client";

import { useState } from "react";

type Done = { dryRun: boolean; message: string; email?: { to: string; subject: string; body: string } };

export default function Home() {
  const [admissionNo, setAdmissionNo] = useState("");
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
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ admissionNo }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setProblem(data.error || "Something went wrong. Please try again later.");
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
          else if (ev.type === "not_found") setProblem("We couldn't find that admission number.");
          else if (ev.type === "error") setProblem(ev.message);
          else if (ev.type === "done") setResult(ev);
        }
      }
    } catch {
      setProblem("Something went wrong. Please try again later.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>ScholarScout</h1>
      <p className="lead">Enter your admission number. We search for scholarships, check them against your record and email you the list.</p>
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
          <p>{result.message}</p>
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
