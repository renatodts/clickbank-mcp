import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ToolContext } from "../context.js";
import { resolveAccount } from "../context.js";
import { accountNickname, isoDate, pageFields, role } from "../schemas.js";
import { omitUndefined, runTool } from "../tool-result.js";

const analyticsDimension = z.enum([
  "affiliate",
  "vendor_category",
  "customer_currency",
  "customer_country",
  "customer_province",
  "customer_language",
  "product_sku",
  "tracking_id",
  "vendor",
  "vendor_product_sku",
]);

const analyticsMetric = z.enum([
  "DIMENSION_VALUE",
  "CHARGEBACK_AMOUNT",
  "CHARGEBACK_COUNT",
  "CHARGEBACK_RATE",
  "EARNINGS_PER_CLICK",
  "EARNINGS_PER_HOP",
  "GROSS_SALE_AMOUNT",
  "GROSS_SALE_COUNT",
  "HOP_COUNT",
  "HOPS_PER_SALE",
  "HOPS_PER_ORDER_FORM_IMPRESSION",
  "INITIAL_ORDER_IMPRESSION",
  "NET_SALE_AMOUNT",
  "NET_SALE_COUNT",
  "ORDER_FORM_SALE_CONVERSION",
  "ORDER_IMPRESSION",
  "ORDER_SUBMISSION",
  "REBILL_AMOUNT",
  "REBILL_COUNT",
  "REFUND_AMOUNT",
  "REFUND_COUNT",
  "REFUND_RATE",
  "SALE_AMOUNT",
  "SALE_COUNT",
  "TOTAL_ORDER_IMPRESSION",
  "UPSELL_AMOUNT",
  "UPSELL_COUNT",
  "UPSELL_ORDER_IMPRESSION",
]);

const subscriptionView = z.enum([
  "details",
  "next_payment",
  "cancel_date",
  "start_date",
  "canceled_30",
  "canceled_60",
  "completed_30",
  "completed_60",
  "by_status",
  "trends",
]);

const subscriptionStatus = z.enum([
  "active",
  "completed",
  "canceled",
  "retry_payment",
  "request_new_card",
]);

const subscriptionOrderBy = z.enum([
  "affiliate_nick_name",
  "chargeback_count",
  "customer_first_name",
  "customer_last_name",
  "customer_display_name",
  "customer_email",
  "duration",
  "future_payments_count",
  "initial_sale_amount",
  "initial_sale_count",
  "item_number",
  "next_payment_date",
  "processed_payments_count",
  "pub_nick_name",
  "purchase_date",
  "rebill_sale_amount",
  "receipt",
  "refund_count",
  "refund_amount",
  "return_count",
  "return_amount",
  "status",
  "sub_cancel_date",
  "sub_end_date",
  "sub_value",
]);

export const getAnalyticsInput = z.object({
  role,
  dimension: analyticsDimension,
  summarize: z
    .boolean()
    .optional()
    .describe("If true, call the summary endpoint instead of the dimension breakdown."),
  dimensionFilter: z.string().max(100).optional(),
  orderBy: analyticsMetric.optional(),
  select: z.array(analyticsMetric).optional(),
  sortAscending: z.boolean().optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  summaryType: z.enum(["vendor_only", "affiliate_only"]).optional(),
  useOrigDate: z.boolean().optional(),
  account: accountNickname.optional(),
  ...pageFields,
});

export const getSubscriptionAnalyticsInput = z.object({
  role,
  view: subscriptionView,
  status: subscriptionStatus.optional().describe("Required when view is by_status."),
  startDate: isoDate.optional().describe("Required for next_payment, cancel_date, start_date, and trends."),
  endDate: isoDate.optional(),
  productId: z.string().optional().describe("Optional product filter for trends."),
  groupBy: z.literal("date").optional(),
  orderBy: subscriptionOrderBy.optional(),
  sortDirection: z.enum(["asc", "desc"]).optional(),
  account: accountNickname.optional(),
  ...pageFields,
});

type GetAnalyticsArgs = z.infer<typeof getAnalyticsInput>;
type GetSubscriptionAnalyticsArgs = z.infer<typeof getSubscriptionAnalyticsInput>;

const VIEW_PATH: Record<z.infer<typeof subscriptionView>, string> = {
  details: "subscription/details",
  next_payment: "subscription/details/nextpmtdate",
  cancel_date: "subscription/details/canceldate",
  start_date: "subscription/details/startdate",
  canceled_30: "subscription/details/cancelthirty",
  canceled_60: "subscription/details/cancelsixty",
  completed_30: "subscription/details/compthirty",
  completed_60: "subscription/details/compsixty",
  by_status: "subscription/details/status",
  trends: "subscription/trends",
};

const VIEWS_REQUIRING_DATES = new Set<z.infer<typeof subscriptionView>>([
  "next_payment",
  "cancel_date",
  "start_date",
  "trends",
]);

export async function getAnalytics(ctx: ToolContext, args: GetAnalyticsArgs) {
  return runTool(async () => {
    const account = resolveAccount(ctx, args.account);
    const suffix = args.summarize ? "/summary" : "";
    const result = await ctx.client.requestPages({
      method: "GET",
      path: `/analytics/${args.role}/${args.dimension}${suffix}`,
      query: omitUndefined({
        account,
        dimensionFilter: args.dimensionFilter,
        orderBy: args.orderBy,
        select: args.select,
        sortAscending: args.sortAscending,
        startDate: args.startDate,
        endDate: args.endDate,
        summaryType: args.summaryType,
        useOrigDate: args.useOrigDate,
      }),
      page: args.page,
      maxPages: args.maxPages,
    });
    return { page: result.page, hasMore: result.hasMore, results: result.pages };
  });
}

export async function getSubscriptionAnalytics(ctx: ToolContext, args: GetSubscriptionAnalyticsArgs) {
  return runTool(async () => {
    if (args.view === "by_status" && !args.status) {
      throw new Error("status is required when view is by_status");
    }
    if (VIEWS_REQUIRING_DATES.has(args.view) && (!args.startDate || !args.endDate)) {
      throw new Error("startDate and endDate are required for this subscription analytics view");
    }
    const account = resolveAccount(ctx, args.account);
    const result = await ctx.client.requestPages({
      method: "GET",
      path: `/analytics/${args.role}/${VIEW_PATH[args.view]}`,
      query: omitUndefined({
        account,
        status: args.status,
        startDate: args.startDate,
        endDate: args.endDate,
        productId: args.productId,
        groupBy: args.groupBy,
        orderBy: args.orderBy,
        sortDirection: args.sortDirection,
      }),
      page: args.page,
      maxPages: args.maxPages,
    });
    return { page: result.page, hasMore: result.hasMore, results: result.pages };
  });
}

export function registerAnalyticsTools(server: McpServer, ctx: ToolContext): string[] {
  server.registerTool(
    "get_analytics",
    {
      title: "Get ClickBank analytics",
      description:
        "Fetch vendor or affiliate analytics by dimension (product, country, tracking id, etc.). Set summarize=true for totals.",
      inputSchema: getAnalyticsInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => getAnalytics(ctx, args),
  );
  server.registerTool(
    "get_subscription_analytics",
    {
      title: "Get ClickBank subscription analytics",
      description:
        "Fetch subscription details or trends. view selects the ClickBank report (details, next_payment, cancel windows, by_status, trends).",
      inputSchema: getSubscriptionAnalyticsInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => getSubscriptionAnalytics(ctx, args),
  );
  return ["get_analytics", "get_subscription_analytics"];
}
