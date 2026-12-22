// A small REST client for the MailSlurp API. It uses fetch, so it needs no SDK, and it
// retries rate limits and server errors a couple of times with backoff.
export const API_URL = (process.env.MAILSLURP_API_URL || 'https://api.mailslurp.com').replace(/\/$/, '');

export function client(apiKey = process.env.MAILSLURP_API_KEY) {
  if (!apiKey) throw new Error('Set MAILSLURP_API_KEY');
  return async function api(path, { method = 'GET', body, params, timeoutMs = 180_000, retries = 2 } = {}) {
    const url = new URL(API_URL + path);
    for (const [k, v] of Object.entries(params || {})) if (v !== undefined) url.searchParams.set(k, String(v));
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetch(url, {
          method,
          headers: { 'x-api-key': apiKey, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        if (attempt < retries) { await sleep(1000 * 2 ** attempt); continue; }
        throw err;
      }
      const text = await res.text();
      if (res.ok) return text ? JSON.parse(text) : null;
      if ((res.status === 429 || res.status >= 500) && attempt < retries) { await sleep(1500 * 2 ** attempt); continue; }
      const err = new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
      err.status = res.status;
      throw err;
    }
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Run async work over items with a fixed number of workers.
export async function pool(items, workers, fn) {
  const queue = [...items];
  const out = [];
  await Promise.all(Array.from({ length: workers }, async () => {
    while (queue.length) {
      const item = queue.shift();
      out.push(await fn(item));
    }
  }));
  return out;
}
