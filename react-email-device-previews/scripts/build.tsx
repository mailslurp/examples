// Render each template to out/<name>.html with its PreviewProps, the sample data `npm run dev`
// shows. It's the same render() call your app makes when it sends the email with real data.
import fs from 'node:fs';
import { render } from '@react-email/components';
import ConfirmEmail from '../emails/confirm-email';
import ResetPassword from '../emails/reset-password';

const templates = {
  'confirm-email': <ConfirmEmail {...ConfirmEmail.PreviewProps} />,
  'reset-password': <ResetPassword {...ResetPassword.PreviewProps} />,
};

fs.mkdirSync('out', { recursive: true });
for (const [name, email] of Object.entries(templates)) {
  fs.writeFileSync(`out/${name}.html`, await render(email));
  console.log(`Built out/${name}.html`);
}
