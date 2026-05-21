"use client";

import { useState, useRef } from "react";
import Link from "next/link";

type Flag = { risk: "high" | "medium" | "low"; plain: string; clause: string };
type Result = { score: number; summary: string; flags: Flag[] };
type Step =
  | { kind: "extract"; count: number }
  | { kind: "assess"; risk: string; plain: string; clause: string }
  | { kind: "done" }
  | { kind: "error"; message: string };

const EXAMPLE = `TERMS OF SERVICE — CLOUDSTORE APP

1. ACCOUNT TERMINATION
We reserve the right to suspend or permanently terminate your account at any time, without prior notice or explanation. All stored files will be deleted within 24 hours and cannot be recovered. No refunds for unused subscription periods.

2. DATA COLLECTION & SHARING
By using this service you agree that we may collect, store, and share your personal data including location, device information, browsing behaviour, and usage patterns with our third-party advertising partners. This data may be sold to external companies. We are not responsible for how third parties use your data once shared.

3. YOUR CONTENT
Any content you upload becomes our property. We may use, reproduce, modify, or distribute your content for commercial purposes without notifying you or paying compensation.

4. AUTO-RENEWAL & BILLING
Your subscription renews automatically. We may increase the price at any time with 48 hours notice. All payments are non-refundable.

5. LIABILITY
We are not liable for any loss of data or financial loss. Our total liability shall not exceed £1.00 in any circumstance.

6. GOVERNING LAW
Disputes must be resolved through private arbitration. You waive your right to a jury trial or class action. Arbitration costs are your responsibility.`;

const riskStyle = {
  high: { bg: "bg-red-50", border: "border-red-300", badge: "bg-red-100 text-red-700", dot: "bg-red-500" },
  medium: { bg: "bg-amber-50", border: "border-amber-300", badge: "bg-amber-100 text-amber-700", dot: "bg-amber-400" },
  low: { bg: "bg-yellow-50", border: "border-yellow-200", badge: "bg-yellow-100 text-yellow-700", dot: "bg-yellow-400" },
};

function ScoreRing({ score }: { score: number }) {
  const r = 40;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 10) * circ;
  const colour = score >= 7 ? "stroke-red-500" : score >= 4 ? "stroke-amber-500" : "stroke-green-500";
  const text = score >= 7 ? "text-red-600" : score >= 4 ? "text-amber-600" : "text-green-600";
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative w-28 h-28">
        <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r={r} fill="none" stroke="#e5e7eb" strokeWidth="10" />
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="10"
            strokeDasharray={circ} strokeDashoffset={offset}
            strokeLinecap="round" className={`${colour} transition-all duration-700`} />
        </svg>
        <div className={`absolute inset-0 flex flex-col items-center justify-center ${text}`}>
          <span className="text-3xl font-bold leading-none">{score}</span>
          <span className="text-xs text-gray-400">/ 10</span>
        </div>
      </div>
      <p className={`text-sm font-semibold ${text}`}>
        {score >= 7 ? "High Risk" : score >= 4 ? "Moderate Risk" : "Low Risk"}
      </p>
    </div>
  );
}

