"use client";

import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { ui } from "@/components/ui";
import { ACCENTS, DEFAULT_THEME, MODES, SECTION_STYLES, THEME_KEY, applyTheme, type Theme } from "@/lib/theme";

// The saved theme as a raw string, so React can compare snapshots cheaply.
// The server (and hydration) sees "", which is the default theme.
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", fn);
  };
}
function snapshot() {
  try {
    return localStorage.getItem(THEME_KEY) ?? "";
  } catch {
    return "";
  }
}
function parse(raw: string): Theme {
  try {
    return { ...DEFAULT_THEME, ...JSON.parse(raw || "{}") };
  } catch {
    return DEFAULT_THEME;
  }
}

const segment = (active: boolean) =>
  `flex h-11 flex-1 items-center justify-center rounded-lg text-sm ${active ? "bg-surface font-medium shadow-sm" : "text-muted"}`;

// Saved on this device only, so each phone or laptop can look its own way.
export function Appearance() {
  const theme = parse(useSyncExternalStore(subscribe, snapshot, () => ""));

  const set = (patch: Partial<Theme>) => {
    const next = { ...theme, ...patch };
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, JSON.stringify(next));
    } catch {
      // Storage blocked: the change still applies until the page reloads.
    }
    listeners.forEach((fn) => fn());
  };

  return (
    <section className={`${ui.card} flex flex-col gap-4`}>
      <div className="flex flex-col gap-1">
        <h2 className={ui.h2}>Appearance</h2>
        <p className={ui.muted}>Saved on this device.</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={ui.label}>Mode</span>
        <div className="flex rounded-xl border border-border bg-background p-0.5" role="radiogroup" aria-label="Mode">
          {MODES.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={theme.mode === m.id} onClick={() => set({ mode: m.id })} className={segment(theme.mode === m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={ui.label}>Accent</span>
        <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Accent colour">
          {ACCENTS.map((a) => {
            const active = theme.accent === a.id;
            return (
              <button
                key={a.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => set({ accent: a.id })}
                className="flex flex-col items-center gap-1 text-xs"
              >
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-full text-white ${active ? "ring-2 ring-foreground ring-offset-2 ring-offset-surface" : ""}`}
                  style={{ background: a.swatch }}
                >
                  {active && <Check size={18} strokeWidth={3} aria-hidden />}
                </span>
                <span className={active ? "font-medium" : "text-muted"}>{a.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className={ui.label}>Sections</span>
        <div className="flex rounded-xl border border-border bg-background p-0.5" role="radiogroup" aria-label="Section colours">
          {SECTION_STYLES.map((s) => (
            <button key={s.id} type="button" role="radio" aria-checked={theme.sections === s.id} onClick={() => set({ sections: s.id })} className={segment(theme.sections === s.id)}>
              {s.label}
            </button>
          ))}
        </div>
        <p className={ui.muted}>{SECTION_STYLES.find((s) => s.id === theme.sections)?.hint}.</p>
        <div className="flex gap-1.5" aria-hidden>
          {["bg-habits", "bg-todos", "bg-meals", "bg-goals", "bg-checkin"].map((c) => (
            <span key={c} className={`h-2 flex-1 rounded-full ${c}`} />
          ))}
        </div>
      </div>
    </section>
  );
}
