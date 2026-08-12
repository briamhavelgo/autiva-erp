"use client";

import { useTheme, COLOR_THEMES, type ColorTheme } from "./theme-provider";
import { Check } from "lucide-react";

interface ThemeSelectorProps {
  value?: ColorTheme;
  onChange?: (color: ColorTheme) => void;
  name?: string;
}

export function ThemeSelector({ value, onChange, name = "theme_color" }: ThemeSelectorProps) {
  const { colorTheme, setColorTheme } = useTheme();
  const activeColor = value ?? colorTheme;

  const handleSelect = (c: ColorTheme) => {
    setColorTheme(c);
    if (onChange) onChange(c);
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={activeColor} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {COLOR_THEMES.map((item) => {
          const isSelected = activeColor === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`group flex items-center gap-3 rounded-lg border p-3 text-left transition-all ${
                isSelected
                  ? "border-brand bg-brand/10 ring-2 ring-brand/30"
                  : "border-border hover:border-brand/40 hover:bg-muted/50"
              }`}
            >
              <div className={`h-6 w-6 rounded-full ${item.lightBg} flex items-center justify-center shrink-0 shadow-sm`}>
                {isSelected ? <Check className="h-3.5 w-3.5 text-white" /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate">{item.name}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
