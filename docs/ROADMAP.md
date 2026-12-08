# Roadmap

Work through the tasks **in order**, one task per session and per commit. Check a box (`[x]`) only when the
definition of done in [CLAUDE.md](../CLAUDE.md) is met. If something diverged from the plan, add a short
_Note:_ under the task.

The work comes in two phases:

- **Phase 1, plain CRUD app (M1–M5):** two tables (`users`, `notes`), seed data, a REST API and a CRUD UI. No
  full-text search yet: no `tsvector` columns, no GIN indexes, no search endpoint or page.
- **Phase 2, full-text search (M6–M8):** added on top of the finished CRUD app. **Don't start phase 2 until the
  user says so.**

Reference for everything search-related: https://www.postgresql.org/docs/current/textsearch.html

---

## M0: Repository and infrastructure ✅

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
      (part of 1.2); `GET /api/health` (1.3, no tests yet); a minimal `GET /api/analyze` (part of 7.1); and a web home
      page (parts of 4.1 and 4.2) that shows the DB info and a live `to_tsvector` / `websearch_to_tsquery` playground.
      Those tasks stay unchecked until they are finished, including tests.

---

# Phase 1: plain CRUD app

## M1: API foundation

- [x] **1.1 NestJS bootstrap.** Set up the Nest app with an `/api` prefix, Zod-validated config, a global
      `ZodValidationPipe`, and an exception filter that returns `{ statusCode, message, details? }`.
      _Accept:_ lint, typecheck and test scripts (Jest) exist and pass.
      _Note:_ The `ZodValidationPipe` is applied per parameter, not globally, because each route has its own schema.
      `AllExceptionsFilter` also maps Postgres unique and foreign key violations to 409 and 404. Shared app setup is
      in `configureApp()` (`src/app.setup.ts`). NestJS 12 is ESM-only, so Jest runs on `@swc/jest` with
      `--experimental-vm-modules`.
- [x] **1.2 Drizzle setup.** Install `drizzle-kit`. Add `drizzle.config.ts` (dialect `postgresql`, schema
      `src/db/schema.ts`, out `src/db/migrations`), and the scripts `db:generate` and `db:migrate` (the latter uses
      `migrate()` from `drizzle-orm/node-postgres/migrator`). The existing `DbModule` gets the schema passed in, so
      relational queries work.
      _Accept:_ `db:migrate` runs on an empty DB, and a second run does nothing.
      _Note:_ `db:migrate` is `drizzle-kit migrate`. The e2e setup uses `migrate()` programmatically. The schema is
      empty until 2.2. pnpm 12 blocks install scripts, so `pnpm-workspace.yaml` `allowBuilds` approves exactly
      `esbuild`, `@swc/core` and `@parcel/watcher`.
- [x] **1.3 Health endpoint and e2e harness.** `GET /api/health` returns
      `{ status: "ok", db: { connected, version, database, serverTime } }` (shape in `packages/shared`).
      _Accept:_ an e2e test covers it. Set up the e2e harness here: a `pgsearch_test` database, migrations run before
      the suite, tables truncated between tests.

## M2: Users and notes API

- [x] **2.1 Shared schemas.** In `packages/shared`, add Zod schemas and inferred types for User, Note, the
      create and update payloads, pagination (`limit`, `offset`, `total`), and API errors.
- [x] **2.2 Schema.** Define `users` and `notes` in `schema.ts` as in the README data model, **without** the
      `search_vector` columns: FK with `onDelete: 'cascade'`, unique email, `updated_at` set via `$onUpdate`, a btree
      index on `notes.user_id`, and Drizzle `relations` for users and notes. Run `db:generate` and review the SQL.
      _Accept:_ the generated migration matches the README data model (minus search columns).
      _Note:_ Primary keys default to Postgres 18's built-in `uuidv7()` (time-ordered), not `gen_random_uuid()`.
- [x] **2.3 Users CRUD.** Add `UsersModule`, using the Drizzle query builder or relational queries, with list
      (paginated, newest first, with note count), get (with notes), create, patch and delete. A duplicate email
      returns 409.
      _Accept:_ e2e tests cover every route, including 400, 404 and 409.
- [x] **2.4 Notes CRUD.** Add `NotesModule` with list (`?userId=` filter, paginated, newest first), get, create, patch
      and delete. Creating a note for an unknown user returns 404.
      _Accept:_ e2e tests cover every route.

## M3: Seed data

- [x] **3.1 Seed script.** `pnpm db:seed` truncates the tables and inserts about 50 users and about 2,000 notes with
      Faker, using a **fixed seed** so the data is deterministic. Write notes around a few clear themes (cooking,
      travel, programming, finance, running) in titles, tags and bodies. That makes the CRUD UI look realistic now and
      gives phase 2 interesting search results. Insert in batches.
      _Accept:_ it runs in under about 10 s and is safe to re-run. The README documents the command.
      _Note:_ Scaled up for pagination testing: the default is 500 users and about 30,000 notes (~2 s). `SEED_USERS` and
      `SEED` env vars set the size and seed. The generator (`src/db/seed/dataset.ts`) is a pure function with unit
      tests, and the runner (`run.ts`) is compiled with `tsconfig.scripts.json` into `dist-scripts/` (no TS runner
      dependency). It runs `ANALYZE` after loading.

