-include ../.env

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

node_modules:
	npm install
	npx playwright install chromium

test: node_modules
	npm test

test-email: node_modules
	npm run test:email

test-sms: node_modules
	npm run test:sms
