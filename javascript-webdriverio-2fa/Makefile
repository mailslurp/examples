-include ../.env

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

.PHONY: test test-email test-sms test-totp

node_modules: package.json
	npm install

test: node_modules
	npm test

test-email: node_modules
	npm run test:email

test-sms: node_modules
	npm run test:sms

test-totp: node_modules
	npm run test:totp
