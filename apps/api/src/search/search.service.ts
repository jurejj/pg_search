import { Inject, Injectable } from '@nestjs/common';
import { asc, count, desc, or, sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SearchQuery, SearchResponse } from '@pg-search/shared';
import { DRIZZLE, type Db } from '../db/db.module';
import { users } from '../db/schema';
import {
  asQuery,
  FUZZY_THRESHOLD,
  fuzzyText,
  matches,
  numnode,
  prefixQuery,
  QUERY,
  setFuzzyThreshold,
  strictWordSimilar,
  strictWordSimilarity,
  toTsquery,
  tsRank,
} from './fts';

/** Must match the configuration of users.search_vector ('simple': lowercased, not stemmed). */
const CONFIG = 'simple' as const;

type Statement = SearchResponse['debug']['sql'][number];

/** Turns raw `sql` into text + params, for debug.sql (query builders have .toSQL()). */
const dialect = new PgDialect();

/**
 * Search over users' names: full text (every word a prefix), plus fuzzy trigram matching for
 * typos. See ./README.md for each query and the docs behind it.
 */
@Injectable()
export class SearchService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  async search({ q, limit, offset }: SearchQuery): Promise<SearchResponse> {
    const fuzzy = fuzzyText(q);
    const fuzzyInfo = fuzzy === null ? null : { text: fuzzy, threshold: FUZZY_THRESHOLD };
    const empty = (tsquery: string, hint: string, statements: Statement[], tookMs: number) => ({
      query: { q, tsquery, fuzzy: fuzzyInfo },
      users: [],
      total: { users: 0 },
      limit,
      offset,
      hint,
      debug: { sql: statements, tookMs },
    });

    if (!q) return empty('', 'Type a name to search for.', [], 0);

    // Every word becomes a prefix: "jur obe" → 'jur:* & obe:*'. See prefixQuery() in fts.ts.
    const text = prefixQuery(q);
    if (!text) return empty('', 'Nothing to search for: type at least one letter or digit.', [], 0);

    // to_tsquery($1::regconfig, $2) AS query, computed once per statement in FROM.
    const fromQuery = asQuery(toTsquery(CONFIG, text));
    const started = performance.now();

    // 1. What did Postgres make of it? An empty tsquery matches nothing, so say so instead of
    //    searching. ('simple' has no stop words, so this is a safety net.)
    const parse = sql`SELECT ${QUERY}::text AS tsquery, ${numnode(QUERY)} AS nodes FROM ${fromQuery}`;
    const { rows } = await this.db.execute<{ tsquery: string; nodes: number }>(parse);
    const { tsquery, nodes } = rows[0]!;
    const statements = [toStatement(dialect.sqlToQuery(parse))];

    if (nodes === 0) {
      return empty(
        tsquery,
        'Nothing to search for: the query has no words Postgres can search for.',
        statements,
        elapsed(started),
      );
    }

    // 2. Matches: full text (search_vector @@ query, the tsvector GIN index) or, for plain words,
    //    fuzzy (text <<% name, the trigram GIN index). Postgres ORs the two index scans together.
    //    Full-text matches come first, by ts_rank; then fuzzy-only ones, by similarity. The two
    //    scores measure different things, so they aren't mixed.
    const fulltext = matches(users.searchVector, QUERY);
    const where = fuzzy === null ? fulltext : or(fulltext, strictWordSimilar(fuzzy, users.name));
    const rank = tsRank(users.searchVector, QUERY);
    const similarity =
      fuzzy === null ? sql<null>`NULL::real` : strictWordSimilarity(fuzzy, users.name);

    // Built per connection: they must run on the transaction that set the threshold.
    const build = (db: Pick<Db, 'select'>) => ({
      hits: db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          fulltext: sql<boolean>`${fulltext}`,
          rank,
          similarity,
        })
        .from(users)
        .crossJoin(fromQuery)
        .where(where)
        .orderBy(desc(fulltext), desc(rank), desc(similarity), asc(users.name), asc(users.id))
        .limit(limit)
        .offset(offset),
      total: db.select({ users: count() }).from(users).crossJoin(fromQuery).where(where),
    });

    // `<<%` reads its threshold from a setting, so set it first, for this transaction only.
    const threshold = setFuzzyThreshold(FUZZY_THRESHOLD);
    const [rowsOnPage, counted] = await this.db.transaction(async (tx) => {
      if (fuzzy !== null) await tx.execute(threshold);
      const { hits, total } = build(tx);
      return [await hits, (await total)[0]?.users ?? 0] as const;
    });
    const { hits, total } = build(this.db);
    if (fuzzy !== null) statements.push(toStatement(dialect.sqlToQuery(threshold)));
    statements.push(toStatement(hits.toSQL()), toStatement(total.toSQL()));

    return {
      query: { q, tsquery, fuzzy: fuzzyInfo },
      users: rowsOnPage.map(({ fulltext: isFulltext, ...hit }) => ({
        ...hit,
        match: isFulltext ? 'fulltext' : 'fuzzy',
      })),
      total: { users: counted },
      limit,
      offset,
      hint: null,
      debug: { sql: statements, tookMs: elapsed(started) },
    };
  }
}

const toStatement = ({ sql: text, params }: { sql: string; params: unknown[] }): Statement => ({
  text,
  params,
});

const elapsed = (since: number) => Math.round((performance.now() - since) * 100) / 100;
