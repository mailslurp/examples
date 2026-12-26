// Two disposable GoTrue instances with real MailSlurp capture. No hosted provider credentials.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'vite';
import { api } from './capture.js';
import { run } from './previews.js';

const cleanup = [];
const lifetime = 20;
function docker(args, input) {
  try {
    return execFileSync('docker', args, {
      input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], timeout: 90000
    }).trim();
  } catch { throw new Error('Docker ' + args[0] + ' failed. Check Docker and pre-pull both images.'); }
}

async function ready(probe, service) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await probe()) return;
    await sleep(500);
  }
  throw new Error(service + ' did not start');
}

async function setup(label, port) {
  const name = 'auth-test-' + randomUUID();
  const db = name + '-db';
  const auth = name + '-auth';
  const preview = 'http://127.0.0.1:' + port;
  const project = preview;
  const server = await createServer({
    configFile: false, envDir: false, logLevel: 'silent',
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(project),
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify('local-public')
    },
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false,
      proxy: { '/auth/v1': { target: 'http://127.0.0.1:' + (port + 10),
        rewrite: path => path.replace(/^\/auth\/v1/, '') } } }
  });
  cleanup.push(() => server.close());
  await server.listen();
  docker(['network', 'create', name]);
  cleanup.push(() => docker(['network', 'rm', name]));
  docker(['run', '--detach', '--network', name, '--name', db, '--log-driver=none',
    '--tmpfs', '/var/lib/postgresql/data', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:16.8-alpine']);
  cleanup.push(() => docker(['rm', '-fv', db]));
  await ready(() => {
    try { docker(['exec', db, 'pg_isready', '-U', 'postgres', '-h', '127.0.0.1']); return true; }
    catch { return false; }
  }, 'Postgres');
  docker(['exec', db, 'psql', '-U', 'postgres', '-c',
    'CREATE SCHEMA auth; ALTER ROLE postgres SET search_path = auth, public;']);

  const inbox = await api('/inboxes/withOptions', 'POST', { virtualInbox: true, name, expiresIn: 3600000 });
  if (!inbox.virtualInbox || inbox.name !== name || !/^[0-9a-f-]{36}$/.test(inbox.id))
    throw new Error('Expected a new virtual inbox');
  const path = '/inboxes/' + inbox.id;
  cleanup.push(() => api(path, 'DELETE'));
  const credentials = path + '/smtp-capture-credentials';
  const { credential, password } = await api(credentials + '?label=' + name, 'POST');
  if (credential?.inboxId !== inbox.id || credential.label !== name ||
      credential.host !== 'mailslurp.mx' || credential.username !== 'mscap_' + credential.id ||
      !password) throw new Error('Expected capture-only credentials');
  cleanup.push(async () => {
    await api(credentials + '/' + credential.id, 'DELETE');
    if ((await api(credentials)).length) throw new Error('SMTP credential still active');
    console.log(label, 'capture login revoked and removal checked');
  });
  // Supply ephemeral secrets over stdin, never on the command line or in Docker metadata.
  const config = {
    API_EXTERNAL_URL: project, GOTRUE_SITE_URL: preview + '/', GOTRUE_URI_ALLOW_LIST: preview + '/',
    GOTRUE_API_HOST: '0.0.0.0', GOTRUE_API_PORT: 9999, GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_DB_DATABASE_URL: 'postgres://postgres@' + db + ':5432/postgres?sslmode=disable',
    GOTRUE_JWT_SECRET: randomUUID() + randomUUID(), GOTRUE_JWT_AUD: 'authenticated',
    GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated', GOTRUE_EXTERNAL_EMAIL_ENABLED: true,
    GOTRUE_MAILER_AUTOCONFIRM: false, GOTRUE_MAILER_OTP_EXP: lifetime, GOTRUE_SMTP_MAX_FREQUENCY: '1s',
    GOTRUE_RATE_LIMIT_EMAIL_SENT: 12, GOTRUE_SMTP_ADMIN_EMAIL: inbox.emailAddress,
    GOTRUE_SMTP_HOST: credential.host, GOTRUE_SMTP_PORT: 465, GOTRUE_SMTP_USER: credential.username,
    GOTRUE_SMTP_PASS: password, GOTRUE_SMTP_SENDER_NAME: 'Preview QA',
    GOTRUE_MAILER_URLPATHS_CONFIRMATION: '/auth/v1/verify',
    GOTRUE_MAILER_URLPATHS_RECOVERY: '/auth/v1/verify', GOTRUE_MAILER_URLPATHS_MAGIC_LINK: '/auth/v1/verify'
  };
  const input = Object.entries(config).map(([key, value]) => {
    if (/[\r\n]/.test(value)) throw new Error('Invalid configuration');
    return key + '=' + value + '\n';
  }).join('') + '\n';
  docker(['create', '--tmpfs', '/tmp', '--network', name, '--name', auth, '--log-driver=none',
    '-p', '127.0.0.1:' + (port + 10) + ':9999', '--entrypoint', 'sh', 'supabase/gotrue:v2.200.0',
    '-c', 'mkfifo /tmp/env; while IFS= read -r line && [ -n "$line" ]; do export "$line"; done < /tmp/env; rm /tmp/env; exec auth']);
  cleanup.push(() => docker(['rm', '-fv', auth]));
  docker(['start', auth]);
  // Attach stdin only until the last config line. The service then runs independently.
  docker(['exec', '-i', auth, 'sh', '-c', 'while [ ! -p /tmp/env ]; do sleep 0.1; done; cat > /tmp/env'], input);
  await ready(async () => {
    if (docker(['inspect', '-f', '{{.State.Running}}', auth]) !== 'true') throw new Error('Auth exited');
    return fetch(project + '/auth/v1/health').then(r => r.ok).catch(() => false);
  }, 'Auth');
  console.log(label, 'Supabase Auth ready with isolated SMTP');
  return { label, preview, project, sender: inbox.emailAddress, inboxId: inbox.id };
}

try {
  const pair = [await setup('A', 4311), await setup('B', 4312)];
  await run(pair, 1500, lifetime * 1000);
} catch (error) {
  console.error('Test failed:', error.message?.split('\n')[0]?.replace(/https?:\S+/g, '[URL]'));
  process.exitCode = 1;
} finally {
  for (const remove of cleanup.reverse()) {
    try { await remove(); } catch { console.error('Cleanup failed. Check test resources.'); process.exitCode = 1; }
  }
  if (!process.exitCode) console.log('Temporary resources removed');
}
