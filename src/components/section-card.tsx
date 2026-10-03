import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { ui } from "./ui";

// One colour per section (app/globals.css), so Today reads at a glance.
// Full class names, so Tailwind sees them.
export const TONES = {
  habits: { text: "text-habits", soft: "bg-habits-soft", fill: "bg-habits", border: "border-habits" },
  todos: { text: "text-todos", soft: "bg-todos-soft", fill: "bg-todos", border: "border-todos" },
  meals: { text: "text-meals", soft: "bg-meals-soft", fill: "bg-meals", border: "border-meals" },
  goals: { text: "text-goals", soft: "bg-goals-soft", fill: "bg-goals", border: "border-goals" },
  checkin: { text: "text-checkin", soft: "bg-checkin-soft", fill: "bg-checkin", border: "border-checkin" },
} as const;
export type Tone = keyof typeof TONES;

export function SectionCard({
  tone,
  icon: Icon,
  title,
  aside,
  href,
  linkLabel = "All",
  children,
}: {
  tone: Tone;
  icon: LucideIcon;
  title: string;
  aside?: React.ReactNode;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
}) {
  const t = TONES[tone];
  return (
    <section className={`${ui.card} flex flex-col gap-3 overflow-hidden`}>
      <header className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${t.soft} ${t.text}`}>
          <Icon size={18} aria-hidden />
        </span>
        <h2 className="flex-1 font-semibold">{title}</h2>
        {aside && <span className="text-sm text-muted">{aside}</span>}
        {href && (
          <Link href={href} className={`-mr-2 flex h-11 items-center gap-0.5 px-2 text-sm ${t.text}`}>
            {linkLabel}
            <ChevronRight size={16} aria-hidden />
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}
