// Receives MailSlurp webhooks and turns each new email into JSON. No dependencies.
//
//   MAILSLURP_API_KEY=... AI_TRANSFORM_ID=... PORT=8080 node webhook/node/server.mjs
//
// Two webhook events are handled:
//   NEW_EMAIL                 -> call AI extraction for the email, then save the JSON
//   NEW_AI_TRANSFORM_RESULT   -> the inbox already ran extraction; save the JSON it sent
// Results are appended to results.jsonl next to this file.
import http from 'node:http';
import { appendFileSync } from 'node:fs';

const API = 'https://api.mailslurp.com';
const KEY = process.env.MAILSLURP_API_KEY;
const TRANSFORM_ID = process.env.AI_TRANSFORM_ID;
const OUT = new URL('./results.jsonl', import.meta.url);
const seen = new Set(); // x-message-id values already handled (MailSlurp retries until it gets a 2xx)

async function api(path, body) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

async function handle(headers, payload) {
  // Ask MailSlurp whether the signature belongs to this message before trusting it.
  const { isValid } = await api('/webhooks/verify', { messageId: headers['x-message-id'], signature: headers['x-signature'] });
  if (!isValid) throw new Error('invalid signature');

  let json;
  if (payload.eventName === 'NEW_AI_TRANSFORM_RESULT') {
    json = JSON.parse(payload.result);
  } else if (payload.eventName === 'NEW_EMAIL') {
    const res = await api('/ai/transformer/invoke', {
      aiTransformId: TRANSFORM_ID,
      entityType: 'EMAIL',
      entityId: payload.emailId,
      contentSelector: 'BODY_ATTACHMENTS', // body text plus attachment text (PDF, CSV)
    });
    json = res.result;
  } else {
    return;
  }
  appendFileSync(OUT, JSON.stringify({ event: payload.eventName, emailId: payload.emailId ?? payload.entityId, subject: payload.subject, json }) + '\n');
  console.log(payload.eventName, JSON.stringify(json));
}

http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', async () => {
    if (req.method !== 'POST') return res.writeHead(405).end();
    const messageId = req.headers['x-message-id'];
    if (seen.has(messageId)) return res.writeHead(200).end('duplicate');
    try {
      await handle(req.headers, JSON.parse(body));
      seen.add(messageId);
      res.writeHead(200).end('ok');
    } catch (err) {
      console.error(err.message);
      res.writeHead(500).end(); // a non-2xx response makes MailSlurp retry later
    }
  });
}).listen(Number(process.env.PORT || 8080), () => console.log(`listening on ${process.env.PORT || 8080}`));
