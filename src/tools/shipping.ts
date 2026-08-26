import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ToolContext } from "../context.js";
import { isoDate, pageFields } from "../schemas.js";
import { omitUndefined, runTool } from "../tool-result.js";

const shipStatus = z.enum(["shipped", "notshipped", "all"]);

export const shippingSearchInput = z.object({
  status: shipStatus.optional(),
  days: z.number().int().positive().optional().describe("Ignored if startDate/endDate are set. Default 30."),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  receipt: z.string().optional().describe("If set, other search parameters are ignored."),
  ...pageFields,
});

export const shipNoticeReceiptInput = z.object({
  receipt: z.string().min(1),
});

export const createShipNoticeInput = z.object({
  receipt: z.string().min(1),
  date: isoDate.describe("Shipping date yyyy-MM-dd."),
  carrier: z.string().min(1),
  tracking: z.string().optional(),
  comments: z.string().optional(),
  item: z.string().optional().describe("Required when the receipt has multiple physical items."),
  fillOrder: z.boolean().optional(),
});

type ShippingSearchArgs = z.infer<typeof shippingSearchInput>;
type ShipNoticeReceiptArgs = z.infer<typeof shipNoticeReceiptInput>;
type CreateShipNoticeArgs = z.infer<typeof createShipNoticeInput>;

function shippingQuery(args: ShippingSearchArgs) {
  return omitUndefined({
    status: args.status,
    days: args.days,
    startDate: args.startDate,
    endDate: args.endDate,
    receipt: args.receipt,
  });
}

export async function listShippableOrders(ctx: ToolContext, args: ShippingSearchArgs) {
  return runTool(async () => {
    const result = await ctx.client.requestPages({
      method: "GET",
      path: "/shipping2/list",
      query: shippingQuery(args),
      page: args.page,
      maxPages: args.maxPages,
    });
    return { page: result.page, hasMore: result.hasMore, results: result.pages };
  });
}

export async function countShippableOrders(ctx: ToolContext, args: ShippingSearchArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: "/shipping2/count",
      query: shippingQuery(args),
    });
    return result.data;
  });
}

export async function getShipNotices(ctx: ToolContext, args: ShipNoticeReceiptArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: `/shipping2/shipnotice/${args.receipt}`,
    });
    return result.data;
  });
}

export async function createShipNotice(ctx: ToolContext, args: CreateShipNoticeArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "POST",
      path: `/shipping2/shipnotice/${args.receipt}`,
      query: omitUndefined({
        date: args.date,
        carrier: args.carrier,
        tracking: args.tracking,
        comments: args.comments,
        item: args.item,
        fillOrder: args.fillOrder,
      }),
    });
    return { status: result.status, data: result.data };
  });
}

export function registerShippingTools(server: McpServer, ctx: ToolContext, writes: boolean): string[] {
  const names = ["list_shippable_orders", "count_shippable_orders", "get_ship_notices"];
  server.registerTool(
    "list_shippable_orders",
    {
      title: "List shippable ClickBank orders",
      description: "List physical-goods orders by shipped status, date range, or receipt.",
      inputSchema: shippingSearchInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => listShippableOrders(ctx, args),
  );
  server.registerTool(
    "count_shippable_orders",
    {
      title: "Count shippable ClickBank orders",
      description: "Count physical-goods orders matching shipping filters.",
      inputSchema: shippingSearchInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => countShippableOrders(ctx, args),
  );
  server.registerTool(
    "get_ship_notices",
    {
      title: "Get ClickBank ship notices",
      description: "Get shipping notices already filed for a receipt.",
      inputSchema: shipNoticeReceiptInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => getShipNotices(ctx, args),
  );
  if (writes) {
    server.registerTool(
      "create_ship_notice",
      {
        title: "Create a ClickBank ship notice",
        description: "Records a shipping notice (carrier, date, tracking) for a physical-goods receipt. Additive; does not refund.",
        inputSchema: createShipNoticeInput,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      },
      async (args) => createShipNotice(ctx, args),
    );
    names.push("create_ship_notice");
  }
  return names;
}
