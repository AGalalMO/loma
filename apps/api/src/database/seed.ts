// Creates a platform admin and a demo company for local development: `npm run db:seed`.
// Safe to run again: whatever already exists is left as it is.
import { createCompanySchema } from '@hrms/shared';
import { PasswordHasher } from '@nestjs/authentication';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import { provisionCompany } from '../platform/company-provisioner.js';
import * as schema from './schema/index.js';
import { companies, users } from './schema/index.js';

const seedEnv = z
  .object({
    DATABASE_URL: z.url(),
    NODE_ENV: z.string().default('development'),
    SEED_PLATFORM_ADMIN_EMAIL: z.email(),
    SEED_PLATFORM_ADMIN_PASSWORD: z.string().min(10),
    SEED_DEMO_COMPANY: z.string().optional(),
    SEED_DEMO_ADMIN_EMAIL: z.email().optional(),
    SEED_DEMO_ADMIN_PASSWORD: z.string().min(10).optional(),
  })
  .parse(process.env);

if (seedEnv.NODE_ENV === 'production') {
  throw new Error('The seed script is for development; create production accounts on purpose.');
}

const db = drizzle(seedEnv.DATABASE_URL, { schema });
const hasher = new PasswordHasher();

await db.transaction(async (tx) => {
  await tx.execute(sql`select set_config('app.bypass_rls', 'on', true)`);

  const adminEmail = seedEnv.SEED_PLATFORM_ADMIN_EMAIL.toLowerCase();
  const [existingAdmin] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(isNull(users.companyId), eq(users.email, adminEmail)));
  if (existingAdmin) {
    console.log(`Platform admin ${adminEmail} exists.`);
  } else {
    await tx.insert(users).values({
      email: adminEmail,
      name: 'Platform Admin',
      isPlatformAdmin: true,
      passwordHash: await hasher.hash(seedEnv.SEED_PLATFORM_ADMIN_PASSWORD),
    });
    console.log(`Platform admin ${adminEmail} created. Sign in with no workspace.`);
  }

  const slug = seedEnv.SEED_DEMO_COMPANY;
  if (!slug || !seedEnv.SEED_DEMO_ADMIN_EMAIL || !seedEnv.SEED_DEMO_ADMIN_PASSWORD) return;

  const [existingCompany] = await tx.select({ id: companies.id }).from(companies).where(eq(companies.slug, slug));
  if (existingCompany) {
    console.log(`Company "${slug}" exists.`);
    return;
  }
  const input = createCompanySchema.parse({
    name: 'Demo Company',
    slug,
    modules: [],
    admin: { name: 'Demo Admin', email: seedEnv.SEED_DEMO_ADMIN_EMAIL, password: seedEnv.SEED_DEMO_ADMIN_PASSWORD },
  });
  await provisionCompany(tx, input, await hasher.hash(input.admin.password), null);
  console.log(`Company "${slug}" created; its admin is ${input.admin.email} (workspace "${slug}").`);
});

await db.$client.end();
