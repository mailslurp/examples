-include ../.env

MAILSLURP_API_KEY ?= $(API_KEY)
export MAILSLURP_API_KEY

node_modules:
	npm ci
	npx playwright install chromium

test: node_modules
	npm test

# The same commands the GitHub Actions matrix runs, one shard at a time.
shards: node_modules
	npx playwright test --shard=1/2
	npx playwright test --shard=2/2

.PHONY: test shards
