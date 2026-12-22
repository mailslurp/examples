// Pick the service under test with EMAIL_SERVICE (default: mailslurp).
import type { EmailTestingAdapter } from '../adapter.js';
import { mailinator } from './mailinator.js';
import { mailosaur } from './mailosaur.js';
import { mailpit } from './mailpit.js';
import { mailslurp } from './mailslurp.js';
import { mailtrap } from './mailtrap.js';
import { testmail } from './testmail.js';

export const adapters: Record<string, () => EmailTestingAdapter> = {
  mailslurp, mailpit, mailosaur, mailtrap, testmail, mailinator,
};

export function selectedService(): string {
  const name = (process.env.EMAIL_SERVICE || 'mailslurp').toLowerCase();
  if (!adapters[name]) throw new Error(`Unknown EMAIL_SERVICE "${name}". Use one of: ${Object.keys(adapters).join(', ')}`);
  return name;
}

export function createAdapter(name = selectedService()): EmailTestingAdapter {
  return adapters[name]();
}
