import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { ToolContext } from "../context.js";
import { omitUndefined, runTool } from "../tool-result.js";

const productLanguage = z.enum(["DE", "EN", "ES", "FR", "IT", "PT"]);
const productType = z.enum(["STANDARD", "RECURRING"]);
const frequency = z.enum(["WEEKLY", "BI_WEEKLY", "MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY"]);
const category = z.enum(["EBOOK", "SOFTWARE", "GAMES", "AUDIO", "VIDEO", "MEMBER_SITE"]);

export const listProductsInput = z.object({
  site: z.string().min(1).describe("Site nickname that owns the products."),
  type: productType.optional(),
});

export const getProductInput = z.object({
  site: z.string().min(1),
  sku: z.string().min(1),
});

export const saveProductInput = z.object({
  sku: z.string().min(1),
  site: z.string().min(1),
  currency: z.string().min(1),
  price: z.string().min(1),
  language: productLanguage,
  title: z.string().min(1),
  digital: z.boolean().optional(),
  physical: z.boolean().optional(),
  digitalRecurring: z.boolean().optional(),
  physicalRecurring: z.boolean().optional(),
  categories: z.array(category).optional(),
  skipConfirmationPage: z.boolean().optional(),
  thankYouPage: z.string().optional(),
  mobileThankYouPage: z.string().optional(),
  rebillPrice: z.string().optional(),
  rebillCommission: z.string().optional(),
  trialPeriod: z.number().int().optional(),
  frequency: frequency.optional(),
  duration: z.number().int().optional(),
  shippingProfile: z.string().optional(),
  purchaseCommission: z.string().optional(),
  description: z.string().optional(),
  image: z.string().optional(),
  pitchPage: z.string().optional(),
  mobilePitchPage: z.string().optional(),
  saleRefundDaysLimit: z.number().int().optional(),
  rebillRefundDaysLimit: z.number().int().optional(),
  deliveryMethod: z.string().optional(),
  deliverySpeed: z.string().optional(),
  preRebillNotificationOverride: z.boolean().optional(),
  preRebillNotificationLeadTime: z.number().int().optional(),
});

export const deleteProductInput = z.object({
  site: z.string().min(1),
  sku: z.string().min(1),
});

type ListProductsArgs = z.infer<typeof listProductsInput>;
type GetProductArgs = z.infer<typeof getProductInput>;
type SaveProductArgs = z.infer<typeof saveProductInput>;
type DeleteProductArgs = z.infer<typeof deleteProductInput>;

export async function listProducts(ctx: ToolContext, args: ListProductsArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: "/products/list",
      query: omitUndefined({ site: args.site, type: args.type }),
    });
    return result.data;
  });
}

export async function getProduct(ctx: ToolContext, args: GetProductArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "GET",
      path: `/products/${args.sku}`,
      query: { site: args.site },
    });
    return result.data;
  });
}

export async function saveProduct(ctx: ToolContext, args: SaveProductArgs) {
  return runTool(async () => {
    const { sku, ...fields } = args;
    const result = await ctx.client.request({
      method: "PUT",
      path: `/products/${sku}`,
      query: omitUndefined(fields),
    });
    return { status: result.status, data: result.data };
  });
}

export async function deleteProduct(ctx: ToolContext, args: DeleteProductArgs) {
  return runTool(async () => {
    const result = await ctx.client.request({
      method: "DELETE",
      path: `/products/${args.sku}`,
      query: { site: args.site },
    });
    return { status: result.status, data: result.data };
  });
}

export function registerProductsTools(server: McpServer, ctx: ToolContext, writes: boolean): string[] {
  const names = ["list_products", "get_product"];
  server.registerTool(
    "list_products",
    {
      title: "List ClickBank products",
      description: "List products for a site nickname. Optionally filter STANDARD or RECURRING.",
      inputSchema: listProductsInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => listProducts(ctx, args),
  );
  server.registerTool(
    "get_product",
    {
      title: "Get a ClickBank product",
      description: "Get one product by SKU and site nickname.",
      inputSchema: getProductInput,
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async (args) => getProduct(ctx, args),
  );
  if (writes) {
    server.registerTool(
      "save_product",
      {
        title: "Save a ClickBank product",
        description:
          "Creates or overwrites a product SKU on a site. This changes the live catalog (price, pitch pages, billing).",
        inputSchema: saveProductInput,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      },
      async (args) => saveProduct(ctx, args),
    );
    server.registerTool(
      "delete_product",
      {
        title: "Delete a ClickBank product",
        description: "Permanently deletes a ClickBank product SKU from the given site. This removes it from the catalog.",
        inputSchema: deleteProductInput,
        annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
      },
      async (args) => deleteProduct(ctx, args),
    );
    names.push("save_product", "delete_product");
  }
  return names;
}
