import { describe, expect, it, vi } from "vitest";
import { ClickBankClient } from "../src/clickbank-client.js";
import type { ClickBankConfig } from "../src/config.js";
import {
  checkOrderActive,
  countOrders,
  getOrder,
  getOrderUpsells,
  listOrders,
  modifySubscription,
} from "../src/tools/orders.js";
import { getAnalytics, getSubscriptionAnalytics } from "../src/tools/analytics.js";
import { deleteProduct, getProduct, listProducts, saveProduct } from "../src/tools/products.js";
import {
  listClickbankAccounts,
  listQuickstats,
  summarizeQuickstats,
} from "../src/tools/quickstats.js";
import {
  countShippableOrders,
  createShipNotice,
  getShipNotices,
  listShippableOrders,
} from "../src/tools/shipping.js";
import {
  confirmPhysicalReturn,
  countTickets,
  createTicket,
  getRefundAmounts,
  getTicket,
  listTickets,
  updateTicket,
} from "../src/tools/tickets.js";
import type { ToolContext } from "../src/context.js";

const baseConfig: ClickBankConfig = {
  apiKey: "API-clerk",
  account: "vendor1",
  enableWrites: false,
  baseUrl: "https://api.clickbank.com/rest/1.3",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeCtx(fetchMock: ReturnType<typeof vi.fn>, config: ClickBankConfig = baseConfig): ToolContext {
  return {
    config,
    client: new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 }),
  };
}

function lastCall(fetchMock: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
  return { url: new URL(url), init, headers: new Headers(init.headers) };
}

function parseToolJson(result: { content: { type: string; text: string }[]; isError?: boolean }) {
  const text = result.content[0]?.text;
  return { isError: result.isError === true, body: text ? JSON.parse(text) : null };
}

describe("analytics", () => {
  it("gets dimension analytics with the account nickname", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ rows: [] }));
    const result = await getAnalytics(makeCtx(fetchMock), {
      role: "vendor",
      dimension: "product_sku",
      startDate: "2026-01-01",
      endDate: "2026-01-31",
    });
    const { url } = lastCall(fetchMock);
    expect(url.pathname).toBe("/rest/1.3/analytics/vendor/product_sku");
    expect(url.searchParams.get("account")).toBe("vendor1");
    expect(parseToolJson(result).isError).toBe(false);
  });

  it("uses the summary path when summarize is true", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ totals: {} }));
    await getAnalytics(makeCtx(fetchMock), {
      role: "affiliate",
      dimension: "vendor",
      summarize: true,
    });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/analytics/affiliate/vendor/summary");
  });

  it("maps subscription views onto analytics paths", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ data: [] }));
    await getSubscriptionAnalytics(makeCtx(fetchMock), {
      role: "vendor",
      view: "by_status",
      status: "active",
    });
    const { url } = lastCall(fetchMock);
    expect(url.pathname).toBe("/rest/1.3/analytics/vendor/subscription/details/status");
    expect(url.searchParams.get("status")).toBe("active");
  });

  it("returns a tool error on 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("no role", { status: 403 }));
    const result = await getAnalytics(makeCtx(fetchMock), { role: "vendor", dimension: "affiliate" });
    const parsed = parseToolJson(result);
    expect(parsed.isError).toBe(true);
    expect(parsed.body.status).toBe(403);
  });
});

describe("orders", () => {
  it("lists orders with filters and pagination headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ orderData: [] }, 200));
    await listOrders(makeCtx(fetchMock), {
      startDate: "2026-01-01",
      endDate: "2026-01-07",
      type: "SALE",
      page: 2,
    });
    const { url, headers, init } = lastCall(fetchMock);
    expect(init.method).toBe("GET");
    expect(url.pathname).toBe("/rest/1.3/orders2/list");
    expect(url.searchParams.get("type")).toBe("SALE");
    expect(headers.get("Page")).toBe("2");
  });

  it("counts, gets, and loads upsells", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ count: 4 }))
      .mockResolvedValueOnce(jsonResponse({ receipt: "R1" }))
      .mockResolvedValueOnce(jsonResponse({ upsells: [] }));
    const ctx = makeCtx(fetchMock);
    await countOrders(ctx, {});
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/orders2/count");
    await getOrder(ctx, { receipt: "R1" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/orders2/R1");
    await getOrderUpsells(ctx, { receipt: "R1" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/orders2/R1/upsells");
  });

  it("treats HEAD 204 as active and 403 as inactive", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    const ctx = makeCtx(fetchMock);
    expect(parseToolJson(await checkOrderActive(ctx, { receipt: "A" })).body).toEqual({
      receipt: "A",
      active: true,
    });
    expect(parseToolJson(await checkOrderActive(ctx, { receipt: "B" })).body).toEqual({
      receipt: "B",
      active: false,
    });
  });

  it("returns a tool error on 403 for list_orders", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 }));
    const result = await listOrders(makeCtx(fetchMock), {});
    expect(parseToolJson(result).isError).toBe(true);
  });
});

