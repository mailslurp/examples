// Sent when someone asks to reset their password. The link expires, so say when.
import { Button, Heading, Link, Text } from '@react-email/components';
import { button, heading, Layout, paragraph, small } from './_components/layout';

interface ResetPasswordProps {
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
}

export default function ResetPassword({ name, resetUrl, expiresInMinutes }: ResetPasswordProps) {
  return (
    <Layout title="Reset your password" preview={`Your Example Co password reset link expires in ${expiresInMinutes} minutes`}>
      <Heading as="h1" className="text" style={heading}>Reset your password</Heading>
      <Text className="text" style={paragraph}>
        Hi {name}, we received a request to reset the password for your Example Co account.
      </Text>
      {/* Classic Outlook ignores margins on tables, so the button sits in a paragraph. */}
      <Text style={{ margin: '24px 0' }}>
        <Button href={resetUrl} style={button}>Choose a new password</Button>
      </Text>
      <Text className="text" style={paragraph}>
        This link expires in {expiresInMinutes} minutes and can only be used once.
      </Text>
      <Text className="muted" style={small}>
        If the button doesn't work, copy this link into your browser:<br />
        <Link href={resetUrl} style={{ color: '#2563eb' }}>{resetUrl}</Link>
      </Text>
      <Text className="muted" style={small}>
        If you didn't ask to reset your password, you can ignore this email. Your password won't change.
      </Text>
    </Layout>
  );
}

ResetPassword.PreviewProps = {
  name: 'Alex',
  resetUrl: 'https://example.com/?reset=sample-token',
  expiresInMinutes: 30,
} satisfies ResetPasswordProps;
