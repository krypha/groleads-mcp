import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools, type ToolProfile } from "./tools.js";
import type { Scope } from "./oauth/scopes.js";
import { ACCOUNT_SWITCHING_GUIDANCE, CREATION_GUIDANCE, DATA_FIELD_GUIDANCE, USER_FACING_GUIDANCE } from "./instructions.js";

/** Build a fresh MCP server instance with all Magileads tools registered. */
export function buildServer(allowedScopes?: readonly Scope[], profile: ToolProfile = "full", accountSwitchingEnabled = false): McpServer {
  const server = new McpServer({
    name: "magileads-mcp",
    version: "0.15.0",
  }, { instructions: [USER_FACING_GUIDANCE, DATA_FIELD_GUIDANCE, CREATION_GUIDANCE, ...(accountSwitchingEnabled ? [ACCOUNT_SWITCHING_GUIDANCE] : [])].join(" ") });
  registerTools(server, allowedScopes, profile, accountSwitchingEnabled);
  return server;
}
