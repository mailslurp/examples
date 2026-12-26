import { createClient } from '@supabase/supabase-js';

const auth = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: 'pkce', detectSessionInUrl: false }
}).auth;
const form = document.querySelector('form');
const title = document.querySelector('h1');
const update = document.querySelector('#update');
const status = document.querySelector('[role=status]');
const identity = document.querySelector('output');
const logout = document.querySelector('#logout');

async function showAccount() {
  const { data, error } = await auth.getUser();
  const user = data.user;
  if (error && error.name !== 'AuthSessionMissingError') throw error;
  title.textContent = user ? 'Welcome back' : 'Magic link sign-in';
  update.hidden = true;
  status.textContent = user ? 'Signed in' : 'Signed out';
  identity.textContent = user?.email ?? '';
  form.hidden = Boolean(user);
  logout.hidden = !user;
}
async function start() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  if (code || params.has('error') || location.hash.includes('error=')) {
    history.replaceState(null, '', location.pathname);
    if (!code) throw new Error('Invalid callback');
    const { data, error } = await auth.exchangeCodeForSession(code);
    if (error) throw error;
    if (data.redirectType === 'recovery') {
      title.textContent = 'Choose a new password';
      update.hidden = false;
      status.textContent = 'Recovery link verified';
      return;
    }
  }
  await showAccount();
}
form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter || form.querySelector('button');
  const buttons = form.querySelectorAll('button');
  buttons.forEach(b => { b.disabled = true; });
  try {
    const email = form.elements.email.value;
    const redirectTo = location.origin + '/';
    const { error } = button.value === 'recovery'
      ? await auth.resetPasswordForEmail(email, { redirectTo })
      : await auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
    status.textContent = error ? 'Request failed: ' + error.message : 'Check your email';
  } finally { buttons.forEach(b => { b.disabled = false; }); }
});
update.addEventListener('submit', async event => {
  event.preventDefault();
  const { error } = await auth.updateUser({ password: update.elements.password.value });
  update.reset();
  if (error) { status.textContent = 'Could not update password'; return; }
  await showAccount();
});
logout.addEventListener('click', async () => {
  const { error } = await auth.signOut({ scope: 'local' });
  if (error) { status.textContent = 'Sign-out failed'; return; }
  await showAccount();
});
start().catch(() => { status.textContent = 'Could not verify this session'; });
