import type { Metadata } from "next";
import { AuthForm } from "../auth-form";
import { safeNext } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  const target = safeNext(next);
  return (
    <>
      <p className="text-muted text-sm">
        Forgot your PIN? Ask whoever runs the app to reset it.
      </p>
      <AuthForm mode="login" next={target === "/" ? undefined : target} />
    </>
  );
}
