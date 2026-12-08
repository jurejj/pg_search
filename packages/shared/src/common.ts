import { z } from 'zod';

export const idSchema = z.uuid();

/** ISO 8601 timestamp, as the API serializes dates. */
export const timestampSchema = z.iso.datetime({ offset: true });

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

/** A page of items plus the total count, for any item schema. */
export function paginatedSchema<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    total: z.number().int().min(0),
    limit: z.number().int(),
    offset: z.number().int(),
  });
}

export interface Paginated<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

/** The body of every error response. Validation errors put Zod's flattened errors in `details`. */
export const apiErrorSchema = z.object({
  statusCode: z.number().int(),
  message: z.string(),
  details: z
    .object({
      formErrors: z.array(z.string()).optional(),
      fieldErrors: z.record(z.string(), z.array(z.string()).optional()).optional(),
    })
    .loose()
    .optional(),
});

export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
