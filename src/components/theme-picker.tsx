"use client";

import { useId } from "react";
import { setTheme, useTheme, type Theme } from "@/lib/theme";

const THEMES: [Theme, string][] = [
  ["light", "Light"],
  ["dark", "Dark"],
  ["system", "Same as device"],
];

export function ThemePicker() {
  const theme = useTheme();
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-3 text-chutoro">Colors</legend>
      <div className="flex flex-wrap gap-2">
        {THEMES.map(([value, label]) => (
          <label
            key={value}
            className="chip chip-dark has-checked:border-shari has-checked:bg-shari has-checked:text-soy has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-shari"
          >
            <input type="radio" name={name} value={value} checked={theme === value} onChange={() => setTheme(value)} className="sr-only" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
