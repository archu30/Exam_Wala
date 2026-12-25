"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Save } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch, formatDuration, formatTerminationReason } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { TestResult } from "@/lib/types";

export default function AdminTestSubmissionsPage() {
  const { isAdmin } = useAuth();
  const params = useParams();
  const testId = String(params?.id || "");

  const [testMeta, setTestMeta] = useState<any>(null);
  const [submissions, setSubmissions] = useState<TestResult[]>([]);
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");

  const loadSubs = async () => {
    try {
      const res = await apiFetch<{ test: any; submissions: TestResult[] }>(
        `/api/tests/${testId}/submissions`
      );
      setTestMeta(res.test);
      setSubmissions(res.submissions || []);
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    if (isAdmin && testId) loadSubs();
  }, [isAdmin, testId]);

  const handleOverride = async (attemptId: number, answerId: number) => {
    const key = `${attemptId}-${answerId}`;
    const raw = editing[key];
    if (raw === undefined || raw === "") return;
    setError("");
    setMsg("");
    try {
      await apiFetch(`/api/attempts/${attemptId}/answers/${answerId}`, {
        method: "PATCH",
        body: JSON.stringify({ awarded_marks: Number(raw) }),
      });
      setMsg("Marks updated & leaderboard recalculated!");
      await loadSubs();
    } catch (err: any) {
      setError(err.message);
    }
  };

  if (!isAdmin) {
    return (
      <AppShell>
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Admin permission required.
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <Link href="/admin/tests" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-indigo-600">
            <ArrowLeft className="h-4 w-4" /> Back to Manage Tests
          </Link>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Submissions — {testMeta?.title || "Test"}
          </h1>
          <p className="text-sm text-slate-500">
            Review every student&apos;s answers, see how they finished, and update written marks if needed.
          </p>
        </div>

        {error && <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">{error}</div>}
        {msg && <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">{msg}</div>}

        {submissions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No students have submitted this test yet.
          </div>
        ) : (
          <div className="space-y-4">
            {submissions.map((sub) => {
              const term = formatTerminationReason(sub.termination_reason);
              return (
                <div key={sub.attempt_id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <span className="mr-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
                        Rank #{sub.rank}
                      </span>
                      <span className="text-base font-bold text-slate-900">
                        {sub.student?.full_name} (@{sub.student?.username})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-1 font-bold text-indigo-700">
                        {sub.total_score}/{sub.total_marks} ({sub.percentage}%)
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 font-semibold text-slate-700">
                        {formatDuration(sub.time_taken_seconds)}
                      </span>
                      <span className={`rounded-full border px-2.5 py-1 font-semibold ${term.color}`}>
                        {term.label}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {sub.breakdown.map((b, i) => {
                      const key = `${sub.attempt_id}-${b.answer_id}`;
                      return (
                        <div key={b.question_id} className="rounded-xl bg-slate-50 p-3.5 text-xs space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-slate-800">
                              Q{i + 1} ({b.type.toUpperCase()}): {b.question_text}
                            </p>
                            <span className="shrink-0 font-bold text-slate-700">
                              {b.awarded_marks}/{b.marks}
                            </span>
                          </div>
                          <p className="text-slate-600">
                            <span className="font-semibold">Student:</span> {b.user_answer || "(blank)"}
                          </p>
                          <p className="text-slate-500">
                            <span className="font-semibold">Feedback:</span> {b.llm_feedback}
                          </p>
                          {b.type === "written" && b.answer_id && (
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={editing[key] ?? String(b.awarded_marks)}
                                onChange={(e) => {
                                  const cleaned = e.target.value
                                    .replace(/[^0-9.]/g, "")
                                    .replace(/^0+(?=\d)/, "");
                                  setEditing((prev) => ({ ...prev, [key]: cleaned }));
                                }}
                                className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-base sm:text-xs"
                              />
                              <button
                                onClick={() => handleOverride(sub.attempt_id, b.answer_id as number)}
                                className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
                              >
                                <Save className="h-3 w-3" /> Update Marks
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
