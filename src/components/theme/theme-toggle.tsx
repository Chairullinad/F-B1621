"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle({
  className,
  variant = "topbar",
}: {
  className?: string;
  variant?: "topbar" | "surface";
}) {
  const [isDark, setIsDark] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    const isCurrentlyDark = document.documentElement.classList.contains("dark");
    setIsDark(isCurrentlyDark);
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);

    if (nextDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("fnb1621_theme", "dark");
      document.cookie = "fnb1621_theme=dark; path=/; max-age=31536000";
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("fnb1621_theme", "light");
      document.cookie = "fnb1621_theme=light; path=/; max-age=31536000";
    }
  };

  const baseStyle =
    variant === "surface"
      ? "bg-slate-100 hover:bg-slate-200/80 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-amber-300 dark:border-slate-700"
      : "bg-white/10 hover:bg-white/20 text-white border border-white/15";

  if (!mounted) {
    return (
      <div
        className={`h-9 w-9 rounded-xl ${baseStyle} ${className ?? ""}`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? "Beralih ke Mode Terang (Light Mode)" : "Beralih ke Mode Gelap (Dark Mode)"}
      className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl active:scale-95 transition-all cursor-pointer shadow-2xs ${baseStyle} ${
        className ?? ""
      }`}
      aria-label="Toggle Mode Gelap/Terang"
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-amber-300 transition-transform duration-300 rotate-0" />
      ) : (
        <Moon
          className={`h-4 w-4 transition-transform duration-300 -rotate-12 ${
            variant === "surface" ? "text-slate-700" : "text-white"
          }`}
        />
      )}
    </button>
  );
}

