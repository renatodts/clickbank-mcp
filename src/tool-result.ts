import type { QueryParams, QueryValue } from "./clickbank-client.js";
import { ClickBankApiError } from "./clickbank-client.js";

export type ToolContentResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

export function jsonResult(data: unknown): ToolContentResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

export function toToolError(err: unknown): ToolContentResult {
  if (err instanceof ClickBankApiError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({ status: err.status, message: err.message, body: err.body }, null, 2),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : String(err);
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ message }, null, 2) }],
  };
}

export async function runTool(work: () => Promise<unknown>): Promise<ToolContentResult> {
  try {
    return jsonResult(await work());
  } catch (err) {
    return toToolError(err);
  }
}

export function omitUndefined(obj: Record<string, QueryValue>): QueryParams {
  const out: QueryParams = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

const MS_PER_DAY = 86_400_000;

export function assertDateWindow(
  from: string | undefined,
  to: string | undefined,
  maxDays: number,
  label: string,
): void {
  if (!from && !to) {
    return;
  }
  if (!from || !to) {
    throw new Error(`${label} range requires both start and end dates (yyyy-MM-dd)`);
  }
  const days = (Date.parse(to) - Date.parse(from)) / MS_PER_DAY;
  if (Number.isNaN(days) || days < 0) {
    throw new Error(`${label} range is invalid`);
  }
  if (days > maxDays) {
    throw new Error(`${label} range cannot exceed ${maxDays} days`);
  }
}
