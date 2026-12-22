import { t1EmailSignup } from "./t1-email-signup.js";
import { t2SmsSignup } from "./t2-sms-signup.js";
import { t3MagicLink } from "./t3-magic-link.js";
import { t4PasswordReset } from "./t4-password-reset.js";
import { t5TotpTwoFactor } from "./t5-totp-two-factor.js";
import type { Task } from "./types.js";

export const TASKS: Record<string, Task> = Object.fromEntries(
  [t1EmailSignup, t2SmsSignup, t3MagicLink, t4PasswordReset, t5TotpTwoFactor].map((task) => [task.id, task]),
);
