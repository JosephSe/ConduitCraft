# ConduitCraft in Microsoft 365 Copilot (MCP)

ConduitCraft ships an MCP server (`tools/mcpServer.ts`) and a Microsoft 365 Copilot declarative agent (`m365-agent/`). Together they let Copilot draw, check, import, compare and share ConduitCraft diagrams, and hand back a link that opens the diagram in the studio.

The studio itself stays a static page with no backend. The MCP server is a small Node process that runs the same modules the studio and the command line tool use, so a diagram it validates or encodes is exactly what the studio opens.

## How it fits together

```
Microsoft 365 Copilot (Microsoft's cloud)
  └─ ConduitCraft agent (m365-agent/, sideloaded into your tenant)
       └─ HTTPS ─▶ dev tunnel ─▶ http://127.0.0.1:8787/mcp on your machine (pnpm mcp)
                                    └─ tools/mcpTools.ts → cliCore, importers, share links
```

Copilot runs in Microsoft's cloud, so it cannot reach `localhost`. The dev tunnel gives your local server a public HTTPS address for as long as you host it.

## The tools

| Tool | What it does |
|---|---|
| `get_blueprint_rules` | Returns [`llm-rules.md`](./llm-rules.md), so Copilot can write a Blueprint from a description, image or whiteboard photo. |
| `validate_blueprint` | Parses a Blueprint file, Blueprint JSON or Mermaid flowchart and runs the Review rules on every page. Returns parse errors with line numbers, or the counts and every finding. |
| `create_share_link` | Encodes the diagram into a `#share=` link to the studio. Nothing is uploaded; the link holds the whole diagram. Warns past 8 KB. |
| `render_diagram` | SVG of one page (light or dark), the Blueprint file, or Blueprint JSON. |
| `import_source` | Docker Compose, Kubernetes, OpenAPI, AsyncAPI, OpenTelemetry or Jaeger traces, draw.io, Excalidraw or Mermaid, through the studio's own importers. Returns a link and the Blueprint file. |
| `diff_diagrams` | "2 components added, 1 wire removed", page by page. |
| `check_drift` | Compares an imported diagram with a newer copy of its Compose, Kubernetes, OpenAPI or AsyncAPI file. |

Every tool is read-only and keeps nothing: each HTTP request gets a fresh server, and nothing is written to disk.

The interactive HTML export is not offered: it is about a megabyte per diagram, far too large to pass through an assistant. Give the share link instead; the studio exports HTML, PNG, SVG and GIF.

## What you need

