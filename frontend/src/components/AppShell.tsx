"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  ClipboardCheck,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  PlaySquare,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/language-context";
import LanguageToggle from "./LanguageToggle";
import NotificationBell from "./NotificationBell";

const NAV_ITEMS = [
  { href: "/dashboard", hi: "डैशबोर्ड व रैंक", en: "Dashboard & Rank", shortHi: "रैंक", shortEn: "Rank", icon: LayoutDashboard },
  { href: "/notes", hi: "नोट्स", en: "Notes", shortHi: "नोट्स", shortEn: "Notes", icon: BookOpen },
  { href: "/pdfs", hi: "PDF लाइब्रेरी", en: "PDF Library", shortHi: "PDF", shortEn: "PDFs", icon: FileText },
  { href: "/videos", hi: "वीडियो लेक्चर", en: "YouTube Videos", shortHi: "वीडियो", shortEn: "Videos", icon: PlaySquare },
  { href: "/chatbot", hi: "स्टडी हेल्पर", en: "Study Helper", shortHi: "हेल्पर", shortEn: "Helper", icon: MessageSquareText },
  { href: "/tests", hi: "टेस्ट व स्कोर", en: "Tests & Scores", shortHi: "टेस्ट", shortEn: "Tests", icon: ClipboardCheck },
];

const MOBILE_BOTTOM_ITEMS = [
  { href: "/dashboard", hi: "रैंक", en: "Rank", icon: LayoutDashboard },
  { href: "/notes", hi: "नोट्स", en: "Notes", icon: BookOpen },
  { href: "/pdfs", hi: "PDF", en: "PDFs", icon: FileText },
  { href: "/chatbot", hi: "हेल्पर", en: "Helper", icon: MessageSquareText },
  { href: "/tests", hi: "टेस्ट", en: "Tests", icon: ClipboardCheck },
];

const ADMIN_ITEMS = [
  { href: "/admin/tests", hi: "टेस्ट बनाएं व मैनेज करें", en: "Create & Manage Tests", icon: ShieldCheck },
  { href: "/admin/users", hi: "स्टूडेंट्स व साइन-इन", en: "Students & Sign-ins", icon: Users },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, isAdmin, logout } = useAuth();
  const { isHindi, tr } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
          <p className="mt-3 text-sm text-slate-500">Loading Exam_Wala...</p>
        </div>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    router.replace("/login");
  };

  const navLinks = (
    <nav className="flex-1 overflow-y-auto space-y-1 px-3 py-4">
      <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {tr("पढ़ाई", "Learning")}
      </p>
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
              active
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {isHindi ? item.hi : item.en}
          </Link>
        );
      })}

      {isAdmin && (
        <>
          <p className="px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {tr("एडमिन पैनल", "Admin Panel")}
          </p>
          {ADMIN_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-slate-900 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {isHindi ? item.hi : item.en}
              </Link>
            );
          })}
        </>
      )}
    </nav>
  );

  const profileFooter = (
    <div className="border-t border-slate-100 p-3">
      <div className="mb-2 flex items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
          {(user.full_name || user.username).slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-slate-900">{user.full_name}</p>
          <p className="truncate text-[11px] text-slate-500">@{user.username}</p>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
            isAdmin ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-700"
          }`}
        >
          {user.role}
        </span>
      </div>
      <button
        onClick={handleLogout}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition"
      >
        <LogOut className="h-3.5 w-3.5" />
        Logout
      </button>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200 lg:bg-white lg:fixed lg:inset-y-0">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-100 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 leading-tight">Exam_Wala</h1>
            <p className="text-[11px] text-slate-500">Study &amp; Test Hub</p>
          </div>
        </div>
        {navLinks}
        {profileFooter}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <aside className="relative flex w-72 max-w-[85vw] flex-col bg-white shadow-2xl pb-safe">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <span className="font-bold text-slate-900">Exam_Wala</span>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {navLinks}
            {profileFooter}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0 w-full">
        <header className="sticky top-0 z-30 flex h-14 sm:h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 active:bg-slate-100 lg:hidden shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-800">
                Hi, <span className="text-indigo-600">{user.full_name}</span>
              </p>
              <p className="hidden sm:block truncate text-[11px] text-slate-500">
                {isAdmin
                  ? "Full access: manage notes, PDFs, videos, tests and student results"
                  : "Read notes & PDFs, watch videos, ask doubts, take tests and view ranks"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <LanguageToggle />
            <NotificationBell />
          </div>
        </header>

        <main className="flex-1 p-3.5 pb-24 sm:p-6 lg:pb-8 max-w-7xl w-full mx-auto min-w-0">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur pb-safe lg:hidden"
      >
        <div className="grid grid-cols-5 h-16">
          {MOBILE_BOTTOM_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-semibold transition ${
                  active ? "text-indigo-600" : "text-slate-500 active:text-slate-800"
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    active ? "bg-indigo-50 text-indigo-600" : ""
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span>{isHindi ? item.hi : item.en}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
