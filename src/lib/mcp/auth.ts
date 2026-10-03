import "server-only";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { createClient } from "@supabase/supabase-js";

// The connector signs in through Supabase's OAuth server (docs/PLAN.md §6,
// step 8), so its bearer tokens are ordinary Supabase access tokens for the
// user who approved it. The signing keys are asymmetric, so getClaims checks
// them against the cached JWKS without a call to Supabase.

// Kept for the life of the server so the JWKS cache survives between requests.
const verifier = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export async function verifyToken(_req: Request, token?: string): Promise<AuthInfo | undefined> {
  if (!token) return undefined;
  const { data, error } = await verifier.auth.getClaims(token);
  const claims = data?.claims;
  if (error || !claims?.sub || claims.role !== "authenticated") return undefined;
  return {
    token,
    clientId: typeof claims.client_id === "string" ? claims.client_id : "daybook",
    scopes: typeof claims.scope === "string" ? claims.scope.split(" ").filter(Boolean) : [],
    expiresAt: claims.exp,
    extra: { userId: claims.sub },
  };
}
