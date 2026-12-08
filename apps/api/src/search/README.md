# Search SQL

Every full-text search query the API runs lives in this folder, and each one is described here. The helpers in
[`fts.ts`](fts.ts) are named after the Postgres functions they wrap, so the Drizzle code reads like the
[Postgres text search docs](https://www.postgresql.org/docs/current/textsearch.html).

**Current scope:** users, by **name only**, matching the **beginning of each word** (`jur` finds Jure), with the
`simple` configuration and `ts_rank`. Notes, other fields, syntax modes, rank options and headlines come later
(see `docs/ROADMAP.md`, M6).

## The search vector

`users.search_vector` is a stored generated column, so Postgres recomputes it on every insert and update of `name`:

```sql
search_vector tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, name)) STORED NOT NULL
CREATE INDEX users_search_idx ON users USING gin (search_vector);
```

- The configuration is spelled out (`'simple'::regconfig`). The one-argument `to_tsvector(name)` depends on the
  `default_text_search_config` setting, so it isn't immutable and can't be used in a generated column.
  ([12.2.2. Creating Indexes](https://www.postgresql.org/docs/current/textsearch-tables.html#TEXTSEARCH-TABLES-INDEX))
- **Why `simple`, not `english`:** `simple` only lowercases. `english` also stems and drops stop words, which suits
  prose but not names: `Will` is a stop word and vanished from the vector, and `Jones` became `jone`. It also
  breaks prefixes, because the typed prefix gets stemmed too: `charli:*` became `'char':*`, which also matches
  Chard and Charity. Migration `0002_users_name_simple` switched from `english` to `simple` with
  `ALTER COLUMN … SET EXPRESSION`, which recomputes the column and keeps the index.
  ([12.6.2. Simple Dictionary](https://www.postgresql.org/docs/current/textsearch-dictionaries.html#TEXTSEARCH-SIMPLE-DICTIONARY))
- The parser splits names into words: `O'Brien` → `'o' 'brien'`, `May-Jones` → `'may-jones' 'may' 'jones'`.
  ([12.5. Parsers](https://www.postgresql.org/docs/current/textsearch-parsers.html))
- The GIN index stores, for each lexeme, the rows that contain it. That is what `@@` looks up, prefixes included.
  ([12.9. Preferred Index Types](https://www.postgresql.org/docs/current/textsearch-indexes.html))

## `GET /api/search?q=…`

### 0. Build the query text (TypeScript, no SQL)

`websearch_to_tsquery` has no prefix syntax (it reads `jur:*` as the word `jur`). Prefixes need `to_tsquery` and
the `:*` label ([12.3.2. Parsing Queries](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-PARSING-QUERIES)).
But `to_tsquery` fails on bad syntax, so it never gets what the user typed. `prefixQuery()` in `fts.ts` builds the
text instead, keeping websearch's habits:

| Typed             | Query text         | Meaning                                 |
| ----------------- | ------------------ | --------------------------------------- |
| `jur`             | `jur:*`            | a word starting with `jur`              |
| `kri obe`         | `kri:* & obe:*`    | both (words are ANDed)                  |
| `ada or grace`    | `ada:* \| grace:*` | either                                  |
| `kris -smi`       | `kris:* & !smi:*`  | `kris…` but no word starting with `smi` |
| `o'brien`         | `(o:* & brien:*)`  | split where the parser splits           |
| `a:* & (b \| !c)` | `a:* & b:* & c:*`  | typed operators are dropped, words kept |

Only words (letters, accents, digits), `:*` and the operators it adds make it into the text, so it always parses.
It is still sent as a bound parameter. With no words left (`!!!`), the API returns a `hint` without querying.

### 1. Parse the query

```sql
SELECT "query"::text AS tsquery, numnode("query") AS nodes
FROM to_tsquery($1::regconfig, $2) AS "query"
```

- `"query"::text` is what Postgres made of the text, lowercased: `'jur':*`. The API returns it as `query.tsquery`.
- `numnode` counts the query's lexemes and operators. `0` would mean nothing is left to search for. With `simple`
  there are no stop words, so this is only a safety net.
  ([12.4.2. Manipulating Queries](https://www.postgresql.org/docs/current/textsearch-features.html#TEXTSEARCH-MANIPULATE-TSQUERY))

### 2. The page of results

```sql
SELECT users.id, users.name, users.email, ts_rank(users.search_vector, "query")
FROM users CROSS JOIN to_tsquery($1::regconfig, $2) AS "query"
WHERE users.search_vector @@ "query"
ORDER BY ts_rank(users.search_vector, "query") DESC, users.name, users.id
LIMIT $3 OFFSET $4
```

The parsed query is written once, in `FROM`, and referred to by name, as the docs do in
[12.3.3. Ranking Search Results](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-RANKING).

- `@@` is the match operator: true when the vector satisfies the query. It's what the GIN index answers.
  ([12.1.2. Basic Text Matching](https://www.postgresql.org/docs/current/textsearch-intro.html#TEXTSEARCH-MATCHING))
- `ts_rank` scores how often the query's lexemes occur: `Anna Anna Jones` ranks above `Anna Smith` for `anna`.
  Ranks are only comparable within one search. Watch out for NOT: a query with `!` ranks every hit at (about)
  zero, so they all tie, and the order falls back to name.
- Ties are broken by name, then id, so pages are stable.

### 3. The total

```sql
SELECT count(*)
FROM users CROSS JOIN to_tsquery($1::regconfig, $2) AS "query"
WHERE users.search_vector @@ "query"
```

Queries 2 and 3 run in parallel.

## The plan

The query becomes a one-row Function Scan, and the users side is a Bitmap Index Scan on the GIN index, even for a
prefix, with bound parameters and a generic plan. With 500 seeded users (`kri:*`):

```text
Limit (actual time=0.252..0.253 rows=3.00 loops=1)
  ->  Sort
        Sort Key: (ts_rank(u.search_vector, query.query)) DESC, u.name, u.id
        ->  Nested Loop (actual time=0.183..0.188 rows=3.00 loops=1)
              ->  Function Scan on to_tsquery query (rows=1.00 loops=1)
              ->  Bitmap Heap Scan on users u (rows=3.00 loops=1)
                    Recheck Cond: (search_vector @@ query.query)
                    ->  Bitmap Index Scan on users_search_idx (rows=3.00 loops=1)
                          Index Cond: (search_vector @@ query.query)
Execution Time: 0.346 ms
```

Try it in `psql` (`docker compose exec db psql -U postgres -d pgsearch`):

```sql
EXPLAIN ANALYZE
SELECT name, ts_rank(search_vector, query) AS rank
FROM users, to_tsquery('simple', 'kri:*') query
WHERE search_vector @@ query
ORDER BY rank DESC;
```

`test/search.e2e-spec.ts` runs `EXPLAIN` on the exact statement the API reports and checks for the index scan.
