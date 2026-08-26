import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ToolContext } from "../context.js";
import { accountNickname, isoDate, pageFields } from "../schemas.js";
import { omitUndefined, runTool } from "../tool-result.js";

export const quickstatsInput = z.object({
  startDate: isoDate.optional().describe("Defaults to 45 days ago if omitted by ClickBank."),
  endDate: isoDate.optional().describe("Defaults to today if omitted by ClickBank."),
  account: accountNickname.optional().describe("Defaults to CLICKBANK_ACCOUNT when set."),
  ...pageFields,
});

type QuickstatsArgs = z.infer<typeof quickstatsInput>;

function quickstatsQuery(ctx: ToolContext, args: QuickstatsArgs) {
  return omitUndefined({
    startDate: args.startDate,
    endDate: args.endDate,
    account: args.account ?? ctx.config.account,
  });
}

export async function listQuickstats(ctx: ToolContext, args: QuickstatsArgs) {
  return runTool(async () => {
    const result = await ctx.client.requestPages({
      method: "GET",
      path: "/quickstats/list",
      query: quickstatsQuery(ctx, args),
      page: args.page,
      maxPages: args.maxPages,
    });
    return { page: result.page, hasMore: result.hasMore, results: result.pages };
  });
}

export async function summarizeQuickstats(ctx: ToolContext, args: QuickstatsArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: "/quickstats/count",
      query: quickstatsQuery(ctx, args),
    });
    return result.data;
  });
}

export async function listClickbankAccounts(ctx: ToolContext) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: "/quickstats/accounts",
    });
    return result.data;
  });
}

export function registerQuickstatsTools(server: McpServer, ctx: ToolContext): string[] {
  server.registerTool(
    "list_quickstats",
    {
      title: "List ClickBank quickstats",
      description: "Daily sale, refund, and chargeback totals for an account and date range.",
      inputSchema: quickstatsInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => listQuickstats(ctx, args),
  );
  server.registerTool(
    "summarize_quickstats",
    {
      title: "Summarize ClickBank quickstats",
      description: "Sum sale, refund, and chargeback amounts for an account and date range.",
      inputSchema: quickstatsInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => summarizeQuickstats(ctx, args),
  );
  server.registerTool(
    "list_clickbank_accounts",
    {
      title: "List ClickBank account nicknames",
      description: "List account nicknames the current API key can read.",
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async () => listClickbankAccounts(ctx),
  );
  return ["list_quickstats", "summarize_quickstats", "list_clickbank_accounts"];
}