## M4: Web foundation

- [x] **4.1 Layout and routing.** Root layout with nav (Home, Users), a not-found page, and a TanStack Query client in
      the router context. The home page keeps the DB info card and the `to_tsvector` playground built in M0.
- [x] **4.2 API client and hooks.** Extend the typed `fetch` wrapper in `src/api/` (it already parses responses with
      the shared Zod schemas) with POST, PATCH and DELETE. Add query and mutation hooks for users and notes, all keyed
      through the `queryKeys` factory.
      _Accept:_ Vitest is set up for web. Tests cover the client's error handling (non-2xx, validation errors, network
      failure).

## M5: Users and notes UI ✅

- [x] **5.1 Users page (`/users`).** Show a TanStack Table with name, email, note count and created date, with
      pagination (in URL search params) and a "New user" form (TanStack Form + Zod). An email conflict appears as a
      field error.
- [x] **5.2 User detail (`/users/$userId`).** Show the user's info with an edit form, a delete button with a confirm
      step, their notes list (newest first), and add, edit and delete note forms. Mutations invalidate the right
      queries.
- [x] **5.3 Notes page (`/notes`).** Show all notes in a TanStack Table (title, author, tags, created date) with
      pagination, and a link to each note's user.
- [x] **5.4 States and polish.** Every page has loading, empty and error states. Forms disable while submitting and
      show server errors.
      _Accept:_ Vitest + Testing Library tests for the user form (validation and the 409 field error) and the delete
      confirm.
      _Note:_ 5.1–5.4 landed as one commit (the routes share forms, table and pagination). TanStack Table is pinned
      to v8 (v9 has a new API). The shared package exports the per-field schemas (`userNameSchema`, …) so form
      values type-check against them. Queries don't retry 4xx responses. Compose sets `working_dir` per service so
      `docker compose exec api|web pnpm …` runs that app's scripts.

**Phase 1 checkpoint:** after `docker compose down -v`, `docker compose up --build`, `db:migrate` and `db:seed`, you
can browse, create, edit and delete users and notes in the UI. Stop here and check with the user before starting
phase 2.

---

# Phase 2: full-text search (start only when the user says so)

## M6: Search API

