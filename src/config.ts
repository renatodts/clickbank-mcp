export type ClickBankConfig = {
  apiKey: string;
  devKey?: string;
  account?: string;
  enableWrites: boolean;
  baseUrl: string;
};

const ACCOUNT_PATTERN = /^[a-z0-9]{5,10}$/;
const DEFAULT_BASE_URL = "https://api.clickbank.com/rest/1.3";

export function loadConfig(env: NodeJS.Dict<string> = process.env): ClickBankConfig {
  const apiKey = env.CLICKBANK_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("CLICKBANK_API_KEY is required");
  }

  const account = env.CLICKBANK_ACCOUNT?.trim();
  if (account && !ACCOUNT_PATTERN.test(account)) {
    throw new Error("CLICKBANK_ACCOUNT must be 5-10 lowercase alphanumeric characters");
  }

  const devKey = env.CLICKBANK_DEV_KEY?.trim();
  const baseUrl = env.CLICKBANK_BASE_URL?.trim() || DEFAULT_BASE_URL;

  return {
    apiKey,
    ...(devKey ? { devKey } : {}),
    ...(account ? { account } : {}),
    enableWrites: env.CLICKBANK_ENABLE_WRITES === "true",
    baseUrl,
  };
}

export function authorizationHeader(config: ClickBankConfig): string {
  if (config.devKey) {
    return `${config.devKey}:${config.apiKey}`;
  }
  return config.apiKey;
}
