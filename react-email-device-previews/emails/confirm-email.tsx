// Sent after sign-up. The link confirms the address and finishes creating the account.
import { Button, Heading, Link, Text } from '@react-email/components';
import { button, heading, Layout, paragraph, small } from './_components/layout';

interface ConfirmEmailProps {
  name: string;
  confirmUrl: string;
}

export default function ConfirmEmail({ name, confirmUrl }: ConfirmEmailProps) {
  return (
    <Layout title="Confirm your email address" preview="Confirm your address to finish creating your Example Co account">
      <Heading as="h1" className="text" style={heading}>Confirm your email address</Heading>
      <Text className="text" style={paragraph}>
        Hi {name}, thanks for signing up to Example Co. Confirm your address to finish creating your account.
      </Text>
      {/* Classic Outlook ignores margins on tables, so the button sits in a paragraph. */}
      <Text style={{ margin: '24px 0' }}>
        <Button href={confirmUrl} style={button}>Confirm email address</Button>
      </Text>
      <Text className="muted" style={small}>
        If the button doesn't work, copy this link into your browser:<br />
        <Link href={confirmUrl} style={{ color: '#2563eb' }}>{confirmUrl}</Link>
      </Text>
      <Text className="muted" style={small}>
        You received this email because this address was used to sign up at Example Co. If that wasn't you, you can ignore it.
      </Text>
    </Layout>
  );
}

// Sample data used by `npm run dev` and `npm run build`.
ConfirmEmail.PreviewProps = {
  name: 'Alex',
  confirmUrl: 'https://example.com/?confirm=sample-token',
} satisfies ConfirmEmailProps;
