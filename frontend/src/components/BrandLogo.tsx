import React from "react";

interface BrandLogoProps {
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
  subtitle?: string;
}

export default function BrandLogo({
  variant = "light",
  size = "md",
  subtitle = "Study & Test Hub",
}: BrandLogoProps) {
  const iconBox =
    size === "lg" ? "h-12 w-12" : size === "sm" ? "h-8 w-8" : "h-10 w-10";
  const titleSize =
    size === "lg" ? "text-xl" : size === "sm" ? "text-sm" : "text-[15px]";

  const isDark = variant === "dark";

  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className={`shrink-0 ${iconBox}`}>
        <svg viewBox="0 0 64 64" fill="none" className="h-full w-full drop-shadow-sm">
          <defs>
            <linearGradient id="mew-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor={isDark ? "#285296" : "#1B3B6F"} />
              <stop offset="100%" stopColor="#0B1930" />
            </linearGradient>
            <linearGradient id="mew-gold" x1="12" y1="14" x2="52" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="16" fill="url(#mew-bg)" />
          <rect
            x="2.5"
            y="2.5"
            width="59"
            height="59"
            rx="13.5"
            stroke="#F59E0B"
            strokeOpacity={isDark ? "0.7" : "0.55"}
            strokeWidth="1.8"
          />
          {/* Graduation Cap */}
          <path d="M32 14L12 23.5L32 33L52 23.5L32 14Z" fill="url(#mew-gold)" />
          <path d="M47 25.8V36.5" stroke="#FCD34D" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="47" cy="38" r="2.3" fill="#FCD34D" />
          {/* Open Book */}
          <path
            d="M18 33.5C22.5 32 27.5 33 32 36.2C36.5 33 41.5 32 46 33.5V46.5C41.5 45 36.5 46 32 49C27.5 46 22.5 45 18 46.5V33.5Z"
            fill="#FFFFFF"
            fillOpacity="0.96"
          />
          <path d="M32 36.2V49" stroke="#1B3B6F" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      </div>

      <div className="min-w-0 leading-tight">
        <p
          className={`truncate font-extrabold tracking-tight ${titleSize} ${
            isDark ? "text-white" : "text-slate-900"
          }`}
        >
          <span className={isDark ? "text-amber-300" : "text-amber-600"}>Mahnar</span>{" "}
          <span>Exam Wala</span>
        </p>
        {subtitle && (
          <p
            className={`truncate text-[11px] font-medium ${
              isDark ? "text-slate-200/80" : "text-slate-500"
            }`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
