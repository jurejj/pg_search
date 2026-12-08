import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { DbModule } from './db/db.module';
import { HealthModule } from './health/health.module';
import { AnalyzeModule } from './analyze/analyze.module';
import { UsersModule } from './users/users.module';
import { NotesModule } from './notes/notes.module';
import { SearchModule } from './search/search.module';

@Module({
  imports: [
    ConfigModule,
    DbModule,
    HealthModule,
    AnalyzeModule,
    UsersModule,
    NotesModule,
    SearchModule,
  ],
})
export class AppModule {}
