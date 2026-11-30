# ConduitCraft agent for Microsoft 365 Copilot

A declarative agent (Microsoft 365 Agents Toolkit project) that gives Copilot the ConduitCraft MCP tools. Setup, testing and security notes are in [docs/m365-copilot.md](../docs/m365-copilot.md).

- `appPackage/manifest.json`: the app.
- `appPackage/declarativeAgent.json` and `appPackage/instruction.txt`: the agent, its conversation starters and how it uses the tools.
- `appPackage/ai-plugin.json`: the MCP action, a `RemoteMCPServer` runtime at `${{MCP_SERVER_URL}}/mcp` with no authentication and dynamic tool discovery.
- `env/.env.dev.user.sample`: copy to `env/.env.dev.user` and set `MCP_SERVER_URL` to your dev tunnel address.
