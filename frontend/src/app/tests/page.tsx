"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileQuestion,
  Play,
  ShieldAlert,
  Trophy,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch, formatDuration, formatTerminationReason } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { TestSummary } from "@/lib/types";

export default function TestsPage() {
  const { isAdmin } = useAuth();
  const [tests, setTests] = useState<TestSummary[]>([]);
  const [tab, setTab] = useState<"active" | "past">("active");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<TestSummary[]>("/api/tests")
      .then((data) => setTests(data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const activeTests = tests.filter(
    (t) => t.status === "active" && t.my_attempt?.status !== "graded"
  );
  const pastTests = tests.filter(
    (t) => t.status === "closed" || t.my_attempt?.status === "graded"
  );

  const visible = tab === "active" ? activeTests : pastTests;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <ClipboardCheck className="h-6 w-6 text-indigo-600" />
              Tests & Scores
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Time is fixed by your teacher. Each test can be taken only once in Full-Screen mode.
            </p>
          </div>
          {isAdmin && (
            <Link
              href="/admin/tests"
              className="inline-flex items-center justify-center rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              Manage / Create Tests
            </Link>
          )}
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          <ShieldAlert className="h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">Simple Test Rules:</p>
            <p className="mt-0.5">
              When you start, the test opens in <strong>Full Screen</strong>. Do not open another tab or leave the screen — if you do, the test will <strong>end right away</strong> and show your score immediately.
            </p>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto border-b border-slate-200">
          <button
            onClick={() => setTab("active")}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              tab === "active"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            Active Tests ({activeTests.length})
          </button>
          <button
            onClick={() => setTab("past")}
            className={`whitespace-nowrap border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
              tab === "past"
                ? "border-indigo-600 text-indigo-600"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
          >
            Past / Completed Tests ({pastTests.length})
          </button>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            {tab === "active" ? "No active tests available right now." : "No past tests found yet."}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {visible.map((test) => {
              const attempted = test.my_attempt?.status === "graded";
              const term = attempted ? formatTerminationReason(test.my_attempt?.termination_reason) : null;
              return (
                <div key={test.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        test.status === "active"
                          ? "bg-emerald-50 text-emerald-700"
                          : test.status === "draft"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {test.status}
                    </span>
                    {attempted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                        <CheckCircle2 className="h-3 w-3" />
                        Attempted
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 text-lg font-bold text-slate-900">{test.title}</h3>
                  {test.description && <p className="mt-1 text-sm text-slate-600">{test.description}</p>}

                  <div className="mt-4 flex flex-wrap gap-3 text-xs font-medium text-slate-600">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                      <Clock className="h-3.5 w-3.5 text-indigo-600" />
                      {test.duration_minutes} mins
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                      <FileQuestion className="h-3.5 w-3.5 text-indigo-600" />
                      {test.question_count} questions
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                      <Trophy className="h-3.5 w-3.5 text-amber-500" />
                      {test.total_marks} marks
                    </span>
                  </div>

                  {attempted && test.my_attempt && (
                    <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-3 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-slate-900">
                          Score: {test.my_attempt.total_score} / {test.total_marks}
                        </p>
                        <p className="text-slate-500">
                          Time: {formatDuration(test.my_attempt.time_taken_seconds)}
                        </p>
                      </div>
                      {term && (
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${term.color}`}>
                          {term.label}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-auto pt-4 flex gap-2">
                    {attempted ? (
                      <Link
                        href={`/tests/${test.id}`}
                        className="flex-1 inline-flex items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        View Score & Feedback
                      </Link>
                    ) : test.status === "active" ? (
                      <Link
                        href={`/tests/${test.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                      >
                        <Play className="h-4 w-4" />
                        Start Full-Screen Test
                      </Link>
                    ) : (
                      <span className="flex-1 rounded-lg bg-slate-100 px-4 py-2 text-center text-sm font-medium text-slate-500">
                        Test Closed
                      </span>
                    )}
                    {isAdmin && (
                      <Link
                        href={`/admin/tests/${test.id}`}
                        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center"
                      >
                        Submissions
                      </Link>
                    )}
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
