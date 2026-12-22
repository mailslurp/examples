# Give an AI agent its own email address and phone number

Starter kits that let an AI agent sign up for websites, confirm emailed or texted codes, open magic
links, reset passwords and pass authenticator checks, using an inbox and phone number of its own
instead of yours. Each kit connects the agent to two MCP servers:

- [MailSlurp's MCP server](https://www.mailslurp.com/docs/mcp/) (`https://api.mailslurp.com/mcp`)
  for the agent's inbox, phone number and virtual authenticator, and
- [Playwright MCP](https://github.com/microsoft/playwright-mcp) for a headless browser (browser-use
  brings its own browser).

| Folder | Agent | Language | Status |
| --- | --- | --- | --- |
| [codex](codex/) | Codex CLI (`codex exec`) | shell | Run: used for the benchmark runs, and `run.sh` checked end to end |
| [claude-code](claude-code/) | Claude Code (`claude -p`) | shell | Not yet run |
| [claude-agent-sdk](claude-agent-sdk/) | Claude Agent SDK | TypeScript | Not yet run with a model; type-checks |
| [openai-agents-sdk](openai-agents-sdk/) | OpenAI Agents SDK | Python | Not yet run with a model; MCP connections checked |
| [langgraph](langgraph/) | LangGraph with langchain-mcp-adapters | Python | Not yet run with a model; MCP connections checked |
| [browser-use](browser-use/) | browser-use | Python | Not yet run with a model; MailSlurp connection checked |
| [mcp-clients](mcp-clients/) | Cursor, VS Code, Claude Desktop | JSON | Configuration examples |

"Checked" means the starter connected to both MCP servers and called their tools without a model.
The benchmark that measures how often agents complete each flow is in
[../ai-agent-signup-benchmark](../ai-agent-signup-benchmark/).

## 1. Create the agent's identity

You need a MailSlurp account API key (`MAILSLURP_API_KEY`). The setup script creates an inbox and
a scoped agent key that can read only that inbox, and optionally the text messages of a phone number
your account already has. It writes them to `.env.agent`, which the starters read.

```sh
export MAILSLURP_API_KEY=...            # your account key: keep it away from the agent
node setup/create-agent-identity.mjs --name signup-tester          # or: --phone
python3 setup/create_agent_identity.py --name signup-tester        # the same, in Python
```

The agent only ever gets `MAILSLURP_AGENT_KEY`. Revoke the key and delete the inbox with `--delete`.
For a virtual authenticator (TOTP), create a separate key with `--role AGENT_TOTP_MANAGER`; MailSlurp
grants that role account-wide, so give it only to agents that need authenticator codes.

## 2. Run an agent

```sh
set -a; . ./.env.agent; set +a
codex/run.sh "Create an account on https://playground.mailslurp.com with the email address $AGENT_EMAIL and a password of your choice. If the site asks you to verify the email address, do so. Then sign in."
```

Each folder's README has the install step and the variables it needs. The SDK starters choose the
model from `AGENT_MODEL`, so no model is fixed in the code.

## Use only accounts you own

Point agents at your own sites, test environments and MailSlurp's playgrounds
(`playground.mailslurp.com`, `playground-sms.mailslurp.com`). Respect each site's terms and rate
limits, and do not use these kits to get past CAPTCHAs or other bot checks.
