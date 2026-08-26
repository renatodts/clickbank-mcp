import { describe, expect, it } from "vitest";
import { authorizationHeader, loadConfig } from "../src/config.js";

describe("loadConfig", () => {
  it("requires CLICKBANK_API_KEY", () => {
    expect(() => loadConfig({})).toThrow(/CLICKBANK_API_KEY is required/);
  });

  it("loads required key and defaults", () => {
    const config = loadConfig({
      CLICKBANK_API_KEY: " API-abc ",
    });
    expect(config).toEqual({
      apiKey: "API-abc",
      enableWrites: false,
      baseUrl: "https://api.clickbank.com/rest/1.3",
    });
  });

  it("enables writes only when CLICKBANK_ENABLE_WRITES is true", () => {
    expect(loadConfig({ CLICKBANK_API_KEY: "API-x", CLICKBANK_ENABLE_WRITES: "true" }).enableWrites).toBe(
      true,
    );
    expect(loadConfig({ CLICKBANK_API_KEY: "API-x", CLICKBANK_ENABLE_WRITES: "yes" }).enableWrites).toBe(
      false,
    );
  });

  it("rejects nicknames that are not 5-10 alphanumeric characters", () => {
    expect(() =>
      loadConfig({ CLICKBANK_API_KEY: "API-x", CLICKBANK_ACCOUNT: "AB" }),
    ).toThrow(/CLICKBANK_ACCOUNT/);
  });

  it("accepts a valid nickname and optional legacy developer key", () => {
    const config = loadConfig({
      CLICKBANK_API_KEY: "API-clerk",
      CLICKBANK_DEV_KEY: "DEV-legacy",
      CLICKBANK_ACCOUNT: "vendor1",
      CLICKBANK_BASE_URL: "https://proxy.example/rest/1.3",
    });
    expect(config.account).toBe("vendor1");
    expect(config.devKey).toBe("DEV-legacy");
    expect(config.baseUrl).toBe("https://proxy.example/rest/1.3");
  });
});

describe("authorizationHeader", () => {
  it("uses the API key alone", () => {
    expect(authorizationHeader({ apiKey: "API-clerk", enableWrites: false, baseUrl: "x" })).toBe(
      "API-clerk",
    );
  });

  it("prepends a developer key with a colon when set", () => {
    expect(
      authorizationHeader({
        apiKey: "API-clerk",
        devKey: "DEV-legacy",
        enableWrites: false,
        baseUrl: "x",
      }),
    ).toBe("DEV-legacy:API-clerk");
  });
});
