// Creates the two test accounts used by dev auto-login (see DEV_LOGIN_* in .env.local).
//   node --env-file=.env.local scripts/dev-users.mjs
// Uses the secret key, so it works even with public sign-ups turned off. Safe to re-run.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
const pin = process.env.DEV_LOGIN_PIN;
if (!url || !key || !/^\d{6}$/.test(pin ?? "")) {
  console.error("Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and a 6-digit DEV_LOGIN_PIN in .env.local");
  process.exit(1);
}
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

const USERS = [
  { username: "dev_me", displayName: "Me (dev)" },
  { username: "dev_housemate", displayName: "Housemate (dev)" },
];

for (const { username, displayName } of USERS) {
  const res = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({ email: `${username}@users.habit-tracker.app`, password: pin, email_confirm: true }),
  });
  const body = await res.json();
  if (!res.ok && body.error_code !== "email_exists") {
    console.error(`@${username}: ${body.msg ?? JSON.stringify(body)}`);
    continue;
  }
  await fetch(`${url}/rest/v1/profiles?username=eq.${username}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ display_name: displayName }),
  });
  console.log(`@${username} ${res.ok ? "created" : "already exists"}`);
}
