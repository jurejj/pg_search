-- pg_trgm: trigram similarity, for typo-tolerant ("fuzzy") name search. Full-text search only matches
-- exact words and prefixes. pg_trgm ships with Postgres (contrib) and is a trusted extension.
-- This is the one extension the project allows (see CLAUDE.md).
-- https://www.postgresql.org/docs/current/pgtrgm.html
CREATE EXTENSION IF NOT EXISTS pg_trgm;
