/** Name of the database the e2e suite runs against. Never the dev database. */
export const TEST_DATABASE = 'pgsearch_test';

/** Same server and credentials as `url`, but pointing at the test database. */
export function toTestDatabaseUrl(url: string | undefined): string {
  if (!url) throw new Error('DATABASE_URL is not set');
  const parsed = new URL(url);
  parsed.pathname = `/${TEST_DATABASE}`;
  return parsed.toString();
}
