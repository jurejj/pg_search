/**
 * Small SQL helpers for full-text search, named after the Postgres functions they wrap, so a query
 * built from them reads like the docs. This folder is the only place that writes search SQL.
 * Every helper binds values as parameters; only hard-coded SQL is written inline.
 * https://www.postgresql.org/docs/current/textsearch-controls.html
 */
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import type { TextSearchConfig } from '@pg-search/shared';

/** A text search configuration, bound as a parameter and cast, e.g. $1::regconfig. */
export const regconfig = (config: TextSearchConfig): SQL => sql`${config}::regconfig`;

/**
 * websearch_to_tsquery(config, q): turns what a user types into a tsquery, never failing on bad
 * syntax. Unquoted words are ANDed, "quoted text" is a phrase, `or` is OR and `-word` is NOT.
 * https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-PARSING-QUERIES
 */
export const websearchToTsquery = (config: TextSearchConfig, q: string): SQL =>
  sql`websearch_to_tsquery(${regconfig(config)}, ${q})`;

/**
 * The parsed query, computed once in FROM and referred to by name, as the docs write it:
 * `FROM users, websearch_to_tsquery('english', 'kris') query WHERE search_vector @@ query`.
 * The name is a fixed identifier, never request data.
 * https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-RANKING
 */
export const QUERY = sql.identifier('query');

/** `<tsquery expression> AS query`, to put in FROM (or a CROSS JOIN). */
export const asQuery = (tsquery: SQL): SQL => sql`${tsquery} AS ${QUERY}`;

/**
 * vector @@ query: does the document match? This operator is what the GIN index serves.
 * https://www.postgresql.org/docs/current/textsearch-intro.html#TEXTSEARCH-MATCHING
 */
export const matches = (vector: SQLWrapper, query: SQLWrapper): SQL => sql`${vector} @@ ${query}`;

/**
 * ts_rank(vector, query): how well a document matches, from how often the query's words occur.
 * https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-RANKING
 */
export const tsRank = (vector: SQLWrapper, query: SQLWrapper): SQL<number> =>
  sql<number>`ts_rank(${vector}, ${query})`;

/**
 * numnode(query): how many lexemes and operators a tsquery has. 0 means nothing is left to search
 * for, for example when the query was only stop words ("the", "and").
 * https://www.postgresql.org/docs/current/textsearch-features.html#TEXTSEARCH-MANIPULATE-TSQUERY
 */
export const numnode = (query: SQLWrapper): SQL<number> => sql<number>`numnode(${query})`;
