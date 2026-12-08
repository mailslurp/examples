-include ../.env

node_modules:
	npm install

test: node_modules
	MAILSLURP_API_KEY=$(API_KEY) npm run test
