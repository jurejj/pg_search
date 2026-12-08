import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { AnalyzeModule } from './analyze/analyze.module';

@Module({
  imports: [ConfigModule, DbModule, HealthModule, AnalyzeModule],
})
export class AppModule {}
