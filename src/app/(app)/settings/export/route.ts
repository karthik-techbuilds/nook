import { exportMyData } from "@/lib/export-data";
import { requireUser } from "@/lib/session";

// GET /settings/export downloads everything that's yours as one JSON file.
export async function GET() {
  const { supabase, userId } = await requireUser();
  const data = await exportMyData(supabase, userId);
  const day = data.exportedAt.slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="daybook-${data.profile?.username ?? "export"}-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
