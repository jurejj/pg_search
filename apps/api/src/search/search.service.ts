import { Inject, Injectable } from '@nestjs/common';
import { asc, count, desc, eq, or, sql, type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import type {
  NoteSearchResponse,
  SearchQuery,
  SqlStatement,
  UserSearchResponse,
} from '@pg-search/shared';
import { DRIZZLE, type Db } from '../db/db.module';
import { notes, users } from '../db/schema';
import { toNote } from '../notes/notes.mapper';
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

/** Turns raw `sql` into text + params, for debug.sql (query builders have .toSQL()). */
const dialect = new PgDialect();

/** What both searches return besides their results. */
type SearchBase = Omit<UserSearchResponse, 'users' | 'total'>;

/** A database handle, or a transaction on one: both can build queries. */
type Queryable = Pick<Db, 'select'>;

/**
 * A search by user name, ready to run: the parsed query and the conditions on `users`. Both
 * searches use exactly these; the note search only joins notes to the users they match.
 */
interface NameSearch {
  /** `to_tsquery($1::regconfig, $2) AS query`, to put in FROM. */
  fromQuery: SQL;
  /** Is the name matched by full text? (users.search_vector @@ query) */
  fulltext: SQL;
  /** Full text, or (for plain words) fuzzy: users.name is similar enough to the typed words. */
  where: SQL;
  /** ts_rank of the name. */
  rank: SQL<number>;
  /** strict_word_similarity of the name, or NULL when the search has no fuzzy part. */
  similarity: SQL<number | null>;
  /** Runs `query` in a transaction that first sets the fuzzy threshold (when there is one). */
  run: <T>(query: (db: Queryable) => Promise<T>) => Promise<T>;
  /** Adds the threshold statement (when run) and the given ones to debug.sql, and the time. */
  finish: (statements: { sql: string; params: unknown[] }[]) => SearchBase;
}

/**
 * Search by user name: full text (every word a prefix), plus fuzzy trigram matching for typos.
 * Users directly, or notes through their author. See ./README.md for each query and the docs.
 */
@Injectable()
export class SearchService {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  /** GET /api/search: users whose name matches. */
  async searchUsers(params: SearchQuery): Promise<UserSearchResponse> {
    const search = await this.prepare(params);
    if ('hint' in search) return { ...search, users: [], total: { users: 0 } };

    const { fromQuery, fulltext, where, rank, similarity } = search;
    const build = (db: Queryable) => ({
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
        .limit(params.limit)
        .offset(params.offset),
      total: db.select({ n: count() }).from(users).crossJoin(fromQuery).where(where),
    });

    const [rows, total] = await search.run(async (tx) => {
      const { hits, total } = build(tx);
      return [await hits, (await total)[0]?.n ?? 0] as const;
    });
    const { hits, total: totalQuery } = build(this.db);

    return {
      ...search.finish([hits.toSQL(), totalQuery.toSQL()]),
      users: rows.map(({ fulltext: isFulltext, ...hit }) => ({
        ...hit,
        match: toMatch(isFulltext),
      })),
      total: { users: total },
    };
  }

  /**
   * GET /api/search/notes: notes whose author's name matches. The same conditions on `users` as
   * searchUsers, with notes joined to the users they match (notes.user_id = users.id). Notes are
   * grouped by author, best-matching author first, and newest first within an author.
   */
  async searchNotes(params: SearchQuery): Promise<NoteSearchResponse> {
    const search = await this.prepare(params);
    if ('hint' in search) return { ...search, notes: [], total: { notes: 0 } };

    const { fromQuery, fulltext, where, rank, similarity } = search;
    const build = (db: Queryable) => ({
      hits: db
        .select({
          note: notes,
          user: { id: users.id, name: users.name },
          fulltext: sql<boolean>`${fulltext}`,
          rank,
          similarity,
        })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.userId))
        .crossJoin(fromQuery)
        .where(where)
        .orderBy(
          desc(fulltext),
          desc(rank),
          desc(similarity),
          asc(users.name),
          asc(users.id),
          desc(notes.createdAt),
          desc(notes.id),
        )
        .limit(params.limit)
        .offset(params.offset),
      total: db
        .select({ n: count() })
        .from(notes)
        .innerJoin(users, eq(users.id, notes.userId))
        .crossJoin(fromQuery)
        .where(where),
    });

    const [rows, total] = await search.run(async (tx) => {
      const { hits, total } = build(tx);
      return [await hits, (await total)[0]?.n ?? 0] as const;
    });
    const { hits, total: totalQuery } = build(this.db);

    return {
      ...search.finish([hits.toSQL(), totalQuery.toSQL()]),
      notes: rows.map(({ note, user, fulltext: isFulltext, rank, similarity }) => ({
        ...toNote(note),
        user,
        match: toMatch(isFulltext),
        rank,
        similarity,
      })),
      total: { notes: total },
    };
  }

  /**
   * Parses q and builds the conditions on `users`, or returns the response for a search that
   * can't run (empty input, no words), with a hint.
   */
  private async prepare({ q, limit, offset }: SearchQuery): Promise<NameSearch | SearchBase> {
    const fuzzy = fuzzyText(q);
    const fuzzyInfo = fuzzy === null ? null : { text: fuzzy, threshold: FUZZY_THRESHOLD };
    const stopped = (
      tsquery: string,
      hint: string,
      statements: SqlStatement[],
      tookMs: number,
    ): SearchBase => ({
      query: { q, tsquery, fuzzy: fuzzyInfo },
      limit,
      offset,
      hint,
      debug: { sql: statements, tookMs },
    });

    if (!q) return stopped('', 'Type a name to search for.', [], 0);

    // Every word becomes a prefix: "jur obe" → 'jur:* & obe:*'. See prefixQuery() in fts.ts.
    const text = prefixQuery(q);
    if (!text)
      return stopped('', 'Nothing to search for: type at least one letter or digit.', [], 0);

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
      return stopped(
        tsquery,
        'Nothing to search for: the query has no words Postgres can search for.',
        statements,
        elapsed(started),
      );
    }

    // 2. The conditions on users: full text (search_vector @@ query, the tsvector GIN index) or,
    //    for plain words, fuzzy (text <<% name, the trigram GIN index). Full-text matches sort
    //    first, by ts_rank; then fuzzy-only ones, by similarity. The two scores measure different
    //    things, so they aren't mixed.
    const fulltext = matches(users.searchVector, QUERY);
    const where = fuzzy === null ? fulltext : or(fulltext, strictWordSimilar(fuzzy, users.name))!;
    const similarity =
      fuzzy === null ? sql<null>`NULL::real` : strictWordSimilarity(fuzzy, users.name);

    // `<<%` reads its threshold from a setting, so set it first, for the transaction only. The
    // queries must run on that transaction's connection, so `run` hands it to them.
    const threshold = setFuzzyThreshold(FUZZY_THRESHOLD);

    return {
      fromQuery,
      fulltext,
      where,
      rank: tsRank(users.searchVector, QUERY),
      similarity,
      run: (query) =>
        this.db.transaction(async (tx) => {
          if (fuzzy !== null) await tx.execute(threshold);
          return query(tx);
        }),
      finish: (queries) => {
        if (fuzzy !== null) statements.push(toStatement(dialect.sqlToQuery(threshold)));
        statements.push(...queries.map(toStatement));
        return {
          query: { q, tsquery, fuzzy: fuzzyInfo },
          limit,
          offset,
          hint: null,
          debug: { sql: statements, tookMs: elapsed(started) },
        };
      },
    };
  }
}

const toMatch = (isFulltext: boolean): 'fulltext' | 'fuzzy' => (isFulltext ? 'fulltext' : 'fuzzy');

const toStatement = ({ sql: text, params }: { sql: string; params: unknown[] }): SqlStatement => ({
  text,
  params,
});

const elapsed = (since: number) => Math.round((performance.now() - since) * 100) / 100;
