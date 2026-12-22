// Transactional emails sent by Northwind Tickets. Each template returns
// { subject, text, html, attachments? } so any mail transport can send it.
import { APP_NAME, SUPPORT_ADDRESS, formatMoney } from './catalog.js';

const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function layout({ preheader, heading, body, origin }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#111827;">
<span style="display:none;max-height:0;overflow:hidden;">${escape(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:8px;">
<tr><td style="padding:24px 32px;border-bottom:1px solid #e5e7eb;">
<a href="${escape(origin)}/" style="font-size:18px;font-weight:700;color:#1d3f8f;text-decoration:none;">${APP_NAME}</a>
</td></tr>
<tr><td style="padding:28px 32px 8px;">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;">${escape(heading)}</h1>
${body}
</td></tr>
<tr><td style="padding:20px 32px 28px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.6;color:#6b7280;">
You are receiving this email because of activity on your ${APP_NAME} account.
Questions? Visit <a href="${escape(origin)}/help" style="color:#1d3f8f;">our help centre</a>.<br>
${APP_NAME}, ${SUPPORT_ADDRESS}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

const paragraph = (html) =>
  `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${html}</p>`;

const button = (href, label) =>
  `<p style="margin:24px 0;"><a href="${escape(href)}" style="display:inline-block;background:#1d3f8f;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:6px;">${escape(label)}</a></p>`;

const textFooter = (origin) =>
  `\n--\nYou are receiving this email because of activity on your ${APP_NAME} account.\nHelp centre: ${origin}/help\n${APP_NAME}, ${SUPPORT_ADDRESS}\n`;

const purposes = {
  'email-verification': {
    subject: `Verify your email for ${APP_NAME}`,
    heading: 'Confirm your email address',
    intro: `Thanks for creating a ${APP_NAME} account. Enter this code on the verification screen to finish signing up.`,
  },
  'sign-in': {
    subject: `Your ${APP_NAME} sign-in code`,
    heading: 'Your sign-in code',
    intro: `Use this code to sign in to ${APP_NAME}.`,
  },
  'forget-password': {
    subject: `Your ${APP_NAME} password reset code`,
    heading: 'Reset your password',
    intro: `Use this code to reset your ${APP_NAME} password.`,
  },
  'change-email': {
    subject: `Confirm your new email for ${APP_NAME}`,
    heading: 'Confirm your new email address',
    intro: `Enter this code to confirm the new email address on your ${APP_NAME} account.`,
  },
};

export function verificationCodeEmail({ otp, type, expiresInMinutes, origin }) {
  const purpose = purposes[type] ?? purposes['email-verification'];
  const codeBlock = `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Your ${APP_NAME} verification code is</p>
<p style="margin:0 0 20px;font-size:32px;font-weight:700;letter-spacing:6px;font-family:Menlo,Consolas,monospace;" data-code="${otp}">${otp}</p>`;
  return {
    subject: purpose.subject,
    html: layout({
      origin,
      preheader: `Your verification code expires in ${expiresInMinutes} minutes.`,
      heading: purpose.heading,
      body:
        paragraph(purpose.intro) +
        codeBlock +
        paragraph(`This code expires in ${expiresInMinutes} minutes. If you didn't request it, you can ignore this email.`),
    }),
    text:
      `${purpose.heading}\n\n${purpose.intro}\n\nYour ${APP_NAME} verification code is ${otp}\n\n` +
      `This code expires in ${expiresInMinutes} minutes. If you didn't request it, you can ignore this email.\n` +
      textFooter(origin),
  };
}

export function magicLinkEmail({ url, expiresInMinutes, origin }) {
  return {
    subject: `Sign in to ${APP_NAME}`,
    html: layout({
      origin,
      preheader: `Your sign-in link expires in ${expiresInMinutes} minutes.`,
      heading: `Sign in to ${APP_NAME}`,
      body:
        paragraph('Click the button below to sign in. The link works once, in any browser.') +
        button(url, `Sign in to ${APP_NAME}`) +
        paragraph(`This link expires in ${expiresInMinutes} minutes. If the button doesn't work, paste this address into your browser:<br><a href="${escape(url)}" style="color:#1d3f8f;word-break:break-all;">${escape(url)}</a>`) +
        paragraph(`Didn't ask to sign in? You can ignore this email, or <a href="${escape(origin)}/help/account-security" style="color:#1d3f8f;">read how we keep accounts safe</a>.`),
    }),
    text:
      `Sign in to ${APP_NAME}\n\nOpen this link to sign in. It works once, in any browser:\n${url}\n\n` +
      `This link expires in ${expiresInMinutes} minutes. Didn't ask to sign in? You can ignore this email.\n` +
      textFooter(origin),
  };
}

export function passwordResetEmail({ url, name, expiresInMinutes, origin }) {
  return {
    subject: `Reset your ${APP_NAME} password`,
    html: layout({
      origin,
      preheader: `Your password reset link expires in ${expiresInMinutes} minutes.`,
      heading: 'Reset your password',
      body:
        paragraph(`Hi ${escape(name)}, we received a request to reset the password for your ${APP_NAME} account.`) +
        button(url, 'Choose a new password') +
        paragraph(`This link expires in ${expiresInMinutes} minutes and can be used once. If you didn't ask for a new password, you can ignore this email and your password will stay the same.`) +
        paragraph(`Link not working? Paste this address into your browser:<br><a href="${escape(url)}" style="color:#1d3f8f;word-break:break-all;">${escape(url)}</a>`),
    }),
    text:
      `Reset your password\n\nHi ${name}, we received a request to reset the password for your ${APP_NAME} account.\n\n` +
      `Choose a new password:\n${url}\n\nThis link expires in ${expiresInMinutes} minutes and can be used once. ` +
      `If you didn't ask for a new password, you can ignore this email.\n` +
      textFooter(origin),
  };
}

export function receiptEmail({ order, name, origin, pdf }) {
  const row = (label, value, strong = false) =>
    `<tr><td style="padding:8px 0;font-size:14px;color:#374151;${strong ? 'font-weight:700;' : ''}">${escape(label)}</td>` +
    `<td align="right" style="padding:8px 0;font-size:14px;${strong ? 'font-weight:700;' : ''}">${escape(value)}</td></tr>`;
  const ticketsUrl = `${origin}/account#tickets`;
  return {
    subject: `Your tickets for ${order.event.name} (order ${order.number})`,
    html: layout({
      origin,
      preheader: `Order ${order.number}: ${order.quantity} tickets for ${order.event.name}.`,
      heading: 'Your tickets are confirmed',
      body:
        paragraph(`Hi ${escape(name)}, thanks for your order. Your receipt is attached as a PDF.`) +
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;" data-order="${order.number}">` +
        row('Order', order.number) +
        row('Event', order.event.name) +
        row('Venue', order.event.venue) +
        row('Date', order.event.date) +
        row(`${order.ticketType} x ${order.quantity}`, formatMoney(order.subtotalCents)) +
        row('Booking fees', formatMoney(order.feesCents)) +
        row(`Total paid (${order.currency})`, formatMoney(order.totalCents), true) +
        `</table>` +
        button(ticketsUrl, 'View your tickets'),
    }),
    text:
      `Your tickets are confirmed\n\nHi ${name}, thanks for your order. Your receipt is attached as a PDF.\n\n` +
      `Order: ${order.number}\nEvent: ${order.event.name}\nVenue: ${order.event.venue}\nDate: ${order.event.date}\n` +
      `${order.ticketType} x ${order.quantity}: ${formatMoney(order.subtotalCents)}\n` +
      `Booking fees: ${formatMoney(order.feesCents)}\nTotal paid (${order.currency}): ${formatMoney(order.totalCents)}\n\n` +
      `View your tickets: ${ticketsUrl}\n` +
      textFooter(origin),
    attachments: [
      {
        filename: `northwind-receipt-${order.number}.pdf`,
        contentType: 'application/pdf',
        content: pdf,
      },
    ],
  };
}

export function smsCodeText({ code, expiresInMinutes }) {
  return `${APP_NAME}: your sign-in code is ${code}. It expires in ${expiresInMinutes} minutes. Don't share it with anyone.`;
}
