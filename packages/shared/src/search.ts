import { z } from 'zod';
import { idSchema, paginationQuerySchema } from './common.js';

/**
 * GET /api/search. First slice: users, by name only, with websearch syntax and ts_rank.
 * Later slices add notes, syntax and rank options (see docs/ROADMAP.md, M6).
 */
export const searchQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(500, 'Query is too long (max 500)').default(''),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const userHitSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string(),
  /** ts_rank(search_vector, query): higher is a better match. Only comparable within one search. */
  rank: z.number(),
});

export type UserHit = z.infer<typeof userHitSchema>;

/** One SQL statement as it was sent to Postgres: text with $1… placeholders, and the bound values. */
export const sqlStatementSchema = z.object({
  text: z.string(),
  params: z.array(z.unknown()),
});

export const searchResponseSchema = z.object({
  query: z.object({
    q: z.string(),
    /** What Postgres parsed q into, e.g. 'alic' & 'smith'. Empty when nothing searchable was left. */
    tsquery: z.string(),
  }),
  users: z.array(userHitSchema),
  total: z.object({ users: z.number().int().min(0) }),
  limit: z.number().int(),
  offset: z.number().int(),
  /** Why there are no results without any searching, e.g. the query was only stop words. */
  hint: z.string().nullable(),
  debug: z.object({
    sql: z.array(sqlStatementSchema),
    /** Time spent running the SQL above, in milliseconds. */
    tookMs: z.number(),
  }),
});

export type SearchResponse = z.infer<typeof searchResponseSchema>;
