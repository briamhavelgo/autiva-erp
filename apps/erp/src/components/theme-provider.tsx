"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

const DEFAULT_COLOR = "#0ea5e9";

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? { r: parseInt(result[1]!, 16), g: parseInt(result[2]!, 16), b: parseInt(result[3]!, 16) }
    : null;
}

function srgbToLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function linearToOklch(L: number, a: number, b: number): string {
  const l_ = 0.4122214708 * L + 0.5363325363 * a + 0.0514459929 * b;
  const m_ = 0.2119034982 * L + 0.6806995451 * a + 0.1073969566 * b;
  const s_ = 0.0883024619 * L + 0.2817188376 * a + 0.6299787005 * b;

  const l1 = Math.cbrt(l_);
  const m1 = Math.cbrt(m_);
  const s1 = Math.cbrt(s_);

  const okl = 0.2104542553 * l1 + 0.793617785 * m1 - 0.0040720468 * s1;
  const oka = 1.9779984951 * l1 - 2.428592205 * m1 + 0.4505937099 * s1;
  const okb = 0.0259040371 * l1 + 0.7827717662 * m1 - 0.808675766 * s1;

  const C = Math.sqrt(oka * oka + okb * okb);
  const h = C === 0 ? 0 : (Math.atan2(okb, oka) * 180) / Math.PI;
  const H = h < 0 ? h + 360 : h;

  return `oklch(${okl.toFixed(3)} ${C.toFixed(3)} ${H.toFixed(1)})`;
}

function hexToOklch(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hexToOklch(DEFAULT_COLOR);
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);
  return linearToOklch(r, g, b);
}

function adjustLightness(oklch: string, delta: number): string {
  const match = oklch.match(/oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)\)/);
  if (!match) return oklch;
  const L = Math.min(1, Math.max(0, parseFloat(match[1]!) + delta));
  return `oklch(${L.toFixed(3)} ${match[2]} ${match[3]})`;
}

function applyCustomColor(hex: string) {
  const root = document.documentElement;
  const brand = hexToOklch(hex);
  const isDark = root.classList.contains("dark");

  root.style.setProperty("--brand", brand);
  root.style.setProperty("--primary", brand);
  root.style.setProperty("--ring", brand);
  root.style.setProperty("--chart-1", brand);
  root.style.setProperty("--info", brand);
  root.style.setProperty("--brand-foreground", isDark ? "oklch(0.145 0 0)" : "oklch(0.985 0 0)");
  root.style.setProperty("--brand-muted", isDark ? adjustLightness(brand, -0.35) : adjustLightness(brand, 0.3));
}

interface ThemeContextValue {
  theme: string;
  setTheme: (theme: string) => void;
  customColor: string;
  setCustomColor: (color: string) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => {},
  customColor: DEFAULT_COLOR,
  setCustomColor: () => {}
});

export function ThemeProvider({
  children,
  initialCustomColor = DEFAULT_COLOR
}: {
  children: ReactNode;
  initialCustomColor?: string;
}) {
  const [theme, setThemeState] = useState<string>("light");
  const [customColor, setCustomColorState] = useState<string>(initialCustomColor);

  useEffect(() => {
    const storedTheme = localStorage.getItem("theme");
    const initTheme = storedTheme ?? "light";
    setThemeState(initTheme);
    document.documentElement.classList.toggle("dark", initTheme === "dark");
  }, []);

  useEffect(() => {
    applyCustomColor(customColor);
  }, [customColor]);

  const setTheme = useCallback((t: string) => {
    setThemeState(t);
    localStorage.setItem("theme", t);
    document.documentElement.classList.toggle("dark", t === "dark");
    applyCustomColor(customColor);
  }, [customColor]);

  const setCustomColor = useCallback((c: string) => {
    setCustomColorState(c);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, customColor, setCustomColor }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
