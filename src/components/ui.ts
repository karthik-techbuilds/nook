// Shared Tailwind class strings, so forms and cards look the same everywhere.
// Tap targets stay at least 44px tall (h-11).
const button = "inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 font-medium disabled:opacity-60";

export const ui = {
  card: "rounded-2xl border border-border bg-surface p-4",
  input:
    "h-11 w-full rounded-xl border border-border bg-surface px-3 text-base outline-none focus:border-accent",
  label: "text-sm font-medium",
  button: `${button} bg-accent text-on-accent`,
  buttonQuiet: `${button} border border-border bg-surface`,
  // A solid button in a section's colour: add bg-todos, bg-goals …
  buttonTone: `${button} text-surface`,
  notice: "rounded-xl bg-notice-soft px-3 py-2 text-sm text-notice",
  muted: "text-sm text-muted",
  h1: "text-2xl font-semibold tracking-tight",
  h2: "text-lg font-semibold",
};
