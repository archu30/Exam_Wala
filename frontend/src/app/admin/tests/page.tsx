"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-context";
import type { Note, PDFDoc, Question, TestSummary } from "@/lib/types";

export default function AdminTestsPage() {
  const { isAdmin } = useAuth();
  const { lang, tr, translateBatch } = useLanguage();
  const [tests, setTests] = useState<TestSummary[]>([]);
  const [pdfs, setPdfs] = useState<PDFDoc[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("15");
  const [sourceRef, setSourceRef] = useState(""); // "", "pdf:1", "note:2"
  const [topic, setTopic] = useState("");
  const [mcqCount, setMcqCount] = useState("5");
  const [writtenCount, setWrittenCount] = useState("2");
  const [mcqMarks, setMcqMarks] = useState("1");
  const [writtenMarks, setWrittenMarks] = useState("5");
  const [difficulty, setDifficulty] = useState("medium");
  const [questions, setQuestions] = useState<Question[]>([]);

  const stripLeadingZeros = (raw: string, allowDecimal = false): string => {
    if (raw === "") return "";
    if (allowDecimal) {
      const cleaned = raw.replace(/[^0-9.]/g, "");
      return cleaned.replace(/^0+(?=\d)/, "");
    }
    const digits = raw.replace(/[^0-9]/g, "");
    return digits.replace(/^0+(?=\d)/, "");
  };

  const [generating, setGenerating] = useState(false);
  const [translatingPreview, setTranslatingPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const prevLangRef = useRef<"hi" | "en">(lang);

  const loadData = async () => {
    setLoading(true);
    try {
      const [t, p, n] = await Promise.all([
        apiFetch<TestSummary[]>("/api/tests"),
        apiFetch<PDFDoc[]>("/api/pdfs"),
        apiFetch<Note[]>("/api/notes"),
      ]);
      setTests(t || []);
      setPdfs(p || []);
      setNotes(n || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Auto-translate previewed questions when Admin toggles हिंदी <-> EN
  useEffect(() => {
    if (prevLangRef.current === lang) return;
    prevLangRef.current = lang;
    if (questions.length === 0) return;

    const allTexts: string[] = [];
    for (const q of questions) {
      if (q.question_text) allTexts.push(q.question_text);
      if (q.options) {
        for (const o of q.options) if (o) allTexts.push(o);
      }
      if (q.correct_answer) allTexts.push(q.correct_answer);
      if (q.grading_rubric) allTexts.push(q.grading_rubric);
    }
    if (allTexts.length === 0) return;

    setTranslatingPreview(true);
    translateBatch(allTexts, lang)
      .then((map) => {
        const tx = (s?: string | null) => {
          const k = (s || "").trim();
          return k && map[k] ? map[k] : s || "";
        };
        setQuestions((prev) =>
          prev.map((q) => ({
            ...q,
            question_text: tx(q.question_text),
            options: q.options ? q.options.map((o) => tx(o)) : null,
            correct_answer: tx(q.correct_answer),
            grading_rubric: tx(q.grading_rubric),
          }))
        );
      })
      .finally(() => setTranslatingPreview(false));
  }, [lang, translateBatch]);

  if (!isAdmin) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          Admin permission required to manage tests.
        </div>
      </AppShell>
    );
  }

  const handleGenerate = async () => {
    setError("");
    setMsg("");
    setGenerating(true);
    const sourcePdfId = sourceRef.startsWith("pdf:") ? Number(sourceRef.slice(4)) : null;
    const sourceNoteId = sourceRef.startsWith("note:") ? Number(sourceRef.slice(5)) : null;
    try {
      const res = await apiFetch<{ used_llm: boolean; message: string; questions: Question[] }>(
        "/api/tests/generate-questions",
        {
          method: "POST",
          body: JSON.stringify({
            topic: topic || title,
            source_pdf_id: sourcePdfId,
            source_note_id: sourceNoteId,
            mcq_count: Number(mcqCount || 0),
            written_count: Number(writtenCount || 0),
            mcq_marks: Number(mcqMarks || 1),
            written_marks: Number(writtenMarks || 1),
            difficulty,
            lang,
          }),
        }
      );
      setQuestions((prev) => [...prev, ...res.questions]);
      setMsg(res.message);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const addBlankQuestion = (type: "mcq" | "written") => {
    setQuestions((prev) => [
      ...prev,
      {
        type,
        question_text: "",
        options: type === "mcq" ? ["Option A", "Option B", "Option C", "Option D"] : null,
        correct_answer: type === "mcq" ? "Option A" : "",
        grading_rubric: type === "written" ? "Key concepts and clear explanation" : "",
        marks: type === "mcq" ? 1 : 5,
      },
    ]);
  };

  const updateQuestion = (idx: number, patch: Partial<Question>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleCreateTest = async (publishNow: boolean) => {
    if (!title.trim()) {
      setError("Please enter a test title.");
      return;
    }
    if (questions.length === 0) {
      setError("Add or generate at least 1 question.");
      return;
    }
    setError("");
    setMsg("");
    setSaving(true);
    const sourcePdfId = sourceRef.startsWith("pdf:") ? Number(sourceRef.slice(4)) : null;
    const sourceNoteId = sourceRef.startsWith("note:") ? Number(sourceRef.slice(5)) : null;
    try {
      const created = await apiFetch<{ id: number }>("/api/tests", {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          duration_minutes: Number(durationMinutes || 15),
          source_pdf_id: sourcePdfId,
          source_note_id: sourceNoteId,
          questions,
        }),
      });
      if (publishNow) {
        const pub = await apiFetch<{ message: string }>(`/api/tests/${created.id}/publish`, {
          method: "POST",
        });
        setMsg(pub.message);
      } else {
        setMsg("Draft test saved!");
      }
      setTitle("");
      setDescription("");
      setTopic("");
      setQuestions([]);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async (id: number) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/tests/${id}/publish`, { method: "POST" });
      setMsg(res.message);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleClose = async (id: number) => {
    try {
      await apiFetch(`/api/tests/${id}/close`, { method: "POST" });
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this test and all its submissions?")) return;
    try {
      await apiFetch(`/api/tests/${id}`, { method: "DELETE" });
      await loadData();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const totalMarks = questions.reduce((sum, q) => sum + Number(q.marks || 0), 0);

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-indigo-600" />
            {tr("टेस्ट बनाएं व मैनेज करें", "Create & Manage Tests")}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {tr(
              "टेस्ट का समय सेट करें, किसी भी नोट या PDF से हिंदी/इंग्लिश में प्रश्न बनाएं और सभी छात्रों को सूचित करें।",
              "Set the test time, auto-create questions from any Note or PDF, and notify all students when ready."
            )}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}
        {msg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{msg}</div>
        )}

        {/* Builder Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <h2 className="text-lg font-bold text-slate-900">Create New Test</h2>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Test Title *</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. DBMS Mid-Term Test 1"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Duration (Minutes) *</label>
              <input
                type="text"
                inputMode="numeric"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(stripLeadingZeros(e.target.value))}
                placeholder="15"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Syllabus instructions for students..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Pick a Note or PDF (optional)</label>
              <select
                value={sourceRef}
                onChange={(e) => setSourceRef(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">None (Use topic only)</option>
                {notes.length > 0 && (
                  <optgroup label="Notes">
                    {notes.map((n) => (
                      <option key={`n-${n.id}`} value={`note:${n.id}`}>
                        Note: {n.title}
                      </option>
                    ))}
                  </optgroup>
                )}
                {pdfs.length > 0 && (
                  <optgroup label="PDFs">
                    {pdfs.map((p) => (
                      <option key={`p-${p.id}`} value={`pdf:${p.id}`}>
                        PDF: {p.title}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* Auto-Create Box */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-indigo-900 flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                {tr("ऑटो प्रश्न बनाएं", "Auto-Create Questions")}
              </h3>
              <span className="rounded-full bg-white border border-indigo-200 px-3 py-1 text-xs font-semibold text-indigo-800">
                Will add:{" "}
                <strong>{Number(mcqCount || 0) + Number(writtenCount || 0)} questions</strong> •{" "}
                <strong>
                  {Number(mcqCount || 0) * Number(mcqMarks || 0) +
                    Number(writtenCount || 0) * Number(writtenMarks || 0)}{" "}
                  marks
                </strong>
              </span>
            </div>

            {/* Topic */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-indigo-900">
                Topic / Chapter Name
              </label>
              <input
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. President's Rule in Bihar GK"
                className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Clear MCQ & Written Sections Side-by-Side */}
            <div className="grid gap-3 md:grid-cols-2">
              {/* MCQ Section */}
              <div className="rounded-xl border border-indigo-200/80 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-800">Multiple Choice (MCQ)</p>
                  <span className="text-[11px] font-semibold text-indigo-600">
                    = {Number(mcqCount || 0) * Number(mcqMarks || 0)} marks
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Number of MCQs
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={mcqCount}
                      onChange={(e) => setMcqCount(stripLeadingZeros(e.target.value))}
                      onBlur={() => {
                        const n = Math.min(20, Math.max(0, Number(mcqCount || 0)));
                        setMcqCount(String(n));
                      }}
                      placeholder="0"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Marks for each MCQ
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={mcqMarks}
                      onChange={(e) => setMcqMarks(stripLeadingZeros(e.target.value, true))}
                      placeholder="1"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">Marks given for 1 correct MCQ</p>
                  </div>
                </div>
              </div>

              {/* Written Section */}
              <div className="rounded-xl border border-indigo-200/80 bg-white p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-slate-800">Written Answers</p>
                  <span className="text-[11px] font-semibold text-indigo-600">
                    = {Number(writtenCount || 0) * Number(writtenMarks || 0)} marks
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Number of Written Qs
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={writtenCount}
                      onChange={(e) => setWrittenCount(stripLeadingZeros(e.target.value))}
                      onBlur={() => {
                        const n = Math.min(10, Math.max(0, Number(writtenCount || 0)));
                        setWrittenCount(String(n));
                      }}
                      placeholder="0"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Marks for each Written
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={writtenMarks}
                      onChange={(e) => setWrittenMarks(stripLeadingZeros(e.target.value, true))}
                      placeholder="5"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">Maximum marks for 1 written answer</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Difficulty & Action Buttons */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pt-1">
              <div className="w-full sm:w-44">
                <label className="mb-1 block text-[11px] font-semibold text-indigo-900">
                  Difficulty Level
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-base sm:text-xs font-medium"
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={generating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {generating
                    ? tr("प्रश्न बन रहे हैं...", "Creating...")
                    : tr("प्रश्न बनाएं (हिंदी)", "Create Questions (EN)")}
                </button>
                <button
                  type="button"
                  onClick={() => addBlankQuestion("mcq")}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add MCQ
                </button>
                <button
                  type="button"
                  onClick={() => addBlankQuestion("written")}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Written
                </button>
              </div>
            </div>
          </div>

          {/* Questions Editor */}
          {questions.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-800">
                  {tr("प्रश्न प्रीव्यू", "Questions Preview")} ({questions.length}) —{" "}
                  {tr("कुल अंक:", "Total Marks:")} {totalMarks}
                  {translatingPreview && (
                    <span className="ml-2 text-xs font-medium text-indigo-600">
                      {tr("भाषा बदल रही है...", "Translating...")}
                    </span>
                  )}
                </h3>
              </div>
              {questions.map((q, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold uppercase text-indigo-700">
                      Q{idx + 1} • {q.type}
                    </span>
                    <div className="flex items-center gap-2">
                      <label className="text-[11px] text-slate-500">Marks:</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={String(q.marks)}
                        onChange={(e) => {
                          const cleaned = stripLeadingZeros(e.target.value, true);
                          updateQuestion(idx, { marks: cleaned === "" ? 0 : Number(cleaned) });
                        }}
                        className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-base sm:text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={q.question_text}
                    onChange={(e) => updateQuestion(idx, { question_text: e.target.value })}
                    placeholder="Question text..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  {q.type === "mcq" && q.options && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {q.options.map((opt, oi) => (
                        <input
                          key={oi}
                          value={opt}
                          onChange={(e) => {
                            const nextOpts = [...(q.options || [])];
                            nextOpts[oi] = e.target.value;
                            updateQuestion(idx, { options: nextOpts });
                          }}
                          placeholder={`Option ${oi + 1}`}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                        />
                      ))}
                    </div>
                  )}
                  <input
                    value={q.correct_answer || ""}
                    onChange={(e) => updateQuestion(idx, { correct_answer: e.target.value })}
                    placeholder={q.type === "mcq" ? "Exact correct option text" : "Model answer key points"}
                    className="w-full rounded-lg border border-emerald-200 bg-emerald-50/40 px-3 py-1.5 text-xs"
                  />
                  {q.type === "written" && (
                    <input
                      value={q.grading_rubric || ""}
                      onChange={(e) => updateQuestion(idx, { grading_rubric: e.target.value })}
                      placeholder="Important points to check while grading"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                  )}
                </div>
              ))}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleCreateTest(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Save as Draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleCreateTest(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                >
                  <Send className="h-4 w-4" />
                  {saving ? "Publishing..." : "Publish & Notify All Students"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Existing Tests List */}
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
          <div className="border-b border-slate-100 px-4 py-3.5 sm:px-5 sm:py-4">
            <h2 className="text-base font-bold text-slate-900">All Tests ({tests.length})</h2>
          </div>

          {/* Mobile Cards */}
          <div className="divide-y divide-slate-100 md:hidden">
            {loading ? (
              <p className="px-4 py-6 text-center text-sm text-slate-400">Loading...</p>
            ) : tests.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-slate-500">No tests created yet.</p>
            ) : (
              tests.map((t) => (
                <div key={`m-${t.id}`} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900">{t.title}</p>
                      <p className="text-xs text-slate-500">
                        {t.question_count} Qs • {t.duration_minutes} min • {t.total_marks} marks • {t.attempts_count} taken
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        t.status === "active"
                          ? "bg-emerald-100 text-emerald-700"
                          : t.status === "draft"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {t.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/tests/${t.id}`}
                      className="flex-1 text-center rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-indigo-600"
                    >
                      Submissions
                    </Link>
                    {t.status === "draft" && (
                      <button
                        onClick={() => handlePublish(t.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Publish
                      </button>
                    )}
                    {t.status === "active" && (
                      <button
                        onClick={() => handleClose(t.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Close
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(t.id)}
                      className="rounded-lg border border-red-200 p-1.5 text-red-600"
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Test</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Duration</th>
                  <th className="px-5 py-3">Marks</th>
                  <th className="px-5 py-3">Attempts</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-center text-slate-400">Loading...</td>
                  </tr>
                ) : tests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-6 text-center text-slate-500">No tests created yet.</td>
                  </tr>
                ) : (
                  tests.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-slate-900">{t.title}</p>
                        <p className="text-xs text-slate-500">{t.question_count} questions</p>
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                            t.status === "active"
                              ? "bg-emerald-100 text-emerald-700"
                              : t.status === "draft"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="px-5 py-3">{t.duration_minutes} mins</td>
                      <td className="px-5 py-3">{t.total_marks}</td>
                      <td className="px-5 py-3">{t.attempts_count}</td>
                      <td className="px-5 py-3 text-right space-x-2 whitespace-nowrap">
                        <Link
                          href={`/admin/tests/${t.id}`}
                          className="inline-flex items-center rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                        >
                          Submissions
                        </Link>
                        {t.status === "draft" && (
                          <button
                            onClick={() => handlePublish(t.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Publish
                          </button>
                        )}
                        {t.status === "active" && (
                          <button
                            onClick={() => handleClose(t.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Close
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(t.id)}
                          className="text-slate-400 hover:text-red-600 align-middle"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
