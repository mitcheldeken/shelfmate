import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => {
    try {
      const t = localStorage.getItem("shelf-theme");
      return t === "light" || t === "dark" ? t : "system";
    } catch {
      return "system";
    }
  });
  useEffect(() => {
    const el = document.documentElement;
    if (pref === "system") delete el.dataset.theme;
    else el.dataset.theme = pref;
    try {
      if (pref === "system") localStorage.removeItem("shelf-theme");
      else localStorage.setItem("shelf-theme", pref);
    } catch {
      /* storage unavailable */
    }
  }, [pref]);
  return [pref, setPref] as const;
}
