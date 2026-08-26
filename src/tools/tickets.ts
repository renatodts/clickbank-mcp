import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ToolContext } from "../context.js";
import { isoDate, pageFields } from "../schemas.js";
import { assertDateWindow, omitUndefined, runTool } from "../tool-result.js";

const ticketType = z.enum(["rfnd", "cncl", "tech"]);
const ticketStatus = z.enum(["open", "reopened", "closed"]);
const refundType = z.enum(["FULL", "PARTIAL_PERCENT", "PARTIAL_AMOUNT"]);

export const ticketSearchInput = z.object({
  type: ticketType.optional(),
  status: ticketStatus.optional(),
  receipt: z.string().optional(),
  createDateFrom: isoDate.optional(),
  createDateTo: isoDate.optional(),
  updateDateFrom: isoDate.optional(),
  updateDateTo: isoDate.optional(),
  closeDateFrom: isoDate.optional(),
  closeDateTo: isoDate.optional(),
  ...pageFields,
});

export const ticketCountInput = z.object({
  type: ticketType.optional(),
  status: ticketStatus.optional(),
  receipt: z.string().optional(),
});

export const ticketIdInput = z.object({
  id: z.string().min(1).describe("Ticket ID."),
});

export const refundAmountsInput = z.object({
  receipt: z.string().min(1),
  refundType,
  refundAmount: z.number().optional().describe("Required for PARTIAL_PERCENT (1-80) and PARTIAL_AMOUNT."),
  sku: z.string().optional(),
});

export const createTicketInput = z.object({
  receipt: z.string().min(1),
  type: ticketType.describe(
    "rfnd refunds (and cancels recurring billing). cncl cancels future billing without refund. tech opens support.",
  ),
  reason: z
    .string()
    .min(1)
    .describe(
      "ClickBank reason code, e.g. ticket.type.refund.1, ticket.type.cancel.1, ticket.type.tech_support.1.",
    ),
  comment: z.string().optional(),
  sku: z.string().optional(),
  refundType: refundType.optional().describe("Required when type is rfnd."),
  refundAmount: z.number().optional(),
  retainSubscription: z.boolean().optional(),
});

export const updateTicketInput = z.object({
  id: z.string().min(1),
  action: z.enum(["change", "close", "reopen"]).optional(),
  comment: z.string().optional().describe("Required when reopening."),
  type: ticketType.optional().describe("New type when action is change. Changing to rfnd issues a full refund."),
});

type TicketSearchArgs = z.infer<typeof ticketSearchInput>;
type TicketCountArgs = z.infer<typeof ticketCountInput>;
type TicketIdArgs = z.infer<typeof ticketIdInput>;
type RefundAmountsArgs = z.infer<typeof refundAmountsInput>;
type CreateTicketArgs = z.infer<typeof createTicketInput>;
type UpdateTicketArgs = z.infer<typeof updateTicketInput>;

function assertTicketWindows(args: TicketSearchArgs): void {
  assertDateWindow(args.createDateFrom, args.createDateTo, 7, "createDate");
  assertDateWindow(args.updateDateFrom, args.updateDateTo, 7, "updateDate");
  assertDateWindow(args.closeDateFrom, args.closeDateTo, 7, "closeDate");
}

export async function listTickets(ctx: ToolContext, args: TicketSearchArgs) {
  return runTool(async () => {
    assertTicketWindows(args);
    const result = await ctx.client.requestPages({
      method: "GET",
      path: "/tickets/list",
      query: omitUndefined({
        type: args.type,
        status: args.status,
        receipt: args.receipt,
        createDateFrom: args.createDateFrom,
        createDateTo: args.createDateTo,
        updateDateFrom: args.updateDateFrom,
        updateDateTo: args.updateDateTo,
        closeDateFrom: args.closeDateFrom,
        closeDateTo: args.closeDateTo,
      }),
      page: args.page,
      maxPages: args.maxPages,
    });
    return { page: result.page, hasMore: result.hasMore, results: result.pages };
  });
}

export async function countTickets(ctx: ToolContext, args: TicketCountArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: "/tickets/count",
      query: omitUndefined({
        type: args.type,
        status: args.status,
        receipt: args.receipt,
      }),
    });
    return result.data;
  });
}

