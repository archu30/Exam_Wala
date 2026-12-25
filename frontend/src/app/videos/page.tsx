"use client";

import { useEffect, useState } from "react";
import { Clock, ExternalLink, PlaySquare, Plus, Trash2 } from "lucide-react";
import AppShell from "@/components/AppShell";
import { apiFetch, formatDuration } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { VideoItem } from "@/lib/types";

export default function VideosPage() {
  const { isAdmin } = useAuth();
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [description, setDescription] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadVideos = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<VideoItem[]>("/api/videos");
      setVideos(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVideos();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      await apiFetch("/api/videos", {
        method: "POST",
        body: JSON.stringify({
          title,
          youtube_url: youtubeUrl,
          description,
          duration_minutes: durationMinutes ? Number(durationMinutes) : null,
        }),
      });
      setTitle("");
      setYoutubeUrl("");
      setDescription("");
      setDurationMinutes("");
      setShowForm(false);
      await loadVideos();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Delete this video?")) return;
    try {
      await apiFetch(`/api/videos/${id}`, { method: "DELETE" });
      await loadVideos();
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
              <PlaySquare className="h-6 w-6 text-red-600" />
              YouTube Video Lectures
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Short lectures play directly inside the app; long videos (&gt; 20 min) show a &ldquo;Watch on YouTube&rdquo; card.
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={() => setShowForm((v) => !v)}
              className="w-full sm:w-auto shrink-0 whitespace-nowrap inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 transition"
            >
              <Plus className="h-4 w-4" />
              Add YouTube Video
            </button>
          )}
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {isAdmin && showForm && (
          <form onSubmit={handleAdd} className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">Add YouTube Video Link</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Video Title *</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. SQL Joins Explained"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Duration in Minutes (optional)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={durationMinutes}
                  onChange={(e) => {
                    const cleaned = e.target.value
                      .replace(/[^0-9.]/g, "")
                      .replace(/^0+(?=\d)/, "");
                    setDurationMinutes(cleaned);
                  }}
                  placeholder="e.g. 45 (shows Watch on YouTube if > 20)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-base sm:text-sm focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">YouTube URL *</label>
              <input
                required
                value={youtubeUrl}
                onChange={(e) => setYoutubeUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Description</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary of the lecture..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? "Adding..." : "Add Video"}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="grid gap-5 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : videos.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No YouTube videos added yet.
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {videos.map((v) => (
              <div key={v.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm flex flex-col">
                {v.allow_embed ? (
                  <div className="aspect-video bg-slate-900">
                    <iframe
                      className="h-full w-full"
                      src={`https://www.youtube-nocookie.com/embed/${v.youtube_id}`}
                      title={v.title}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <div className="relative aspect-video bg-slate-900 overflow-hidden">
                    <img
                      src={`https://img.youtube.com/vi/${v.youtube_id}/hqdefault.jpg`}
                      alt={v.title}
                      className="h-full w-full object-cover opacity-60"
                    />
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/50 p-4 text-center text-white">
                      <span className="mb-2 rounded-full bg-amber-500/90 px-3 py-1 text-xs font-bold text-slate-950">
                        Long Video ({v.duration_seconds ? formatDuration(v.duration_seconds) : "> 20 min"})
                      </span>
                      <a
                        href={v.youtube_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-bold text-white shadow-lg hover:bg-red-700 transition"
                      >
                        <ExternalLink className="h-4 w-4" />
                        Watch on YouTube
                      </a>
                    </div>
                  </div>
                )}

                <div className="p-4 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">{v.title}</h3>
                    {isAdmin && (
                      <button
                        onClick={() => handleDelete(v.id)}
                        className="text-slate-400 hover:text-red-600 shrink-0"
                        title="Delete Video"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  {v.description && <p className="mt-1 text-sm text-slate-600">{v.description}</p>}
                  <div className="mt-auto pt-3 flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {v.duration_seconds ? formatDuration(v.duration_seconds) : "Standard length"}
                    </span>
                    <a
                      href={v.youtube_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-red-600 hover:underline"
                    >
                      Watch on YouTube
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
