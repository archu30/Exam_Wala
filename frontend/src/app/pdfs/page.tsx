"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  MessageSquareText,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch, resolveFileUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { PDFDoc } from "@/lib/types";

export default function PDFsPage() {
  const { isAdmin } = useAuth();
  const [pdfs, setPdfs] = useState<PDFDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<PDFDoc | null>(null);
  const [showUpload, setShowUpload] = useState(false);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("General");
  const [description, setDescription] = useState("");
  const [alsoAddNote, setAlsoAddNote] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const loadPdfs = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<PDFDoc[]>("/api/pdfs");
      setPdfs(data || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPdfs();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please choose a PDF file.");
      return;
    }
    setError("");
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("title", title);
      fd.append("subject", subject);
      fd.append("description", description);
      fd.append("also_add_note", alsoAddNote ? "true" : "false");
      fd.append("file", file);
      await apiFetch("/api/pdfs/upload", { method: "POST", body: fd });
      setTitle("");
      setSubject("General");
      setDescription("");
      setAlsoAddNote(true);
      setFile(null);
      setShowUpload(false);
      await loadPdfs();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleRefresh = async (id: number) => {
    try {
      await apiFetch(`/api/pdfs/${id}/reingest`, { method: "POST" });
      await loadPdfs();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this PDF?")) return;
    try {
      await apiFetch(`/api/pdfs/${id}`, { method: "DELETE" });
      await loadPdfs();
      if (viewing?.id === id) setViewing(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-6 w-6 text-indigo-600" />
              PDF Library
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {isAdmin
                ? "Upload PDFs — they automatically connect with Notes and become ready for student questions."
                : "Read PDFs right here, jump to linked Notes, and ask doubts from any PDF."}
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={() => setShowUpload((v) => !v)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition"
            >
              <Upload className="h-4 w-4" />
              Upload PDF
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {isAdmin && showUpload && (
          <form onSubmit={handleUpload} className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">Upload a New PDF</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Operating Systems Unit 1"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Computer Science"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">PDF File *</label>
                <input
                  required
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-indigo-700"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Short Summary</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What topics are covered inside this PDF?"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoAddNote}
                onChange={(e) => setAlsoAddNote(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Also add a linked card in Notes so students can find it in both places
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowUpload(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {uploading ? "Uploading..." : "Upload PDF"}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : pdfs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No PDFs uploaded yet.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {pdfs.map((doc) => (
              <div key={doc.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      doc.ingestion_status === "ready"
                        ? "bg-emerald-50 text-emerald-700"
                        : doc.ingestion_status === "failed"
                        ? "bg-red-50 text-red-700"
                        : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {doc.ingestion_status === "ready" ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <AlertCircle className="h-3 w-3" />
                    )}
                    {doc.ingestion_status === "ready"
                      ? "Ready to Ask"
                      : doc.ingestion_status === "failed"
                      ? "Needs Refresh"
                      : "Preparing..."}
                  </span>
                  {isAdmin && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => handleRefresh(doc.id)}
                        className="text-slate-400 hover:text-indigo-600"
                        title="Refresh Search"
                      >
                        <RefreshCw className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(doc.id)}
                        className="text-slate-400 hover:text-red-600"
                        title="Delete PDF"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                <h3 className="mt-3 text-base font-bold text-slate-900">{doc.title}</h3>
                <p className="mt-1 flex-1 text-sm text-slate-600 line-clamp-2">
                  {doc.description || doc.file_name}
                </p>

                {doc.linked_notes && doc.linked_notes.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {doc.linked_notes.map((n) => (
                      <Link
                        key={n.id}
                        href="/notes"
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <BookOpen className="h-3 w-3" />
                        Note: {n.title}
                      </Link>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                  <span>{doc.page_count} page{doc.page_count === 1 ? "" : "s"}</span>
                  <span>{(doc.file_size / (1024 * 1024)).toFixed(2)} MB</span>
                </div>
                {doc.error_message && (
                  <p className="mt-2 rounded bg-red-50 p-2 text-[11px] text-red-600">{doc.error_message}</p>
                )}

                <div className="mt-4 flex flex-col gap-2">
                  <button
                    onClick={() => setViewing(doc)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Read PDF
                  </button>
                  <Link
                    href={`/chatbot?pdf_id=${doc.id}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    Ask Questions from This PDF
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* PDF Viewer Modal */}
        {viewing && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4">
            <div className="flex h-[92dvh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-sm sm:text-base font-bold text-slate-900">{viewing.title}</h2>
                  <p className="truncate text-[11px] sm:text-xs text-slate-500">{viewing.file_name} • {viewing.page_count} pages</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={resolveFileUrl(viewing.file_url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sm:hidden inline-flex items-center rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Open Full PDF
                  </a>
                  <Link
                    href={`/chatbot?pdf_id=${viewing.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    Ask Doubts
                  </Link>
                  <button onClick={() => setViewing(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <iframe
                src={resolveFileUrl(viewing.file_url)}
                className="flex-1 w-full bg-slate-100"
                title={viewing.title}
              />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
