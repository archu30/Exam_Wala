import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Cohesive Royal Navy + Blue academic palette for Mahnar Exam Wala
        indigo: {
          50: "#eff4fb",
          100: "#dce7f5",
          200: "#b8cee8",
          300: "#8faed6",
          400: "#4a78b8",
          500: "#285296",
          600: "#1b3b6f",
          700: "#132c54",
          800: "#0f2342",
          900: "#0b1930",
          950: "#071121",
        },
        gold: {
          50: "#fffbeb",
          100: "#fef3c7",
          200: "#fde68a",
          300: "#fcd34d",
          400: "#fbbf24",
          500: "#f59e0b",
          600: "#d97706",
          700: "#b45309",
        },
      },
    },
  },
  plugins: [],
};
export default config;
