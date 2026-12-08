# Roadmap

Work through the tasks **in order**, one task per session and per commit. Check a box (`[x]`) only when the
definition of done in [CLAUDE.md](../CLAUDE.md) is met. If something diverged from the plan, add a short
_Note:_ under the task.

Reference for everything search-related: https://www.postgresql.org/docs/current/textsearch.html

---

## M0: Repository and infrastructure

- [x] **0.1 Monorepo skeleton.** Set up a pnpm workspace with `apps/api`, `apps/web` and `packages/shared`, a root
      `package.json`, a shared `tsconfig.base.json`, ESLint and Prettier configs, `.editorconfig` and `.env.example`.
      _Accept:_ `docker compose run --rm api pnpm install` succeeds, and `pnpm-lock.yaml` is committed.
      _Note:_ Host tooling is pinned in `mise.toml` (Node 24.23.0, pnpm 12.26.0). TypeScript is pinned to `~6.0`
      because typescript-eslint and the Nest CLI don't support TS 7 yet. A one-off `deps` compose service runs
      `pnpm install` and builds `packages/shared` before api and web start.
- [x] **0.2 Database service.** Add a `db` service to `docker-compose.yml` from the official `postgres` image, pinned
      to a specific 18.x tag (record it in the README), with a named volume, a healthcheck and env from `.env`. Add no
      extensions.
      _Accept:_ `docker compose up db` comes up healthy, and in `psql`, `SELECT to_tsvector('english', 'running foxes');`
      returns `'fox':2 'run':1`.
      _Note:_ Uses `postgres:18.7-alpine`. The volume is mounted at `/var/lib/postgresql`, the layout Postgres 18
      images expect.
- [x] **0.3 API and web services.** Add dev Dockerfiles (Node LTS, pnpm via corepack) for `api` and `web`, with
      bind-mounted source, `node_modules` in named volumes, and hot reload. `api` waits on the `db` healthcheck. The
      Vite server listens on `0.0.0.0:5173` and proxies `/api` to `http://api:3000`.
      _Accept:_ `docker compose up --build` starts all three services, and editing a file reloads api and web.
      _Note:_ One shared dev image (`docker/node-dev.Dockerfile`) serves api and web. To show real data at the end of
      M0, thin slices were pulled forward: a Nest bootstrap with an `/api` prefix, Zod env config and a
      `ZodValidationPipe` (part of 1.1); a `DbModule` with Drizzle over `pg`, without drizzle-kit or migrations
      (part of 1.2); `GET /api/health` (1.3, no tests yet); a minimal `GET /api/analyze` (part of 4.1); and a web home
      page (parts of 5.1 and 5.2) that shows the DB info and a live `to_tsvector` / `websearch_to_tsquery` playground.
      Those tasks stay unchecked until they are finished, including tests.

## M1: API foundation

- [ ] **1.1 NestJS bootstrap.** Set up the Nest app with an `/api` prefix, Zod-validated config, a global
      `ZodValidationPipe`, and an exception filter that returns `{ statusCode, message, details? }`.
      _Accept:_ lint, typecheck and test scripts exist and pass.
- [ ] **1.2 Drizzle setup.** Install `drizzle-orm` and `drizzle-kit`. Add `drizzle.config.ts` (dialect `postgresql`,
      schema `src/db/schema.ts`, out `src/db/migrations`), a global `DbModule` that provides the Drizzle instance over
      a `pg` Pool, and the scripts `db:generate` and `db:migrate` (the latter uses `migrate()` from
      `drizzle-orm/node-postgres/migrator`). Add a `tsvector` `customType` in `src/db/types.ts`.
      _Accept:_ `db:migrate` runs on an empty DB, and a second run does nothing.
- [ ] **1.3 Health endpoint.** `GET /api/health` returns `{ status: "ok", db: { connected, version, database, serverTime } }` (shape in `packages/shared`).
      _Accept:_ an e2e test covers it. Set up the e2e harness here: a `pgsearch_test` database, migrations run before
      the suite, tables truncated between tests.

## M2: Users and notes

- [ ] **2.1 Shared schemas.** In `packages/shared`, add Zod schemas and inferred types for User, Note, the
      create and update payloads, pagination, and API errors.
