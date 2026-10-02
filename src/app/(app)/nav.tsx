"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck, CookingPot, Flame, Users } from "lucide-react";

const TABS = [
  { href: "/", label: "Today", icon: CalendarCheck },
  { href: "/meals", label: "Meals", icon: CookingPot },
  { href: "/habits", label: "Habits", icon: Flame },
  { href: "/spaces", label: "Spaces", icon: Users },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="mx-auto grid max-w-lg grid-cols-4">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs ${
                  active ? "font-medium text-accent" : "text-muted"
                }`}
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
