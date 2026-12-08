import { z } from 'zod';
import { idSchema, paginationQuerySchema } from './common.js';

/**
 * GET /api/search: users, by name only. Every word matches as a prefix (full text), and plain words
 * also match fuzzily, by trigram similarity (pg_trgm), to catch typos.
 */
export const searchQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(500, 'Query is too long (max 500)').default(''),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const userHitSchema = z.object({
  id: idSchema,
  name: z.string(),
  email: z.string(),
  /** How the name matched: full text (exact word or prefix), or only fuzzily (trigrams). */
  match: z.enum(['fulltext', 'fuzzy']),
  /** ts_rank(search_vector, query): higher is better. ~0 for fuzzy-only matches. */
  rank: z.number(),
  /** strict_word_similarity(text, name), 0–1. null when the search had no fuzzy part. */
  similarity: z.number().nullable(),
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
    /** What Postgres parsed q into, e.g. 'jur':* & 'smi':*. Empty when nothing searchable was left. */
    tsquery: z.string(),
    /** The fuzzy part: the text compared with names, and the minimum similarity. null when off. */
    fuzzy: z.object({ text: z.string(), threshold: z.number() }).nullable(),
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
