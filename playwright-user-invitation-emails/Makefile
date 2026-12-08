-include ../.env
.PHONY: test

node_modules: package-lock.json
	npm ci

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

test: node_modules
	npm test
