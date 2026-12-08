# Search SQL

Every full-text search query the API runs lives in this folder, and each one is described here. The helpers in
[`fts.ts`](fts.ts) are named after the Postgres functions they wrap, so the Drizzle code reads like the
[Postgres text search docs](https://www.postgresql.org/docs/current/textsearch.html).

**Current scope:** users, by **name only**, with `websearch_to_tsquery` and `ts_rank`. Notes, other fields,
syntax modes, rank options and headlines come later (see `docs/ROADMAP.md`, M6).

## The search vector

`users.search_vector` is a stored generated column, so Postgres recomputes it on every insert and update of `name`:

```sql
search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english'::regconfig, name)) STORED NOT NULL
CREATE INDEX users_search_idx ON users USING gin (search_vector);
```

- The configuration is spelled out (`'english'::regconfig`). The one-argument `to_tsvector(name)` depends on
  the `default_text_search_config` setting, so it isn't immutable and can't be used in a generated column.
  ([12.2.2. Creating Indexes](https://www.postgresql.org/docs/current/textsearch-tables.html#TEXTSEARCH-TABLES-INDEX))
- `english` lowercases, **stems** (`Roberts` → `robert`, `Jones` → `jone`) and drops **stop words**. Some
  first names are stop words: `Will` disappears from the vector, so a user can't be found by it. The `simple`
  configuration would keep every word as it is. ([12.6. Dictionaries](https://www.postgresql.org/docs/current/textsearch-dictionaries.html))
- The GIN index stores, for each lexeme, the rows that contain it. That is what `@@` looks up.
  ([12.9. Preferred Index Types](https://www.postgresql.org/docs/current/textsearch-indexes.html))

## `GET /api/search?q=…`

The parsed query is written once, in `FROM`, and referred to by name, as the docs do in
[12.3.3. Ranking Search Results](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-RANKING).
The configuration and the user's text are bound parameters (`$1::regconfig`, `$2`), never part of the SQL text.
Every statement below is returned in `debug.sql`, with its parameters.

### 1. Parse the query

```sql
SELECT "query"::text AS tsquery, numnode("query") AS nodes
FROM websearch_to_tsquery($1::regconfig, $2) AS "query"
```

- `websearch_to_tsquery` turns what a user types into a `tsquery`, and never fails on bad syntax: words are
  ANDed, `"quoted text"` is a phrase, `or` is OR, and `-word` is NOT. `Ada -Smith` becomes `'ada' & !'smith'`.
  ([12.3.2. Parsing Queries](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-PARSING-QUERIES))
- `numnode` counts the query's lexemes and operators. `0` means nothing is left to search for (the input was only
  stop words like `the`, or punctuation). The API then returns a `hint` instead of searching.
  ([12.4.2. Manipulating Queries](https://www.postgresql.org/docs/current/textsearch-features.html#TEXTSEARCH-MANIPULATE-TSQUERY))

### 2. The page of results

```sql
SELECT users.id, users.name, users.email, ts_rank(users.search_vector, "query")
FROM users CROSS JOIN websearch_to_tsquery($1::regconfig, $2) AS "query"
WHERE users.search_vector @@ "query"
ORDER BY ts_rank(users.search_vector, "query") DESC, users.name, users.id
LIMIT $3 OFFSET $4
```

- `@@` is the match operator: true when the vector satisfies the query. It's what the GIN index answers.
  ([12.1.2. Basic Text Matching](https://www.postgresql.org/docs/current/textsearch-intro.html#TEXTSEARCH-MATCHING))
- `ts_rank` scores how often the query's lexemes occur: `Anna Anna Jones` ranks above `Anna Smith` for `anna`.
  Ranks are only comparable within one search. Watch out for NOT: for `Rozella Kris`, `kris` ranks `0.0608` but
  `kris -oberbrunner` ranks `1e-20` (the floor), so every hit of a query with `!` ties at the bottom.
  ([12.3.3. Ranking Search Results](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-RANKING))
- Ties are broken by name, then id, so pages are stable.

### 3. The total

```sql
SELECT count(*)
FROM users CROSS JOIN websearch_to_tsquery($1::regconfig, $2) AS "query"
WHERE users.search_vector @@ "query"
```

Queries 2 and 3 run in parallel.

## The plan

The query becomes a one-row Function Scan, and the users side is a Bitmap Index Scan on the GIN index, even with
bound parameters and a generic plan. With 500 seeded users (`q = kris`):

```text
Limit (actual time=0.031..0.032 rows=2.00 loops=1)
  ->  Sort
        Sort Key: (ts_rank(u.search_vector, query.query)) DESC, u.name, u.id
        ->  Nested Loop (actual time=0.024..0.025 rows=2.00 loops=1)
              ->  Function Scan on websearch_to_tsquery query (rows=1.00 loops=1)
              ->  Bitmap Heap Scan on users u (rows=2.00 loops=1)
                    Recheck Cond: (search_vector @@ query.query)
                    ->  Bitmap Index Scan on users_search_idx (rows=2.00 loops=1)
                          Index Cond: (search_vector @@ query.query)
Execution Time: 0.062 ms
```

Try it in `psql` (`docker compose exec db psql -U postgres -d pgsearch`):

```sql
EXPLAIN ANALYZE
SELECT name, ts_rank(search_vector, query) AS rank
FROM users, websearch_to_tsquery('english', 'kris') query
WHERE search_vector @@ query
ORDER BY rank DESC;
```

`test/search.e2e-spec.ts` runs `EXPLAIN` on the exact statement the API reports and checks for the index scan.
