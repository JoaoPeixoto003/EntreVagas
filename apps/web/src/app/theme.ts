import { useEffect, useState } from "react";

export type Theme = "system" | "light" | "dark";

function initialTheme(): Theme {
  try {
    const value = localStorage.getItem("entrevagas-theme");
    if (value === "light" || value === "dark") return value;
  } catch {
    // The system theme is still available when storage is blocked.
  }
  return "system";
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [dark, setDark] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      const isDark = theme === "dark" || (theme === "system" && media.matches);
      document.documentElement.dataset.theme = isDark ? "dark" : "light";
      setDark(isDark);
    };
    update();
    try {
      localStorage.setItem("entrevagas-theme", theme);
    } catch {
      /* Theme remains active for this session. */
    }
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [theme]);
  return { theme, setTheme, dark };
}
