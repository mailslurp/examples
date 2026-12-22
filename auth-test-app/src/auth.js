// Better Auth configuration for Northwind Tickets.
// https://better-auth.com/docs
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { emailOTP, magicLink, phoneNumber, twoFactor } from 'better-auth/plugins';
import { APP_NAME } from './catalog.js';
import { magicLinkEmail, passwordResetEmail, smsCodeText, verificationCodeEmail } from './emails.js';

// Code and link lifetimes, in seconds. They also appear in the emails and texts.
export const lifetimes = {
  emailCode: 5 * 60,
  magicLink: 10 * 60,
  passwordReset: 60 * 60,
  smsCode: 5 * 60,
};

export async function createAuth({ database, baseURL, secret, mail, sms }) {
  const origin = new URL(baseURL).origin;
  // Better Auth recommends not awaiting delivery inside the request (it reveals whether
  // an account exists through timing). Log failures so a missing email is visible.
  const deliver = (label, promise) => {
    promise.catch((error) => console.error(`[mail] ${label} failed: ${error.message}`));
  };

  const options = {
    appName: APP_NAME,
    baseURL,
    secret,
    database,
    trustedOrigins: [origin],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      resetPasswordTokenExpiresIn: lifetimes.passwordReset,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        deliver('password reset', mail.send({
          to: user.email,
          ...passwordResetEmail({ url, name: user.name, expiresInMinutes: lifetimes.passwordReset / 60, origin }),
        }));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
    },
    plugins: [
      // Six-digit email codes replace Better Auth's default verification link.
      emailOTP({
        otpLength: 6,
        expiresIn: lifetimes.emailCode,
        overrideDefaultEmailVerification: true,
        sendVerificationOTP: async ({ email, otp, type }) => {
          deliver(`${type} code`, mail.send({
            to: email,
            ...verificationCodeEmail({ otp, type, expiresInMinutes: lifetimes.emailCode / 60, origin }),
          }));
        },
      }),
      magicLink({
        expiresIn: lifetimes.magicLink,
        storeToken: 'hashed',
        sendMagicLink: async ({ email, url }) => {
          deliver('magic link', mail.send({
            to: email,
            ...magicLinkEmail({ url, expiresInMinutes: lifetimes.magicLink / 60, origin }),
          }));
        },
      }),
      phoneNumber({
        otpLength: 6,
        expiresIn: lifetimes.smsCode,
        phoneNumberValidator: (value) => /^\+[1-9]\d{7,14}$/.test(value),
        sendOTP: async ({ phoneNumber: to, code }) => {
          sms.send({ to, body: smsCodeText({ code, expiresInMinutes: lifetimes.smsCode / 60 }) })
            .catch((error) => console.error(`[sms] code to ${to} failed: ${error.message}`));
        },
        // A first-time phone sign-in creates the account.
        signUpOnVerification: {
          getTempEmail: (value) => `${value.replace(/\D/g, '')}@phone.northwind.test`,
          getTempName: () => 'Northwind customer',
        },
      }),
      twoFactor({ issuer: APP_NAME }),
    ],
  };

  const { runMigrations } = await getMigrations(options);
  await runMigrations();
  return betterAuth(options);
}
