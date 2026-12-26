"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award,
  Bell,
  BookOpen,
  ClipboardCheck,
  Clock,
  Crown,
  FileText,
  Medal,
  Play,
  PlaySquare,
  Trophy,
  Users,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch, formatDuration, formatTerminationReason } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-context";
import type { LeaderboardEntry, TestSummary } from "@/lib/types";

interface TestMeta {
  id: number;
  title: string;
  total_marks: number;
  duration_minutes: number;
  status: string;
}

export default function DashboardPage() {
  const { isAdmin, user } = useAuth();
  const { tr } = useLanguage();
  const [selectedTestId, setSelectedTestId] = useState<string>("");
  const [tests, setTests] = useState<TestMeta[]>([]);
  const [topThree, setTopThree] = useState<LeaderboardEntry[]>([]);
  const [allResults, setAllResults] = useState<LeaderboardEntry[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [liveTests, setLiveTests] = useState<TestSummary[]>([]);
  const [loading, setLoading] = useState(true);

  const loadLeaderboard = async (testFilter: string) => {
    setLoading(true);
    try {
      const qs = testFilter ? `?test_id=${testFilter}` : "";
      const data = await apiFetch<{
        tests: TestMeta[];
        selected_test_id: number | null;
        top_three: LeaderboardEntry[];
        all_results: LeaderboardEntry[];
      }>(`/api/leaderboard${qs}`);
      setTests(data.tests || []);
      setTopThree(data.top_three || []);
      setAllResults(data.all_results || []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLeaderboard(selectedTestId);
  }, [selectedTestId]);

  useEffect(() => {
    if (isAdmin) {
      apiFetch("/api/admin/stats")
        .then(setStats)
        .catch(() => {});
    } else if (user) {
      apiFetch<TestSummary[]>("/api/tests")
        .then((list) => {
          const pending = (list || []).filter(
            (t) => t.status === "active" && t.my_attempt?.status !== "graded"
          );
          setLiveTests(pending);
        })
        .catch(() => {});
    }
  }, [isAdmin, user]);

  const cardTheme = (rank: number) => {
    if (rank === 1)
      return {
        bg: "bg-gradient-to-br from-amber-50 via-yellow-50 to-white border-amber-300 shadow-amber-100/70",
        badge: "bg-amber-500 text-white",
        icon: <Crown className="h-6 w-6 text-amber-500" />,
        label: "1st Place",
      };
    if (rank === 2)
      return {
        bg: "bg-gradient-to-br from-slate-100 via-slate-50 to-white border-slate-300 shadow-slate-200/70",
        badge: "bg-slate-600 text-white",
        icon: <Medal className="h-6 w-6 text-slate-500" />,
        label: "2nd Place",
      };
    return {
      bg: "bg-gradient-to-br from-orange-50 via-amber-50/40 to-white border-orange-300 shadow-orange-100/70",
      badge: "bg-orange-600 text-white",
      icon: <Award className="h-6 w-6 text-orange-500" />,
      label: "3rd Place",
    };
  };

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & Filter */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <Trophy className="h-6 w-6 text-amber-500" />
              {tr("लीडरबोर्ड व परिणाम डैशबोर्ड", "Leaderboard & Results Dashboard")}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {tr(
                "शीर्ष 3 छात्र और पूरी अंक सूची। समान अंक होने पर कम समय वाला छात्र ऊपर रहेगा।",
                "Top 3 students and full marks list. If two students get the same marks, the faster one ranks higher."
              )}
            </p>
          </div>
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2 w-full sm:w-auto">
            <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">Filter Test:</label>
            <select
              value={selectedTestId}
              onChange={(e) => setSelectedTestId(e.target.value)}
              className="w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Overall (All Tests)</option>
              {tests.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.title} ({t.total_marks} marks)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Live Test Notification Banner for Students on Login */}
        {!isAdmin && liveTests.length > 0 && (
          <div className="space-y-2.5">
            {liveTests.map((lt) => (
              <div
                key={lt.id}
                className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-600 to-indigo-700 p-4 text-white shadow-md"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20">
                    <Bell className="h-5 w-5 text-amber-300" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-amber-200">
                      {tr("नया टेस्ट उपलब्ध है", "New Test Available")}
                    </p>
                    <h2 className="truncate text-base font-bold">{lt.title}</h2>
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-indigo-100">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" /> {lt.duration_minutes} {tr("मिनट", "mins")}
                      </span>
                      <span>{lt.question_count} {tr("प्रश्न", "questions")}</span>
                      <span>{lt.total_marks} {tr("अंक", "marks")}</span>
                      <span>{tr("केवल 1 अवसर", "1 chance only")}</span>
                    </p>
                  </div>
                </div>
                <Link
                  href={`/tests/${lt.id}`}
                  className="w-full sm:w-auto shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-indigo-700 hover:bg-indigo-50 transition shadow-sm"
                >
                  <Play className="h-4 w-4" />
                  {tr("टेस्ट शुरू करें", "Start Test")}
                </Link>
              </div>
            ))}
          </div>
        )}

        {/* Admin Quick Stats */}
        {isAdmin && stats && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: "Students", value: stats.total_students, icon: Users, href: "/admin/users" },
              { label: "Notes", value: stats.total_notes, icon: BookOpen, href: "/notes" },
              { label: "PDFs", value: stats.total_pdfs, icon: FileText, href: "/pdfs" },
              { label: "Videos", value: stats.total_videos, icon: PlaySquare, href: "/videos" },
              { label: "Active Tests", value: stats.active_tests, icon: ClipboardCheck, href: "/admin/tests" },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 hover:border-indigo-300 hover:shadow-sm transition"
                >
                  <div className="flex items-center justify-between text-slate-500">
                    <span className="text-xs font-medium">{item.label}</span>
                    <Icon className="h-4 w-4 text-indigo-600" />
                  </div>
                  <p className="mt-1.5 text-2xl font-bold text-slate-900">{item.value}</p>
                </Link>
              );
            })}
          </div>
        )}

        {/* Top 3 Podium Cards */}
        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-slate-500">
            Top 3 Performers
          </h2>
          {loading ? (
            <div className="grid gap-4 md:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              ))}
            </div>
          ) : topThree.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Trophy className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-2 text-sm font-medium text-slate-700">No test results yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Jaise hi students test denge, Top 3 performers ke cards yahan dikh jayenge.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {topThree.map((entry) => {
                const theme = cardTheme(entry.rank);
                const isMe = user?.id === entry.user_id;
                return (
                  <div
                    key={entry.user_id}
                    className={`rounded-2xl border p-5 shadow-md transition ${theme.bg} ${
                      isMe ? "ring-2 ring-indigo-500" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${theme.badge}`}>
                        #{entry.rank} • {theme.label}
                      </span>
                      {theme.icon}
                    </div>
                    <div className="mt-4 flex items-center gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600 text-base font-bold text-white shadow-sm">
                        {(entry.full_name || entry.username).slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-bold text-slate-900">
                          {entry.full_name} {isMe && <span className="text-xs text-indigo-600">(You)</span>}
                        </h3>
                        <p className="truncate text-xs text-slate-500">@{entry.username}</p>
                      </div>
                    </div>
                    <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-white/80 p-3 border border-slate-200/70">
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Score</p>
                        <p className="text-sm font-bold text-slate-900">
                          {entry.total_score}/{entry.max_marks}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Percent</p>
                        <p className="text-sm font-bold text-indigo-700">{entry.percentage}%</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-semibold uppercase text-slate-400">Time</p>
                        <p className="text-sm font-bold text-slate-700">
                          {formatDuration(entry.time_taken_seconds)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Full Student List Table */}
        <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">All Students Results</h2>
              <p className="text-xs text-slate-500">
                Sorted by highest marks first, then faster time if marks are equal
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
              {allResults.length} student{allResults.length === 1 ? "" : "s"}
            </span>
          </div>

          {/* Mobile Card List */}
          <div className="divide-y divide-slate-100 md:hidden">
            {allResults.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">
                No results for this filter yet.
              </p>
            ) : (
              allResults.map((row) => {
                const isMe = user?.id === row.user_id;
                const term = formatTerminationReason(row.termination_reason);
                return (
                  <div
                    key={`m-${row.user_id}-${row.test_id ?? "all"}`}
                    className={`p-4 space-y-2.5 ${isMe ? "bg-indigo-50/40" : "bg-white"}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            row.rank <= 3
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {row.rank}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {row.full_name} {isMe && <span className="text-xs text-indigo-600">(You)</span>}
                          </p>
                          <p className="truncate text-xs text-slate-500">@{row.username}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold text-slate-900">
                          {row.total_score}/{row.max_marks}
                        </p>
                        <p className="text-xs font-semibold text-indigo-600">{row.percentage}%</p>
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-indigo-600"
                        style={{ width: `${Math.min(100, row.percentage)}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>Time: <strong className="text-slate-700">{formatDuration(row.time_taken_seconds)}</strong></span>
                      {selectedTestId ? (
                        <span className={`rounded-full border px-2 py-0.5 font-semibold ${term.color}`}>
                          {term.label}
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          {row.tests_attempted} test{row.tests_attempted === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Rank</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Marks</th>
                  <th className="px-5 py-3">Percentage</th>
                  <th className="px-5 py-3">Time Taken</th>
                  <th className="px-5 py-3">{selectedTestId ? "Status" : "Tests Given"}</th>
                  <th className="px-5 py-3">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allResults.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-500">
                      No submissions found for this filter yet.
                    </td>
                  </tr>
                ) : (
                  allResults.map((row) => {
                    const isMe = user?.id === row.user_id;
                    const term = formatTerminationReason(row.termination_reason);
                    return (
                      <tr key={`${row.user_id}-${row.test_id ?? "all"}`} className={isMe ? "bg-indigo-50/40" : "hover:bg-slate-50"}>
                        <td className="px-5 py-3.5 font-bold text-slate-900">
                          {row.rank <= 3 ? (
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-800">
                              {row.rank}
                            </span>
                          ) : (
                            `#${row.rank}`
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900">
                            {row.full_name} {isMe && <span className="text-xs text-indigo-600">(You)</span>}
                          </p>
                          <p className="text-xs text-slate-500">@{row.username}</p>
                        </td>
                        <td className="px-5 py-3.5 font-semibold text-slate-900">
                          {row.total_score} / {row.max_marks}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-indigo-600"
                                style={{ width: `${Math.min(100, row.percentage)}%` }}
                              />
                            </div>
                            <span className="text-xs font-semibold text-slate-700">{row.percentage}%</span>
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-medium text-slate-700">
                          {formatDuration(row.time_taken_seconds)}
                        </td>
                        <td className="px-5 py-3.5">
                          {selectedTestId ? (
                            <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${term.color}`}>
                              {term.label}
                            </span>
                          ) : (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                              {row.tests_attempted}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">
                          {row.submitted_at ? new Date(row.submitted_at).toLocaleString() : "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
