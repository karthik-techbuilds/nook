// A form's "where" field: "me" or a space id. RLS refuses spaces you aren't in.
export function scopeColumns(where: string, userId: string) {
  return where && where !== "me" ? { group_id: where } : { user_id: userId };
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

// Trimmed text from a form, or null when blank.
export const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim() || null;
