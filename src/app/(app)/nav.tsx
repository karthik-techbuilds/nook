"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CookingPot, Flame, ListChecks, Sun, Target } from "lucide-react";

// Each tab lights up in its section's colour (app/globals.css).
const TABS = [
  { href: "/", label: "Today", icon: Sun, active: "text-accent" },
  { href: "/habits", label: "Habits", icon: Flame, active: "text-habits" },
  { href: "/todos", label: "To-dos", icon: ListChecks, active: "text-todos" },
  { href: "/meals", label: "Meals", icon: CookingPot, active: "text-meals" },
  { href: "/goals", label: "Goals", icon: Target, active: "text-goals" },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {TABS.map(({ href, label, icon: Icon, active: activeClass }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs ${active ? `font-medium ${activeClass}` : "text-muted"}`}
              >
                <Icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
