// The frame every Example Co email shares: wordmark, white card, footer and dark-mode colours.
import { Body, Container, Head, Hr, Html, Preview, Section, Text } from '@react-email/components';
import type { ReactNode } from 'react';

// Clients that support prefers-color-scheme use these colours in dark mode. The !important is
// needed to override the inline styles.
const darkMode = `
  @media (prefers-color-scheme: dark) {
    .page { background-color: #0b0f14 !important; }
    .card { background-color: #1f2933 !important; }
    .text { color: #e4e7eb !important; }
    .muted { color: #a1a1aa !important; }
  }
`;

export function Layout({ title, preview, children }: { title: string; preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head>
        <title>{title}</title>
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
        <style>{darkMode}</style>
      </Head>
      <Preview>{preview}</Preview>
      {/* Body copies its background onto an inner cell that the dark-mode class can't reach, so the
          grey page background is on a Section that carries the class. */}
      <Body className="page" style={{ margin: 0, fontFamily: 'Arial, Helvetica, sans-serif' }}>
        <Section className="page" style={{ backgroundColor: '#f4f4f5', padding: '24px 12px' }}>
          <Container className="card" style={{ maxWidth: '560px', backgroundColor: '#ffffff', padding: '32px' }}>
            <Text className="text" style={{ margin: '0 0 24px', fontSize: '18px', fontWeight: 'bold', color: '#18181b' }}>Example Co</Text>
            {children}
            <Hr style={{ margin: '32px 0 16px', borderColor: '#e4e4e7' }} />
            <Text className="muted" style={{ margin: 0, fontSize: '12px', lineHeight: '18px', color: '#71717a' }}>
              Example Co, 100 Market Street, San Francisco, CA 94105
            </Text>
          </Container>
        </Section>
      </Body>
    </Html>
  );
}

export const heading = { margin: '0 0 16px', fontSize: '22px', lineHeight: '28px', color: '#18181b' };
export const paragraph = { margin: '0 0 16px', fontSize: '16px', lineHeight: '24px', color: '#18181b' };
export const small = { margin: '16px 0 0', fontSize: '14px', lineHeight: '20px', color: '#52525b' };
export const button = {
  display: 'inline-block',
  padding: '12px 24px',
  borderRadius: '4px',
  backgroundColor: '#2563eb',
  color: '#ffffff',
  fontSize: '16px',
  fontWeight: 'bold',
  textDecoration: 'none',
};
