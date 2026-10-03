import Link from "next/link";
import { FileDown, Settings, Users } from "lucide-react";
import { BottomNav } from "./nav";

// No data or cookies here, so the header and tabs are static and appear the
// moment you tap, with loading.tsx filling in until the page's data arrives.
// Signed-out visitors are sent to /login by the proxy, and every page and
// action checks the user itself (requireUser).
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="mx-auto flex w-full max-w-lg items-center justify-between px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <span className="font-semibold tracking-tight">Daybook</span>
        <span className="-mr-2 flex">
          <Link
            href="/spaces"
            aria-label="Spaces"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-muted"
          >
            <Users size={20} aria-hidden />
          </Link>
          <Link
            href="/import"
            aria-label="Import a plan"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-muted"
          >
            <FileDown size={20} aria-hidden />
          </Link>
          <Link
            href="/settings"
            aria-label="Settings"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-muted"
          >
            <Settings size={20} aria-hidden />
          </Link>
        </span>
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 flex-col gap-4 px-4 pt-2 pb-28">{children}</main>
      <BottomNav />
    </>
  );
}
