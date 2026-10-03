import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { usernameToEmail } from "@/lib/auth";
import { devLogin } from "@/lib/dev-login";

const PUBLIC_PATHS = ["/login", "/signup"];

// Refreshes the Supabase session cookie on every request and sends signed-out
// visitors to /login. This is only an optimistic check: pages and actions
// still verify the user themselves, and RLS guards the data.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  let signedIn = Boolean(data?.claims);

  if (!signedIn && devLogin) {
    const { error } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(devLogin.username),
      password: devLogin.pin,
    });
    signedIn = !error;
  }
  const { pathname, search } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.includes(pathname);

  if (!signedIn && !isPublic) {
    const to = new URL("/login", request.url);
    if (pathname !== "/") to.searchParams.set("next", pathname + search);
    return redirectKeepingCookies(to, response);
  }
  if (signedIn && isPublic) return redirectKeepingCookies(new URL("/", request.url), response);
  return response;
}

function redirectKeepingCookies(to: URL, from: NextResponse) {
  const res = NextResponse.redirect(to);
  from.cookies.getAll().forEach((c) => res.cookies.set(c));
  return res;
}

// The Claude connector (api/mcp, .well-known) signs in with bearer tokens, not cookies.
export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon|apple-icon|api/mcp|\\.well-known|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
