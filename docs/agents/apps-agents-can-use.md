# Apps agents can use (`src-tauri/src/agents/apps.rs`)

Every turn is a `claude` process, and Claude Code loads the user's MCP servers
into it, so the apps an agent can use are exactly Claude Code's. "Apps your
agents can use" (the agent editor's Apps row, or ⌘K → "Connect an app for
agents…") is a window onto that, with no state of its own:

- **Connected**: `claude mcp list`, which health-checks each server, so the
  status is Claude Code's. Which rows are user scope is read (never written)
  from Claude Code's `.claude.json` top-level `mcpServers`; only those get
  Remove. claude.ai connectors (names starting `claude.ai `) say "Managed on
  claude.ai"; project/local/plugin servers say they're set up elsewhere.
- **Add an app**: a fixed list in Rust (`SUGGESTED`): Linear, Notion, Figma,
  Sentry, Stripe, Vercel, each the vendor's own remote MCP endpoint with OAuth.
  The webview sends only a name, never a URL. Added with
  `claude mcp add --scope user --transport http <name> <url>`. Left out:
  GitHub (its remote server wants a token header, not OAuth) and Gmail,
  Calendar and Slack, which have no vendor remote endpoint; they come from
  claude.ai's connectors, which Claude Code loads for a claude.ai account.
- **Sign in…** on a "Needs sign-in" row opens `claude` in a terminal sheet,
  where `/mcp` runs Claude Code's own OAuth. Whether a headless `--print`
  turn can start that sign-in itself is not verified, so the copy doesn't
  promise it.

Every call goes through `run_with_timeout` (60s for list, 30s for changes)
with `runner::strip_session_env`, from the agents folder, so what's listed is
what a turn sees. The project MCP modal edits the same Claude Code settings for
the active agent CLI, plus project scope; it's left as it is.
