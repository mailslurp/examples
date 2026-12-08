-include ../.env
.PHONY: test test-seed

node_modules: package-lock.json
	npm ci

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

test: node_modules
	npx playwright test --trace=off

test-seed: node_modules
	npx playwright test tests/seed.spec.ts --trace=off
