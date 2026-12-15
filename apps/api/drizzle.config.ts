import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema/index.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_OWNER_URL!,
  },
  // Row-level security policies are declared in the schema, so drizzle-kit generates them too.
  entities: { roles: false },
});
