import { Controller, Get, Inject } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { HealthResponse } from '@pg-search/shared';
import { DRIZZLE, type Db } from '../db/db.module';

interface DbInfoRow extends Record<string, unknown> {
  version: string;
  database: string;
  /** Drizzle's node-postgres driver returns timestamps as strings, not Dates. */
  server_time: string;
}

@Controller('health')
export class HealthController {
  constructor(@Inject(DRIZZLE) private readonly db: Db) {}

  @Get()
  async check(): Promise<HealthResponse> {
    const { rows } = await this.db.execute<DbInfoRow>(
      sql`SELECT current_setting('server_version') AS version,
                 current_database()               AS database,
                 now()                            AS server_time`,
    );
    const row = rows[0];
    if (!row) throw new Error('Health query returned no rows');
    return {
      status: 'ok',
      db: {
        connected: true,
        version: row.version,
        database: row.database,
        serverTime: new Date(row.server_time).toISOString(),
      },
    };
  }
}
