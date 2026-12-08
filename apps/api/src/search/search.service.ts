import { Inject, Injectable } from '@nestjs/common';
import { asc, count, desc, sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SearchQuery, SearchResponse } from '@pg-search/shared';
import { DRIZZLE, type Db } from '../db/db.module';
import { users } from '../db/schema';
import { asQuery, matches, numnode, QUERY, tsRank, websearchToTsquery } from './fts';

/** Must match the configuration of users.search_vector, or stemmed words won't line up. */
const CONFIG = 'english' as const;

type Statement = SearchResponse['debug']['sql'][number];

/** Turns raw `sql` into text + params, for debug.sql (query builders have .toSQL()). */
const dialect = new PgDialect();

/**
 * Full-text search over users' names. See ./README.md for each query and the docs behind it.
 */
@Injectable()
export class SearchService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async search({ q, limit, offset }: SearchQuery): Promise<SearchResponse> {
    const empty = (tsquery: string, hint: string, statements: Statement[], tookMs: number) => ({
      query: { q, tsquery },
      users: [],
      total: { users: 0 },
      limit,
      offset,
      hint,
      debug: { sql: statements, tookMs },
    });

    if (!q) return empty('', 'Type a name to search for.', [], 0);

    // websearch_to_tsquery($1::regconfig, $2) AS query, computed once per statement in FROM.
    const fromQuery = asQuery(websearchToTsquery(CONFIG, q));
    const started = performance.now();

    // 1. What did the input parse into? An empty tsquery (only stop words, or only punctuation)
    //    matches nothing, so say so instead of searching.
    const parse = sql`SELECT ${QUERY}::text AS tsquery, ${numnode(QUERY)} AS nodes FROM ${fromQuery}`;
    const { rows } = await this.db.execute<{ tsquery: string; nodes: number }>(parse);
    const { tsquery, nodes } = rows[0]!;
    const parseStatement = toStatement(dialect.sqlToQuery(parse));

    if (nodes === 0) {
      return empty(
        tsquery,
        'Nothing to search for: the query has only stop words (like "the" or "and") or no words.',
        [parseStatement],
        elapsed(started),
      );
    }

    // 2. The page of matches, best first, and how many there are in total. Both filter with
    //    `search_vector @@ query`, which the GIN index users_search_idx answers.
    const rank = tsRank(users.searchVector, QUERY);
    const hits = this.db
      .select({ id: users.id, name: users.name, email: users.email, rank })
      .from(users)
      .crossJoin(fromQuery)
      .where(matches(users.searchVector, QUERY))
      .orderBy(desc(rank), asc(users.name), asc(users.id))
      .limit(limit)
      .offset(offset);
    const total = this.db
      .select({ users: count() })
      .from(users)
      .crossJoin(fromQuery)
      .where(matches(users.searchVector, QUERY));

    const [rowsOnPage, [counted]] = await Promise.all([hits, total]);

    return {
      query: { q, tsquery },
      users: rowsOnPage,
      total: { users: counted?.users ?? 0 },
      limit,
      offset,
      hint: null,
      debug: {
        sql: [parseStatement, toStatement(hits.toSQL()), toStatement(total.toSQL())],
        tookMs: elapsed(started),
      },
    };
  }
}

const toStatement = ({ sql: text, params }: { sql: string; params: unknown[] }): Statement => ({
  text,
  params,
});

const elapsed = (since: number) => Math.round((performance.now() - since) * 100) / 100;
