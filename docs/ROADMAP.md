# Roadmap

Work through the tasks **in order**, one task per session and per commit. Check a box (`[x]`) only when the
definition of done in [CLAUDE.md](../CLAUDE.md) is met. If something diverged from the plan, add a short
_Note:_ under the task.

The work comes in two phases:

- **Phase 1, plain CRUD app (M1–M5):** two tables (`users`, `notes`), seed data, a REST API and a CRUD UI. No
  full-text search yet: no `tsvector` columns, no GIN indexes, no search endpoint or page.
- **Phase 2, full-text search (M6–M10):** added on top of the finished CRUD app, in small steps the user picks.
  It started with users' names only (M6, done). **Each later milestone starts only when the user asks for it.**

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

# Phase 2: full-text search

Phase 2 grows from a small start: search users by name, then widen it. The user picks the next step; don't start a
milestone they haven't asked for. Decisions so far, which later tasks build on:

- **Names use the `simple` configuration** (lowercase only). `english` dropped stop words ("Will") and stemmed names
  ("Jones" → `jone`), and it made prefixes unpredictable. Prose fields (bio, note bodies) will use `english`.
- **The search box matches the beginning of each word.** The API builds `to_tsquery` text with `:*` from the typed
  words (`prefixQuery()`), keeping websearch habits (`-word`, `or`). `websearch_to_tsquery` can't do prefixes.
- **Fuzzy matching uses `pg_trgm`**, the one extension the user approved (CLAUDE.md rule 2). Fuzzy hits are always
  labeled and listed after full-text hits.
- **Response shape:** `query.tsquery`, `query.fuzzy`, results with `match`, `rank` and `similarity`, `total`, a
  `hint` instead of an error for empty input, and `debug.sql` (`[{ text, params }]`) with `debug.tookMs`.

## M6: User name search ✅

- [x] **6.1 Name vector and GIN index.** `users.search_vector` = `to_tsvector('simple'::regconfig, name)`, a stored
      generated column (a `tsvector` `customType` in `src/db/types.ts`), with GIN index `users_search_idx`.
      _Note:_ first built with `english` (`0001`), then switched to `simple` (`0002`). drizzle-kit generated a
      drop-and-add of the column, which silently dropped the index, so `0002` was hand-edited to
      `ALTER COLUMN … SET EXPRESSION`. Check generated SQL for this whenever a generated column changes.
- [x] **6.2 `GET /api/search?q=&limit=&offset=`** over user names: `SearchModule`, helpers in `search/fts.ts`, every
      word a prefix (`to_tsquery` + `:*`), ranked by `ts_rank`. The tsquery is written once in FROM (a cross join
      named `query`), as in the docs. Every query is explained in `apps/api/src/search/README.md`.
      _Note:_ first built with `websearch_to_tsquery` (whole words), then switched to prefixes.
- [x] **6.3 Search box on `/users`.** Above the users table, debounced, with `?q=` in the URL. Results show how they
      matched, their rank and similarity, and the parsed tsquery.
- [x] **6.4 Fuzzy matching (`pg_trgm`).** `0003` enables the extension, `0004` adds the trigram GIN index
      `users_name_trgm_idx`. Plain words of 3+ characters also match by `strict_word_similarity` ≥ 0.3 (`<<%`,
      threshold set per transaction), so `emerih` finds Emmerich.
      _Note:_ at 500 users the planner prefers a Seq Scan; with it disabled, the plan is a `BitmapOr` of both GIN
      indexes (checked in an e2e test).

- [x] **6.5 Notes by author name.** `GET /api/search/notes?q=` finds notes whose author's name matches, with the
      same matching as 6.2–6.4: the conditions on `users` are built once (`SearchService.prepare()`) and the note
      search joins notes to the matching users (`notes.user_id = users.id`). Ordered by author, as in the user search,
      then newest note first. A search box on `/notes`, like the one on `/users`.
      _Note:_ titles, bodies and tags aren't searched; that's 7.3. The users response schema is now
      `userSearchResponseSchema`, next to `noteSearchResponseSchema`.

## M7: More fields and notes

- [ ] **7.1 More user fields.** Extend `users.search_vector` with weights: name (`simple`, A), email (`simple`, A),
      bio (`english`, B), using `setweight` and `coalesce`. Change the expression with `SET EXPRESSION` (see the 6.1
      note). Fuzzy matching stays on the name. Results show which field matched.
      _Accept:_ e2e tests show a name match outranks a bio match, and that stemming works in the bio
      (`running` finds `runs`) but not in names.
