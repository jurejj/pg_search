# Postgres full-text search showcase

A small web app that shows what **plain PostgreSQL full-text search** can do, using the features described in the
[Postgres text search docs](https://www.postgresql.org/docs/current/textsearch.html). It uses no search engines and
one extension: [`pg_trgm`](https://www.postgresql.org/docs/current/pgtrgm.html), which ships with Postgres, for
typo-tolerant ("fuzzy") name matching. Full-text search matches exact words and prefixes only, and the app shows
which results came from which.

You create **users**, attach **notes** to them, and search across both. The app also shows _how_ Postgres handled
the search: the `tsquery` your input became, the rank of each hit, highlighted fragments, the SQL that ran, and its
query plan.

> Status: in development, in two phases. **Phase 1** is a plain CRUD app for users and notes. **Phase 2** adds
> the full-text search described below. See [docs/ROADMAP.md](docs/ROADMAP.md) for what is built and what is next.

---

## What it demonstrates

| Postgres feature                                                            | Where you see it in the app                               |
| --------------------------------------------------------------------------- | --------------------------------------------------------- |
| `tsvector` / `to_tsvector`, stored generated columns                        | Every user and note has a `search_vector` column          |
| Field weights with `setweight` (A/B/C/D)                                    | A title match outranks a body match                       |
| GIN index on `tsvector`                                                     | "Show plan" (`EXPLAIN ANALYZE`) shows a Bitmap Index Scan |
| `websearch_to_tsquery`, `plainto_tsquery`, `phraseto_tsquery`, `to_tsquery` | Search **syntax** selector                                |
| Operators `&`, `\|`, `!`, `<->`, `<N>`, prefix `:*`                         | Raw `to_tsquery` mode, plus example queries               |
| `ts_rank` and `ts_rank_cd`, with normalization flags                        | **Rank** selector, score shown on every result            |
| `ts_headline`                                                               | Highlighted fragments with `<mark>`                       |
| Text search configurations (`english`, `simple`)                            | **Analyzer** page shows stemming and stop words           |
| `ts_debug`, `ts_lexize`, `querytree`                                        | **Analyzer** page: how text and queries are parsed        |
| `ts_stat`                                                                   | **Words** page: most frequent lexemes in the corpus       |
| `pg_trgm` (extension): `strict_word_similarity`, `<<%`, trigram GIN index   | User search: typos still match, labeled **fuzzy**         |

## Features

- **Users**: create, list, edit and delete users (name, email, bio).
- **Notes**: each note belongs to one user (title, body, tags). Create, edit and delete them from the user's page.
- **Search** across users and notes:
  - syntax: `websearch` (default, Google-like: `"exact phrase" -exclude or`), `plain`, `phrase`, `raw`
    (`to_tsquery` operators)
  - scope: all, users only, notes only, or the notes of one user
  - rank function: `ts_rank` or `ts_rank_cd`
  - highlighted fragments from `ts_headline`
  - a **debug panel** with the parsed `tsquery`, the SQL, the time it took, and an optional `EXPLAIN ANALYZE`
- **Analyzer**: paste text, pick a configuration, and see the `ts_debug` output token by token, plus what a query
  turns into.
- **Words**: the top lexemes across all notes (`ts_stat`).
- **Seed data**: one command loads a deterministic fake dataset, so search has something to work with.

## Tech stack

Deliberately small:

| Layer      | Choice                                                                                     |
| ---------- | ------------------------------------------------------------------------------------------ |
| Database   | Official `postgres:18.7-alpine` image. Core features, plus the bundled `pg_trgm` extension |
| Backend    | NestJS (TypeScript) + Drizzle ORM on `pg` (node-postgres), drizzle-kit migrations          |
| Frontend   | React + Vite, TanStack Router, TanStack Query, TanStack Form, TanStack Table               |
| Styling    | Tailwind CSS                                                                               |
| Validation | Zod schemas in a shared package, used by both API and web                                  |
| Tooling    | Docker Compose runs everything; optional host Node 24.23 + pnpm 12.26 via mise (verified)  |
| Tests      | Jest (API unit + e2e against the real DB), Vitest + Testing Library (web)                  |

## Architecture

```
┌──────────────┐   /api/*    ┌──────────────┐    SQL     ┌────────────────────────┐
│  web (Vite)  │ ──────────▶ │  api (Nest)  │ ─────────▶ │  db (postgres:18.x)    │
│  :5173       │   proxied   │  :3000       │  Drizzle   │  :5432, GIN + tsvector │
└──────────────┘             └──────────────┘            └────────────────────────┘
```

- The browser only talks to the Vite dev server. Vite proxies `/api/*` to the `api` container.
- The API owns the schema. It is defined in Drizzle (`apps/api/src/db/schema.ts`), including the generated
  `tsvector` columns and GIN indexes. drizzle-kit generates SQL migrations from it, and `pnpm db:migrate` applies
  them.
- CRUD goes through the Drizzle query builder. Full-text search uses Drizzle plus small `sql\`\``fragments for the
Postgres FTS functions, so the SQL stays close to the Postgres docs.`.toSQL()` feeds the debug panel.
- All search SQL lives in one module (`apps/api/src/search`), so the showcase queries are easy to find and read.

### Data model

```
users                                    notes
───────────────────────────────          ─────────────────────────────────────────
id             uuid PK                   id             uuid PK
name           text not null             user_id        uuid FK → users.id (cascade)
email          text unique not null      title          text not null
bio            text                      body           text not null
search_vector  tsvector GENERATED        tags           text[] default '{}'
created_at     timestamptz               search_vector  tsvector GENERATED
updated_at     timestamptz               created_at     timestamptz
                                         updated_at     timestamptz
```

> **Built so far:** `users.search_vector` covers the **name only** (`to_tsvector('simple'::regconfig, name)`: no
> stemming, which suits names and prefix search), with `users_search_idx`, plus a trigram index on `name` for fuzzy
> matching (`users_name_trgm_idx`). The weighted vectors below are the target (roadmap M7). See
> [apps/api/src/search/README.md](apps/api/src/search/README.md) for what runs today.

In SQL terms (in the code this is `.generatedAlwaysAs(sql\`…\`)`and`index().using('gin', …)`in`schema.ts`):

```sql
-- users: name matters most, then bio. Name and email use 'simple' (no stemming, no stop words).
search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple',  coalesce(name, '')), 'A') ||
    setweight(to_tsvector('simple',  coalesce(email, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(bio, '')), 'B')
) STORED

-- notes: title > tags > body
search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', <tags as text>), 'B') ||
    setweight(to_tsvector('english', coalesce(body, '')), 'C')
) STORED

CREATE INDEX users_search_idx ON users USING GIN (search_vector);
CREATE INDEX notes_search_idx ON notes USING GIN (search_vector);
```

A generated column needs immutable expressions, so the configuration is always passed explicitly
(`'english'::regconfig`). Converting `tags` to text has to be immutable too. If it isn't, use an immutable wrapper
function or a trigger, and document the choice (see roadmap task 7.2).

### API

| Method | Path                 | Purpose                                             |
| ------ | -------------------- | --------------------------------------------------- |
| GET    | `/api/health`        | Liveness check and Postgres version                 |
| GET    | `/api/users`         | List users (paginated)                              |
| POST   | `/api/users`         | Create a user                                       |
| GET    | `/api/users/:id`     | Get one user, with their notes                      |
| PATCH  | `/api/users/:id`     | Update a user                                       |
| DELETE | `/api/users/:id`     | Delete a user and their notes                       |
| GET    | `/api/notes?userId=` | List notes, optionally for one user                 |
| GET    | `/api/notes/:id`     | Get one note, with its user                         |
| POST   | `/api/notes`         | Create a note                                       |
| PATCH  | `/api/notes/:id`     | Update a note                                       |
| DELETE | `/api/notes/:id`     | Delete a note                                       |
| GET    | `/api/search`        | Full-text search (see below)                        |
| GET    | `/api/search/notes`  | Notes whose author's name matches (see below)       |
| GET    | `/api/analyze`       | `ts_debug` of a text, and the `tsquery` for a query |
| GET    | `/api/words`         | Top lexemes via `ts_stat`                           |

`GET /api/search?q=coffee -tea&syntax=websearch|plain|phrase|raw&scope=all|users|notes&userId=&rank=ts_rank|ts_rank_cd&explain=false&limit=20&offset=0`

```jsonc
{
  "query": { "q": "coffee -tea", "syntax": "websearch", "tsquery": "'coffe' & !'tea'" },
  "users": [{ "id": "…", "name": "…", "rank": 0.61, "headline": "loves <mark>coffee</mark> …" }],
  "notes": [{ "id": "…", "userId": "…", "title": "…", "rank": 0.83, "headline": "…" }],
  "total": { "users": 3, "notes": 41 },
  "debug": { "sql": ["SELECT …"], "tookMs": 3.1, "plan": null },
}
```

> **Built so far:** `GET /api/search?q=&limit=&offset=` searches users by name, matching the beginning of each word
> (`jur` → `to_tsquery('simple', 'jur:*')`; `-word` excludes, `or` is OR), ranked with `ts_rank`. Plain words also
> match fuzzily (`pg_trgm`, `strict_word_similarity` ≥ 0.3), so `emerih` finds Emmerich; those come after the
> full-text hits. It returns `query` (with `tsquery` and `fuzzy`), `users` (`id`, `name`, `email`, `match`, `rank`,
> `similarity`), `total.users`, a `hint` (for a query with no words), and `debug.sql` as `[{ text, params }]` with
> `debug.tookMs`. `GET /api/search/notes` takes the same `q`, `limit` and `offset` and finds **notes by their
> author's name** with exactly the same matching (notes joined to users), returning `notes` (each note with its
> `user` and the author's `match`, `rank`, `similarity`) and `total.notes`. The other parameters come in later tasks.

In `raw` mode, a `tsquery` syntax error returns `400` with Postgres's error message, so you learn the syntax by
trying it.

### Frontend routes

| Route            | Page                                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------------------- |
| `/`              | Home: database info and a small `to_tsvector` playground                                                             |
| `/users`         | User table (TanStack Table), a "new user" form, and a name search box (`?q=`, uses `/api/search`)                    |
| `/users/$userId` | User details, their notes, and add, edit and delete note forms                                                       |
| `/notes`         | All notes (TanStack Table), with links to their users, and a search by author name (`?q=`, uses `/api/search/notes`) |
| `/search`        | Search: query box, syntax, scope and rank controls, results, debug panel. State lives in URL search params (phase 2) |
| `/analyze`       | Text and query analyzer (`ts_debug`, `querytree`) (phase 2)                                                          |
| `/words`         | Most frequent lexemes (`ts_stat`) (phase 2)                                                                          |

## Project layout

```
.
├── docker-compose.yml        # db, api, web
├── .env.example              # copy to .env
├── apps/
│   ├── api/                  # NestJS app
│   │   ├── src/
│   │   │   ├── db/           # Drizzle schema.ts, client, migrate script, migrations/ (generated), seed
│   │   │   ├── users/
│   │   │   ├── notes/
│   │   │   ├── search/       # ALL full-text search SQL lives here (fts.ts helpers + README.md)
│   │   │   ├── analyze/
│   │   │   └── health/
│   │   ├── drizzle.config.ts
│   │   └── test/             # e2e tests (run against the compose DB)
│   └── web/                  # React + Vite + TanStack
│       └── src/
│           ├── routes/       # TanStack Router file-based routes
│           ├── api/          # fetch client + TanStack Query hooks
│           └── components/
├── packages/
│   └── shared/               # Zod schemas + inferred types shared by api and web
├── docs/
│   └── ROADMAP.md            # ordered task list for agents
├── CLAUDE.md                 # instructions for AI agents
└── AGENTS.md                 # points to CLAUDE.md
```

## Getting started

Requirements: **Docker** (with Compose v2). Everything runs in containers, including pnpm commands.

Optional: **[mise](https://mise.jdx.dev) 2026.12.5 or newer** installs the project's Node and pnpm (`mise.toml`)
on the host for editor support, with pnpm's signature verified. Older mise (2026.11.7) failed that verification.
Don't bypass it; use the containers instead.

Optional host setup:

```bash
mise trust && mise install
```

```bash
mise exec -- pnpm install
```

To run the app:

```bash
cp .env.example .env
```

```bash
docker compose up --build
```

```bash
docker compose exec api pnpm db:migrate
```

```bash
docker compose exec api pnpm db:seed
```

Then open http://localhost:5173.

### Seed data

`pnpm db:seed` **replaces all users and notes** with a deterministic fake dataset. It runs in one transaction, so a
failed run leaves your data as it was. Everything is generated by Faker: names are made up and emails use the
reserved `example.com` / `.org` / `.net` domains.

- Default: **500 users and about 30,000 notes**, in about 2 s.
- Notes per user are deliberately uneven, so pagination gets exercised: about 5% of users have none, most have 11–60,
  and a few have 200–400.
- Notes are written around five themes (cooking, travel, programming, finance, running) in titles, tags and bodies,
  so phase 2 search has something to rank. Dates spread over three years before 2026-12-01.
- The same seed and size always produce the same content.

| Env var      | Default | Meaning                                                      |
| ------------ | ------- | ------------------------------------------------------------ |
| `SEED_USERS` | `500`   | Number of users (1–100,000); notes scale with it (~60 each)  |
| `SEED`       | `42`    | Faker seed; change it for a different, still repeatable, set |

```bash
docker compose exec -e SEED_USERS=3000 api pnpm db:seed   # ~172k notes, ~10 s
```

| Service | URL / port                             |
| ------- | -------------------------------------- |
| web     | http://localhost:5173                  |
| api     | http://localhost:3000/api              |
| db      | localhost:5432 (credentials in `.env`) |

### Common commands

Run them all through Compose:

```bash
docker compose exec api pnpm test          # API unit tests
```

```bash
docker compose exec api pnpm test:e2e      # API e2e tests against the real DB
```

```bash
docker compose exec web pnpm test          # web tests
```

```bash
docker compose exec api pnpm lint && docker compose exec web pnpm lint
```

```bash
docker compose exec api pnpm typecheck && docker compose exec web pnpm typecheck
```

```bash
docker compose exec api pnpm db:generate   # new migration after editing schema.ts
```

```bash
docker compose exec db psql -U postgres -d pgsearch   # poke at the DB directly
```

```bash
docker compose down -v                     # stop and wipe the database volume
```

## Things to try in psql

```sql
SELECT to_tsvector('english', 'The quick brown foxes jumped');   -- stemming, stop words
SELECT websearch_to_tsquery('english', '"brown fox" -lazy or dog');
SELECT to_tsquery('english', 'quick <-> brown & !lazy');
SELECT to_tsquery('english', 'progr:*');                          -- prefix match
SELECT * FROM ts_debug('english', 'PostgreSQL 18 is great!');
SELECT ts_headline('english', body, websearch_to_tsquery('english', 'coffee'),
                   'StartSel=<mark>, StopSel=</mark>, MaxFragments=2')
FROM notes LIMIT 3;
```
