// Appearance (Settings): kept on this device in localStorage, applied to <html>
// as data-mode / data-accent / data-sections. Colours live in app/globals.css.

export const MODES = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

// swatch: the light-mode accent, for the picker
export const ACCENTS = [
  { id: "sage", label: "Sage", swatch: "#2f7d5b" },
  { id: "ocean", label: "Ocean", swatch: "#1f6a9a" },
  { id: "plum", label: "Plum", swatch: "#80467f" },
  { id: "marigold", label: "Marigold", swatch: "#94620b" },
  { id: "graphite", label: "Graphite", swatch: "#3d4756" },
] as const;

export const SECTION_STYLES = [
  { id: "colourful", label: "Colourful", hint: "Each section has its own colour" },
  { id: "calm", label: "Calm", hint: "Everything in your accent colour" },
] as const;

export type Theme = {
  mode: (typeof MODES)[number]["id"];
  accent: (typeof ACCENTS)[number]["id"];
  sections: (typeof SECTION_STYLES)[number]["id"];
};

export const DEFAULT_THEME: Theme = { mode: "system", accent: "sage", sections: "colourful" };
export const THEME_KEY = "daybook-theme";

export function applyTheme(t: Theme) {
  const el = document.documentElement;
  el.dataset.mode = t.mode;
  el.dataset.accent = t.accent;
  el.dataset.sections = t.sections;
}

// Runs in <head> before first paint, so a saved theme never flashes the default.
export const THEME_SCRIPT = `(function(){try{var t=JSON.parse(localStorage.getItem(${JSON.stringify(THEME_KEY)})||"{}"),d=document.documentElement;if(t.mode)d.dataset.mode=t.mode;if(t.accent)d.dataset.accent=t.accent;if(t.sections)d.dataset.sections=t.sections}catch(e){}})()`;
