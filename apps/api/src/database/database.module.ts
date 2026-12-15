import { Global, Module } from '@nestjs/common';
import { DrizzleModule } from '@nestjs/drizzle';
import { drizzle } from 'drizzle-orm/node-postgres';
import { env } from '../config/env.js';
import { SystemDb, TenantDb } from './database.js';
import * as schema from './schema/index.js';

@Global()
@Module({
  imports: [
    DrizzleModule.forRootAsync({
      useFactory: () => ({ drizzle, connection: env().DATABASE_URL, schema }),
    }),
  ],
  providers: [TenantDb, SystemDb],
  exports: [TenantDb, SystemDb],
})
export class DatabaseModule {}
