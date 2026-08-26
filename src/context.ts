import type { ClickBankClient } from "./clickbank-client.js";
import type { ClickBankConfig } from "./config.js";

export type ToolContext = {
  config: ClickBankConfig;
  client: ClickBankClient;
};

export function resolveAccount(ctx: ToolContext, account?: string): string {
  const value = account ?? ctx.config.account;
  if (!value) {
    throw new Error("account is required: pass account or set CLICKBANK_ACCOUNT");
  }
  return value;
}
