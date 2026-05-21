"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Flag = { risk: "high" | "medium" | "low"; plain: string; clause: string };
type Record = { id: string; url: string; score: number; summary: string; scannedAt: string; flags: Flag[] };

const scoreColour = (s: number) =>
  s >= 7 ? "text-red-600 bg-red-50 border-red-200" : s >= 4 ? "text-amber-600 bg-amber-50 border-amber-200" : "text-green-600 bg-green-50 border-green-200";

const riskDot = { high: "bg-red-500", medium: "bg-amber-400", low: "bg-yellow-400" };

export default function HistoryPage() {
  const [records, setRecords] = useState<Record[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/history")
      .then((r) => r.json())
      .then((data) => {
        if (data.error) setError(data.error);
        else setRecords(data);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Scan History</h1>
            <p className="mt-1 text-sm text-gray-500">All documents analysed, stored in Neo4j.</p>
          </div>
          <Link href="/" className="text-sm text-blue-600 hover:underline">← New scan</Link>
        </div>

        {loading && (
          <div className="flex items-center gap-2 text-sm text-gray-400 py-8 justify-center">
            <span className="w-4 h-4 border-2 border-gray-300 border-t-blue-500 rounded-full animate-spin" />
            Loading from Neo4j…
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">
            <strong>Neo4j error:</strong> {error}
            <p className="mt-1 text-red-500">Make sure NEO4J_URI, NEO4J_USERNAME and NEO4J_PASSWORD are set in .env.local and Neo4j is running.</p>
          </div>
        )}

        {!loading && !error && records.length === 0 && (
          <div className="text-center py-16 text-gray-400 text-sm">
            No scans yet. <Link href="/" className="text-blue-600 hover:underline">Run your first analysis →</Link>
          </div>
        )}

        <div className="space-y-3">
          {records.map((rec) => {
            const high = rec.flags.filter((f) => f.risk === "high").length;
            const med = rec.flags.filter((f) => f.risk === "medium").length;
            const isOpen = expanded === rec.id;

            return (
              <div key={rec.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                <button
                  className="w-full text-left p-5 hover:bg-gray-50 transition-colors"
                  onClick={() => setExpanded(isOpen ? null : rec.id)}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-gray-400 truncate mb-1">{rec.url}</p>
                      <p className="text-sm text-gray-700 leading-snug">{rec.summary}</p>
                      <div className="flex gap-2 mt-2 flex-wrap">
                        {high > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">{high} high</span>}
                        {med > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">{med} medium</span>}
                        <span className="text-xs text-gray-400">{new Date(rec.scannedAt).toLocaleString()}</span>
                      </div>
                    </div>
                    <div className={`shrink-0 text-sm font-bold px-3 py-1.5 rounded-lg border ${scoreColour(rec.score)}`}>
                      {rec.score}/10
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-gray-100 px-5 pb-5 pt-4 space-y-2">
                    {rec.flags.map((f, i) => (
                      <div key={i} className="flex items-start gap-2 text-sm">
                        <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${riskDot[f.risk] ?? "bg-gray-300"}`} />
                        <div>
                          <span className="font-medium text-gray-800">{f.plain}</span>
                          <p className="text-xs text-gray-400 italic mt-0.5">"{f.clause}"</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