function StepLine({ step, idx }: { step: Step; idx: number }) {
  if (step.kind === "extract")
    return (
      <div key={idx} className="flex items-start gap-2 text-sm text-gray-600">
        <span className="mt-0.5 w-4 h-4 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0">✓</span>
        <span>Found <strong>{step.count}</strong> clauses to assess</span>
      </div>
    );
  if (step.kind === "assess") {
    const s = riskStyle[step.risk as keyof typeof riskStyle] ?? riskStyle.low;
    return (
      <div key={idx} className="flex items-start gap-2 text-sm">
        <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${s.dot}`} />
        <div>
          <span className={`inline-block px-1.5 py-0.5 rounded text-xs font-semibold mr-1 ${s.badge}`}>{step.risk}</span>
          <span className="text-gray-700">{step.plain}</span>
        </div>
      </div>
    );
  }
  if (step.kind === "error")
    return <p key={idx} className="text-sm text-red-600">{step.message}</p>;
  return null;
}

export default function Home() {
  const [doc, setDoc] = useState("");
  const [steps, setSteps] = useState<Step[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  async function analyse() {
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();
    setSteps([]);
    setResult(null);
    setRunning(true);

    try {
      const res = await fetch("/api/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document: doc }),
        signal: abortRef.current.signal,
      });

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          const line = part.startsWith("data: ") ? part.slice(6) : part;
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === "extract") setSteps((s) => [...s, { kind: "extract", count: event.count }]);
          else if (event.type === "assess") setSteps((s) => [...s, { kind: "assess", risk: event.risk, plain: event.plain, clause: event.clause }]);
          else if (event.type === "complete") { setResult(event.result); setSteps((s) => [...s, { kind: "done" }]); }
          else if (event.type === "error") setSteps((s) => [...s, { kind: "error", message: event.message }]);
        }
      }
    } catch (e: unknown) {
      if ((e as Error).name !== "AbortError")
        setSteps((s) => [...s, { kind: "error", message: (e as Error).message }]);
    } finally {
      setRunning(false);
    }
  }

  const high = result?.flags.filter((f) => f.risk === "high").length ?? 0;
  const med = result?.flags.filter((f) => f.risk === "medium").length ?? 0;
  const low = result?.flags.filter((f) => f.risk === "low").length ?? 0;

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Legal Risk Agent</h1>
            <p className="mt-1 text-sm text-gray-500">Agentic clause-by-clause analysis — watch it think in real time.</p>
          </div>
          <Link href="/history" className="text-sm text-blue-600 hover:underline">View history →</Link>
        </div>

        <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
          <div className="flex justify-between items-center mb-2">
            <label className="text-sm font-medium text-gray-700">Paste your document</label>
            <button onClick={() => setDoc(EXAMPLE)} className="text-xs text-blue-600 hover:underline">Load example</button>
          </div>
          <textarea
            className="w-full h-48 rounded-lg border border-gray-300 p-3 text-sm font-mono text-gray-800 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            placeholder="Paste any terms of service, privacy policy, or legal agreement…"
            value={doc}
            onChange={(e) => setDoc(e.target.value)}
          />
          <button
            onClick={analyse}
            disabled={running || doc.trim().length < 50}
            className="mt-3 w-full rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold py-3 text-sm transition-colors"
          >
            {running ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Agent running…
              </span>
            ) : "Run Agent"}
          </button>
        </div>

        {steps.length > 0 && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6">
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Agent Steps</h2>
            <div className="space-y-2">
              {steps.map((s, i) => <StepLine key={i} step={s} idx={i} />)}
              {running && (
                <div className="flex items-center gap-2 text-sm text-gray-400">
                  <span className="w-3 h-3 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin" />
                  Thinking…
                </div>
              )}
            </div>
          </div>
        )}

        {result && (
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm p-6 space-y-5">
            <div className="flex flex-col sm:flex-row items-center gap-6 pb-5 border-b border-gray-100">
              <ScoreRing score={result.score} />
              <div className="flex-1 text-center sm:text-left">
                <p className="text-gray-700 text-sm leading-relaxed">{result.summary}</p>
                <div className="flex justify-center sm:justify-start gap-2 mt-3 flex-wrap">
                  <span className="text-xs px-2 py-1 rounded-full bg-red-100 text-red-700 font-medium">{high} high</span>
                  <span className="text-xs px-2 py-1 rounded-full bg-amber-100 text-amber-700 font-medium">{med} medium</span>
                  <span className="text-xs px-2 py-1 rounded-full bg-yellow-100 text-yellow-700 font-medium">{low} low</span>
                </div>
              </div>
            </div>
            <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Risk Flags</h2>
            <div className="space-y-3">
              {result.flags.map((flag, i) => {
                const s = riskStyle[flag.risk] ?? riskStyle.low;
                return (
                  <div key={i} className={`rounded-xl border p-4 ${s.bg} ${s.border}`}>
                    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold mb-2 ${s.badge}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
                      {flag.risk.charAt(0).toUpperCase() + flag.risk.slice(1)} Risk
                    </span>
                    <p className="text-sm text-gray-800 font-medium mb-1">{flag.plain}</p>
                    <blockquote className="text-xs text-gray-500 italic border-l-2 border-gray-300 pl-3">"{flag.clause}"</blockquote>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
