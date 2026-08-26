import { z } from "zod";

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected yyyy-MM-dd")
  .describe("Date as yyyy-MM-dd");

export const accountNickname = z
  .string()
  .regex(/^[a-z0-9]{5,10}$/)
  .describe("ClickBank nickname (5-10 lowercase alphanumeric)");

export const pageFields = {
  page: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe("Page number. ClickBank returns 100 rows per page. Default 1."),
  maxPages: z
    .number()
    .int()
    .min(1)
    .max(10)
    .optional()
    .describe("How many consecutive pages to fetch. Default 1, max 10."),
};

export const role = z.enum(["vendor", "affiliate"]);
