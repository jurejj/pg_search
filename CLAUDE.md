# Instructions for AI agents

You are working on **Postgres full-text search showcase**: a web app for entering users and notes and searching them
with **core PostgreSQL full-text search** (`tsvector`, `tsquery`, GIN, `ts_rank`, `ts_headline`), plus one
extension the user approved, `pg_trgm`, for typo-tolerant name matching. It uses no search engines. Read [README.md](README.md) for the product, architecture, data
model and API. This file says **how to work** on it.

## Start of every session

1. Read `README.md` and `docs/ROADMAP.md`.
2. Run `git log --oneline -20` and `git status` to see what previous agents did.
3. Pick the **first unchecked task** in `docs/ROADMAP.md`, unless the user names a different one. In phase 2
   (search), each milestone starts only when the user asks for it; the user steers it in small steps. Work on that
   task only. Don't drift into later milestones.
4. If the task is unclear or conflicts with the README, ask the user. Don't guess at product decisions.

## End of every task (definition of done)

A task is done only when **all** of these hold:

- [ ] Its acceptance criteria in `docs/ROADMAP.md` are met.
- [ ] `docker compose up --build` starts cleanly from scratch, after `docker compose down -v`, for any task that
      touches Docker, deps or migrations.
- [ ] Lint, typecheck and tests pass in every app you touched (commands below).
- [ ] New behaviour has tests. API endpoints get an e2e test. Search queries get an e2e test against the real DB.
- [ ] The task is checked off in `docs/ROADMAP.md`, with a one-line note if anything diverged from the plan.
- [ ] `README.md` is updated if commands, endpoints, env vars or the layout changed.
- [ ] One focused commit: `<area>: <imperative summary>` (for example `api: add GIN index on notes search_vector`).
      Commit only when the user has allowed commits in this session.

If a check fails and you can't fix it, stop and report what failed, with the output. Never mark the task done.

## Golden rules

1. **Services run in Docker Compose. Host tooling comes only from mise, verified.** db, api and web always run via
   `docker compose`, and so do pnpm commands (`docker compose exec api pnpm …`). On the host, tools come only from
   the project's `mise.toml` (Node, pnpm), installed by the user with their own `mise install`. **Never change the
   user's machine**: no `brew`, `npm i -g`, `corepack`, `mise install`, `mise trust` or curl-pipe installers, no
   writes outside the project folder, and never skip or work around signature or checksum verification. If a tool
   is missing, add it to `mise.toml` and tell the user.
   mise needs to be **2026.12.5 or newer**: 2026.11.7 couldn't verify pnpm's signature (sigstore) and failed.
   Run host commands as `mise exec -- pnpm …`, but only read-only ones (lint, typecheck, test) or ones the user
   asked for: `pnpm install` writes to the user's pnpm store outside the project. Careful: pnpm 12 **installs
   automatically** before `pnpm exec` / `pnpm run` when the lockfile changed. So after any dependency change, run
   every pnpm command in the containers until the user has run `mise exec -- pnpm install` themselves.
   Containers keep their own `node_modules` in Docker volumes, so host and container installs never clash.
   Keep the Node and pnpm versions identical in `mise.toml`, `docker/node-dev.Dockerfile` and `packageManager` in
   `package.json`.
2. **Core Postgres, plus `pg_trgm` only.** The point of the project is to show what built-in full-text search can
   do. The one exception is `pg_trgm` (ships with Postgres), which the user approved for fuzzy matching, because
   full-text search can't match typos. Keep it visibly separate from full-text search, and label its results as
   fuzzy. Don't add other Postgres extensions (`unaccent`, `fuzzystrmatch`, ParadeDB, pgvector, …) or external
   search engines. Drizzle is the only ORM. Don't add another ORM or query builder. If a feature seems to need one,
   stop and ask the user.
