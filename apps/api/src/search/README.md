# Search SQL

Every search query the API runs lives in this folder, and each one is described here. The helpers in
[`fts.ts`](fts.ts) are named after the Postgres functions they wrap, so the Drizzle code reads like the
[Postgres text search docs](https://www.postgresql.org/docs/current/textsearch.html).

**Current scope:** search **by user name only**, matching the **beginning of each word** (`jur` finds Jure), with
the `simple` configuration and `ts_rank`, plus **fuzzy matching** for typos (`emerih` finds Emmerich) with the
`pg_trgm` extension. Two endpoints use exactly the same name matching:

- `GET /api/search`: the users whose name matches.
- `GET /api/search/notes`: the notes whose **author's** name matches (notes joined to users). Note titles, bodies
  and tags aren't searched.

Other fields, note content, syntax modes, rank options and headlines come later (see `docs/ROADMAP.md`, M7–M8).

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

### 2. Set the fuzzy threshold (plain words only)

```sql
SELECT set_config('pg_trgm.strict_word_similarity_threshold', '0.3', true)
```

The `<<%` operator (below) has no threshold argument; it reads this setting. `true` makes it local to the
transaction, so queries 3 and 4 run in that transaction and other connections keep the default (0.5). See
[Fuzzy matching](#fuzzy-matching-pg_trgm) for why 0.3. Skipped when the search has no fuzzy part.

### 3. The page of results

```sql
SELECT users.id, users.name, users.email,
       users.search_vector @@ "query",                    -- matched by full text?
       ts_rank(users.search_vector, "query"),
       strict_word_similarity($1, users.name)              -- $1 = 'emerih' (NULL without a fuzzy part)
FROM users CROSS JOIN to_tsquery($2::regconfig, $3) AS "query"
WHERE users.search_vector @@ "query" OR $4 <<% users.name  -- OR fuzzy, for plain words only
ORDER BY users.search_vector @@ "query" DESC,              -- full-text matches first,
         ts_rank(users.search_vector, "query") DESC,       -- best first,
         strict_word_similarity($5, users.name) DESC,      -- then fuzzy ones, most similar first
         users.name, users.id
LIMIT $6 OFFSET $7
```

The parsed query is written once, in `FROM`, and referred to by name, as the docs do in
[12.3.3. Ranking Search Results](https://www.postgresql.org/docs/current/textsearch-controls.html#TEXTSEARCH-RANKING).

- `@@` is the match operator: true when the vector satisfies the query. It's what the GIN index answers.
  ([12.1.2. Basic Text Matching](https://www.postgresql.org/docs/current/textsearch-intro.html#TEXTSEARCH-MATCHING))
- `ts_rank` scores how often the query's lexemes occur: `Anna Anna Jones` ranks above `Anna Smith` for `anna`.
  Ranks are only comparable within one search. Watch out for NOT: a query with `!` ranks every hit at (about)
  zero, so they all tie, and the order falls back to name.
- `ts_rank` and similarity measure different things, so they aren't mixed into one score: full-text matches
  always come first, and each hit says how it matched (`match: fulltext | fuzzy`).
- Ties are broken by name, then id, so pages are stable.

### 4. The total

```sql
SELECT count(*)
FROM users CROSS JOIN to_tsquery($1::regconfig, $2) AS "query"
WHERE users.search_vector @@ "query" OR $3 <<% users.name
```

## `GET /api/search/notes?q=…`

Steps 0–2 are the same as above: `SearchService.prepare()` builds the query and the conditions on `users` once,
and both searches use them. Only the FROM, the ORDER BY and the result shape differ.

### 3. The page of results

```sql
SELECT notes.*, users.id, users.name,
       users.search_vector @@ "query",                    -- how the author's name matched,
       ts_rank(users.search_vector, "query"),             -- exactly as in the user search
       strict_word_similarity($1, users.name)
FROM notes
     INNER JOIN users ON users.id = notes.user_id         -- each note's author
     CROSS JOIN to_tsquery($2::regconfig, $3) AS "query"
WHERE users.search_vector @@ "query" OR $4 <<% users.name -- the same conditions on users
ORDER BY users.search_vector @@ "query" DESC,             -- author order, as in the user search,
         ts_rank(users.search_vector, "query") DESC,
         strict_word_similarity($5, users.name) DESC,
         users.name, users.id,
         notes.created_at DESC, notes.id DESC             -- then newest note first
LIMIT $6 OFFSET $7
```

- The `WHERE` only looks at `users`, so the authors found are exactly the users `GET /api/search` returns, in the
  same order (an e2e test checks this). Users without notes drop out in the join.
- `match`, `rank` and `similarity` on each note describe its **author's** name, so all of one author's notes share
  them.

### 4. The total

```sql
SELECT count(*)
FROM notes INNER JOIN users ON users.id = notes.user_id CROSS JOIN to_tsquery($1::regconfig, $2) AS "query"
WHERE users.search_vector @@ "query" OR $3 <<% users.name
```

It counts notes, not authors.

### The plan

Postgres first finds the matching users, then each one's notes through `notes_user_id_idx` (a nested loop). With
sequential and plain index scans turned off, for `emerih` (2 authors, 147 notes):

```text
Limit (actual time=0.286..0.288 rows=20.00 loops=1)
  ->  Sort (Sort Method: top-N heapsort)
        ->  Nested Loop (actual time=0.092..0.190 rows=147.00 loops=1)
              ->  Bitmap Heap Scan on users (rows=2.00 loops=1)
                    Recheck Cond: ((search_vector @@ '''emerih'':*'::tsquery) OR ('emerih'::text <<% name))
                    ->  BitmapOr
                          ->  Bitmap Index Scan on users_search_idx (rows=0.00)
                          ->  Bitmap Index Scan on users_name_trgm_idx (rows=2.00)
              ->  Bitmap Heap Scan on notes (rows=73.50 loops=2)
                    Recheck Cond: (user_id = users.id)
                    ->  Bitmap Index Scan on notes_user_id_idx (rows=73.50 loops=2)
Execution Time: 0.397 ms
```

Left to itself with 500 users, the planner checks every user's name (a Seq Scan, as in the user search) and still
uses `notes_user_id_idx` for the notes: 2.6 ms. `test/search-notes.e2e-spec.ts` checks the indexed plan.

## Fuzzy matching (pg_trgm)

Full-text search compares whole lexemes (or prefixes), so a typo matches nothing: `'emerih':*` is not a prefix of
`'emmerich'`. Postgres has no fuzzy matching in core. The project uses one extension for it, with the user's OK:
[`pg_trgm`](https://www.postgresql.org/docs/current/pgtrgm.html), which ships with Postgres (migration `0003`).

- A **trigram** is three consecutive characters of a word, padded with spaces: `show_trgm('emerih')` is
  `{"  e"," em",eme,eri,"ih ",mer,rih}`. Two strings are similar when they share many trigrams.
- `strict_word_similarity(text, name)` compares `text` with the best-matching run of **whole words** in `name`,
  from 0 to 1. `emerih` vs `Jess Emmerich` shares 4 of 12 trigrams: **0.33**.
- `text <<% name` is true when that similarity reaches `pg_trgm.strict_word_similarity_threshold`. Unlike the
  function, the operator can use the trigram GIN index `users_name_trgm_idx` (migration `0004`):
  `CREATE INDEX … USING gin (name gin_trgm_ops)`.
- **Threshold 0.3**, not the default 0.5: two typos in a short name (`emerih`) score only 0.33. On the seed data,
  0.3 finds `obernruner` → Oberbrunner, `hikle` → Hickle, `mckenzy` → McKenzie, with little noise. It does let in
  some weak matches (`emerih` is 0.3 similar to "Emerson"), so fuzzy hits always come after full-text ones.
- Fuzzy matching applies to **plain words of 3+ characters** (`fuzzyText()` in `fts.ts`). Queries with `-word` or
  `or` stay full-text only, because trigram similarity can't express exclusion or alternatives. Shorter input has
  too few trigrams to compare.

## The plan

**Full text only** (a query with an operator, like `kri -smith`): the query becomes a one-row Function Scan, and the
users side is a Bitmap Index Scan on the GIN index, even for a prefix, with bound parameters and a generic plan.
With 500 seeded users (`kri:*`):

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

**Full text or fuzzy** (plain words): Postgres can answer the `OR` with both GIN indexes at once, combining their
bitmaps (`BitmapOr`). With sequential scans turned off, for `emerih`:

```text
Bitmap Heap Scan on users u (actual time=0.058..0.065 rows=2.00 loops=1)
  Recheck Cond: ((search_vector @@ '''emerih'':*'::tsquery) OR ('emerih'::text <<% name))
  ->  BitmapOr
        ->  Bitmap Index Scan on users_search_idx (rows=0.00)
              Index Cond: (search_vector @@ '''emerih'':*'::tsquery)
        ->  Bitmap Index Scan on users_name_trgm_idx (rows=2.00)
              Index Cond: (name %>> 'emerih'::text)
Execution Time: 0.195 ms
```

Left to itself, with 500 users the planner picks a **Seq Scan** instead (1.66 ms here, every name checked). Its
estimate of how many rows `<<%` matches is a generic guess, so it overestimates the index cost on a table this
small. Both are fast at this size; on a bigger table the index plan wins. The e2e test turns sequential scans off
and checks for the `BitmapOr`.

Try it in `psql` (`docker compose exec db psql -U postgres -d pgsearch`):

```sql
EXPLAIN ANALYZE
SELECT name, ts_rank(search_vector, query) AS rank
FROM users, to_tsquery('simple', 'kri:*') query
WHERE search_vector @@ query
ORDER BY rank DESC;
```

For fuzzy matching:

```sql
BEGIN;
SET LOCAL pg_trgm.strict_word_similarity_threshold = 0.3;
SELECT name, strict_word_similarity('emerih', name) AS similarity
FROM users
WHERE 'emerih' <<% name
ORDER BY similarity DESC;
ROLLBACK;
```

`test/search.e2e-spec.ts` runs `EXPLAIN` on the exact statement the API reports and checks for both index scans.
