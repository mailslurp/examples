# AI agent sign-up benchmark: email codes, magic links, password resets, SMS and TOTP

Can an AI agent sign up for a website and get through the verification steps that real sites use?
This harness measures it. It gives an agent a browser and an inbox (or phone number, or
authenticator) of its own through [MailSlurp's MCP server](https://www.mailslurp.com/docs/mcp/),
asks it to complete a task in plain words, and then checks the result itself.

| Task | Site | What the agent has to do | Independent check |
| --- | --- | --- | --- |
| `t1-email-signup` | [playground.mailslurp.com](https://playground.mailslurp.com) (Amazon Cognito) | Sign up, confirm the 6-digit code from email, sign in | The harness signs in with the same email and password in its own browser |
| `t2-sms-signup` | [playground-sms.mailslurp.com](https://playground-sms.mailslurp.com) (Amazon Cognito) | Sign up with a phone number, confirm the texted code, sign in | The same sign-in check, with the phone number |
| `t3-magic-link` | [Northwind Tickets](../auth-test-app/) on localhost (Better Auth) | Sign in to an existing account with an emailed sign-in link | A new session exists for the account |
| `t4-password-reset` | Northwind Tickets | Reset a forgotten password through an emailed link, sign in with the new one | The harness signs in with the new password through the app's API |
| `t5-totp-two-factor` | Northwind Tickets | Turn on authenticator-app two-factor, sign out, sign in again with a one-time code | Two-factor is on and a later session passed the code check |

The agent's own report ("RESULT: SUCCESS") is recorded but never counted as success.

## How a run works

1. The harness creates a fresh MailSlurp inbox for the run (T2 uses the configured phone number).
   For T3 to T5 it also creates and verifies the account the task starts from, so the inbox already
   holds an older verification email when the agent begins.
2. It creates a scoped agent key that can read only that inbox or phone number. T5 uses an
   authenticator key instead, which can create and read virtual TOTP devices but no email or SMS.
3. It starts the agent with two MCP servers and nothing else: MailSlurp (with the scoped key) and
   [Playwright MCP](https://github.com/microsoft/playwright-mcp) in headless, isolated mode. Shell,
   file and web search tools are turned off. The prompt is in [prompts/](prompts/) and is the same
   for every agent. It names the goal, not the steps, and does not explain how to read the code.
4. When the agent stops (or after the time limit, 10 minutes by default), the key is revoked, the
   messages that arrived are collected and the independent check runs.
5. The inbox is deleted (T5 also deletes the virtual authenticators the agent created) and
   `runs/<run-id>/result.json` records the outcome, the time, every tool call, token figures where
   the agent reports them, and a masked copy of the agent's final message.

Failures get a first-pass category (`timeout`, `wrong_message`, `stale_code`,
`could_not_find_field`, `gave_up`, `no_message_delivered`, `other`), which is reviewed by hand
against the transcript before it is reported.

## Agents

| `--agent` | What runs | Needs |
| --- | --- | --- |
| `codex` | `codex exec --json` with the two MCP servers passed through `-c`, in a temporary `CODEX_HOME` so your own instructions and config do not apply. The model and reasoning effort are read from your Codex config, or `CODEX_MODEL` and `CODEX_REASONING_EFFORT`. | A signed-in Codex CLI |
| `claude-code` | `claude -p` with `--strict-mcp-config`, `--tools ""` and the two servers pre-approved | A signed-in Claude CLI, or `CLAUDE_CODE_OAUTH_TOKEN` |
| `claude-agent-sdk`, `openai-agents-sdk`, `langgraph`, `browser-use` | The starter kits in [../ai-agent-inbox-starters](../ai-agent-inbox-starters/) | `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, and `AGENT_MODEL` for LangGraph and browser-use |

## Run it

```sh
npm ci
npx playwright install chromium
cp .env.example .env            # MAILSLURP_API_KEY at least
npm test                        # unit tests, no network

npm run bench -- --agent codex --task t1-email-signup --runs 10 --label main
npm run bench -- --agent codex --task t3-magic-link --runs 10 --label main    # starts ../auth-test-app on :4310
npm run bench -- --agent codex --task t1-email-signup --runs 1 --capture      # screenshots, left out of the statistics
npm run summarise -- --label main                                            # results/runs.csv, summary.csv, failures.md
npx tsx src/cleanup.ts          # removes inboxes and keys older than 30 minutes left by an interrupted run
```

T3 to T5 need `npm ci` in [../auth-test-app](../auth-test-app/). The harness starts it with real
email delivery through MailSlurp and a SQLite file under `runs/northwind/`, and stops it at the end.

`runs/` and `results/` are not committed: they hold transcripts, addresses and passwords. Only the
masked CSV files from `npm run summarise` are meant to be shared.

## Status

- T1, T3, T4 and T5 have run with Codex, 10 times each:

  | Task | Runs completed | Median time | Median tool calls |
  | --- | --- | --- | --- |
  | T1 email sign-up | 10 of 10 | 41 s | 16 |
  | T3 magic link | 9 of 10 (one run hit the time limit) | 40 s | 12 |
  | T4 password reset | 10 of 10 | 43 s | 20 |
  | T5 authenticator two-factor | 10 of 10 | 55 s | 28.5 |

- T2 (SMS) is written but has not run. It needs `MAILSLURP_SMS_API_KEY` (or
  `MAILSLURP_KIPLING_API_KEY`) for an account that already has a phone number.
- The Claude Code runner and the SDK starters have not run on this machine yet.
