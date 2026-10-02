"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Row = { id: string };

// Rows from the server, kept in sync with housemates' changes over Supabase
// Realtime (RLS still decides what arrives). Ticks update in place; a new
// import (rows added or removed) reloads the page data instead.
//
// Filters on group_id / user_id, not scope_id: Postgres 17 leaves generated
// columns out of logical replication, so a scope_id filter never matches.
export function useLiveRows<T extends Row>(
  table: "grocery_items" | "prep_tasks",
  owner: { column: "group_id" | "user_id"; id: string },
  initial: T[],
) {
  const router = useRouter();
  const [rows, setRows] = useState(initial);
  const [source, setSource] = useState(initial);
  if (initial !== source) {
    setSource(initial);
    setRows(initial);
  }

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`${table}:${owner.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table, filter: `${owner.column}=eq.${owner.id}` }, (payload) => {
        if (payload.eventType === "UPDATE") {
          const next = payload.new as T;
          setRows((cur) => cur.map((r) => (r.id === next.id ? { ...r, ...next } : r)));
        } else {
          router.refresh();
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [table, owner.column, owner.id, router]);

  // Optimistic local change, before the server confirms.
  const patch = (id: string, change: Partial<T>) => setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...change } : r)));
  return [rows, patch] as const;
}
