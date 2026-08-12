"use client";

import { useTheme } from "./theme-provider";
import { Check } from "lucide-react";

const COLOR_SWATCHES = [
  { id: "#0ea5e9", name: "Sky" },
  { id: "#10b981", name: "Emerald" },
  { id: "#8b5cf6", name: "Violet" },
  { id: "#f59e0b", name: "Amber" },
  { id: "#6366f1", name: "Indigo" },
  { id: "#f43f5e", name: "Rose" },
  { id: "#14b8a6", name: "Teal" },
  { id: "#ec4899", name: "Pink" },
  { id: "#3b82f6", name: "Blue" },
  { id: "#84cc16", name: "Lime" },
  { id: "#f97316", name: "Orange" },
  { id: "#64748b", name: "Slate" }
];

interface ThemeSelectorProps {
  value?: string;
  onChange?: (color: string) => void;
  name?: string;
}

export function ThemeSelector({ value, onChange, name = "theme_color" }: ThemeSelectorProps) {
  const { customColor, setCustomColor } = useTheme();
  const activeColor = value ?? customColor;

  const handleSelect = (c: string) => {
    setCustomColor(c);
    if (onChange) onChange(c);
  };

  return (
    <div className="space-y-3">
      <input type="hidden" name={name} value={activeColor} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {COLOR_SWATCHES.map((item) => {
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
              <div
                className="h-6 w-6 shrink-0 rounded-full shadow-sm"
                style={{ backgroundColor: item.id }}
              >
                {isSelected ? (
                  <div className="flex h-full w-full items-center justify-center rounded-full">
                    <Check className="h-3.5 w-3.5 text-white" />
                  </div>
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{item.name}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