- [ ] **2.2 Schema.** Define `users` and `notes` in `schema.ts` (without search columns yet): FK with
      `onDelete: 'cascade'`, unique email, `updated_at` set via `$onUpdate`, a btree index on `notes.user_id`, and
      Drizzle `relations` for users and notes. Run `db:generate` and review the SQL.
      _Accept:_ the generated migration matches the README data model.
- [ ] **2.3 Users CRUD.** Add `UsersModule`, using the Drizzle query builder or relational queries, with list
      (paginated, newest first, with note count), get (with notes),
      create, patch and delete. A duplicate email returns 409.
      _Accept:_ e2e tests cover every route, including 400, 404 and 409.
- [ ] **2.4 Notes CRUD.** Add `NotesModule` with list (`?userId=` filter, paginated), create, patch and delete.
      Creating a note for an unknown user returns 404.
      _Accept:_ e2e tests cover every route.

## M3: Search (the core of the showcase)

- [ ] **3.1 Search vectors and GIN indexes.** Add the weighted `search_vector` columns to `schema.ts`, using the
      `tsvector` custom type with `.generatedAlwaysAs(sql\`…\`)`, and GIN indexes via `index().using('gin', …)`, as in
the README. Then `db:generate`and check the SQL. Work out how to put`tags text[]`into an immutable expression
(check whether`array_to_string`is accepted. If not, use an`IMMUTABLE`SQL wrapper function created in a`--custom`migration that runs first, per docs §12.2.2), and document the choice. Check that a second`db:generate`produces no diff, so drizzle-kit isn't fighting the generated column.
_Accept:_ inserting or updating a note updates its vector, and`EXPLAIN ANALYZE`of a`@@`query on seeded-size
data shows a Bitmap Index Scan on the GIN index (with`enable_seqscan = off` if the table is too small).
- [ ] **3.2 Basic search.** Add `SearchModule` with `GET /api/search` and parameters `q`, `scope`, `userId`, `limit`
      and `offset`, using `websearch_to_tsquery('english', …)` and `ts_rank` (Drizzle `sql\`\``helpers in`search/fts.ts`), ordered by rank. `debug.sql`comes from`.toSQL()`. The response includes
`query.tsquery`(the parsed query as text), totals,`debug.sql`and`debug.tookMs`. An empty `q`, or a query that
is only stop words (an empty tsquery), returns empty results with a hint, not an error.
_Accept:_ e2e tests with a small fixture dataset assert that a title match outranks a body match (the weights
work), plus the scope filter, the `userId` filter and stemming (`running`finds`runs`).
- [ ] **3.3 Syntax modes.** Add the `syntax` parameter: `websearch`, `plain` (`plainto_tsquery`), `phrase`
      (`phraseto_tsquery`) and `raw` (`to_tsquery`), with the function chosen from an allowlist. In raw mode, a syntax
      error returns 400 with Postgres's message.
      _Accept:_ e2e tests cover `"quick brown"` phrase vs. non-adjacent words, raw `prog:*` prefix matching,
      `a <2> b` distance, `!` negation, and a raw syntax error giving 400.
- [ ] **3.4 Ranking options.** Add `rank=ts_rank|ts_rank_cd` and a normalization flag (for example `0` or `32`,
      docs §12.3.3). Pass the weights array explicitly, so it shows up in the SQL.
      _Accept:_ e2e tests show that ordering can differ between the two functions on a crafted fixture.
- [ ] **3.5 Headlines.** Return a `headline` per result from `ts_headline` with `StartSel=<mark>`, `StopSel=</mark>`
      and `MaxFragments=2`, computed only on the returned page (an outer query over the ranked, limited subquery).
      _Accept:_ an e2e test asserts the matched word sits inside `<mark>`. The SQL shows `ts_headline` outside the
      ranking subquery.
- [ ] **3.6 Explain.** With `explain=true`, also run `EXPLAIN (ANALYZE, FORMAT TEXT)` on the search query and return
      it as `debug.plan`.
- [ ] **3.7 Search README.** Finish `apps/api/src/search/README.md`: every query, what each piece does, and links to
      the docs sections.

## M4: Analyzer, words and seed data