- [ ] **7.2 Notes vector and index.** `notes.search_vector`: title (A), tags (B), body (C), `english`, with a GIN
      index. Work out how to put `tags text[]` into an immutable expression: check whether `array_to_string` is
      accepted; if not, use an `IMMUTABLE` SQL wrapper function in a `--custom` migration (docs §12.2.2). Document
      the choice. A second `db:generate` must produce no diff.
      _Accept:_ inserting or updating a note updates its vector; `EXPLAIN ANALYZE` of a `@@` query shows a Bitmap
      Index Scan on the GIN index (with `enable_seqscan = off` if the table is too small).
- [ ] **7.3 Search note content.** Search note titles, bodies and tags (the 7.2 vector), next to the author-name
      search from 6.5, with a `userId` filter. Decide with the user how the two combine on `/notes` and in the API
      (for example a `scope` or `fields` parameter).
      _Accept:_ e2e tests: a title match outranks a body match (the weights work), the scope and `userId` filters.

## M8: Query options

- [ ] **8.1 Syntax modes.** Add `syntax`: `prefix` (today's behaviour, the default), `websearch`, `plain`
      (`plainto_tsquery`), `phrase` (`phraseto_tsquery`) and `raw` (`to_tsquery` on the user's text), with the
      function chosen from an allowlist. In raw mode, a tsquery syntax error returns 400 with Postgres's message.
      _Accept:_ e2e tests cover a phrase vs. non-adjacent words, `a <2> b` distance, `!` negation, and a raw syntax
      error giving 400.
- [ ] **8.2 Ranking options.** Add `rank=ts_rank|ts_rank_cd` and a normalization flag (for example `0` or `32`, docs
      §12.3.3). Pass the weights array explicitly, so it shows up in the SQL.
      _Accept:_ e2e tests show that ordering can differ between the two functions on a crafted fixture.
- [ ] **8.3 Headlines.** Return a `headline` per result from `ts_headline` (`StartSel=<mark>`, `StopSel=</mark>`,
      `MaxFragments=2`), computed only on the returned page, in an outer query over the ranked, limited subquery.
      Most useful for bios and note bodies, so after M7.
      _Accept:_ an e2e test asserts the matched word sits inside `<mark>`; the SQL shows `ts_headline` outside the
      ranking subquery.
- [ ] **8.4 Explain.** With `explain=true`, also run `EXPLAIN (ANALYZE, FORMAT TEXT)` on the search query and return
      it as `debug.plan`.

## M9: Search and learning UI

- [ ] **9.1 Search page (`/search`).** One page for everything: a debounced query box, syntax, scope and rank
      selectors, and an optional user filter, all in URL search params. A small cheat-sheet shows the syntax for the
      chosen mode. Add "Search" to the nav.
- [ ] **9.2 Results.** Grouped by users and notes, each with its match type, rank, safely rendered `<mark>`
      headlines, and a link to the user. Paginated.
- [ ] **9.3 Debug panel.** A collapsible panel with the parsed `tsquery`, the SQL (monospace, readable), `tookMs`,
      and a "Show plan" toggle for `debug.plan`. This is what makes it a showcase, so make it look good.
- [ ] **9.4 Analyzer.** Extend `GET /api/analyze?text=&q=&config=english|simple` with the `ts_debug` rows for `text`
      (token, alias, dictionaries, lexemes), and the `tsquery` and `querytree` for `q` under each syntax mode. Add an
      `/analyze` page: text area, config selector, the `ts_debug` table (stop words marked) and the `tsvector`, and
      the query under each mode side by side. It replaces the playground card on the home page.
      _Accept:_ e2e tests for a stop word, a stemmed word and each syntax mode.
- [ ] **9.5 Words.** `GET /api/words?limit=50` returns the top lexemes from `ts_stat` with `ndoc` and `nentry`, and a
      `/words` page lists them; clicking a word opens a search for it.
- [ ] **9.6 Demo queries.** About 6 example queries, one per feature, that work on the seed data: clickable on the
      empty search page, and listed in a "Demo queries" section of the main README.

## M10: Polish and extras (optional, ask the user before starting)

- [ ] **10.1 Config comparison.** A toggle that searches prose with `simple`, computed on the fly (no index), next to
      the indexed `english` search, to show stemming, stop words and the seq-scan cost.
- [ ] **10.2 Custom configuration.** A migration that creates a custom text search configuration (for example with
      a synonym or thesaurus dictionary, docs §12.6). Needs a dictionary file mounted into the db container.
- [ ] **10.3 Faceting by tags.** Tag counts for the current result set, and filtering by clicking a tag.
- [ ] **10.4 Playwright e2e.** An `e2e` compose service that runs Playwright against web and api with seeded data:
      create a user, add a note, find it via search.
- [ ] **10.5 Production compose profile.** Multi-stage Dockerfiles, a static web build served by nginx, and
      `docker compose --profile prod up`.
