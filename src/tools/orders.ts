import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ToolContext } from "../context.js";
import { isoDate, pageFields } from "../schemas.js";
import { omitUndefined, runTool } from "../tool-result.js";

const transactionType = z.enum([
  "SALE",
  "RFND",
  "CGBK",
  "FEE",
  "BILL",
  "TEST_SALE",
  "TEST_BILL",
  "TEST_RFND",
  "TEST_FEE",
]);

const orderRole = z.enum(["VENDOR", "AFFILIATE"]);

const orderFilters = {
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  type: transactionType.optional(),
  vendor: z.string().optional(),
  affiliate: z.string().optional().describe("Use 'none' for transactions without an affiliate."),
  lastName: z.string().optional(),
  item: z.string().optional(),
  email: z.string().optional(),
  tid: z.string().optional().describe("Tracking ID / promo code."),
  postalCode: z.string().optional(),
  role: orderRole.optional(),
};

export const listOrdersInput = z.object({
  ...orderFilters,
  amount: z.number().optional().describe("Used by count only; ignored by list."),
  ...pageFields,
});

export const countOrdersInput = z.object({
  ...orderFilters,
  amount: z.number().optional(),
});

export const receiptInput = z.object({
  receipt: z.string().min(1).describe("ClickBank receipt ID."),
});

export const modifySubscriptionInput = z.object({
  action: z.enum([
    "change_product",
    "change_address",
    "change_date",
    "extend",
    "pause",
    "reinstate",
  ]),
  receipt: z.string().min(1),
  sku: z.string().optional().describe("Line-item SKU for multi-item carts."),
  oldSku: z.string().optional(),
  newSku: z.string().optional(),
  carryAffiliate: z.boolean().optional(),
  applyProratedRefund: z.boolean().optional(),
  nextRebillDate: isoDate.optional(),
  restartDate: isoDate.optional().describe("Required for pause. Resume date yyyy-MM-dd."),
  numPeriods: z.number().int().positive().optional(),
  changeDate: isoDate.optional().describe("Required for change_date. Next rebill yyyy-MM-dd."),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  address1: z.string().optional(),
  address2: z.string().optional(),
  city: z.string().optional(),
  county: z.string().optional(),
  province: z.string().optional(),
  countryCode: z.string().optional(),
  postalCode: z.string().optional(),
});

type ListOrdersArgs = z.infer<typeof listOrdersInput>;
type CountOrdersArgs = z.infer<typeof countOrdersInput>;
type ReceiptArgs = z.infer<typeof receiptInput>;
type ModifySubscriptionArgs = z.infer<typeof modifySubscriptionInput>;

const ACTION_PATH: Record<ModifySubscriptionArgs["action"], string> = {
  change_product: "changeProduct",
  change_address: "changeAddress",
  change_date: "changeDate",
  extend: "extend",
  pause: "pause",
  reinstate: "reinstate",
};

function orderQuery(args: ListOrdersArgs | CountOrdersArgs) {
  return omitUndefined({
    startDate: args.startDate,
    endDate: args.endDate,
    type: args.type,
    vendor: args.vendor,
    affiliate: args.affiliate,
    lastName: args.lastName,
    item: args.item,
    email: args.email,
    tid: args.tid,
    postalCode: args.postalCode,
    role: args.role,
    amount: "amount" in args ? args.amount : undefined,
  });
}

export async function listOrders(ctx: ToolContext, args: ListOrdersArgs) {
  return runTool(async () => {
    const result = await ctx.client.requestPages({
      method: "GET",
      path: "/orders2/list",
      query: orderQuery(args),
      page: args.page,
      maxPages: args.maxPages,
    });
    return { page: result.page, hasMore: result.hasMore, results: result.pages };
  });
}

export async function countOrders(ctx: ToolContext, args: CountOrdersArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: "/orders2/count",
      query: orderQuery(args),
    });
    return result.data;
  });
}

export async function getOrder(ctx: ToolContext, args: ReceiptArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: `/orders2/${args.receipt}`,
    });
    return result.data;
  });
}

export async function getOrderUpsells(ctx: ToolContext, args: ReceiptArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: `/orders2/${args.receipt}/upsells`,
    });
    return result.data;
  });
}

