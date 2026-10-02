// Dev-only auto sign-in, so testing doesn't mean typing a PIN every time.
// Active only under `next dev` with DEV_LOGIN_AS and DEV_LOGIN_PIN set; production builds never use it.
export const DEV_USERS = ["dev_me", "dev_housemate"];

export const devLogin =
  process.env.NODE_ENV === "development" && process.env.DEV_LOGIN_AS && process.env.DEV_LOGIN_PIN
    ? { username: process.env.DEV_LOGIN_AS, pin: process.env.DEV_LOGIN_PIN }
    : null;
