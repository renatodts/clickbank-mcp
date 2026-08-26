import { McpServer } from "@modelcontextprotocol/server";
import { ClickBankClient } from "./clickbank-client.js";
import type { ClickBankConfig } from "./config.js";
import { registerTools } from "./tools/register.js";

export const SERVER_NAME = "clickbank-mcp";
export const SERVER_VERSION = "1.0.0";

export function createServer(config: ClickBankConfig, client?: ClickBankClient): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        "ClickBank REST 1.3 MCP server. Use read tools for analytics, orders, products, quickstats, shipping, and tickets. Write tools (refunds, catalog changes, subscription changes) are only registered when CLICKBANK_ENABLE_WRITES=true.",
    },
  );
  registerTools(server, { config, client: client ?? new ClickBankClient(config) });
  return server;
}
