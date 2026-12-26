"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  Maximize,
  ShieldAlert,
  Sparkles,
  Trophy,
  XCircle,
} from "lucide-react";
import { apiFetch, formatDuration, formatTerminationReason } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { ChatSource, Question, TestResult, TestSummary } from "@/lib/types";

interface StartedSession {
  attempt_id: number;
  test_id: number;
  title: string;
  description: string;
  duration_minutes: number;
  total_marks: number;
  remaining_seconds: number;
  questions: Question[];
}

export default function TakeTestPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const testId = String(params?.id || "");

  const [phase, setPhase] = useState<"loading" | "intro" | "exam" | "submitting" | "result">("loading");
  const [testInfo, setTestInfo] = useState<TestSummary | null>(null);
  const [session, setSession] = useState<StartedSession | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [remaining, setRemaining] = useState<number>(0);
  const [result, setResult] = useState<TestResult | null>(null);
  const [explanations, setExplanations] = useState<
    Record<number, { text: string; sources: ChatSource[] }>
  >({});
  const [explainingIds, setExplainingIds] = useState<Record<number, boolean>>({});
  const [loadingAllExp, setLoadingAllExp] = useState(false);
  const [error, setError] = useState("");

  const submittedRef = useRef(false);
  const answersRef = useRef<Record<number, string>>({});
  const proctorArmedRef = useRef(false);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace("/login");
    }
  }, [authLoading, user, router]);

  const seedCachedExplanations = (res: TestResult) => {
    const initial: Record<number, { text: string; sources: ChatSource[] }> = {};
    for (const item of res.breakdown || []) {
      if (item.explanation && item.explanation.trim()) {
        initial[item.question_id] = {
          text: item.explanation,
          sources: item.explanation_sources || [],
        };
      }
    }
    setExplanations(initial);
  };

  const fetchExplanation = async (questionId: number) => {
    if (explainingIds[questionId] || explanations[questionId]) return;
    setExplainingIds((prev) => ({ ...prev, [questionId]: true }));
    try {
      const data = await apiFetch<{
        question_id: number;
        explanation: string;
        sources: ChatSource[];
      }>(`/api/tests/${testId}/questions/${questionId}/explain`, {
        method: "POST",
      });
      setExplanations((prev) => ({
        ...prev,
        [questionId]: {
          text: data.explanation,
          sources: data.sources || [],
        },
      }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExplainingIds((prev) => ({ ...prev, [questionId]: false }));
    }
  };

  const loadAllExplanations = async () => {
    if (!result || loadingAllExp) return;
    setLoadingAllExp(true);
    try {
      for (const item of result.breakdown) {
        if (!explanations[item.question_id]) {
          await fetchExplanation(item.question_id);
        }
      }
    } finally {
      setLoadingAllExp(false);
    }
  };

  useEffect(() => {
    if (!user || !testId) return;
    const init = async () => {
      try {
        const detail = await apiFetch<TestSummary>(`/api/tests/${testId}`);
        setTestInfo(detail);
        if (detail.my_attempt?.status === "graded") {
          const res = await apiFetch<TestResult>(`/api/tests/${testId}/my-result`);
          setResult(res);
          seedCachedExplanations(res);
          setPhase("result");
        } else {
          setPhase("intro");
        }
      } catch (err: any) {
        setError(err.message);
        setPhase("intro");
      }
    };
    init();
  }, [user, testId]);

  const submitExam = useCallback(
    async (reason: string) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      proctorArmedRef.current = false;
      setPhase("submitting");

      // Exit fullscreen gracefully if still in fullscreen
      if (typeof document !== "undefined" && document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // ignore
        }
      }

      const payloadAnswers = Object.entries(answersRef.current).map(([qid, ans]) => ({
        question_id: Number(qid),
        user_answer: ans,
      }));

      try {
        const res = await apiFetch<TestResult>(`/api/tests/${testId}/submit`, {
          method: "POST",
          body: JSON.stringify({
            answers: payloadAnswers,
            termination_reason: reason,
          }),
        });
        setResult(res);
        seedCachedExplanations(res);
        setPhase("result");
      } catch (err: any) {
        setError(err.message);
        submittedRef.current = false;
        setPhase("intro");
      }
    },
    [testId]
  );

  // Start Exam & Force Fullscreen
  const handleStartExam = async () => {
    setError("");
    try {
      // Request fullscreen BEFORE / while starting so browser treats it as direct user gesture
      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Proceed with strict tab/blur monitoring even if browser blocks fullscreen API
      }

      const started = await apiFetch<StartedSession>(`/api/tests/${testId}/start`, {
        method: "POST",
      });
      setSession(started);
      setRemaining(started.remaining_seconds);
      submittedRef.current = false;
      setPhase("exam");

      // Arm proctoring after short grace period for fullscreen animation to settle
      setTimeout(() => {
        proctorArmedRef.current = true;
      }, 1200);
    } catch (err: any) {
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {}
      }
      setError(err.message);
    }
  };

  // Countdown timer
  useEffect(() => {
    if (phase !== "exam") return;
    const timer = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          submitExam("time_expired");
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, submitExam]);

  // STRICT PROCTORING LISTENERS (Active ONLY during exam phase)
  useEffect(() => {
    if (phase !== "exam") return;

    const handleVisibilityChange = () => {
      if (proctorArmedRef.current && document.hidden) {
        submitExam("tab_switch");
      }
    };

    const handleWindowBlur = () => {
      if (proctorArmedRef.current) {
        submitExam("window_blur");
      }
    };

    const handleFullscreenChange = () => {
      if (proctorArmedRef.current && !document.fullscreenElement) {
        submitExam("fullscreen_exit");
      }
    };

    const blockContextMenu = (e: MouseEvent) => e.preventDefault();
    const blockCopyPaste = (e: ClipboardEvent) => e.preventDefault();
    const blockShortcuts = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (
        (e.ctrlKey || e.metaKey) &&
        ["c", "v", "x", "u", "s", "p", "t", "n", "w", "f"].includes(k)
      ) {
        e.preventDefault();
      }
      if (e.key === "F12" || ((e.ctrlKey || e.metaKey) && e.shiftKey && ["i", "j", "c"].includes(k))) {
        e.preventDefault();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleWindowBlur);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("contextmenu", blockContextMenu);
    document.addEventListener("copy", blockCopyPaste);
    document.addEventListener("paste", blockCopyPaste);
    document.addEventListener("cut", blockCopyPaste);
    document.addEventListener("keydown", blockShortcuts);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleWindowBlur);
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("contextmenu", blockContextMenu);
      document.removeEventListener("copy", blockCopyPaste);
      document.removeEventListener("paste", blockCopyPaste);
      document.removeEventListener("cut", blockCopyPaste);
      document.removeEventListener("keydown", blockShortcuts);
    };
  }, [phase, submitExam]);

  if (phase === "loading" || authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
      </div>
    );
  }

  // ===== PHASE: SUBMITTING (Calculating score immediately) =====
  if (phase === "submitting") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-900 p-6 text-center text-white">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-indigo-400 border-t-white" />
        <h2 className="mt-5 text-2xl font-bold">Exam Ended — Calculating Your Score...</h2>
        <p className="mt-2 text-sm text-slate-300">
          MCQ aur Written answers evaluate ho rahe hain. Result turant dikhega.
        </p>
      </div>
    );
  }

  // ===== PHASE: FULL-SCREEN EXAM LOCKDOWN (Zero Navbar / Sidebar / Search / Chatbot) =====
  if (phase === "exam" && session) {
    const mins = Math.floor(remaining / 60);
    const secs = remaining % 60;
    const lowTime = remaining <= 60;

    return (
      <div className="exam-lockdown fixed inset-0 z-[100] flex flex-col bg-slate-950 text-white overflow-hidden">
        {/* Minimal Exam Header */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6 sm:py-4 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-red-400 flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              Full-Screen Test — Stay on this screen until done
            </p>
            <h1 className="truncate text-base sm:text-lg font-bold text-white">{session.title}</h1>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
            <div
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-mono text-base sm:text-lg font-bold ${
                lowTime ? "bg-red-600 text-white animate-pulse" : "bg-slate-800 text-amber-300"
              }`}
            >
              <Clock className="h-4 w-4 sm:h-5 sm:w-5" />
              {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
            </div>
            <button
              onClick={() => submitExam("manual_submit")}
              className="rounded-xl bg-emerald-600 px-4 sm:px-5 py-2 sm:py-2.5 text-sm font-bold text-white hover:bg-emerald-700 transition"
            >
              Submit Test
            </button>
          </div>
        </div>

        {/* Questions Scroll Area */}
        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-10">
          <div className="mx-auto max-w-4xl space-y-5">
            {session.questions.map((q, idx) => {
              const qid = q.id as number;
              const currentAns = answers[qid] || "";
              return (
                <div key={qid} className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
                  <div className="flex items-start justify-between gap-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                      Question {idx + 1} • {q.type === "mcq" ? "Multiple Choice" : "Written Answer"}
                    </p>
                    <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-amber-300">
                      {q.marks} mark{q.marks === 1 ? "" : "s"}
                    </span>
                  </div>
                  <h2 className="mt-3 text-base font-semibold leading-relaxed text-white">
                    {q.question_text}
                  </h2>

                  {q.type === "mcq" && q.options ? (
                    <div className="mt-4 grid gap-2.5">
                      {q.options.map((opt, optIdx) => {
                        const selected = currentAns === opt;
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [qid]: opt }))}
                            className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${
                              selected
                                ? "border-indigo-500 bg-indigo-600/25 text-white font-semibold"
                                : "border-slate-700 bg-slate-950/60 text-slate-300 hover:border-slate-500"
                            }`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${
                                selected
                                  ? "border-indigo-400 bg-indigo-500 text-white"
                                  : "border-slate-600 text-slate-400"
                              }`}
                            >
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <span>{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <textarea
                      rows={5}
                      value={currentAns}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [qid]: e.target.value }))}
                      placeholder="Write your answer here..."
                      className="mt-4 w-full rounded-xl border border-slate-700 bg-slate-950 p-4 text-base sm:text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                    />
                  )}
                </div>
              );
            })}

            <div className="flex justify-end pb-8">
              <button
                onClick={() => submitExam("manual_submit")}
                className="rounded-xl bg-emerald-600 px-8 py-3 text-sm font-bold text-white hover:bg-emerald-700 shadow-lg"
              >
                Finish & Submit Exam
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== PHASE: RESULT VIEW =====
  if (phase === "result" && result) {
    const term = formatTerminationReason(result.termination_reason);
    const wasViolation = ["tab_switch", "fullscreen_exit", "window_blur"].includes(result.termination_reason);
    return (
      <div className="min-h-screen bg-slate-50 py-8 px-4">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex items-center justify-between">
            <Link
              href="/tests"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Tests
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Trophy className="h-4 w-4" />
              View Leaderboard
            </Link>
          </div>

          {wasViolation && (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-bold">Test Ended Early ({term.label})</p>
                <p className="text-xs mt-0.5">
                  Your test was stopped and your score has been calculated below. You cannot retake this test.
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase text-indigo-600">Exam Result</p>
                <h1 className="text-2xl font-bold text-slate-900">{result.test_title}</h1>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs font-bold ${term.color}`}>
                {term.label}
              </span>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl bg-indigo-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-indigo-600">Total Score</p>
                <p className="mt-1 text-2xl font-bold text-indigo-900">
                  {result.total_score}/{result.total_marks}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Percentage</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{result.percentage}%</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-emerald-600">MCQ</p>
                <p className="mt-1 text-2xl font-bold text-emerald-900">{result.mcq_score}</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-amber-600">Written</p>
                <p className="mt-1 text-2xl font-bold text-amber-900">{result.written_score}</p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-slate-500">Time / Rank</p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {formatDuration(result.time_taken_seconds)}
                </p>
                {result.rank && (
                  <p className="text-[11px] font-semibold text-indigo-600">
                    Rank #{result.rank} / {result.total_participants}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Your Answers &amp; Detailed Explanations</h2>
              <button
                type="button"
                onClick={loadAllExplanations}
                disabled={loadingAllExp || result.breakdown.every((b) => Boolean(explanations[b.question_id]))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {loadingAllExp ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Loading details...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Show All Detailed Answers
                  </>
                )}
              </button>
            </div>
            {result.breakdown.map((b, idx) => {
              const exp = explanations[b.question_id];
              const isLoadingExp = Boolean(explainingIds[b.question_id]);
              const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(
                `${b.question_text} ${b.correct_answer}`
              )}`;
              return (
                <div key={b.question_id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold uppercase text-slate-500">
                      Q{idx + 1} • {b.type.toUpperCase()}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        b.is_correct ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                      }`}
                    >
                      {b.is_correct ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                      {b.awarded_marks} / {b.marks} marks
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900">{b.question_text}</p>
                  <div className="space-y-1.5 text-xs">
                    <p className="text-slate-700">
                      <span className="font-semibold">Your Answer:</span>{" "}
                      {b.user_answer || <em className="text-slate-400">Not answered</em>}
                    </p>
                    <p className="text-emerald-700">
                      <span className="font-semibold">Correct Answer:</span> {b.correct_answer}
                    </p>
                    <p className="rounded-lg bg-slate-50 p-2.5 text-slate-600">
                      <span className="font-semibold">Feedback:</span> {b.llm_feedback}
                      {b.admin_override && " (Updated by Teacher)"}
                    </p>
                  </div>

                  {/* Detailed Web-Searched Explanation */}
                  {exp ? (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2.5">
                      <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                        Detailed Description
                      </p>
                      <div className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed text-slate-800">
                        {exp.text}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-indigo-200/70">
                        {exp.sources.map((src, si) => (
                          <a
                            key={si}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                          >
                            <Globe className="h-3 w-3 shrink-0" />
                            <span className="max-w-[180px] truncate">{src.title}</span>
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          </a>
                        ))}
                        <a
                          href={googleUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-white border border-indigo-300 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Search on Google
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => fetchExplanation(b.question_id)}
                        disabled={isLoadingExp}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                      >
                        {isLoadingExp ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Searching details...
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            Explain in Detail (Web Search)
                          </>
                        )}
                      </button>
                      <a
                        href={googleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Search on Google
                        <ExternalLink className="h-3 w-3" />
                      </a>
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

  // ===== PHASE: PRE-EXAM INTRO (Full-screen instructions) =====
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4 sm:p-6 text-white">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8 shadow-2xl">
        <Link href="/tests" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white">
          <ArrowLeft className="h-4 w-4" />
          Back to Tests
        </Link>

        <div className="mt-4 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/20 text-red-400">
            <Maximize className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-indigo-400">Full-Screen Test</p>
            <h1 className="text-2xl font-bold">{testInfo?.title || "Loading Test..."}</h1>
          </div>
        </div>

        {testInfo?.description && <p className="mt-3 text-sm text-slate-300">{testInfo.description}</p>}

        {testInfo && (
          <div className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-slate-950 p-4 border border-slate-800 text-center">
            <div>
              <p className="text-[11px] uppercase text-slate-400">Duration (Fixed)</p>
              <p className="text-lg font-bold text-amber-300">{testInfo.duration_minutes} min</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-slate-400">Questions</p>
              <p className="text-lg font-bold text-white">{testInfo.question_count}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-slate-400">Total Marks</p>
              <p className="text-lg font-bold text-emerald-400">{testInfo.total_marks}</p>
            </div>
          </div>
        )}

        <div className="mt-5 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
          <p className="font-bold text-amber-300 flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4" />
            Please Read Before You Start:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>This test stays in <strong>Full Screen</strong> (no menus or Study Helper visible).</li>
            <li>Opening another tab, clicking outside, or leaving Full Screen will <strong>end the test immediately</strong>.</li>
            <li>Copy, paste, and right-click are turned off during the test.</li>
            <li>Your <strong>score will appear right away</strong> as soon as you finish or leave.</li>
            <li>Each student gets <strong>1 chance</strong> per test. If marks match, the faster student ranks higher.</li>
          </ul>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/20 px-4 py-2.5 text-sm text-red-200">
            {error}
          </div>
        )}

        {testInfo?.status === "active" ? (
          <button
            onClick={handleStartExam}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3.5 text-sm font-bold text-white hover:bg-indigo-500 transition shadow-lg"
          >
            <Maximize className="h-4 w-4" />
            Enter Full-Screen & Start Exam
          </button>
        ) : (
          <div className="mt-6 rounded-xl bg-slate-800 py-3 text-center text-sm text-slate-400">
            This test is not currently active.
          </div>
        )}
      </div>
    </div>
  );
}
