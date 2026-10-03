import type { Metadata } from "next";
import { GenerateFlow } from "./generate-flow";
import { ui } from "@/components/ui";
import { aiConfigured, aiProvider } from "@/lib/ai/provider";
import { dailyLimit, systemInstruction, usedToday } from "@/lib/ai/server";
import { loadDestinations } from "@/lib/plan/server";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Generate a plan" };
// Applies to the server actions on this page too: a month's plan can take a while.
export const maxDuration = 120;

export default async function GeneratePage() {
  const { supabase, userId } = await requireUser();
  const [destinations, used, system] = await Promise.all([
    loadDestinations(supabase),
    usedToday(supabase, userId).catch(() => 0),
    systemInstruction(),
  ]);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className={ui.h1}>Generate a plan</h1>
        <p className={ui.muted}>
          Answer a few questions and get habits and meals made for you. You&apos;ll see exactly what&apos;s sent first, and the plan
          goes through the usual import preview before anything changes.
        </p>
      </div>
      <GenerateFlow
        destinations={destinations}
        configured={aiConfigured()}
        provider={`${aiProvider.name} (${aiProvider.model})`}
        used={used}
        limit={dailyLimit()}
        system={system}
      />
    </>
  );
}
