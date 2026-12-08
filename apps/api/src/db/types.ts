import { customType } from 'drizzle-orm/pg-core';

/**
 * Postgres `tsvector`, which Drizzle has no built-in type for. It's read back as Postgres prints it
 * (`'alic':1 'exampl':2`). The columns using it are generated, so the app never writes one.
 * https://www.postgresql.org/docs/current/datatype-textsearch.html
 */
export const tsvector = customType<{ data: string }>({
  dataType: () => 'tsvector',
});
