-- Hand-edited from drizzle-kit's output, which dropped and re-added the column: that also drops
-- users_search_idx (it depends on the column) and never recreates it. SET EXPRESSION (Postgres 17+)
-- recomputes the stored values and rebuilds the index in place. The snapshot matches either way.
-- https://www.postgresql.org/docs/current/sql-altertable.html
ALTER TABLE "users" ALTER COLUMN "search_vector" SET EXPRESSION AS (to_tsvector('simple'::regconfig, name));
