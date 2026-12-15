// The Step 0 guarantees, against a real database: run `npm run db:start`, `npm run db:migrate` and
// `npm run db:seed` first. Each run creates its own two companies, so runs don't interfere.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { env } from '../src/config/env.js';

const run = Date.now().toString(36);
const password = 'test-pass-123';

let app: NestExpressApplication;
let platform: request.Agent;
let adminA: request.Agent;
let adminB: request.Agent;

const signIn = async (workspace: string | undefined, email: string, secret: string) => {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/api/auth/sign-in').send({ workspace, email, password: secret }).expect(200);
  return agent;
};

const createCompany = async (slug: string) => {
  await platform
    .post('/api/platform/companies')
    .send({ name: slug, slug, admin: { name: 'Admin', email: `admin@${slug}.test`, password } })
    .expect(201);
  return signIn(slug, `admin@${slug}.test`, password);
};

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication<NestExpressApplication>(), env());
  await app.init();

  platform = await signIn(undefined, process.env.SEED_PLATFORM_ADMIN_EMAIL!, process.env.SEED_PLATFORM_ADMIN_PASSWORD!);
  adminA = await createCompany(`a-${run}`);
  adminB = await createCompany(`b-${run}`);
});

afterAll(() => app?.close());

describe('tenant isolation', () => {
  it("never shows or changes another company's users", async () => {
    const created = await adminA
      .post('/api/users')
      .send({ name: 'Sara', email: 'sara@x.test', password })
      .expect(201);

    const list = await adminB.get('/api/users?pageSize=100').expect(200);
    expect(list.body.items.map((u: { id: string }) => u.id)).not.toContain(created.body.id);
    await adminB.get(`/api/users/${created.body.id}`).expect(404);
    await adminB.patch(`/api/users/${created.body.id}`).send({ version: 1, name: 'x' }).expect(404);
  });

  it("refuses another company's role", async () => {
    const roles = await adminB.get('/api/roles').expect(200);
    const roleOfB = roles.body[0].id;
    const res = await adminA
      .post('/api/users')
      .send({ name: 'Omar', email: 'omar@x.test', password, roleIds: [roleOfB] })
      .expect(400);
    expect(res.body.errorCode).toBe('invalid_reference');
  });
});

describe('updates', () => {
  it('refuses a save based on an old version', async () => {
    const { body: user } = await adminA
      .post('/api/users')
      .send({ name: 'Mona', email: 'mona@x.test', password })
      .expect(201);
    await adminA.patch(`/api/users/${user.id}`).send({ version: 1, name: 'Mona A' }).expect(200);
    const stale = await adminA.patch(`/api/users/${user.id}`).send({ version: 1, name: 'Mona B' }).expect(409);
    expect(stale.body.errorCode).toBe('version_conflict');
  });

  it('keeps one active company admin', async () => {
    const me = await adminA.get('/api/me').expect(200);
    const { body: roles } = await adminA.get('/api/roles').expect(200);
    const employee = roles.find((r: { key: string }) => r.key === 'employee').id;
    const res = await adminA.patch(`/api/users/${me.body.id}`).send({ version: 1, roleIds: [employee] }).expect(409);
    expect(res.body.errorCode).toBe('last_admin');
    // Rolled back: still an admin.
    await adminA.get('/api/roles').expect(200);
  });
});

describe('access', () => {
  it('keeps company users out of the platform, and the platform out of companies', async () => {
    await adminA.get('/api/platform/companies').expect(403);
    await platform.get('/api/users').expect(403);
  });

  it('refuses cross-site writes', async () => {
    await adminA
      .post('/api/roles')
      .set('origin', 'https://evil.example')
      .set('sec-fetch-site', 'cross-site')
      .send({ name: 'x', permissions: [] })
      .expect(403);
  });

  it('locks out a suspended company at once', async () => {
    const slug = `c-${run}`;
    const adminC = await createCompany(slug);
    const { body: companies } = await platform.get(`/api/platform/companies?q=${slug}`).expect(200);
    await platform.patch(`/api/platform/companies/${companies.items[0].id}`).send({ version: 1, status: 'suspended' }).expect(200);
    await adminC.get('/api/me').expect(401);
  });
});
