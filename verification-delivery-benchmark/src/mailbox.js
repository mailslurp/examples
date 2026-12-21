// MailSlurp is the receiver: each attempt gets a real inbox (or a real phone number for SMS), and
// the benchmark reads the delivered message and the time MailSlurp received it.
import { MailSlurp } from 'mailslurp-client';
import {
  authenticationResults, codeFormat, dkimDomains, sendingHost, domainOf, expiryText, findCode, headerValues, maskHost,
  smsSegments, subjectPattern, verificationLink
} from './inspect.js';

export const DELIVERY_TIMEOUT_MS = 5 * 60 * 1000;

const maskResultDomains = value => value.split(' ').map(part => {
  const [result, domain] = part.split(':');
  return domain ? `${result}:${maskHost(domain)}` : part;
}).join(' ');

export function createMailSlurp(apiKey = process.env.MAILSLURP_API_KEY) {
  if (!apiKey) throw new Error('Set MAILSLURP_API_KEY to a MailSlurp API key.');
  return new MailSlurp({ apiKey });
}

export async function createInbox(mailslurp, name, hours = 1) {
  return mailslurp.createInboxWithOptions({ name, expiresIn: hours * 3600 * 1000 });
}

export async function deleteInbox(mailslurp, inboxId) {
  try { await mailslurp.deleteInbox(inboxId); } catch { /* expired inboxes are already gone */ }
}

// Wait for the first new email after the trigger. Returns null on timeout so a slow or lost
// message becomes a recorded failure, not an exception.
export async function waitForEmail(mailslurp, inboxId, since, timeout = DELIVERY_TIMEOUT_MS) {
  try {
    return await mailslurp.waitController.waitForLatestEmail({
      inboxId, since: new Date(since.getTime() - 2000), timeout, unreadOnly: true
    });
  } catch (error) {
    const status = error?.status ?? error?.response?.status;
    if (status === 408 || /timeout|timed out|no emails? found|404/i.test(String(error?.message ?? error))) return null;
    throw error;
  }
}

// Everything the benchmark records about one delivered email. The caller adds timings.
export async function describeEmail(mailslurp, email, { codePattern, linkMatcher } = {}) {
  const full = await mailslurp.emailController.getEmail({ emailId: email.id });
  const [{ lines }, { links }] = await Promise.all([
    mailslurp.emailController.getEmailTextLines({ emailId: email.id, decodeHtmlEntities: true }),
    mailslurp.emailController.getEmailLinks({ emailId: email.id })
  ]);
  const text = (lines ?? []).join('\n');
  const { code, candidates } = findCode(full.subject, text, codePattern);
  const expiry = expiryText(text);
  const link = verificationLink(links, linkMatcher);
  const parts = (full.bodyPartContentTypes ?? []).map(type => type.toLowerCase());
  const dateHeader = headerValues(full.headers, 'date')[0];
  const sentAt = dateHeader ? new Date(dateHeader) : null;
  const analysis = full.analysis ?? {};
  const results = authenticationResults(full.headers);
  return {
    email_id: full.id,
    received_at: new Date(full.createdAt).toISOString(),
    sent_header_at: sentAt && !Number.isNaN(sentAt.getTime()) ? sentAt.toISOString() : '',
    sender_domain: maskHost(domainOf(full.from)),
    dkim_domains: dkimDomains(full.headers).split(' ').map(maskHost).join(' '),
    return_path_domain: maskHost(domainOf(headerValues(full.headers, 'return-path')[0])),
    sending_host: sendingHost(full.headers),
    subject_pattern: subjectPattern(full.subject, code),
    code_length: code ? code.length : 0,
    code_format: codeFormat(code),
    code_in_subject: Boolean(code && (full.subject ?? '').includes(code)),
    code_candidates: candidates,
    expiry_text: expiry.text,
    expiry_minutes: expiry.minutes,
    has_text_part: parts.some(type => type.startsWith('text/plain')),
    has_html_part: parts.some(type => type.startsWith('text/html')) || Boolean(full.isHTML),
    part_types: parts.join(' '),
    link_host: link ? maskHost(new URL(link).host) : '',
    link_count: (links ?? []).length,
    spf: analysis.spfVerdict ?? '',
    dkim: analysis.dkimVerdict ?? '',
    dmarc: analysis.dmarcVerdict ?? '',
    spam_verdict: analysis.spamVerdict ?? '',
    auth_spf: results.spf,
    auth_dkim: maskResultDomains(results.dkim),
    auth_dmarc: maskResultDomains(results.dmarc),
    size_bytes: full.sizeBytes ?? '',
    // Kept locally (results/ is not committed) so a masked rendering of each message can be made.
    _sample: { subject: full.subject, from: full.from, html: full.body, isHTML: full.isHTML, code, text }
  };
}

// SMS receiver: a MailSlurp phone number. MAILSLURP_PHONE_ID pins one; otherwise the first number
// in the account (in the given country) is used.
export async function findPhone(mailslurp, country) {
  const pinned = process.env.MAILSLURP_PHONE_ID?.trim();
  if (pinned) return mailslurp.phoneController.getPhoneNumber({ phoneNumberId: pinned });
  const { content } = await mailslurp.phoneController.getPhoneNumbers({ phoneCountry: country, size: 1 });
  if (!content?.length) throw new Error('This flow needs an SMS-capable phone number in the MailSlurp account.');
  return mailslurp.phoneController.getPhoneNumber({ phoneNumberId: content[0].id });
}

// SMS receiver: a dedicated MailSlurp phone number. Not every account has one.
export async function waitForSms(mailslurp, phoneNumberId, since, timeout = DELIVERY_TIMEOUT_MS) {
  try {
    return await mailslurp.waitController.waitForLatestSms({
      waitForSingleSmsOptions: { phoneNumberId, timeout, unreadOnly: true, since: new Date(since.getTime() - 2000) }
    });
  } catch (error) {
    const status = error?.status ?? error?.response?.status;
    if (status === 408 || /timeout|timed out|not found|404/i.test(String(error?.message ?? error))) return null;
    throw error;
  }
}

export function describeSms(sms, { codePattern, country } = {}) {
  const { code, candidates } = findCode('', sms.body, codePattern ?? /(?<!\d)\d{6}(?!\d)/g);
  const expiry = expiryText(sms.body);
  return {
    email_id: sms.id,
    received_at: new Date(sms.createdAt).toISOString(),
    sender_domain: '',
    sms_sender: /^\+?\d{3,6}$/.test(sms.fromNumber) ? sms.fromNumber : (/^\+/.test(sms.fromNumber) ? 'long number' : sms.fromNumber),
    sms_country: country ?? '',
    sms_segments: smsSegments(sms.body),
    subject_pattern: '',
    body_pattern: code ? sms.body.split(code).join('#'.repeat(code.length)) : sms.body,
    code_length: code ? code.length : 0,
    code_format: codeFormat(code),
    code_candidates: candidates,
    expiry_text: expiry.text,
    expiry_minutes: expiry.minutes
  };
}