export async function getTicket(ctx: ToolContext, args: TicketIdArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: `/tickets/${args.id}`,
    });
    return result.data;
  });
}

export async function getRefundAmounts(ctx: ToolContext, args: RefundAmountsArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: `/tickets/refundAmounts/${args.receipt}`,
      query: omitUndefined({
        refundType: args.refundType,
        refundAmount: args.refundAmount,
        sku: args.sku,
      }),
    });
    return result.data;
  });
}

export async function createTicket(ctx: ToolContext, args: CreateTicketArgs) {
  return runTool(async () => {
    if (args.type === "rfnd" && !args.refundType) {
      throw new Error("refundType is required when creating an rfnd ticket");
    }
    const result = await ctx.client.request({
      method: "POST",
      path: `/tickets/${args.receipt}`,
      query: omitUndefined({
        type: args.type,
        reason: args.reason,
        comment: args.comment,
        sku: args.sku,
        refundType: args.refundType,
        refundAmount: args.refundAmount,
        retainSubscription: args.retainSubscription,
      }),
    });
    return { status: result.status, data: result.data };
  });
}

export async function updateTicket(ctx: ToolContext, args: UpdateTicketArgs) {
  return runTool(async () => {
    if (args.action === "reopen" && !args.comment) {
      throw new Error("comment is required when reopening a ticket");
    }
    const result = await ctx.client.request({
      method: "PUT",
      path: `/tickets/${args.id}`,
      query: omitUndefined({
        action: args.action,
        comment: args.comment,
        type: args.type,
      }),
    });
    return { status: result.status, data: result.data };
  });
}

export async function confirmPhysicalReturn(ctx: ToolContext, args: TicketIdArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "POST",
      path: `/tickets/${args.id}/returned`,
    });
    return { status: result.status, data: result.data };
  });
}

export function registerTicketsTools(server: McpServer, ctx: ToolContext, writes: boolean): string[] {
  const names = ["list_tickets", "count_tickets", "get_ticket", "get_refund_amounts"];
  server.registerTool(
    "list_tickets",
    {
      title: "List ClickBank tickets",
      description:
        "Search support, cancel, and refund tickets. Date windows (create/update/close) cannot exceed 7 days.",
      inputSchema: ticketSearchInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => listTickets(ctx, args),
  );
  server.registerTool(
    "count_tickets",
    {
      title: "Count ClickBank tickets",
      description: "Count tickets by type, status, or receipt.",
      inputSchema: ticketCountInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => countTickets(ctx, args),
  );
  server.registerTool(
    "get_ticket",
    {
      title: "Get a ClickBank ticket",
      description: "Get one ticket by ID.",
      inputSchema: ticketIdInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => getTicket(ctx, args),
  );
  server.registerTool(
    "get_refund_amounts",
    {
      title: "Get ClickBank refund amounts",
      description: "Preview how a FULL, PARTIAL_PERCENT, or PARTIAL_AMOUNT refund converts in the customer's currency.",
      inputSchema: refundAmountsInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => getRefundAmounts(ctx, args),
  );
  if (writes) {
    server.registerTool(
      "create_ticket",
      {
        title: "Create a ClickBank ticket",
        description:
          "Issues a refund, cancels future billing, or opens a tech ticket on a receipt. rfnd returns money to the customer; cncl stops recurring charges without a refund.",
        inputSchema: createTicketInput,
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      },
      async (args) => createTicket(ctx, args),
    );
    server.registerTool(
      "update_ticket",
      {
        title: "Update a ClickBank ticket",
        description:
          "Comment on, close, reopen, or change a ticket. Closing an open refund ticket cancels that refund request.",
        inputSchema: updateTicketInput,
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      },
      async (args) => updateTicket(ctx, args),
    );
    server.registerTool(
      "confirm_physical_return",
      {
        title: "Confirm a physical product return",
        description:
          "Acknowledges return of a physical item so a refund ticket can complete. This can release money back to the customer.",
        inputSchema: ticketIdInput,
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      },
      async (args) => confirmPhysicalReturn(ctx, args),
    );
    names.push("create_ticket", "update_ticket", "confirm_physical_return");
  }
  return names;
}
