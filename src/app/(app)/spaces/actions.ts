"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";

export type FormState = { error?: string };

// Accepts a bare code or a pasted invite link (…/join/<code>).
const parseInviteCode = (raw: string) => raw.trim().split("/").filter(Boolean).pop() ?? "";

export async function createSpace(_: FormState, formData: FormData): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 1 || name.length > 60) return { error: "Give the space a name (up to 60 characters)." };

  const { supabase } = await requireUser();
  const { data: id, error } = await supabase.rpc("create_group", { p_name: name });
  if (error) return { error: error.message };
  redirect(`/spaces/${id}`);
}

export async function joinSpace(_: FormState, formData: FormData): Promise<FormState> {
  const code = parseInviteCode(String(formData.get("code") ?? ""));
  if (!code) return { error: "Paste an invite code or link." };

  const { supabase } = await requireUser();
  const { data: id, error } = await supabase.rpc("join_group", { p_code: code });
  if (error) return { error: error.message.includes("invalid invite") ? "That invite isn't valid any more." : error.message };
  redirect(`/spaces/${id}`);
}

// The "Join" button on an invite link page.
export async function joinByCode(code: string) {
  const { supabase } = await requireUser();
  const { data: id, error } = await supabase.rpc("join_group", { p_code: code });
  if (error) throw new Error(error.message);
  redirect(`/spaces/${id}`);
}

export async function leaveSpace(groupId: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("leave_group", { p_group: groupId });
  if (error) throw new Error(error.message);
  revalidatePath("/spaces");
  redirect("/spaces");
}

export async function resetInvite(groupId: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("reset_invite", { p_group: groupId });
  if (error) throw new Error(error.message);
  revalidatePath(`/spaces/${groupId}`);
}

// Owners only; RLS rejects anyone else.
export async function removeMember(groupId: string, memberId: string) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", memberId);
  if (error) throw new Error(error.message);
  revalidatePath(`/spaces/${groupId}`);
}
