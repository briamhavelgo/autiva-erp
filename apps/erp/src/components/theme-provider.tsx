"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type ColorTheme = "sky" | "emerald" | "violet" | "amber" | "indigo" | "rose";

export const COLOR_THEMES: { id: ColorTheme; name: string; lightBg: string; darkBg: string }[] = [
  { id: "sky", name: "Azul Autiva", lightBg: "bg-sky-500", darkBg: "bg-sky-400" },
  { id: "emerald", name: "Verde Esmeralda", lightBg: "bg-emerald-500", darkBg: "bg-emerald-400" },
  { id: "violet", name: "Violeta Elegante", lightBg: "bg-violet-500", darkBg: "bg-violet-400" },
  { id: "amber", name: "Ámbar Cálido", lightBg: "bg-amber-500", darkBg: "bg-amber-400" },
  { id: "indigo", name: "Índigo Profundo", lightBg: "bg-indigo-500", darkBg: "bg-indigo-400" },
  { id: "rose", name: "Rosa Coral", lightBg: "bg-rose-500", darkBg: "bg-rose-400" }
];

interface ThemeContextValue {
  theme: string;
  setTheme: (theme: string) => void;
  colorTheme: ColorTheme;
  setColorTheme: (color: ColorTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "light",
  setTheme: () => {},
  colorTheme: "sky",
  setColorTheme: () => {}
});

export function ThemeProvider({
  children,
  initialColorTheme = "sky"
}: {
  children: ReactNode;
  initialColorTheme?: ColorTheme;
}) {
  const [theme, setThemeState] = useState<string>("light");
  const [colorTheme, setColorThemeState] = useState<ColorTheme>(initialColorTheme);

  useEffect(() => {
    const storedTheme = localStorage.getItem("theme");
    const initTheme = storedTheme ?? "light";
    setThemeState(initTheme);
    document.documentElement.classList.toggle("dark", initTheme === "dark");

    const storedColor = (localStorage.getItem("colorTheme") as ColorTheme) || initialColorTheme;
    setColorThemeState(storedColor);
    document.documentElement.setAttribute("data-theme", storedColor);
  }, [initialColorTheme]);

  const setTheme = (t: string) => {
    setThemeState(t);
    localStorage.setItem("theme", t);
    document.documentElement.classList.toggle("dark", t === "dark");
  };

  const setColorTheme = (c: ColorTheme) => {
    setColorThemeState(c);
    localStorage.setItem("colorTheme", c);
    document.documentElement.setAttribute("data-theme", c);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, colorTheme, setColorTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
