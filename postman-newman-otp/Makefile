-include ../.env

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

node_modules:
	npm install

# Email sign-up, password reset and TOTP folders. Sends two real emails to a new inbox.
test: node_modules
	npm test

# Optional SMS folder. Needs a phone number in your MailSlurp account and sends one real SMS.
test-sms: node_modules
	npm run test:sms

.PHONY: test test-sms
