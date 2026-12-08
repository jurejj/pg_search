import { z } from 'zod';

/** Text search configurations the API accepts. Allowlist: never pass request data straight to SQL. */
export const textSearchConfigs = ['english', 'simple'] as const;
export const textSearchConfigSchema = z.enum(textSearchConfigs);
export type TextSearchConfig = z.infer<typeof textSearchConfigSchema>;

export const analyzeQuerySchema = z.object({
  text: z.string().trim().min(1).max(5000),
  q: z.string().trim().max(500).optional(),
  config: textSearchConfigSchema.default('english'),
});

export type AnalyzeQuery = z.infer<typeof analyzeQuerySchema>;

export const analyzeResponseSchema = z.object({
  config: textSearchConfigSchema,
  text: z.string(),
  /** to_tsvector(config, text), as Postgres prints it */
  tsvector: z.string(),
  q: z.string().nullable(),
  /** websearch_to_tsquery(config, q), as Postgres prints it */
  tsquery: z.string().nullable(),
  /** tsvector @@ tsquery */
  matches: z.boolean().nullable(),
});

export type AnalyzeResponse = z.infer<typeof analyzeResponseSchema>;