- Node.js 22.6 or newer and pnpm (as for the rest of the repository).
- The [dev tunnels CLI](https://learn.microsoft.com/azure/developer/dev-tunnels/get-started) (`devtunnel`), signed in with a Microsoft, Entra ID or GitHub account.
- Visual Studio Code with the Microsoft 365 Agents Toolkit extension, version 6.12.0 or later.
- A Microsoft 365 work or school account with a Copilot licence, where your account shows **Custom App Upload Enabled** and **Copilot Access Enabled** in the Agents Toolkit Accounts pane. If either is off, an admin has to enable them, or use a developer tenant.

## 1. Run the server

```bash
pnpm install
pnpm mcp
```

It listens on `http://127.0.0.1:8787/mcp`. `pnpm mcp --port 9000` (or `PORT=9000`) picks another port. Check it with:

```bash
curl http://127.0.0.1:8787/healthz
```

Share links open `https://josephse.github.io/ConduitCraft/`. Set `CONDUITCRAFT_BASE_URL` to point them at another copy of the studio.

## 2. Open a dev tunnel

Create a persistent tunnel once, so its URL stays the same between sessions:

```bash
devtunnel user login
devtunnel create conduitcraft-mcp
devtunnel port create conduitcraft-mcp -p 8787
devtunnel access create conduitcraft-mcp -a --expiration 8h
```

Then, each time you want Copilot to reach the server:

```bash
devtunnel host conduitcraft-mcp
```

It prints the public address, such as `https://abc123x-8787.uks1.devtunnels.ms`. Check it from anywhere with `curl <address>/healthz`.

Anonymous access (`-a`) is required: Copilot calls the tunnel without dev-tunnel sign-in. The `--expiration` keeps that access time-limited; when it lapses, run the `devtunnel access create` line again. Read [Security and privacy](#privacy) before leaving a tunnel up.

## 3. Provision the agent

1. Open the `m365-agent` folder in VS Code.
2. Copy `env/.env.dev.user.sample` to `env/.env.dev.user` (git ignores it) and set `MCP_SERVER_URL` to the tunnel address, without a trailing slash and without `/mcp`.
3. In the Agents Toolkit pane, sign in to Microsoft 365 under **Accounts**, then choose **Lifecycle › Provision**.

From a terminal instead, with the toolkit CLI (`npm i -g @microsoft/m365agentstoolkit-cli`):

```bash
cd m365-agent
MCP_SERVER_URL=https://abc123x-8787.uks1.devtunnels.ms atk provision --env dev
```

The CLI's `package` command does not read `env/.env.dev.user` (checked with toolkit CLI 1.1.19), so pass `MCP_SERVER_URL` in the environment as above when you use the CLI.

The agent uses dynamic tool discovery: Copilot reads the tool list from the server, so adding or changing a tool needs no change to the agent, only a restart of `pnpm mcp`.

## 4. Try it

Go to [m365.cloud.microsoft/chat](https://m365.cloud.microsoft/chat), open the agent list and pick **ConduitCraftdev**. Try a conversation starter, or:

- "Draw a three-tier web app with a load balancer, two API instances, a Postgres primary and replica, and a Redis cache."
- Paste a `docker-compose.yml` and ask for a diagram.
- Paste a Blueprint and ask "what are the single points of failure?"

Copilot replies with a summary, a share link and the Blueprint file. Open the link to edit, run traffic, fail components and export.

## Using it from other MCP clients

The same server speaks stdio for clients that start it themselves. VS Code (GitHub Copilot agent mode), in `.vscode/mcp.json`:

```json
{
  "servers": {
    "conduitcraft": {
      "type": "stdio",
      "command": "node",
      "args": ["--experimental-strip-types", "--no-warnings", "--import", "./tests/register-ts.mjs", "tools/mcpServer.ts", "--stdio"],
      "cwd": "/path/to/ConduitCraft"
    }
  }
}
```

Use `node` directly rather than `pnpm mcp --stdio`: pnpm prints a banner on stdout, which breaks the stdio protocol.

Claude Desktop and other clients take the same command, arguments and working folder.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Copilot says the action failed or timed out | The tunnel is not being hosted, `pnpm mcp` stopped, or anonymous access expired. `curl <tunnel>/healthz` tells you which. |
| Provision fails with "Missing environment variables 'MCP_SERVER_URL'" | `env/.env.dev.user` is missing, or you used the CLI without passing `MCP_SERVER_URL` in the environment. |
| The agent answers but never calls a tool | Ask for a tool by what it does ("validate this", "give me a share link"). Re-provision after changing `instruction.txt`. |
| The link is cut off | Diagrams over about 8 KB make long links. Copilot also returns the Blueprint file; save it and open it in the studio. |
| A request returns 405 | Only `POST /mcp` is served. The server is stateless and has no server-to-client stream. |

## <a id="privacy"></a>Security and privacy

- **No authentication.** Anyone who has the tunnel address can call the tools while you host it. The tools only read what they are sent and return text, but the endpoint is open. Keep the tunnel address out of the repository (it lives in the git-ignored `env/.env.dev.user`), keep anonymous access time-limited, and stop hosting when you are done.
- **Where diagrams go.** A diagram passes through Microsoft 365 Copilot, the dev tunnel service and your machine. The server writes nothing to disk and logs only failed requests. The share link holds the whole diagram, so anyone with the link can read it.
- **Not for production as is.** Before anyone else uses it, host the server properly (it is stateless, so a container or serverless function works) and add authentication. The plugin manifest supports `OAuthPluginVault`, including Microsoft Entra SSO; set it in `m365-agent/appPackage/ai-plugin.json` and on the server.

## Not done yet

- **No tunnel at all, on Windows.** The Agents Toolkit (CLI 1.1.19) also offers a **Local MCP Server** option: a `LocalPlugin` runtime that reaches an MCP server registered in the Windows on-device agent registry (`odr.exe`), with no tunnel. It is untested with this server, and registering it needs an MCP bundle and Windows' agent connector support.
- **Diagrams inside the chat.** Microsoft 365 Copilot can show MCP Apps (interactive widgets) from declarative agents. A ConduitCraft viewer widget would show the diagram in the conversation; the studio's HTML export is too large to use as one directly.
