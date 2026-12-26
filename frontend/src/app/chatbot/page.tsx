"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  BookOpen,
  Clock,
  ExternalLink,
  FileText,
  Globe,
  MessageSquareText,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch } from "@/lib/api";
import { useLanguage } from "@/lib/language-context";
import type { ChatMessage, Note, PDFDoc } from "@/lib/types";

function StudyHelperInner() {
  const searchParams = useSearchParams();
  const { lang, tr } = useLanguage();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [focusLabel, setFocusLabel] = useState<string>("");
  const [focusPdfId, setFocusPdfId] = useState<number | null>(null);
  const [focusNoteId, setFocusNoteId] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const paramPdf = searchParams.get("pdf_id");
    const paramNote = searchParams.get("note_id");

    apiFetch<ChatMessage[]>("/api/chat/history")
      .then((hist) => setMessages(hist || []))
      .catch(() => {});

    if (paramNote) {
      const nid = Number(paramNote);
      setFocusNoteId(nid);
      setFocusPdfId(null);
      apiFetch<Note[]>("/api/notes")
        .then((list) => {
          const found = list.find((n) => n.id === nid);
          setFocusLabel(found ? `Note: ${found.title}` : "Selected Note");
        })
        .catch(() => setFocusLabel("Selected Note"));
    } else if (paramPdf) {
      const pid = Number(paramPdf);
      setFocusPdfId(pid);
      setFocusNoteId(null);
      apiFetch<PDFDoc[]>("/api/pdfs")
        .then((list) => {
          const found = list.find((p) => p.id === pid);
          setFocusLabel(found ? `PDF: ${found.title}` : "Selected PDF");
        })
        .catch(() => setFocusLabel("Selected PDF"));
    }
  }, [searchParams]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || sending) return;
    setError("");
    setQuestion("");

    const tempUser: ChatMessage = {
      id: Date.now(),
      pdf_id: focusPdfId,
      note_id: focusNoteId,
      mode: "hybrid",
      role: "user",
      message: q,
      sources: [],
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);
    setSending(true);

    try {
      const reply = await apiFetch<ChatMessage>("/api/chat/ask", {
        method: "POST",
        body: JSON.stringify({
          question: q,
          pdf_id: focusPdfId,
          note_id: focusNoteId,
          lang,
        }),
      });
      setMessages((prev) => [...prev, reply]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    if (!confirm("Clear your saved questions?")) return;
    try {
      await apiFetch("/api/chat/history", { method: "DELETE" });
      setMessages([]);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="flex h-[calc(100dvh-10.25rem)] lg:h-[calc(100dvh-8.5rem)] flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Simple Clean Header (No options/dropdowns needed) */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5 sm:py-3.5">
        <div className="min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <MessageSquareText className="h-5 w-5 text-indigo-600 shrink-0" />
            {tr("स्टडी हेल्पर", "Study Helper")}
          </h1>
          <p className="truncate text-[11px] sm:text-xs text-slate-500">
            {tr(
              "कुछ भी पूछें — नोट्स, PDF और वेब से संदर्भ सहित जवाब मिलेगा।",
              "Ask anything — always searches your Notes, PDFs & the Web with references."
            )}
          </p>
        </div>
        <button
          onClick={handleClear}
          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:text-red-600 shrink-0"
          title="Clear questions"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Optional subtle chip only when opened directly from a Note/PDF */}
      {focusLabel && (
        <div className="flex items-center justify-between border-b border-indigo-100 bg-indigo-50/60 px-4 py-2 text-xs text-indigo-800">
          <span className="truncate font-medium">Also checking: <strong>{focusLabel}</strong></span>
          <button
            type="button"
            onClick={() => {
              setFocusLabel("");
              setFocusNoteId(null);
              setFocusPdfId(null);
            }}
            className="ml-2 inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 shrink-0"
          >
            All <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 sm:px-5 sm:py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500 px-3">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <MessageSquareText className="h-7 w-7" />
            </div>
            <h2 className="text-base font-bold text-slate-800">Ask any question!</h2>
            <p className="mt-1 max-w-md text-xs text-slate-500">
              Study doubts from Notes &amp; PDFs, or general questions like &ldquo;Aaj ki date kya hai?&rdquo; and &ldquo;Today&apos;s latest India news&rdquo; — every answer shows where it was found.
            </p>
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === "user";
          return (
            <div key={msg.id} className={`flex gap-2.5 sm:gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
              {!isUser && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">
                  <Sparkles className="h-4 w-4" />
                </div>
              )}
              <div
                className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 text-sm leading-relaxed ${
                  isUser
                    ? "bg-indigo-600 text-white rounded-br-sm"
                    : "bg-slate-100 text-slate-800 rounded-bl-sm"
                }`}
              >
                <div className="whitespace-pre-wrap">{msg.message}</div>

                {/* Always show clear References where the answer came from */}
                {!isUser && msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 border-t border-slate-200 pt-2.5">
                    <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Found in (References):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.sources.map((src, i) =>
                        src.type === "clock" ? (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-full bg-white border border-purple-200 px-2.5 py-0.5 text-[11px] font-medium text-purple-700"
                          >
                            <Clock className="h-3 w-3 shrink-0" />
                            {src.title}
                          </span>
                        ) : src.type === "note" ? (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-full bg-white border border-amber-200 px-2.5 py-0.5 text-[11px] font-medium text-amber-800"
                          >
                            <BookOpen className="h-3 w-3 shrink-0" />
                            Note: {src.title}
                          </span>
                        ) : src.type === "pdf" ? (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1 rounded-full bg-white border border-indigo-200 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700"
                          >
                            <FileText className="h-3 w-3 shrink-0" />
                            PDF: {src.title} • Page {src.page}
                          </span>
                        ) : (
                          <a
                            key={i}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-full bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50"
                          >
                            <Globe className="h-3 w-3 shrink-0" />
                            <span className="max-w-[200px] truncate">{src.title}</span>
                            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                          </a>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
              {isUser && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700">
                  <UserIcon className="h-4 w-4" />
                </div>
              )}
            </div>
          );
        })}

        {sending && (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="rounded-2xl bg-slate-100 px-4 py-3 text-xs text-slate-500 animate-pulse">
              Checking your Notes, PDFs &amp; Web for the answer...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {error && (
        <div className="mx-4 mb-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-slate-100 bg-white px-3 py-2.5 sm:px-4 sm:py-3">
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={tr("कोई भी प्रश्न पूछें (पढ़ाई, तारीख, न्यूज़, वेब)...", "Ask any question (study, date, news, web)...")}
          className="flex-1 min-w-0 rounded-xl border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
        />
        <button
          type="submit"
          disabled={sending || !question.trim()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 sm:px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}

export default function ChatbotPage() {
  return (
    <AppShell>
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading Study Helper...</div>}>
        <StudyHelperInner />
      </Suspense>
    </AppShell>
  );
}
