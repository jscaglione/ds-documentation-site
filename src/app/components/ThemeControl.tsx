import { useId } from "react";
import { useTheme } from "../contexts/ThemeContext";
import type { ThemeChoice } from "../lib/theme";

const OPTIONS: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

export function ThemeControl() {
  const { choice, resolved, setChoice } = useTheme();
  const name = useId();
  const device = resolved === "dark" ? "dark" : "light";

  return (
    <fieldset className="ds-theme-choice">
      <legend>Theme</legend>
      <div className="ds-theme-options">
        {OPTIONS.map(option => {
          const selected = choice === option.value;
          const label = option.value === "system" ? `System, currently ${device}` : option.label;
          return (
            <label key={option.value}>
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={selected}
                aria-label={label}
                onChange={() => setChoice(option.value)}
              />
              <span>{option.label}</span>
              {option.value === "system" && <span className="ds-theme-now">{device}</span>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
