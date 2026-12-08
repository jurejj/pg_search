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
 * to_tsquery(config, text): parses tsquery syntax (`jur:* & !smith:*`). Unlike websearch_to_tsquery it
 * fails on bad syntax, so only pass text built by prefixQuery() below, never what a user typed.
 * https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-PARSING-QUERIES
 */
export const toTsquery = (config: TextSearchConfig, text: string): SQL =>
  sql`to_tsquery(${regconfig(config)}, ${text})`;

/** Letters (with accents) and digits: what a word is made of. Everything else separates words. */
const WORD = /[\p{L}\p{M}\p{N}]+/gu;

/**
 * Turns search-box input into to_tsquery text where every word is a prefix (`word:*`), so `jur`
 * finds Jure. Words are ANDed, `or` between words is OR and `-word` excludes, as in websearch.
 * Only words, `:*` and the operators `& | ! ( )` make it into the output, so it always parses.
 * It's still sent as a bound parameter. Returns '' when there are no words.
 *
 *   `kri obe`      → `kri:* & obe:*`
 *   `ada or grace` → `ada:* | grace:*`
 *   `kris -smith`  → `kris:* & !smith:*`
 *   `o'brien`      → `(o:* & brien:*)`   (the parser splits it the same way)
 */
export function prefixQuery(input: string): string {
  const groups: string[][] = [[]]; // ORed groups of ANDed terms
  for (const token of input.split(/\s+/)) {
    if (token.toLowerCase() === 'or') {
      if (groups.at(-1)!.length > 0) groups.push([]);
      continue;
    }
    const words = token.match(WORD);
    if (!words) continue;
    const prefixes = words.map((w) => `${w}:*`);
    const term = prefixes.length === 1 ? prefixes[0]! : `(${prefixes.join(' & ')})`;
    groups.at(-1)!.push(token.startsWith('-') ? `!${term}` : term);
  }
  return groups
    .filter((terms) => terms.length > 0)
    .map((terms) => terms.join(' & '))
    .join(' | ');
}

/**
 * The parsed query, computed once in FROM and referred to by name, as the docs write it:
 * `FROM users, to_tsquery('simple', 'kri:*') query WHERE search_vector @@ query`.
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
