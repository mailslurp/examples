// Settings come from the environment (CI secrets) or a local .env file in this folder. When run
// inside the mailslurp/examples checkout, the sibling provider examples' .env.local files are read
// as a fallback, so one set of staging projects serves both the guides and the benchmark.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const examples = join(root, '..');

function parse(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match) out[match[1]] = match[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

// Benchmark name -> [sibling file, variable name in that file]
const FALLBACKS = {
  SUPABASE_URL: ['supabase-magic-link/.env.local', 'VITE_SUPABASE_URL'],
  SUPABASE_PUBLISHABLE_KEY: ['supabase-magic-link/.env.local', 'VITE_SUPABASE_PUBLISHABLE_KEY'],
  CLERK_PUBLISHABLE_KEY: ['clerk-email-verification/.env.local', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY'],
  CLERK_SECRET_KEY: ['clerk-email-verification/.env.local', 'CLERK_SECRET_KEY'],
  APPWRITE_ENDPOINT: ['appwrite-email-otp/.env.local', 'VITE_APPWRITE_ENDPOINT'],
  APPWRITE_PROJECT_ID: ['appwrite-email-otp/.env.local', 'VITE_APPWRITE_PROJECT_ID'],
  APPWRITE_PHONE_ENDPOINT: ['appwrite-phone-auth/.env', 'VITE_APPWRITE_ENDPOINT'],
  APPWRITE_PHONE_PROJECT_ID: ['appwrite-phone-auth/.env', 'VITE_APPWRITE_PROJECT_ID'],
  FIREBASE_API_KEY: ['firebase-cross-browser-email-link/.env.local', 'VITE_FIREBASE_API_KEY'],
  MAILSLURP_API_KEY: ['.env', 'MAILSLURP_API_KEY'],
  // SMS needs an account that owns an SMS-capable number.
  MAILSLURP_SMS_API_KEY: ['../.env', 'MAILSLURP_KIPLING_API_KEY']
};

export function loadEnv() {
  const local = parse(join(root, '.env'));
  for (const [key, value] of Object.entries(local)) if (!process.env[key]) process.env[key] = value;
  for (const [key, [file, name]] of Object.entries(FALLBACKS)) {
    if (process.env[key]) continue;
    const value = parse(join(examples, file))[name];
    if (value) process.env[key] = value;
  }
  return process.env;
}

export function missingSettings(names) {
  const missing = names.filter(name => !process.env[name]);
  return missing.length ? `missing ${missing.join(', ')}` : '';
}
