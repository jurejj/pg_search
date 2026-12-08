import { Controller, Get, Inject, Query } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { analyzeQuerySchema, type AnalyzeQuery, type AnalyzeResponse } from '@pg-search/shared';
import { DRIZZLE, type Db } from '../db/db.module';
import { ZodValidationPipe } from '../common/zod-validation.pipe';

interface AnalyzeRow extends Record<string, unknown> {
  tsvector: string;
  tsquery: string | null;
  matches: boolean | null;
}

/**
 * First slice of the analyzer (roadmap 4.1): what Postgres turns a text and a query into.
 * The config is validated against an allowlist and bound as a parameter, cast to regconfig.
 */
@Controller('analyze')
export class AnalyzeController {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  @Get()
  async analyze(
    @Query(new ZodValidationPipe(analyzeQuerySchema)) query: AnalyzeQuery,
  ): Promise<AnalyzeResponse> {
    const config = sql`${query.config}::regconfig`;
    const q = query.q ? query.q : null;
    const { rows } = await this.db.execute<AnalyzeRow>(sql`
      SELECT to_tsvector(${config}, ${query.text})::text AS tsvector,
             websearch_to_tsquery(${config}, ${q})::text AS tsquery,
             to_tsvector(${config}, ${query.text}) @@ websearch_to_tsquery(${config}, ${q}) AS matches
    `);
    const row = rows[0];
    if (!row) throw new Error('Analyze query returned no rows');
    return {
      config: query.config,
      text: query.text,
      tsvector: row.tsvector,
      q,
      tsquery: q === null ? null : row.tsquery,
      matches: q === null ? null : row.matches,
    };
  }
}
