// Performance: tenant isolation, the module gate, and the review flow rules.
// Same setup as core.e2e-spec.ts: the local database, migrated and seeded.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { env } from '../src/config/env.js';

const run = Date.now().toString(36);
const password = 'test-pass-123';

let app: NestExpressApplication;
let adminA: request.Agent;
let adminB: request.Agent;
let adminC: request.Agent;

const signIn = async (workspace: string | undefined, email: string, secret: string) => {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/api/auth/sign-in').send({ workspace, email, password: secret }).expect(200);
  return agent;
};

const cycle = (name: string) => ({ name, startDate: '2026-01-01', endDate: '2026-12-31', dueDate: '2027-01-31' });

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication<NestExpressApplication>(), env());
  await app.init();

  const platform = await signIn(
    undefined,
    process.env.SEED_PLATFORM_ADMIN_EMAIL!,
    process.env.SEED_PLATFORM_ADMIN_PASSWORD!,
  );
  // pc has no performance module.
  for (const [slug, modules] of [
    [`pa-${run}`, ['performance']],
    [`pb-${run}`, ['performance']],
    [`pc-${run}`, []],
  ] as const) {
    await platform
      .post('/api/platform/companies')
      .send({ name: slug, slug, modules, admin: { name: 'Admin', email: `admin@${slug}.test`, password } })
      .expect(201);
  }
  adminA = await signIn(`pa-${run}`, `admin@pa-${run}.test`, password);
  adminB = await signIn(`pb-${run}`, `admin@pb-${run}.test`, password);
  adminC = await signIn(`pc-${run}`, `admin@pc-${run}.test`, password);
});

afterAll(() => app?.close());

describe('performance', () => {
  it('is closed to a company without the module', async () => {
    await adminC.get('/api/performance/cycles').expect(403);
    await adminC.get('/api/performance/me').expect(403);
  });

  it("never shows or changes another company's cycles, reviews and goals", async () => {
    const employee = await adminA
      .post('/api/employees')
      .send({ employeeNo: 'P-1', firstName: 'Test', lastName: 'P', hireDate: '2025-01-01', contractType: 'full_time', status: 'active' })
      .expect(201);
    const created = await adminA.post('/api/performance/cycles').send(cycle('A cycle')).expect(201);
    await adminA
      .post(`/api/performance/cycles/${created.body.id}/actions`)
      .send({ action: 'launch', version: created.body.version })
      .expect(201);
    const reviews = await adminA.get(`/api/performance/reviews?scope=all&cycleId=${created.body.id}`).expect(200);
    expect(reviews.body).toHaveLength(1);
    const goal = await adminA
      .post('/api/performance/goals')
      .send({ employeeId: employee.body.id, title: 'Ship it' })
      .expect(201);

    const cyclesOfB = await adminB.get('/api/performance/cycles').expect(200);
    expect(cyclesOfB.body.map((c: { id: string }) => c.id)).not.toContain(created.body.id);
    await adminB.patch(`/api/performance/cycles/${created.body.id}`).send({ version: 2, name: 'x' }).expect(404);
    await adminB.get(`/api/performance/reviews/${reviews.body[0].id}`).expect(404);
    await adminB.patch(`/api/performance/goals/${goal.body.id}`).send({ version: 1, progress: 50 }).expect(404);
    await adminB.post('/api/performance/goals').send({ employeeId: employee.body.id, title: 'Not mine' }).expect(404);
  });

  it('refuses the manager part before the self review, and launching twice', async () => {
    const created = await adminA.post('/api/performance/cycles').send(cycle('Flow cycle')).expect(201);
    const launched = await adminA
      .post(`/api/performance/cycles/${created.body.id}/actions`)
      .send({ action: 'launch', version: created.body.version })
      .expect(201);
    const [review] = (await adminA.get(`/api/performance/reviews?scope=all&cycleId=${created.body.id}`)).body;
    expect(review.status).toBe('self_review');

    // The employee has no manager, so HR is the reviewer, but only once the self part is in.
    const early = await adminA
      .put(`/api/performance/reviews/${review.id}/manager`)
      .send({ rating: 4, strengths: null, improvements: null, submit: true, version: review.version })
      .expect(409);
    expect(early.body.errorCode).toBe('wrong_status');

    const again = await adminA
      .post(`/api/performance/cycles/${created.body.id}/actions`)
      .send({ action: 'launch', version: launched.body.version })
      .expect(409);
    expect(again.body.errorCode).toBe('wrong_status');
    await adminA.delete(`/api/performance/cycles/${created.body.id}`).expect(409);
  });
});
