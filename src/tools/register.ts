import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "../context.js";
import { registerAnalyticsTools } from "./analytics.js";
import { registerOrdersTools } from "./orders.js";
import { registerProductsTools } from "./products.js";
import { registerQuickstatsTools } from "./quickstats.js";
import { registerShippingTools } from "./shipping.js";
import { registerTicketsTools } from "./tickets.js";

export function registerTools(server: McpServer, ctx: ToolContext): string[] {
  const writes = ctx.config.enableWrites;
  return [
    ...registerAnalyticsTools(server, ctx),
    ...registerOrdersTools(server, ctx, writes),
    ...registerProductsTools(server, ctx, writes),
    ...registerQuickstatsTools(server, ctx),
    ...registerShippingTools(server, ctx, writes),
    ...registerTicketsTools(server, ctx, writes),
  ];
}
