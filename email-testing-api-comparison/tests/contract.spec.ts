// Checks that an adapter reads the parts a test usually needs: text, HTML, links and attachments.
import { expect, test } from '@playwright/test';
import { MissingConfigError, type EmailTestingAdapter } from '../src/adapter.js';
import { createAdapter, selectedService } from '../src/adapters/index.js';
import { fixture, sendFixture } from '../src/sender.js';

const serviceName = selectedService();

function adapterOrSkip(): EmailTestingAdapter {
  try {
    return createAdapter(serviceName);
  } catch (error) {
    test.skip(error instanceof MissingConfigError, String((error as Error).message));
    throw error;
  }
}

test('the adapter reads text, HTML, links and attachments', async () => {
  const service = adapterOrSkip();
  const inbox = await service.createAddress();
  const since = new Date(Date.now() - 5_000);
  const cleanupSender = await sendFixture(service, inbox.address);
  try {
    const email = await service.waitForEmail(inbox, { subjectIncludes: fixture.subject, since, timeoutMs: 90_000 });
    expect(email.subject).toContain(fixture.subject);

    const [text, html, links, attachments] = await Promise.all([
      service.getText(email, inbox), service.getHtml(email, inbox),
      service.getLinks(email, inbox), service.getAttachments(email, inbox),
    ]);
    expect(text || html).toContain('Thanks for your order');
    expect(html).toContain('View your order');
    expect(links).toContain(fixture.link);
    expect(attachments.map((a) => a.filename)).toContain(fixture.attachment.filename);
    expect(attachments.find((a) => a.filename === fixture.attachment.filename)?.contentType).toContain('application/pdf');
  } finally {
    await service.cleanup(inbox).catch(() => {});
    await cleanupSender().catch(() => {});
  }
});