describe("products", () => {
  it("lists and gets products for a site", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ products: [] }))
      .mockResolvedValueOnce(jsonResponse({ sku: "1" }));
    const ctx = makeCtx(fetchMock);
    await listProducts(ctx, { site: "vendor1", type: "STANDARD" });
    const listUrl = lastCall(fetchMock).url;
    expect(listUrl.pathname).toBe("/rest/1.3/products/list");
    expect(listUrl.searchParams.get("site")).toBe("vendor1");
    await getProduct(ctx, { site: "vendor1", sku: "1" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/products/1");
  });

  it("returns a tool error on 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("no products role", { status: 403 }));
    expect(parseToolJson(await listProducts(makeCtx(fetchMock), { site: "vendor1" })).isError).toBe(
      true,
    );
  });
});

describe("quickstats", () => {
  it("lists, summarizes, and lists accounts using the default nickname", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ nickName: "vendor1" }));
    const ctx = makeCtx(fetchMock);
    await listQuickstats(ctx, { startDate: "2026-01-01", endDate: "2026-01-31" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/quickstats/list");
    expect(lastCall(fetchMock).url.searchParams.get("account")).toBe("vendor1");
    await summarizeQuickstats(ctx, {});
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/quickstats/count");
    await listClickbankAccounts(ctx);
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/quickstats/accounts");
  });

  it("returns a tool error on 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("quota", { status: 403 }));
    expect(parseToolJson(await listQuickstats(makeCtx(fetchMock), {})).isError).toBe(true);
  });
});

describe("shipping", () => {
  it("lists shippable orders and ship notices", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ orders: [] }));
    const ctx = makeCtx(fetchMock);
    await listShippableOrders(ctx, { status: "notshipped", days: 7 });
    const listUrl = lastCall(fetchMock).url;
    expect(listUrl.pathname).toBe("/rest/1.3/shipping2/list");
    expect(listUrl.searchParams.get("status")).toBe("notshipped");
    await countShippableOrders(ctx, { receipt: "R1" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/shipping2/count");
    await getShipNotices(ctx, { receipt: "R1" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/shipping2/shipnotice/R1");
  });

  it("returns a tool error on 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 }));
    expect(parseToolJson(await listShippableOrders(makeCtx(fetchMock), {})).isError).toBe(true);
  });
});

describe("tickets", () => {
  it("lists, counts, and gets tickets", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ tickets: [] }));
    const ctx = makeCtx(fetchMock);
    await listTickets(ctx, { status: "open", type: "rfnd" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/tickets/list");
    await countTickets(ctx, { receipt: "R1" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/tickets/count");
    await getTicket(ctx, { id: "99" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/tickets/99");
    await getRefundAmounts(ctx, { receipt: "R1", refundType: "PARTIAL_PERCENT", refundAmount: 50 });
    const refundUrl = lastCall(fetchMock).url;
    expect(refundUrl.pathname).toBe("/rest/1.3/tickets/refundAmounts/R1");
    expect(refundUrl.searchParams.get("refundType")).toBe("PARTIAL_PERCENT");
  });

  it("rejects ticket date windows longer than 7 days", async () => {
    const fetchMock = vi.fn();
    const result = await listTickets(makeCtx(fetchMock), {
      createDateFrom: "2026-01-01",
      createDateTo: "2026-01-15",
    });
    expect(parseToolJson(result).isError).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns a tool error on 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 }));
    expect(parseToolJson(await getTicket(makeCtx(fetchMock), { id: "1" })).isError).toBe(true);
  });
});

describe("write tools", () => {
  it("posts subscription modifications as query parameters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const result = await modifySubscription(makeCtx(fetchMock), {
      action: "pause",
      receipt: "R1",
      restartDate: "2026-09-01",
    });
    const { url, init } = lastCall(fetchMock);
    expect(init.method).toBe("POST");
    expect(url.pathname).toBe("/rest/1.3/orders2/R1/pause");
    expect(url.searchParams.get("restartDate")).toBe("2026-09-01");
    expect(parseToolJson(result).isError).toBe(false);
  });

  it("saves and deletes products", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ sku: "9" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const ctx = makeCtx(fetchMock);
    await saveProduct(ctx, {
      sku: "9",
      site: "vendor1",
      currency: "USD",
      price: "19.95",
      language: "EN",
      title: "Course",
    });
    expect(lastCall(fetchMock).init.method).toBe("PUT");
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/products/9");
    await deleteProduct(ctx, { sku: "9", site: "vendor1" });
    expect(lastCall(fetchMock).init.method).toBe("DELETE");
  });

  it("creates a ship notice", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ tracking: "1Z" }));
    await createShipNotice(makeCtx(fetchMock), {
      receipt: "R1",
      date: "2026-08-01",
      carrier: "UPS",
      tracking: "1Z999",
    });
    const { url, init } = lastCall(fetchMock);
    expect(init.method).toBe("POST");
    expect(url.pathname).toBe("/rest/1.3/shipping2/shipnotice/R1");
    expect(url.searchParams.get("carrier")).toBe("UPS");
  });

  it("creates, updates, and confirms tickets", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 1 }));
    const ctx = makeCtx(fetchMock);
    await createTicket(ctx, {
      receipt: "R1",
      type: "rfnd",
      reason: "ticket.type.refund.1",
      refundType: "FULL",
    });
    expect(lastCall(fetchMock).init.method).toBe("POST");
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/tickets/R1");
    await updateTicket(ctx, { id: "1", action: "close" });
    expect(lastCall(fetchMock).init.method).toBe("PUT");
    await confirmPhysicalReturn(ctx, { id: "1" });
    expect(lastCall(fetchMock).url.pathname).toBe("/rest/1.3/tickets/1/returned");
  });
});
