import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';

// Only the CI runner can request a receipt. Neither address nor link is caller-controlled.
export function settings(env) {
  const port = Number(env.SMTP_PORT);
  if (env.VERCEL_ENV !== 'preview' ||
      !/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(env.PREVIEW_ORIGIN) ||
      (env.VERCEL_BRANCH_URL && env.PREVIEW_ORIGIN !== 'https://' + env.VERCEL_BRANCH_URL) ||
      env.SMTP_HOST !== 'mailslurp.mx' || ![465, 2465].includes(port) ||
      !/^mscap_[0-9a-f-]{36}$/.test(env.SMTP_USER) || !env.SMTP_PASSWORD ||
      !(env.PREVIEW_TEST_KEY?.length >= 32))
    throw new Error('Missing preview-only configuration');
  return { host: env.SMTP_HOST, port, secure: true,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } };
}

export async function sendReceipt(env, authorization) {
  const config = settings(env);
  if (authorization !== 'Bearer ' + env.PREVIEW_TEST_KEY) throw new Error('Invalid test key');
  const order = randomUUID().slice(0, 8);
  const to = 'order-' + order + '@example.test';
  const url = new URL('/?order=' + order, env.PREVIEW_ORIGIN);
  await nodemailer.createTransport(config).sendMail({
    from: 'Northstar Coffee <orders@example.test>', to,
    subject: 'Order confirmation #' + order,
    html: `<main style="font:16px/1.6 Arial,sans-serif;color:#173d31;max-width:420px;padding:32px;border:1px solid #d6dfda">
      <b style="font-size:14px;letter-spacing:1px">✳ &nbsp; NORTHSTAR COFFEE</b>
      <h1 style="font:30px Georgia,serif;margin:26px 0 12px">Thanks for your order</h1>
      <p>We've received order <b>#${order}</b>. Follow the link below to check your coffee selection.</p>
      <a style="display:inline-block;background:#174b3b;color:white;padding:10px 20px;border-radius:6px;text-decoration:none" href="${url.href}">View order &nbsp; →</a>
    </main>`
  });
  return { order, to };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  try {
    const receipt = await sendReceipt(process.env, req.headers.authorization);
    res.status(200).json(receipt);
  } catch { res.status(403).end(); }
}
