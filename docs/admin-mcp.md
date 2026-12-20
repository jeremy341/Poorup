# Admin Desk MCP

Open **MCP connections** at `/admin/mcp` to create a credential for Codex, Claude Code, or T3 Code. Use one credential per client so it can expire or be revoked separately. The token is displayed once. Store it as `POORUP_MCP_TOKEN` in the environment or secret store for the client that uses it.

The server URL is `https://<your-Poorup-host>/mcp`. Use the URL shown in the tab so it matches the instance that issued the credential. Production uses HTTPS. Local development uses the local Poorup host with a configured `POORUP_DATA_DIR` and an admin account in `POORUP_ADMIN_ACCOUNT_IDS`.

## Connect a client

Each example uses a variable rather than putting the credential in a shared configuration file.

For **Codex**, add the server entry to `~/.codex/config.toml`.

```toml
[mcp_servers.poorup]
url = "https://poorup.tech/mcp"
bearer_token_env_var = "POORUP_MCP_TOKEN"
default_tools_approval_mode = "writes"
```

[Codex configuration reference](https://developers.openai.com/codex/config-reference)

For **Claude Code**, add the server to the project's `.mcp.json`.

```json
{
  "mcpServers": {
    "poorup": {
      "type": "http",
      "url": "https://poorup.tech/mcp",
      "headers": { "Authorization": "Bearer ${POORUP_MCP_TOKEN}" }
    }
  }
}
```

[Claude Code MCP configuration](https://code.claude.com/docs/en/mcp#environment-variable-expansion-in-mcpjson)

**T3 Code** uses **Settings → Tools** or the environment's `~/.t3/userdata/settings.json`. In the UI choose a URL server, enter the endpoint, and mark the Authorization header value as a secret. The same header can use an environment variable in the settings file.

```json
{
  "mcpServers": {
    "poorup": {
      "url": "https://poorup.tech/mcp",
      "headers": { "Authorization": "Bearer ${POORUP_MCP_TOKEN}" }
    }
  }
}
```

Restart the agent session after adding the server. [T3 Code MCP settings](https://t3.codes/docs/tools)

## Available access

| Access | Dashboard tools |
| --- | --- |
| Read only | Overview and live rooms, readiness history, join funnel, rate limits, analytics pipeline, metric catalog, Match health and Economy reporting, bot usage, provider status and profiles, audit log |
| Operate | Read-only tools plus release mode, public lockout, and testing or activating a saved AI provider. The tool asks for an explicit confirmation field, and dashboard rate limits and audit behavior apply. |

Reports include the saved analytics rollup's freshness and privacy indicators. Credential issuance and revocation, provider secrets, and actor-level drilldown stay in their existing authenticated surfaces. The MCP connection itself accepts only its own scoped bearer credential.

Both access levels get up to 120 MCP HTTP requests per minute per credential. The shared dashboard limit permits 12 writes per minute per admin account across all credentials and dashboard actions. Reads and analytics do not use that write budget. HTTP throttling reports `Retry-After`, and throttled dashboard actions report `retryAfterSeconds` in the MCP tool result.

The active server rechecks the credential's expiry and the issuing account's current admin access on every MCP request. Credentials persist as hashes in the configured data directory and can be revoked at **MCP connections**. Account erasure purges credentials through the normal account lifecycle.

If the credential store is quarantined, MCP becomes unavailable while the game stays online. Account erasure retries its credential cleanup after the store is repaired.
