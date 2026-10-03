import type { Metadata } from "next";
import { AuthForm } from "../auth-form";
import { safeNext } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, deleted } = await searchParams;
  const target = safeNext(next);
  return (
    <>
      {deleted && <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm">Your account and data have been deleted.</p>}
      <p className="text-muted text-sm">
        Forgot your PIN? Ask whoever runs the app to reset it.
      </p>
      <AuthForm mode="login" next={target === "/" ? undefined : target} />
    </>
  );
}
