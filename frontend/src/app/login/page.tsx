"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  GraduationCap,
  Lock,
  ShieldCheck,
  Trophy,
  User as UserIcon,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-context";
import LanguageToggle from "@/components/LanguageToggle";

export default function LoginPage() {
  const { user, loading, login, register } = useAuth();
  const { tr } = useLanguage();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      router.replace("/dashboard");
    }
  }, [loading, user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(username, password);
      } else {
        await register({
          username,
          full_name: fullName,
          email: email || undefined,
          password,
        });
      }
      router.replace("/dashboard");
    } catch (err: any) {
      setError(err?.message || "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-50">
      {/* Left Hero Panel */}
      <div className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-indigo-700 via-indigo-800 to-slate-900 p-12 text-white">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Exam_Wala</h1>
            <p className="text-xs text-indigo-200">Study &amp; Test Hub</p>
          </div>
        </div>

        <div className="space-y-6">
          <h2 className="text-4xl font-bold leading-tight">
            Padho Smartly, Practice Karo, aur Top 3 Leaderboard Mein Aao.
          </h2>
          <p className="text-indigo-100 text-base max-w-lg">
            Notes, PDFs, Video Lessons, quick doubt answers from your Notes, PDFs &amp; the Web, timed full-screen tests, and live rankings — all in one simple place.
          </p>

          <div className="grid gap-3 max-w-lg pt-2">
            <div className="flex items-center gap-3 rounded-xl bg-white/10 p-3.5 backdrop-blur">
              <Bot className="h-5 w-5 text-amber-300 shrink-0" />
              <span className="text-sm">Ask doubts straight from your Notes, PDFs &amp; Web</span>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-white/10 p-3.5 backdrop-blur">
              <ShieldCheck className="h-5 w-5 text-emerald-300 shrink-0" />
              <span className="text-sm">Full-screen tests with instant score as soon as you finish</span>
            </div>
            <div className="flex items-center gap-3 rounded-xl bg-white/10 p-3.5 backdrop-blur">
              <Trophy className="h-5 w-5 text-yellow-300 shrink-0" />
              <span className="text-sm">Top 3 cards &amp; fair ranking by fastest time on ties</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-indigo-300">Safe &amp; private sign-in for teachers and students</p>
      </div>

      {/* Right Auth Form */}
      <div className="relative flex items-center justify-center p-4 sm:p-10 min-h-screen lg:min-h-0">
        <div className="absolute right-4 top-4">
          <LanguageToggle />
        </div>
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Exam_Wala</h1>
              <p className="text-xs text-slate-500">Study &amp; Test Hub</p>
            </div>
          </div>

          <div className="mb-6 flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError("");
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              Login (Admin / User)
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError("");
              }}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold transition ${
                mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              Student Signup
            </button>
          </div>

          <h2 className="text-xl font-bold text-slate-900">
            {mode === "login" ? "Sign in to your account" : "Create a student account"}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {mode === "login"
              ? "Admin and students log in here with their own credentials."
              : "New accounts are created as view-only students."}
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rahul Kumar"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Email (optional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="rahul@example.com"
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                {mode === "login" ? "Username or Email" : "Username"}
              </label>
              <div className="relative">
                <UserIcon className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3.5 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  minLength={mode === "register" ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-slate-300 py-2.5 pl-9 pr-3.5 text-base sm:text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition shadow-sm"
            >
              {submitting
                ? "Please wait..."
                : mode === "login"
                ? "Sign In"
                : "Create Student Account"}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            Admin and students sign in with separate accounts. Sign-in times are saved safely.
          </p>
        </div>
      </div>
    </div>
  );
}
