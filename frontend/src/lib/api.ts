export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");

const TOKEN_KEY = "exam_wala_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export function resolveFileUrl(url?: string | null): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${API_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error("Could not connect to the server. Please wait a second and try again.");
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        message = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  if (res.status === 204) return null as T;
  return res.json();
}

export async function downloadWithAuth(path: string, fallbackName: string): Promise<void> {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error("Download failed.");
  }
  const blob = await res.blob();
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const cd = res.headers.get("content-disposition") || "";
  const match = cd.match(/filename="?([^"]+)"?/i);
  a.download = match ? match[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export function formatDuration(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return "0s";
  const total = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatTerminationReason(
  reason?: string | null,
  lang: "hi" | "en" = "en"
): { label: string; color: string } {
  const hi = lang === "hi";
  switch (reason) {
    case "tab_switch":
      return {
        label: hi ? "बाहर: टैब बदला" : "Left: Switched Tab",
        color: "bg-red-100 text-red-700 border-red-200",
      };
    case "fullscreen_exit":
      return {
        label: hi ? "बाहर: फुल स्क्रीन बंद की" : "Left: Exited Full Screen",
        color: "bg-red-100 text-red-700 border-red-200",
      };
    case "window_blur":
      return {
        label: hi ? "बाहर: स्क्रीन के बाहर क्लिक किया" : "Left: Clicked Outside",
        color: "bg-orange-100 text-orange-700 border-orange-200",
      };
    case "time_expired":
      return {
        label: hi ? "समाप्त: समय पूरा हुआ" : "Ended: Time Finished",
        color: "bg-amber-100 text-amber-700 border-amber-200",
      };
    case "manual_submit":
      return {
        label: hi ? "सबमिट किया गया" : "Submitted",
        color: "bg-emerald-100 text-emerald-700 border-emerald-200",
      };
    default:
      return {
        label: reason || (hi ? "पूर्ण" : "Completed"),
        color: "bg-slate-100 text-slate-700 border-slate-200",
      };
  }
}
