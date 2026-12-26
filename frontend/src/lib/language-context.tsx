"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch } from "./api";

export type AppLang = "hi" | "en";

const LANG_KEY = "exam_wala_lang";

interface LanguageContextValue {
  lang: AppLang;
  isHindi: boolean;
  setLang: (next: AppLang) => void;
  toggleLang: () => void;
  tr: (hiText: string, enText: string) => string;
  translateBatch: (texts: string[], targetLang?: AppLang) => Promise<Record<string, string>>;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  // Default language is Hindi ("hi")
  const [lang, setLangState] = useState<AppLang>("hi");
  const memoryCacheRef = useRef<Record<string, Record<string, string>>>({
    hi: {},
    en: {},
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "hi") {
      setLangState(saved);
    } else {
      window.localStorage.setItem(LANG_KEY, "hi");
    }
  }, []);

  const setLang = useCallback((next: AppLang) => {
    setLangState(next);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANG_KEY, next);
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: AppLang = prev === "hi" ? "en" : "hi";
      if (typeof window !== "undefined") {
        window.localStorage.setItem(LANG_KEY, next);
      }
      return next;
    });
  }, []);

  const tr = useCallback(
    (hiText: string, enText: string) => (lang === "hi" ? hiText : enText),
    [lang]
  );

  const translateBatch = useCallback(
    async (texts: string[], targetLang?: AppLang): Promise<Record<string, string>> => {
      const target: AppLang = targetLang || lang;
      const cache = memoryCacheRef.current[target] || {};
      const out: Record<string, string> = {};
      const missing: string[] = [];
      const seen = new Set<string>();

      for (const raw of texts) {
        const s = (raw || "").trim();
        if (!s || seen.has(s)) continue;
        seen.add(s);
        if (cache[s]) {
          out[s] = cache[s];
        } else {
          missing.push(s);
        }
      }

      if (missing.length > 0) {
        try {
          const res = await apiFetch<{
            target_lang: string;
            translations: Record<string, string>;
          }>("/api/translate/batch", {
            method: "POST",
            body: JSON.stringify({ texts: missing, target_lang: target }),
          });
          const serverMap = res?.translations || {};
          for (const key of Object.keys(serverMap)) {
            cache[key] = serverMap[key];
            out[key] = serverMap[key];
          }
          memoryCacheRef.current[target] = cache;
        } catch {
          for (const m of missing) {
            out[m] = m;
          }
        }
      }

      return out;
    },
    [lang]
  );

  return (
    <LanguageContext.Provider
      value={{
        lang,
        isHindi: lang === "hi",
        setLang,
        toggleLang,
        tr,
        translateBatch,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used inside LanguageProvider");
  return ctx;
}
