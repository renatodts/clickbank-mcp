#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { type ClickBankConfig, loadConfig } from "./config.js";
import { createServer } from "./server.js";

let config: ClickBankConfig;
try {
  config = loadConfig();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

const handle = serveStdio(() => createServer(config));
console.error("clickbank-mcp running on stdio");

const exit = async () => {
  await handle.close();
  process.exit(0);
};

process.on("SIGINT", exit);
process.on("SIGTERM", exit);
