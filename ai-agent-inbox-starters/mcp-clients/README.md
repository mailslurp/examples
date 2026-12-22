# MailSlurp in desktop and editor MCP clients

These files give an interactive agent the same two tools the headless starters use: MailSlurp's
hosted MCP server for its own inbox and phone number, and the Playwright MCP server for a browser.
They authenticate with a scoped agent key (see [../setup](../setup/)), which can read only the inbox
and phone number it was created for.

| Client | File | Where it goes |
| --- | --- | --- |
| Cursor | [cursor-mcp.json](cursor-mcp.json) | `.cursor/mcp.json` in a project, or `~/.cursor/mcp.json`. Start Cursor from a shell where `MAILSLURP_AGENT_KEY` is exported. |
| VS Code (Copilot agent mode) | [vscode-mcp.json](vscode-mcp.json) | `.vscode/mcp.json`. VS Code asks for the key once and stores it securely. |
| Claude Desktop and claude.ai | none | Add MailSlurp as a custom connector with the URL `https://api.mailslurp.com/mcp` and sign in with OAuth. See [Connect Claude](https://www.mailslurp.com/docs/mcp/#connect-claude). |

Claude Desktop, ChatGPT and other clients that support OAuth can connect to the same endpoint
without a key: they open MailSlurp in the browser, and you choose the permissions there. The
[MCP setup guide](https://www.mailslurp.com/docs/mcp/) has the steps for each client.

These configurations are examples. The benchmark in
[../../ai-agent-signup-benchmark](../../ai-agent-signup-benchmark/) ran the headless Codex setup,
not these desktop clients.
