// Runs in every test worker before the tests: point the app at the test database.
import { toTestDatabaseUrl } from './test-db';

process.env.DATABASE_URL = toTestDatabaseUrl(process.env.DATABASE_URL);
