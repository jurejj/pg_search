import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { AnalyzeModule } from './analyze/analyze.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [ConfigModule, DbModule, HealthModule, AnalyzeModule, UsersModule],
})
export class AppModule {}
