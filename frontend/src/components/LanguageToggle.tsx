"use client";

import { useLanguage } from "@/lib/language-context";

export default function LanguageToggle({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language switch"
      className={`inline-flex items-center rounded-full p-0.5 text-[11px] font-bold border shrink-0 ${
        dark
          ? "border-slate-700 bg-slate-800/90 text-slate-300"
          : "border-slate-200 bg-slate-100 text-slate-600"
      }`}
    >
      <button
        type="button"
        onClick={() => setLang("hi")}
        className={`rounded-full px-2.5 py-1 transition whitespace-nowrap ${
          lang === "hi"
            ? dark
              ? "bg-indigo-500 text-white shadow-sm"
              : "bg-indigo-600 text-white shadow-sm"
            : dark
            ? "hover:text-white"
            : "hover:text-slate-900"
        }`}
      >
        हिंदी
      </button>
      <button
        type="button"
        onClick={() => setLang("en")}
        className={`rounded-full px-2.5 py-1 transition whitespace-nowrap ${
          lang === "en"
            ? dark
              ? "bg-indigo-500 text-white shadow-sm"
              : "bg-indigo-600 text-white shadow-sm"
            : dark
            ? "hover:text-white"
            : "hover:text-slate-900"
        }`}
      >
        EN
      </button>
    </div>
  );
}
