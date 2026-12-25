"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Download,
  Eye,
  FileText,
  MessageSquareText,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch, downloadWithAuth, resolveFileUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Note, PDFDoc } from "@/lib/types";

export default function NotesPage() {
  const { isAdmin } = useAuth();
  const [notes, setNotes] = useState<Note[]>([]);
  const [pdfs, setPdfs] = useState<PDFDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNote, setSelectedNote] = useState<Note | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<{ title: string; url: string } | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("General");
  const [content, setContent] = useState("");
  const [linkedPdfId, setLinkedPdfId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadData = async () => {
    setLoading(true);
    try {
      const [noteData, pdfData] = await Promise.all([
        apiFetch<Note[]>("/api/notes"),
        apiFetch<PDFDoc[]>("/api/pdfs"),
      ]);
      setNotes(noteData || []);
      setPdfs(pdfData || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("title", title);
      fd.append("subject", subject);
      fd.append("content", content);
      if (linkedPdfId) fd.append("linked_pdf_id", linkedPdfId);
      if (file) fd.append("file", file);
      await apiFetch("/api/notes", { method: "POST", body: fd });
      setTitle("");
      setSubject("General");
      setContent("");
      setLinkedPdfId("");
      setFile(null);
      setShowForm(false);
      await loadData();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this note?")) return;
    try {
      await apiFetch(`/api/notes/${id}`, { method: "DELETE" });
      await loadData();
      if (selectedNote?.id === id) setSelectedNote(null);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleDownload = async (note: Note) => {
    try {
      if (note.linked_pdf_url && !note.file_url) {
        window.open(resolveFileUrl(note.linked_pdf_url), "_blank", "noopener,noreferrer");
        return;
      }
      await downloadWithAuth(`/api/notes/${note.id}/download`, note.file_name || `${note.title}.txt`);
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
              <BookOpen className="h-6 w-6 text-indigo-600" />
              Notes
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {isAdmin
                ? "Add study notes, link them to PDFs, and let students ask questions directly from any note."
                : "Read or download notes, open linked PDFs, and ask doubts directly from any note."}
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={() => setShowForm((v) => !v)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition"
            >
              <Plus className="h-4 w-4" />
              Add Note
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {isAdmin && showForm && (
          <form onSubmit={handleCreate} className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">Add New Note</h2>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. DBMS Easy Summary"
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
                <label className="mb-1 block text-xs font-semibold text-slate-700">Link to a PDF (optional)</label>
                <select
                  value={linkedPdfId}
                  onChange={(e) => setLinkedPdfId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">No linked PDF</option>
                  {pdfs.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Note Text</label>
              <textarea
                rows={6}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write clear study notes here — students can also ask questions from this note..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Attach a File (optional: TXT, PDF, DOCX)</label>
              <input
                type="file"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? "Saving..." : "Save Note"}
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
        ) : notes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No notes added yet.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {notes.map((note) => (
              <div key={note.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:shadow transition">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
                      {note.subject || "General"}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      Ready to Ask
                    </span>
                  </div>
                  {isAdmin && (
                    <button
                      onClick={() => handleDelete(note.id)}
                      className="text-slate-400 hover:text-red-600"
                      title="Delete Note"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <h3 className="mt-3 text-base font-bold text-slate-900">{note.title}</h3>
                <p className="mt-1.5 flex-1 text-sm text-slate-600 line-clamp-3">
                  {note.content || (note.file_name ? `Attached file: ${note.file_name}` : "Open note to view details.")}
                </p>

                {note.linked_pdf_id && note.linked_pdf_title && (
                  <button
                    type="button"
                    onClick={() =>
                      note.linked_pdf_url &&
                      setPreviewPdfUrl({ title: note.linked_pdf_title!, url: resolveFileUrl(note.linked_pdf_url) })
                    }
                    className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Linked PDF: {note.linked_pdf_title}
                  </button>
                )}

                <div className="mt-4 flex flex-col gap-2 pt-3 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setSelectedNote(note)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Read
                    </button>
                    <button
                      onClick={() => handleDownload(note)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </button>
                  </div>
                  <Link
                    href={`/chatbot?note_id=${note.id}`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    Ask Questions from This Note
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Read Note Modal */}
        {selectedNote && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase text-indigo-600">
                    {selectedNote.subject || "General"}
                  </span>
                  <h2 className="text-lg font-bold text-slate-900">{selectedNote.title}</h2>
                </div>
                <button onClick={() => setSelectedNote(null)} className="text-slate-400 hover:text-slate-700">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-6 py-5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {selectedNote.content || "No text written. Use Download or Open Linked PDF below."}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/chatbot?note_id=${selectedNote.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    Ask Doubts
                  </Link>
                  {selectedNote.linked_pdf_url && (
                    <button
                      onClick={() =>
                        setPreviewPdfUrl({
                          title: selectedNote.linked_pdf_title || "Linked PDF",
                          url: resolveFileUrl(selectedNote.linked_pdf_url),
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Open Linked PDF
                    </button>
                  )}
                </div>
                <button
                  onClick={() => handleDownload(selectedNote)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Linked PDF Preview Modal */}
        {previewPdfUrl && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-2 sm:p-4">
            <div className="flex h-[92dvh] w-full max-w-5xl flex-col rounded-2xl bg-white shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
                <h2 className="truncate text-sm sm:text-base font-bold text-slate-900">{previewPdfUrl.title}</h2>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={previewPdfUrl.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="sm:hidden rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Open PDF
                  </a>
                  <button onClick={() => setPreviewPdfUrl(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>
              <iframe src={previewPdfUrl.url} className="flex-1 w-full bg-slate-100" title={previewPdfUrl.title} />
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