export async function checkOrderActive(ctx: ToolContext, args: ReceiptArgs) {
  return runTool(async () => {
    const result = await ctx.client.head(`/orders2/${args.receipt}`);
    if (result.status === 204 || (result.status >= 200 && result.status < 300)) {
      return { receipt: args.receipt, active: true };
    }
    if (result.status === 403) {
      return { receipt: args.receipt, active: false };
    }
    throw new Error(`Unexpected status ${result.status} checking order ${args.receipt}`);
  });
}

export async function modifySubscription(ctx: ToolContext, args: ModifySubscriptionArgs) {
  return runTool(async () => {
    if (args.action === "change_product" && (!args.oldSku || !args.newSku)) {
      throw new Error("oldSku and newSku are required for change_product");
    }
    if (args.action === "change_address" && (!args.address1 || !args.city || !args.countryCode)) {
      throw new Error("address1, city, and countryCode are required for change_address");
    }
    if (args.action === "change_date" && !args.changeDate) {
      throw new Error("changeDate is required for change_date");
    }
    if (args.action === "extend" && args.numPeriods === undefined) {
      throw new Error("numPeriods is required for extend");
    }
    if (args.action === "pause" && !args.restartDate) {
      throw new Error("restartDate is required for pause");
    }
    const result = await ctx.client.request({
      method: "POST",
      path: `/orders2/${args.receipt}/${ACTION_PATH[args.action]}`,
      query: omitUndefined({
        sku: args.sku,
        oldSku: args.oldSku,
        newSku: args.newSku,
        carryAffiliate: args.carryAffiliate,
        applyProratedRefund: args.applyProratedRefund,
        nextRebillDate: args.nextRebillDate,
        restartDate: args.restartDate,
        numPeriods: args.numPeriods,
        changeDate: args.changeDate,
        firstName: args.firstName,
        lastName: args.lastName,
        address1: args.address1,
        address2: args.address2,
        city: args.city,
        county: args.county,
        province: args.province,
        countryCode: args.countryCode,
        postalCode: args.postalCode,
      }),
    });
    return { status: result.status, data: result.data };
  });
}

const readOnly = { readOnlyHint: true, openWorldHint: true } as const;

export function registerOrdersTools(server: McpServer, ctx: ToolContext, writes: boolean): string[] {
  const names = [
    "list_orders",
    "count_orders",
    "get_order",
    "get_order_upsells",
    "check_order_active",
  ];
  server.registerTool(
    "list_orders",
    {
      title: "List ClickBank orders",
      description: "List orders matching date, type, vendor, affiliate, email, or tracking filters.",
      inputSchema: listOrdersInput,
      annotations: readOnly,
    },
    async (args) => listOrders(ctx, args),
  );
  server.registerTool(
    "count_orders",
    {
      title: "Count ClickBank orders",
      description: "Count orders matching the same filters as list_orders.",
      inputSchema: countOrdersInput,
      annotations: readOnly,
    },
    async (args) => countOrders(ctx, args),
  );
  server.registerTool(
    "get_order",
    {
      title: "Get ClickBank order",
      description: "Get order details for a receipt ID.",
      inputSchema: receiptInput,
      annotations: readOnly,
    },
    async (args) => getOrder(ctx, args),
  );
  server.registerTool(
    "get_order_upsells",
    {
      title: "Get ClickBank order upsells",
      description: "List upsell transactions for a parent receipt.",
      inputSchema: receiptInput,
      annotations: readOnly,
    },
    async (args) => getOrderUpsells(ctx, args),
  );
  server.registerTool(
    "check_order_active",
    {
      title: "Check if a ClickBank order is active",
      description:
        "HEAD a receipt: active=true if the order is not refunded, charged back, or canceled. 403 is returned as active=false (also used when the receipt is missing or inaccessible).",
      inputSchema: receiptInput,
      annotations: readOnly,
    },
    async (args) => checkOrderActive(ctx, args),
  );
  if (writes) {
    server.registerTool(
      "modify_subscription",
      {
        title: "Modify a ClickBank subscription",
        description:
          "Changes a live subscription: swap product, change shipping address, move the rebill date, extend periods, pause billing, or reinstate. This can alter or stop future charges.",
        inputSchema: modifySubscriptionInput,
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      },
      async (args) => modifySubscription(ctx, args),
    );
    names.push("modify_subscription");
  }
  return names;
}