3. **Search SQL lives only in `apps/api/src/search/` (and `analyze/`).** Code elsewhere never calls `to_tsquery`,
   `ts_rank` and the like. Every query in that folder is documented in `apps/api/src/search/README.md`, with a link
   to the relevant page of https://www.postgresql.org/docs/current/textsearch.html.
4. **Never interpolate user input into SQL.** Use the Drizzle query builder, or Drizzle's `sql\`…${value}…\``template, which binds values as parameters. Never pass request data to`sql.raw()`or`sql.identifier()`. Values
that can't be parameters, such as the text search configuration, the tsquery function, the rank function or the
`ORDER BY` column, are picked from a hard-coded allowlist and only then turned into SQL. Configurations are cast
explicitly (`${config}::regconfig`).
5. **Check the SQL against the docs and in `psql`.** Before writing a search query, read the relevant section of the
   Postgres docs for the pinned major version, and run the query in `psql`. For anything that should use the GIN
   index, confirm it with `EXPLAIN ANALYZE`, and put that output in the PR or commit description.
6. **The Drizzle schema is the source of truth, and migrations are append-only.** Change
   `apps/api/src/db/schema.ts`, then run `pnpm db:generate` (drizzle-kit) and commit the generated SQL and
   `meta/` snapshot together. Read the generated SQL before you commit it. Never edit a committed migration. For
   SQL that drizzle-kit can't express, create an empty migration with `drizzle-kit generate --custom` and write the
   SQL by hand. Drizzle has no down migrations: undo something with a new forward migration, and reset locally with
   `docker compose down -v`.
7. **Shared contracts live in `packages/shared`.** Request and response shapes are Zod schemas there. The API
   validates with them, and the web infers its types from them. Don't redeclare these types in either app.
8. **No real personal data.** Seed and test data come from Faker or obvious placeholders (`alice@example.com`).
   Never commit real names, emails or other PII, and never log request bodies.
9. **No new frameworks or libraries without asking.** The allowed runtime libraries are NestJS, Drizzle
   (`drizzle-orm`, `drizzle-kit`) on `pg`, Zod, React, the TanStack libraries and Tailwind, plus Faker (seed only) and the test tools named below. Anything else needs
   the user's OK first.
10. **Pin versions.** Pin Docker images to a specific tag, never `latest`. Commit `pnpm-lock.yaml`.

## Stack and conventions

### General

- TypeScript `strict: true` everywhere. No `any` without a comment explaining why.
- pnpm workspaces: `apps/api`, `apps/web`, `packages/shared`. Node LTS image, the same version for every service.
- ESLint and Prettier with a shared root config. Run Prettier before committing.
- Env vars are documented in `.env.example`. The API validates them with Zod at startup and fails fast.

### Backend (`apps/api`, NestJS)

- One Nest module per feature: `users`, `notes`, `search`, `analyze`, `health`, plus a global `db` module.
- The `db` module provides a Drizzle instance (`drizzle-orm/node-postgres` over a `pg` `Pool`) under a `DRIZZLE`
  injection token. The schema lives in `src/db/schema.ts`, and row types come from it (`typeof users.$inferSelect`).
  Don't hand-write row types.
- CRUD (users, notes) uses the Drizzle query builder. Full-text search uses the query builder plus `sql\`\``fragments for`@@`, `to_tsquery`and friends,`ts_rank`and`ts_headline`. Keep those fragments as small, named
helpers in `search/fts.ts`, so the SQL reads like the Postgres docs.
- `tsvector` is a Drizzle `customType`. The `search_vector` columns are declared with `.generatedAlwaysAs(sql\`…\`)`,
and the GIN indexes with `index(...).using('gin', …)` in the schema, so drizzle-kit keeps them in its snapshot.
- Migrations: `pnpm db:generate` (`drizzle-kit generate`) writes them to `src/db/migrations/`, and `pnpm db:migrate`
  (`drizzle-kit migrate`) applies them. The e2e global setup applies the same folder to the test database with
  `migrate()` from `drizzle-orm/node-postgres/migrator`.