- [x] **6.0 First slice: users by name.** _(added at the user's request: start small and grow)_ `users.search_vector`
      = `to_tsvector('english'::regconfig, name)` with a GIN index (migration `0001_users_name_search`), and
      `GET /api/search?q=` over it with `websearch_to_tsquery` and `ts_rank`, `query.tsquery`, `total`, `hint`,
      `debug.sql` and `debug.tookMs`. On `/users`, a search box above the table (`?q=` in the URL, debounced)
      shows the matches with their rank and the parsed tsquery. 6.1 and 6.2 extend this to the weighted vectors,
      notes and `scope`.
      _Then:_ prefix matching (`jur` finds Jure) with `to_tsquery` and `:*`, the query text built by
      `prefixQuery()` from the words typed, and the name vector switched to `simple` (migration
      `0002_users_name_simple`, hand-edited to `SET EXPRESSION` because drizzle-kit's drop-and-add lost the index).
      _Then:_ fuzzy matching for typos (`emerih` finds Emmerich). Full-text search can't do it, so the user approved
      the `pg_trgm` extension (migration `0003`, custom) with a trigram GIN index on `name` (`0004`). Plain words
      match by `strict_word_similarity` ≥ 0.3 (`<<%`, threshold set per transaction), after full-text hits.
      _Note:_ `debug.sql` is `[{ text, params }]`. The tsquery is written once, in FROM (as a cross join named
      `query`), as in the docs. `EXPLAIN` shows a Bitmap Index Scan with bound parameters.

- [ ] **6.1 Search vectors and GIN indexes.** Add a `tsvector` `customType` in `src/db/types.ts`, then the weighted
      `search_vector` columns in `schema.ts` (declared with `generatedAlwaysAs()` and a Drizzle `sql` template) and GIN
      indexes via `index().using('gin', …)`, as in the README. Run `db:generate` and check the SQL. Work out how to put
      `tags text[]` into an immutable expression. Check whether `array_to_string` is accepted; if not, use an
      `IMMUTABLE` SQL wrapper function created in a `--custom` migration that runs first (docs §12.2.2). Document the
      choice. Check that a second `db:generate` produces no diff, so drizzle-kit isn't fighting the generated column.
      _Accept:_ inserting or updating a note updates its vector, and `EXPLAIN ANALYZE` of a `@@` query on the seeded
      data shows a Bitmap Index Scan on the GIN index (with `enable_seqscan = off` if the table is too small).
- [ ] **6.2 Basic search.** Add `SearchModule` with `GET /api/search` and parameters `q`, `scope`, `userId`, `limit`
      and `offset`, using `websearch_to_tsquery('english', …)` and `ts_rank`, ordered by rank. Write these as small
      Drizzle `sql` helpers in `search/fts.ts`. The response includes `query.tsquery` (the parsed query as text),
      totals, `debug.sql` (from `.toSQL()`) and `debug.tookMs`. An empty `q`, or a query that is only stop words (an
      empty tsquery), returns empty results with a hint, not an error.
      _Accept:_ e2e tests with a small fixture dataset assert that a title match outranks a body match (the weights
      work), plus the scope filter, the `userId` filter and stemming (`running` finds `runs`).
- [ ] **6.3 Syntax modes.** Add the `syntax` parameter: `websearch`, `plain` (`plainto_tsquery`), `phrase`
      (`phraseto_tsquery`) and `raw` (`to_tsquery`), with the function chosen from an allowlist. In raw mode, a syntax
      error returns 400 with Postgres's message.
      _Accept:_ e2e tests cover `"quick brown"` phrase vs. non-adjacent words, raw `prog:*` prefix matching,
      `a <2> b` distance, `!` negation, and a raw syntax error giving 400.
- [ ] **6.4 Ranking options.** Add `rank=ts_rank|ts_rank_cd` and a normalization flag (for example `0` or `32`,
      docs §12.3.3). Pass the weights array explicitly, so it shows up in the SQL.
      _Accept:_ e2e tests show that ordering can differ between the two functions on a crafted fixture.
- [ ] **6.5 Headlines.** Return a `headline` per result from `ts_headline` with `StartSel=<mark>`, `StopSel=</mark>`
      and `MaxFragments=2`, computed only on the returned page (an outer query over the ranked, limited subquery).
      _Accept:_ an e2e test asserts the matched word sits inside `<mark>`. The SQL shows `ts_headline` outside the
      ranking subquery.
- [ ] **6.6 Explain.** With `explain=true`, also run `EXPLAIN (ANALYZE, FORMAT TEXT)` on the search query and return
      it as `debug.plan`.
- [ ] **6.7 Search README.** Finish `apps/api/src/search/README.md`: every query, what each piece does, and links to
      the docs sections. Add a "Demo queries" section to the main README with about 6 queries, one per feature, that
      work on the seed data.

## M7: Analyzer and words API

- [ ] **7.1 Analyze endpoint.** Extend the M0 `GET /api/analyze?text=&q=&config=english|simple` so it also returns
      the `ts_debug` rows for `text` (token, alias, dictionaries, lexemes), and the `tsquery` and `querytree` for `q`
      under each syntax mode. The config comes from an allowlist.
      _Accept:_ e2e tests for a stop word, a stemmed word and each syntax mode.
- [ ] **7.2 Words endpoint.** `GET /api/words?limit=50&weights=ABCD` returns the top lexemes from
      `ts_stat('SELECT search_vector FROM notes')` with `ndoc` and `nentry`.

## M8: Search and learning UI

- [ ] **8.1 Search page (`/search`).** Show a query box (debounced), syntax, scope and rank selectors, and an
      optional user filter. All state lives in URL search params. A small cheat-sheet shows the syntax for the chosen
      mode. Add "Search" to the nav.
- [ ] **8.2 Results.** Show results grouped by users and notes, each with its rank, safely rendered `<mark>`
      headlines, and a link to the user. Paginate with offset.
- [ ] **8.3 Debug panel.** Add a collapsible panel showing the parsed `tsquery`, the SQL (monospace and readable),
      `tookMs`, and a "Show plan" toggle for the `EXPLAIN ANALYZE` output. This is what makes it a showcase, so make it
      look good.
- [ ] **8.4 Analyzer page (`/analyze`).** Add a text area and a config selector. Show the `ts_debug` table (with
      stop words visibly marked) and the resulting `tsvector`. A query input shows its `tsquery` under each syntax mode
      side by side. This replaces the playground card on the home page.
- [ ] **8.5 Words page (`/words`).** Show the top lexemes as a table, or a simple bar list, with `ndoc` and `nentry`.
      Clicking a word opens a search for it.
- [ ] **8.6 Demo queries.** Add clickable example queries on the empty search page (the same ones as in the README).

## M9: Polish and extras (optional, ask the user before starting)

- [ ] **9.1 Config comparison.** Add a toggle that searches with the `simple` configuration, computed on the fly
      (no index), next to the indexed `english` search. This shows the effect of stemming and stop words, and the
      seq-scan cost.
- [ ] **9.2 Custom configuration.** Add a migration that creates a custom text search configuration (for example
      with a synonym or thesaurus dictionary, docs §12.6). This needs a dictionary file mounted into the db container.
- [ ] **9.3 Faceting by tags.** Show tag counts for the current result set, and filter by clicking a tag.
- [ ] **9.4 Playwright e2e.** Add a `e2e` compose service that runs Playwright against web and api with seeded data,
      covering: create a user, add a note, find it via search.
- [ ] **9.5 Production compose profile.** Add multi-stage Dockerfiles, a static web build served by nginx, and a
      `docker compose --profile prod up`.