- [ ] **4.1 Analyze endpoint.** `GET /api/analyze?text=&q=&config=english|simple` returns the `ts_debug` rows for
      `text` (token, alias, dictionaries, lexemes), plus `to_tsvector` for `text`, and the `tsquery` and `querytree` for
      `q` under each syntax mode. The config comes from an allowlist.
- [ ] **4.2 Words endpoint.** `GET /api/words?limit=50&weights=ABCD` returns the top lexemes from
      `ts_stat('SELECT search_vector FROM notes')` with `ndoc` and `nentry`.
- [ ] **4.3 Seed script.** `pnpm db:seed` truncates the tables and inserts about 50 users and about 2,000 notes with
      Faker, using a **fixed seed** so the data is deterministic. Notes should cover a few clear themes (cooking,
      travel, programming, finance, running) in titles, tags and bodies, so that weights, phrases, prefixes and
      negation give visibly different results. Insert in batches.
      _Accept:_ it runs in under about 10 s and is safe to re-run. The README gets a "Demo queries" section with about
      6 queries, one per feature.

## M5: Web foundation

- [ ] **5.1 Vite and React scaffold.** Set up TanStack Router (file-based, with the router plugin), a TanStack Query
      client, Tailwind, a root layout with nav (Search, Users, Analyzer, Words), and a not-found page.
- [ ] **5.2 API client.** Add a typed `fetch` wrapper in `src/api/` that parses responses with the shared Zod
      schemas, a `queryKeys` factory, and query and mutation hooks for every endpoint.
      _Accept:_ Vitest tests for the client's error handling.

## M6: Users and notes UI

- [ ] **6.1 Users page (`/users`).** Show a TanStack Table with name, email, note count and created date, with
      pagination and a "New user" form (TanStack Form + Zod). An email conflict appears as a field error.
- [ ] **6.2 User detail (`/users/$userId`).** Show the user's info with an edit form, a delete button with a
      confirm step, their notes list, and add, edit and delete note forms. Mutations invalidate the right queries.
- [ ] **6.3 States.** Every page has loading, empty and error states.

## M7: Search and learning UI

- [ ] **7.1 Search page (`/`).** Show a query box (debounced), syntax, scope and rank selectors, and an optional user
      filter. All state lives in URL search params. A small cheat-sheet shows the syntax for the chosen mode.
- [ ] **7.2 Results.** Show results grouped by users and notes, each with its rank, safely rendered `<mark>`
      headlines, and a link to the user. Paginate with offset.
- [ ] **7.3 Debug panel.** Add a collapsible panel showing the parsed `tsquery`, the SQL (monospace and readable),
      `tookMs`, and a "Show plan" toggle for the `EXPLAIN ANALYZE` output. This is what makes it a showcase, so make it
      look good.
- [ ] **7.4 Analyzer page (`/analyze`).** Add a text area and a config selector. Show the `ts_debug` table (with
      stop words visibly marked) and the resulting `tsvector`. A query input shows its `tsquery` under each syntax mode
      side by side.
- [ ] **7.5 Words page (`/words`).** Show the top lexemes as a table, or a simple bar list, with `ndoc` and `nentry`.
      Clicking a word opens a search for it.
- [ ] **7.6 Demo queries.** Add clickable example queries on the empty search page (the same ones as in the README).

## M8: Polish and extras (optional, ask the user before starting)

- [ ] **8.1 Config comparison.** Add a toggle that searches with the `simple` configuration, computed on the fly
      (no index), next to the indexed `english` search. This shows the effect of stemming and stop words, and the
      seq-scan cost.
- [ ] **8.2 Custom configuration.** Add a migration that creates a custom text search configuration (for example
      with a synonym or thesaurus dictionary, docs §12.6). This needs a dictionary file mounted into the db container.
- [ ] **8.3 Faceting by tags.** Show tag counts for the current result set, and filter by clicking a tag.
- [ ] **8.4 Playwright e2e.** Add a `e2e` compose service that runs Playwright against web and api with seeded data,
      covering: create a user, add a note, find it via search.
- [ ] **8.5 Production compose profile.** Add multi-stage Dockerfiles, a static web build served by nginx, and a
      `docker compose --profile prod up`.