- For `debug.sql`, use the query's `.toSQL()` (SQL text plus params) and time the execution around it.
- Every route is under the `/api` global prefix.
- Validate input per parameter with `new ZodValidationPipe(schema)` (on `@Body`, `@Query` or `@Param`), using the
  schemas from `packages/shared`.
- Throw Nest HTTP exceptions (`NotFoundException` and so on) for expected failures.
- `GET /api/search` returns `query.tsquery`, `debug.sql`, `debug.tookMs` and, when `explain=true`, `debug.plan`.
  These are part of the showcase, not just debug output.
- Run `ts_headline` only on the page of results you return (in an outer query over the ranked, limited subquery).
  It is slow and can't use the index.
- A `tsquery` syntax error in `raw` mode returns 400 with Postgres's message, not 500.
- Tests use Jest with `@swc/jest`, which keeps decorator metadata. NestJS 12 ships as ESM only, so the test scripts
  run Jest with `--experimental-vm-modules`. Always use `pnpm test` / `pnpm test:e2e`, never bare `jest`.
- Unit tests sit next to the code (`*.spec.ts`). E2E tests live in `test/*.e2e-spec.ts` and run against a separate
  database, `pgsearch_test`, on the compose DB server. `test/global-setup.ts` creates and migrates it.
  `test/app.ts` has `createTestApp()`, which boots `AppModule` with the same `configureApp()` as `main.ts`, and
  `resetDatabase(app)`, which truncates all tables (call it in `beforeEach`). It refuses to run on any other
  database.
- Errors: `AllExceptionsFilter` (registered in `configureApp`) returns `{ statusCode, message, details? }` for every
  error. It also maps Postgres `23505` (unique violation) to 409 and `23503` (foreign key violation) to 404, so
  services don't need to catch those.

### Frontend (`apps/web`, React)

- Vite, React, TanStack Router (file-based routes in `src/routes`, generated route tree).
- TanStack Query for all server state, with query keys from a single `queryKeys` factory. Mutations invalidate the
  relevant keys.
- TanStack Form for forms, validated with the shared Zod schemas.
- TanStack Table for tabular lists.
- Search state (`q`, `syntax`, `scope`, `rank`, `userId`, `page`) lives in the **URL search params**, validated with the
  route's `validateSearch`, so every search is linkable. Debounce typing by about 300 ms.
- Tailwind CSS. No component library unless the user asks for one. Keep the UI clean and readable: it's a demo.
- Render highlights safely. The API marks matches with `<mark>`. Sanitize, or render only `<mark>` tags, and never
  pass raw HTML to `dangerouslySetInnerHTML` unsanitized.
- Tests use Vitest and Testing Library for components and hooks, with `fetch` mocked.

## Commands

```bash
docker compose up --build -d
docker compose logs -f api
docker compose exec api pnpm db:generate       # drizzle-kit: new migration from schema.ts changes
docker compose exec api pnpm db:migrate        # apply migrations
docker compose exec api pnpm db:seed           # reset + load fake data
docker compose exec api pnpm lint
docker compose exec api pnpm typecheck
docker compose exec api pnpm test
docker compose exec api pnpm test:e2e
docker compose exec web pnpm lint
docker compose exec web pnpm typecheck
docker compose exec web pnpm test
docker compose exec db psql -U postgres -d pgsearch
docker compose down -v                         # full reset
```

When a task adds or renames a script, update this list and the README in the same commit.

## Things not to do

- Don't swap out the stack (NestJS, Drizzle, React, TanStack, core Postgres) without asking the user.
- Don't add auth, multi-tenancy or deployment config unless a roadmap task asks for it.
- Don't use `LIKE`/`ILIKE` or regex as a search fallback. If full-text search can't do something, the showcase
  should show that honestly.
- Don't disable, skip or loosen tests or lint rules to get green. Fix the cause.
- Don't commit `.env`, `node_modules`, build output or database dumps.
