import { McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it, vi } from "vitest";
import { ClickBankClient } from "../src/clickbank-client.js";
import type { ClickBankConfig } from "../src/config.js";
import { registerTools } from "../src/tools/register.js";

function makeServer(enableWrites: boolean) {
  const config: ClickBankConfig = {
    apiKey: "API-clerk",
    account: "vendor1",
    enableWrites,
    baseUrl: "https://api.clickbank.com/rest/1.3",
  };
  const server = new McpServer({ name: "clickbank-mcp", version: "1.0.0" });
  const client = new ClickBankClient(config, { fetch: vi.fn(), minRequestIntervalMs: 0 });
  const names = registerTools(server, { config, client });
  return names;
}

describe("registerTools", () => {
  it("always registers read tools", () => {
    const names = makeServer(false);
    expect(names).toEqual(
      expect.arrayContaining([
        "get_analytics",
        "get_subscription_analytics",
        "list_orders",
        "count_orders",
        "get_order",
        "get_order_upsells",
        "check_order_active",
        "list_products",
        "get_product",
        "list_quickstats",
        "summarize_quickstats",
        "list_clickbank_accounts",
        "list_shippable_orders",
        "count_shippable_orders",
        "get_ship_notices",
        "list_tickets",
        "count_tickets",
        "get_ticket",
        "get_refund_amounts",
      ]),
    );
    expect(names).not.toContain("modify_subscription");
    expect(names).not.toContain("save_product");
    expect(names).not.toContain("delete_product");
    expect(names).not.toContain("create_ship_notice");
    expect(names).not.toContain("create_ticket");
    expect(names).not.toContain("update_ticket");
    expect(names).not.toContain("confirm_physical_return");
  });

  it("registers write tools only when enabled", () => {
    const names = makeServer(true);
    expect(names).toEqual(
      expect.arrayContaining([
        "modify_subscription",
        "save_product",
        "delete_product",
        "create_ship_notice",
        "create_ticket",
        "update_ticket",
        "confirm_physical_return",
      ]),
    );
  });
});
