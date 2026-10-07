"use client";

import { useState, useTransition } from "react";
import { Check, Copy, RotateCcw } from "lucide-react";
import { resetList, setGrocery } from "./actions";
import { GroceryEdit } from "./row-edit";
import { useLiveRows } from "./use-live-rows";
import { ui } from "@/components/ui";

export type GroceryItem = {
  id: string;
  name: string;
  qty: string | null;
  category: string | null;
  notes: string | null;
  checked_by: string | null;
  checked_at: string | null;
};

export function GroceryList({
  scopeId,
  items: initial,
  names,
  me,
  shared,
}: {
  scopeId: string;
  items: GroceryItem[];
  names: Record<string, string>;
  me: string;
  shared: boolean;
}) {
  const [items, patch] = useLiveRows("grocery_items", shared ? { column: "group_id", id: scopeId } : { column: "user_id", id: scopeId }, initial);
  const [, startTransition] = useTransition();
  const [copied, setCopied] = useState(false);

  const toBuy = items.filter((i) => !i.checked_by);
  const inBasket = items.filter((i) => i.checked_by);
  const categories = [...new Set(toBuy.map((i) => i.category ?? "Other"))];

  const toggle = (item: GroceryItem) => {
    const checked = !item.checked_by;
    patch(item.id, { checked_by: checked ? me : null, checked_at: checked ? new Date().toISOString() : null });
    startTransition(() => setGrocery(item.id, checked));
  };

  async function copy() {
    const lines = categories.flatMap((c) => [
      c,
      ...toBuy.filter((i) => (i.category ?? "Other") === c).map((i) => `- ${i.name}${i.qty ? ` (${i.qty})` : ""}`),
      "",
    ]);
    await navigator.clipboard.writeText(lines.join("\n").trim());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const reset = () => {
    if (!confirm("Untick everything for a new shop?")) return;
    for (const i of inBasket) patch(i.id, { checked_by: null, checked_at: null });
    startTransition(() => resetList("grocery_items", scopeId));
  };

  // A render helper rather than a nested component, so rows don't remount on every tick.
  const row = (item: GroceryItem) => (
    <li key={item.id} className="flex flex-wrap items-center">
      <button type="button" onClick={() => toggle(item)} aria-pressed={Boolean(item.checked_by)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-1.5 text-left">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${
            item.checked_by ? "border-accent bg-accent text-on-accent" : "border-border text-transparent"
          }`}
        >
          <Check size={16} strokeWidth={3} aria-hidden />
        </span>
        <span className={`flex min-w-0 flex-1 flex-col ${item.checked_by ? "text-muted line-through" : ""}`}>
          <span>
            {item.name}
            {item.qty && <span className="text-muted"> · {item.qty}</span>}
          </span>
          {item.notes && <span className="text-sm text-muted">{item.notes}</span>}
        </span>
        {shared && item.checked_by && item.checked_by !== me && (
          <span className="shrink-0 text-xs text-muted">{names[item.checked_by] ?? "someone"}</span>
        )}
      </button>
      <GroceryEdit item={item} />
    </li>
  );

  return (
    <section className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} disabled={!toBuy.length} className={ui.buttonQuiet}>
          {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
          {copied ? "Copied" : "Copy list"}
        </button>
        <button type="button" onClick={reset} disabled={!inBasket.length} className={ui.buttonQuiet}>
          <RotateCcw size={18} aria-hidden /> Start fresh
        </button>
      </div>

      <div className={`${ui.card} flex flex-col gap-3`}>
        <p className={ui.muted}>
          {toBuy.length ? `${toBuy.length} to buy` : "Everything's in the basket."}
          {shared && " · ticks show up live for everyone in the space"}
        </p>
        {categories.map((c) => (
          <div key={c}>
            <h3 className="text-xs uppercase tracking-wide text-muted">{c}</h3>
            <ul className="divide-y divide-border">
              {toBuy
                .filter((i) => (i.category ?? "Other") === c)
                .map(row)}
            </ul>
          </div>
        ))}
      </div>

      {inBasket.length > 0 && (
        <div className={`${ui.card} flex flex-col gap-1`}>
          <h3 className="text-xs uppercase tracking-wide text-muted">In the basket · {inBasket.length}</h3>
          <ul className="divide-y divide-border">
            {inBasket.map(row)}
          </ul>
        </div>
      )}
    </section>
  );
}
