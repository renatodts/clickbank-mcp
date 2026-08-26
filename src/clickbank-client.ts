import { authorizationHeader, type ClickBankConfig } from "./config.js";

export type QueryValue = string | number | boolean | string[] | undefined;
export type QueryParams = Record<string, QueryValue>;

export type ClickBankRequest = {
  method: "GET" | "POST" | "PUT" | "DELETE" | "HEAD";
  path: string;
  query?: QueryParams;
  page?: number;
};

export type ClickBankResult<T = unknown> = {
  status: number;
  hasMore: boolean;
  data: T | null;
};

export type ClickBankPagesResult<T = unknown> = {
  page: number;
  hasMore: boolean;
  pages: T[];
};

export type ClickBankClientOptions = {
  fetch?: typeof fetch;
  minRequestIntervalMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

export class ClickBankApiError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, body: string) {
    super(`ClickBank API error ${status}: ${body}`);
    this.name = "ClickBankApiError";
    this.status = status;
    this.body = body;
  }
}

const DEFAULT_MIN_INTERVAL_MS = 120;
const MAX_PAGES = 10;

export class ClickBankClient {
  private readonly fetchImpl: typeof fetch;
  private readonly minRequestIntervalMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private lastRequestAt = 0;
  private hasRequested = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly config: ClickBankConfig,
    options: ClickBankClientOptions = {},
  ) {
    this.fetchImpl = options.fetch ?? fetch;
    this.minRequestIntervalMs = options.minRequestIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async request<T = unknown>(req: ClickBankRequest): Promise<ClickBankResult<T>> {
    const response = await this.send(req);
    if (response.status === 204) {
      return { status: 204, hasMore: false, data: null };
    }
    if (response.status === 400 || response.status === 403 || response.status >= 400) {
      const body = await response.text();
      throw new ClickBankApiError(response.status, body);
    }
    const text = await response.text();
    const data = (text ? (JSON.parse(text) as T) : null) as T | null;
    return {
      status: response.status,
      hasMore: response.status === 206,
      data,
    };
  }

  async requestPages<T = unknown>(
    req: ClickBankRequest & { maxPages?: number },
  ): Promise<ClickBankPagesResult<T>> {
    const startPage = req.page ?? 1;
    const maxPages = Math.min(Math.max(req.maxPages ?? 1, 1), MAX_PAGES);
    const pages: T[] = [];
    let hasMore = false;
    for (let i = 0; i < maxPages; i++) {
      const result = await this.request<T>({ ...req, page: startPage + i });
      if (result.data !== null) {
        pages.push(result.data);
      }
      hasMore = result.hasMore;
      if (!hasMore) {
        break;
      }
    }
    return { page: startPage, hasMore, pages };
  }

  async head(path: string, query?: QueryParams): Promise<{ status: number }> {
    const response = await this.send({ method: "HEAD", path, query });
    return { status: response.status };
  }

  private send(req: ClickBankRequest): Promise<Response> {
    const run = this.queue.then(async () => {
      await this.waitForRateLimit();
      const url = this.buildUrl(req.path, req.query);
      const headers = new Headers({
        Authorization: authorizationHeader(this.config),
        Accept: "application/json",
      });
      if (req.page !== undefined) {
        headers.set("Page", String(req.page));
      }
      return this.fetchImpl(url, { method: req.method, headers });
    });
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async waitForRateLimit(): Promise<void> {
    if (this.minRequestIntervalMs <= 0) {
      this.lastRequestAt = this.now();
      this.hasRequested = true;
      return;
    }
    const now = this.now();
    if (this.hasRequested) {
      const elapsed = now - this.lastRequestAt;
      if (elapsed < this.minRequestIntervalMs) {
        await this.sleep(this.minRequestIntervalMs - elapsed);
      }
    }
    this.lastRequestAt = this.now();
    this.hasRequested = true;
  }

  private buildUrl(path: string, query?: QueryParams): string {
    const base = this.config.baseUrl.replace(/\/$/, "");
    const encodedPath = path
      .split("/")
      .map((segment) => (segment ? encodeURIComponent(segment) : segment))
      .join("/");
    const joined = `${base}/${encodedPath.replace(/^\//, "")}`;
    const url = new URL(joined);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value === undefined) {
          continue;
        }
        if (Array.isArray(value)) {
          for (const item of value) {
            url.searchParams.append(key, String(item));
          }
        } else {
          url.searchParams.set(key, String(value));
        }
      }
    }
    return url.toString();
  }
}
