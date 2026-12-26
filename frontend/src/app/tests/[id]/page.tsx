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
import LanguageToggle from "@/components/LanguageToggle";
import { apiFetch, formatDuration, formatTerminationReason } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-context";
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
  const { lang, tr, translateBatch } = useLanguage();
  const testId = String(params?.id || "");

  const [phase, setPhase] = useState<"loading" | "intro" | "exam" | "submitting" | "result">("loading");
  const [testInfo, setTestInfo] = useState<TestSummary | null>(null);
  const [session, setSession] = useState<StartedSession | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [remaining, setRemaining] = useState<number>(0);
  const [result, setResult] = useState<TestResult | null>(null);

  // Per-language explanation cache: { hi: { [qid]: {...} }, en: { [qid]: {...} } }
  const [explanationsByLang, setExplanationsByLang] = useState<
    Record<"hi" | "en", Record<number, { text: string; sources: ChatSource[] }>>
  >({ hi: {}, en: {} });
  const [explainingIds, setExplainingIds] = useState<Record<string, boolean>>({});
  const [loadingAllExp, setLoadingAllExp] = useState(false);

  // Dynamic translations for question/option/answer/feedback strings
  const [txMap, setTxMap] = useState<Record<string, string>>({});
  const [translating, setTranslating] = useState(false);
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

  const tx = useCallback(
    (text?: string | null): string => {
      const s = (text || "").trim();
      if (!s) return "";
      return txMap[s] || s;
    },
    [txMap]
  );

  const seedCachedExplanations = (res: TestResult) => {
    const hi: Record<number, { text: string; sources: ChatSource[] }> = {};
    const en: Record<number, { text: string; sources: ChatSource[] }> = {};
    for (const item of res.breakdown || []) {
      if (item.explanation && item.explanation.trim()) {
        hi[item.question_id] = {
          text: item.explanation,
          sources: item.explanation_sources || [],
        };
      }
      if (item.explanation_en && item.explanation_en.trim()) {
        en[item.question_id] = {
          text: item.explanation_en,
          sources: item.explanation_sources_en || [],
        };
      }
    }
    setExplanationsByLang({ hi, en });
  };

  // Auto-translate pre-exam intro title & description when language changes
  useEffect(() => {
    if (phase !== "intro" || !testInfo) return;
    let active = true;
    const texts: string[] = [testInfo.title];
    if (testInfo.description) texts.push(testInfo.description);
    translateBatch(texts, lang).then((map) => {
      if (active) setTxMap((prev) => ({ ...prev, ...map }));
    });
    return () => {
      active = false;
    };
  }, [phase, testInfo, lang, translateBatch]);

  // Auto-translate live exam questions/options when language changes
  useEffect(() => {
    if (phase !== "exam" || !session) return;
    let active = true;
    const texts: string[] = [session.title];
    for (const q of session.questions) {
      texts.push(q.question_text);
      if (q.options) {
        for (const opt of q.options) texts.push(opt);
      }
    }
    setTranslating(true);
    translateBatch(texts, lang)
      .then((map) => {
        if (active) setTxMap(map);
      })
      .finally(() => {
        if (active) setTranslating(false);
      });
    return () => {
      active = false;
    };
  }, [phase, session, lang, translateBatch]);

  // Auto-translate result questions, answers, feedback & switch cached explanations on lang toggle
  useEffect(() => {
    if (phase !== "result" || !result) return;
    let active = true;
    const texts: string[] = [result.test_title];
    for (const b of result.breakdown) {
      texts.push(b.question_text, b.correct_answer, b.llm_feedback);
      if (b.user_answer) texts.push(b.user_answer);
    }
    setTranslating(true);
    translateBatch(texts, lang)
      .then((map) => {
        if (active) setTxMap(map);
      })
      .finally(() => {
        if (active) setTranslating(false);
      });
    return () => {
      active = false;
    };
  }, [phase, result, lang, translateBatch]);

  const fetchExplanation = async (questionId: number, targetLang: "hi" | "en" = lang) => {
    const busyKey = `${targetLang}-${questionId}`;
    if (explainingIds[busyKey] || explanationsByLang[targetLang]?.[questionId]) return;
    setExplainingIds((prev) => ({ ...prev, [busyKey]: true }));
    try {
      const data = await apiFetch<{
        question_id: number;
        lang: "hi" | "en";
        explanation: string;
        sources: ChatSource[];
      }>(`/api/tests/${testId}/questions/${questionId}/explain`, {
        method: "POST",
        body: JSON.stringify({ lang: targetLang }),
      });
      setExplanationsByLang((prev) => ({
        ...prev,
        [targetLang]: {
          ...prev[targetLang],
          [questionId]: {
            text: data.explanation,
            sources: data.sources || [],
          },
        },
      }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setExplainingIds((prev) => ({ ...prev, [busyKey]: false }));
    }
  };

  const loadAllExplanations = async () => {
    if (!result || loadingAllExp) return;
    setLoadingAllExp(true);
    try {
      for (const item of result.breakdown) {
        if (!explanationsByLang[lang]?.[item.question_id]) {
          await fetchExplanation(item.question_id, lang);
        }
      }
    } finally {
      setLoadingAllExp(false);
    }
  };

  // Auto-load missing detailed explanation in the newly selected language if the card was already opened in the other language
  useEffect(() => {
    if (phase !== "result" || !result) return;
    const otherLang: "hi" | "en" = lang === "hi" ? "en" : "hi";
    for (const b of result.breakdown) {
      const hasOther = Boolean(explanationsByLang[otherLang]?.[b.question_id]);
      const hasCurrent = Boolean(explanationsByLang[lang]?.[b.question_id]);
      const busyKey = `${lang}-${b.question_id}`;
      if (hasOther && !hasCurrent && !explainingIds[busyKey]) {
        fetchExplanation(b.question_id, lang);
      }
    }
  }, [lang, phase, result]);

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

      if (typeof document !== "undefined" && document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {}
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

  const handleStartExam = async () => {
    setError("");
    try {
      try {
        if (document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        }
      } catch {}

      const started = await apiFetch<StartedSession>(`/api/tests/${testId}/start`, {
        method: "POST",
      });
      setSession(started);
      setRemaining(started.remaining_seconds);
      submittedRef.current = false;
      setPhase("exam");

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

  useEffect(() => {
    if (phase !== "exam") return;

    const handleVisibilityChange = () => {
      if (proctorArmedRef.current && document.hidden) submitExam("tab_switch");
    };
    const handleWindowBlur = () => {
      if (proctorArmedRef.current) submitExam("window_blur");
    };
    const handleFullscreenChange = () => {
      if (proctorArmedRef.current && !document.fullscreenElement) submitExam("fullscreen_exit");
    };
    const blockContextMenu = (e: MouseEvent) => e.preventDefault();
    const blockCopyPaste = (e: ClipboardEvent) => e.preventDefault();
    const blockShortcuts = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "u", "s", "p", "t", "n", "w", "f"].includes(k)) {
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

  if (phase === "submitting") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-900 p-6 text-center text-white">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-indigo-400 border-t-white" />
        <h2 className="mt-5 text-2xl font-bold">
          {tr("टेस्ट समाप्त — स्कोर गिना जा रहा है...", "Exam Ended — Calculating Your Score...")}
        </h2>
        <p className="mt-2 text-sm text-slate-300">
          {tr("बस एक पल, परिणाम अभी दिख रहा है।", "Checking your answers. Result will appear right away.")}
        </p>
      </div>
    );
  }

  // ===== FULL-SCREEN EXAM LOCKDOWN =====
  if (phase === "exam" && session) {
    const mins = Math.floor(remaining / 60);
    const secs = remaining % 60;
    const lowTime = remaining <= 60;

    return (
      <div className="exam-lockdown fixed inset-0 z-[100] flex flex-col bg-slate-950 text-white overflow-hidden">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between border-b border-slate-800 bg-slate-900 px-4 py-3 sm:px-6 sm:py-4 shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-red-400 flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              {tr("फुल-स्क्रीन टेस्ट — कृपया इसी स्क्रीन पर रहें", "Full-Screen Test — Stay on this screen until done")}
            </p>
            <h1 className="truncate text-base sm:text-lg font-bold text-white flex items-center gap-2">
              {tx(session.title)}
              {translating && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />}
            </h1>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <LanguageToggle dark />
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
              {tr("सबमिट करें", "Submit Test")}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-10">
          <div className="mx-auto max-w-4xl space-y-5">
            {session.questions.map((q, idx) => {
              const qid = q.id as number;
              const currentAns = answers[qid] || "";
              return (
                <div key={qid} className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-indigo-400">
                      {tr(`प्रश्न ${idx + 1}`, `Question ${idx + 1}`)} •{" "}
                      {q.type === "mcq"
                        ? tr("बहुविकल्पीय (MCQ)", "Multiple Choice")
                        : tr("लिखित उत्तर", "Written Answer")}
                    </p>
                    <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-amber-300">
                      {q.marks} {tr("अंक", q.marks === 1 ? "mark" : "marks")}
                    </span>
                  </div>
                  <h2 className="mt-3 text-base font-semibold leading-relaxed text-white">
                    {tx(q.question_text)}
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
                            <span>{tx(opt)}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <textarea
                      rows={5}
                      value={currentAns}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [qid]: e.target.value }))}
                      placeholder={tr("अपना उत्तर यहाँ लिखें...", "Write your answer here...")}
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
                {tr("टेस्ट समाप्त व सबमिट करें", "Finish & Submit Exam")}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== RESULT VIEW (With Instant Hindi ↔ English Switch) =====
  if (phase === "result" && result) {
    const term = formatTerminationReason(result.termination_reason, lang);
    const wasViolation = ["tab_switch", "fullscreen_exit", "window_blur"].includes(result.termination_reason);
    const currentExps = explanationsByLang[lang] || {};

    return (
      <div className="min-h-screen bg-slate-50 py-6 sm:py-8 px-3.5 sm:px-4">
        <div className="mx-auto max-w-4xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/tests"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-indigo-600"
            >
              <ArrowLeft className="h-4 w-4" />
              {tr("टेस्ट सूची पर जाएं", "Back to Tests")}
            </Link>
            <div className="flex items-center gap-2">
              <LanguageToggle />
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Trophy className="h-4 w-4" />
                {tr("रैंक देखें", "Leaderboard")}
              </Link>
            </div>
          </div>

          {wasViolation && (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
              <div>
                <p className="font-bold">
                  {tr("टेस्ट पहले समाप्त हो गया", "Test Ended Early")} ({term.label})
                </p>
                <p className="text-xs mt-0.5">
                  {tr(
                    "आपका टेस्ट बंद कर दिया गया है और स्कोर नीचे जोड़ दिया गया है। दोबारा प्रयास नहीं किया जा सकता।",
                    "Your test was stopped and your score has been calculated below. You cannot retake this test."
                  )}
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase text-indigo-600 flex items-center gap-1.5">
                  {tr("टेस्ट परिणाम", "Exam Result")}
                  {translating && <Loader2 className="h-3 w-3 animate-spin" />}
                </p>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{tx(result.test_title)}</h1>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs font-bold ${term.color}`}>
                {term.label}
              </span>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl bg-indigo-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-indigo-600">
                  {tr("कुल स्कोर", "Total Score")}
                </p>
                <p className="mt-1 text-2xl font-bold text-indigo-900">
                  {result.total_score}/{result.total_marks}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  {tr("प्रतिशत", "Percentage")}
                </p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{result.percentage}%</p>
              </div>
              <div className="rounded-xl bg-emerald-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-emerald-600">MCQ</p>
                <p className="mt-1 text-2xl font-bold text-emerald-900">{result.mcq_score}</p>
              </div>
              <div className="rounded-xl bg-amber-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-amber-600">
                  {tr("लिखित", "Written")}
                </p>
                <p className="mt-1 text-2xl font-bold text-amber-900">{result.written_score}</p>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-xl bg-slate-50 p-4 text-center">
                <p className="text-[11px] font-semibold uppercase text-slate-500">
                  {tr("समय / रैंक", "Time / Rank")}
                </p>
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {formatDuration(result.time_taken_seconds)}
                </p>
                {result.rank && (
                  <p className="text-[11px] font-semibold text-indigo-600">
                    {tr(`रैंक #${result.rank} / ${result.total_participants}`, `Rank #${result.rank} / ${result.total_participants}`)}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {tr("आपके उत्तर व विस्तृत व्याख्या", "Your Answers & Detailed Explanations")}
              </h2>
              <button
                type="button"
                onClick={loadAllExplanations}
                disabled={loadingAllExp || result.breakdown.every((b) => Boolean(currentExps[b.question_id]))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
              >
                {loadingAllExp ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {tr("विवरण लोड हो रहा है...", "Loading details...")}
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    {tr("सभी विस्तृत उत्तर दिखाएं", "Show All Detailed Answers")}
                  </>
                )}
              </button>
            </div>

            {result.breakdown.map((b, idx) => {
              const exp = currentExps[b.question_id];
              const isLoadingExp = Boolean(explainingIds[`${lang}-${b.question_id}`]);
              const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(
                `${b.question_text} ${b.correct_answer}`
              )}`;
              return (
                <div key={b.question_id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold uppercase text-slate-500">
                      {tr(`प्रश्न ${idx + 1}`, `Q${idx + 1}`)} •{" "}
                      {b.type === "mcq" ? "MCQ" : tr("लिखित", "WRITTEN")}
                    </p>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        b.is_correct ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                      }`}
                    >
                      {b.is_correct ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                      {b.awarded_marks} / {b.marks} {tr("अंक", "marks")}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900">{tx(b.question_text)}</p>
                  <div className="space-y-1.5 text-xs">
                    <p className="text-slate-700">
                      <span className="font-semibold">{tr("आपका उत्तर:", "Your Answer:")}</span>{" "}
                      {b.user_answer ? tx(b.user_answer) : <em className="text-slate-400">{tr("उत्तर नहीं दिया", "Not answered")}</em>}
                    </p>
                    <p className="text-emerald-700">
                      <span className="font-semibold">{tr("सही उत्तर:", "Correct Answer:")}</span> {tx(b.correct_answer)}
                    </p>
                    <p className="rounded-lg bg-slate-50 p-2.5 text-slate-600">
                      <span className="font-semibold">{tr("फीडबैक:", "Feedback:")}</span> {tx(b.llm_feedback)}
                      {b.admin_override && tr(" (टीचर द्वारा अपडेट)", " (Updated by Teacher)")}
                    </p>
                  </div>

                  {exp ? (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2.5">
                      <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                        {tr("विस्तृत उत्तर व व्याख्या", "Detailed Description")}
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
                          {tr("Google पर देखें", "Search on Google")}
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => fetchExplanation(b.question_id, lang)}
                        disabled={isLoadingExp}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                      >
                        {isLoadingExp ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {tr("विवरण खोज रहे हैं...", "Searching details...")}
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-3.5 w-3.5" />
                            {tr("विस्तृत उत्तर देखें (वेब खोज)", "Explain in Detail (Web Search)")}
                          </>
                        )}
                      </button>
                      <a
                        href={googleUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        {tr("Google पर देखें", "Search on Google")}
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

  // ===== PRE-EXAM INTRO =====
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4 sm:p-6 text-white">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <Link href="/tests" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white">
            <ArrowLeft className="h-4 w-4" />
            {tr("टेस्ट सूची पर जाएं", "Back to Tests")}
          </Link>
          <LanguageToggle dark />
        </div>

        <div className="mt-4 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/20 text-red-400 shrink-0">
            <Maximize className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-indigo-400">
              {tr("फुल-स्क्रीन टेस्ट", "Full-Screen Test")}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold">{testInfo ? tx(testInfo.title) : tr("टेस्ट लोड हो रहा है...", "Loading Test...")}</h1>
          </div>
        </div>

        {testInfo?.description && <p className="mt-3 text-sm text-slate-300">{tx(testInfo.description)}</p>}

        {testInfo && (
          <div className="mt-5 grid grid-cols-3 gap-3 rounded-xl bg-slate-950 p-4 border border-slate-800 text-center">
            <div>
              <p className="text-[11px] uppercase text-slate-400">{tr("समय", "Duration")}</p>
              <p className="text-lg font-bold text-amber-300">{testInfo.duration_minutes} min</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-slate-400">{tr("प्रश्न", "Questions")}</p>
              <p className="text-lg font-bold text-white">{testInfo.question_count}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase text-slate-400">{tr("कुल अंक", "Total Marks")}</p>
              <p className="text-lg font-bold text-emerald-400">{testInfo.total_marks}</p>
            </div>
          </div>
        )}

        <div className="mt-5 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-100">
          <p className="font-bold text-amber-300 flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4" />
            {tr("शुरू करने से पहले नियम पढ़ें:", "Please Read Before You Start:")}
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>{tr("यह टेस्ट फुल स्क्रीन में चलेगा (कोई मेन्यू या हेल्पर नहीं दिखेगा)।", "This test stays in Full Screen (no menus or Study Helper visible).")}</li>
            <li>{tr("दूसरा टैब खोलने या स्क्रीन छोड़ने पर टेस्ट तुरंत समाप्त हो जाएगा।", "Opening another tab or leaving Full Screen will end the test immediately.")}</li>
            <li>{tr("कॉपी, पेस्ट और राइट-क्लिक बंद रहेंगे।", "Copy, paste, and right-click are turned off during the test.")}</li>
            <li>{tr("सबमिट या बाहर निकलते ही स्कोर तुरंत दिख जाएगा।", "Your score will appear right away as soon as you finish or leave.")}</li>
            <li>{tr("एक छात्र एक टेस्ट केवल 1 बार दे सकता है।", "Each student gets 1 chance per test.")}</li>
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
            {tr("फुल-स्क्रीन में टेस्ट शुरू करें", "Enter Full-Screen & Start Exam")}
          </button>
        ) : (
          <div className="mt-6 rounded-xl bg-slate-800 py-3 text-center text-sm text-slate-400">
            {tr("यह टेस्ट अभी सक्रिय नहीं है।", "This test is not currently active.")}
          </div>
        )}
      </div>
    </div>
  );
}
