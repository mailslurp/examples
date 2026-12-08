-include ../.env

node_modules:
	npm install

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

test: node_modules
	npm run test
