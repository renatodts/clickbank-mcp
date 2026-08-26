import { describe, expect, it, vi } from "vitest";
import { ClickBankApiError, ClickBankClient } from "../src/clickbank-client.js";
import type { ClickBankConfig } from "../src/config.js";

const config: ClickBankConfig = {
  apiKey: "API-clerk",
  enableWrites: false,
  baseUrl: "https://api.clickbank.com/rest/1.3",
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function emptyResponse(status: number) {
  return new Response(null, { status });
}

describe("ClickBankClient", () => {
  it("sends Authorization and Accept JSON headers", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    await client.request({ method: "GET", path: "/quickstats/accounts" });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.clickbank.com/rest/1.3/quickstats/accounts");
    expect(init.method).toBe("GET");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("API-clerk");
    expect(headers.get("Accept")).toBe("application/json");
    expect(init.body).toBeUndefined();
  });

  it("uses DEV:API authorization when a developer key is configured", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    const client = new ClickBankClient(
      { ...config, devKey: "DEV-legacy" },
      { fetch: fetchMock, minRequestIntervalMs: 0 },
    );

    await client.request({ method: "GET", path: "/quickstats/accounts" });

    const headers = new Headers((fetchMock.mock.calls[0] as [string, RequestInit])[1].headers);
    expect(headers.get("Authorization")).toBe("DEV-legacy:API-clerk");
  });

  it("puts POST fields in the query string and never sends a body", async () => {
    const fetchMock = vi.fn().mockResolvedValue(emptyResponse(204));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    await client.request({
      method: "POST",
      path: "/orders2/ABC123/pause",
      query: { restartDate: "2026-09-01", sku: "1" },
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/rest/1.3/orders2/ABC123/pause");
    expect(parsed.searchParams.get("restartDate")).toBe("2026-09-01");
    expect(parsed.searchParams.get("sku")).toBe("1");
    expect(init.body).toBeUndefined();
  });

  it("sends the Page header and reports hasMore on 206", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ rows: [1] }, 206));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    const result = await client.request({ method: "GET", path: "/orders2/list", page: 3 });

    expect(result.status).toBe(206);
    expect(result.hasMore).toBe(true);
    expect(result.data).toEqual({ rows: [1] });
    const headers = new Headers((fetchMock.mock.calls[0] as [string, RequestInit])[1].headers);
    expect(headers.get("Page")).toBe("3");
  });

  it("returns null data for 204 and hasMore false for 200", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(emptyResponse(204))
      .mockResolvedValueOnce(jsonResponse({ count: 2 }, 200));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    const empty = await client.request({ method: "POST", path: "/orders2/ABC/reinstate" });
    expect(empty.status).toBe(204);
    expect(empty.data).toBeNull();
    expect(empty.hasMore).toBe(false);

    const ok = await client.request({ method: "GET", path: "/orders2/count" });
    expect(ok.hasMore).toBe(false);
    expect(ok.data).toEqual({ count: 2 });
  });

  it("throws ClickBankApiError for 400 and 403", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("quota exceeded", { status: 403 }))
      .mockResolvedValueOnce(new Response("bad receipt", { status: 400 }));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    await expect(client.request({ method: "GET", path: "/orders2/missing" })).rejects.toMatchObject({
      name: "ClickBankApiError",
      status: 403,
      body: "quota exceeded",
    });
    await expect(client.request({ method: "GET", path: "/orders2/bad" })).rejects.toBeInstanceOf(
      ClickBankApiError,
    );
  });

  it("fetches additional pages up to maxPages when status is 206", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ page: 1 }, 206))
      .mockResolvedValueOnce(jsonResponse({ page: 2 }, 206))
      .mockResolvedValueOnce(jsonResponse({ page: 3 }, 200));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    const result = await client.requestPages({
      method: "GET",
      path: "/orders2/list",
      page: 1,
      maxPages: 10,
    });

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.hasMore).toBe(false);
    expect(result.page).toBe(1);
    expect(result.pages).toEqual([{ page: 1 }, { page: 2 }, { page: 3 }]);
  });

  it("caps maxPages at 10", async () => {
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse({ row: 1 }, 206));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    const result = await client.requestPages({
      method: "GET",
      path: "/orders2/list",
      maxPages: 99,
    });

    expect(fetchMock).toHaveBeenCalledTimes(10);
    expect(result.hasMore).toBe(true);
    expect(result.pages).toHaveLength(10);
  });

  it("serializes requests with a rate floor", async () => {
    const sleeps: number[] = [];
    const fetchMock = vi.fn().mockImplementation(() => jsonResponse({ ok: true }, 200));
    const client = new ClickBankClient(config, {
      fetch: fetchMock,
      minRequestIntervalMs: 120,
      now: (() => {
        let t = 0;
        return () => t++;
      })(),
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });

    await client.request({ method: "GET", path: "/a" });
    await client.request({ method: "GET", path: "/b" });

    expect(sleeps[0]).toBeGreaterThanOrEqual(119);
  });

  it("HEAD returns status without throwing on 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(emptyResponse(403));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });
    const result = await client.head("/orders2/ABC123");
    expect(result.status).toBe(403);
  });

  it("omits undefined query values and repeats array params", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({}));
    const client = new ClickBankClient(config, { fetch: fetchMock, minRequestIntervalMs: 0 });

    await client.request({
      method: "GET",
      path: "/analytics/vendor/product_sku",
      query: {
        account: "vendor1",
        dimensionFilter: undefined,
        select: ["SALE_AMOUNT", "SALE_COUNT"],
        sortAscending: true,
      },
    });

    const url = new URL(fetchMock.mock.calls[0][0] as string);
    expect(url.searchParams.has("dimensionFilter")).toBe(false);
    expect(url.searchParams.getAll("select")).toEqual(["SALE_AMOUNT", "SALE_COUNT"]);
    expect(url.searchParams.get("sortAscending")).toBe("true");
    expect(url.searchParams.get("account")).toBe("vendor1");
  });
});
