// Employees: tenant isolation, references across companies, and the manager rule.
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

const signIn = async (workspace: string | undefined, email: string, secret: string) => {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/api/auth/sign-in').send({ workspace, email, password: secret }).expect(200);
  return agent;
};

const employee = (no: string, extra: Record<string, unknown> = {}) => ({
  employeeNo: no,
  firstName: 'Test',
  lastName: no,
  hireDate: '2025-01-01',
  contractType: 'full_time',
  status: 'active',
  ...extra,
});

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication<NestExpressApplication>(), env());
  await app.init();

  const platform = await signIn(
    undefined,
    process.env.SEED_PLATFORM_ADMIN_EMAIL!,
    process.env.SEED_PLATFORM_ADMIN_PASSWORD!,
  );
  for (const slug of [`ea-${run}`, `eb-${run}`]) {
    await platform
      .post('/api/platform/companies')
      .send({ name: slug, slug, admin: { name: 'Admin', email: `admin@${slug}.test`, password } })
      .expect(201);
  }
  adminA = await signIn(`ea-${run}`, `admin@ea-${run}.test`, password);
  adminB = await signIn(`eb-${run}`, `admin@eb-${run}.test`, password);
});

afterAll(() => app?.close());

describe('employees', () => {
  it("never shows or changes another company's employees", async () => {
    const created = await adminA.post('/api/employees').send(employee('A-1')).expect(201);

    const list = await adminB.get('/api/employees?pageSize=100').expect(200);
    expect(list.body.items.map((e: { id: string }) => e.id)).not.toContain(created.body.id);
    await adminB.get(`/api/employees/${created.body.id}`).expect(404);
    await adminB.patch(`/api/employees/${created.body.id}`).send({ version: 1, firstName: 'x' }).expect(404);
  });

  it("refuses another company's department and manager", async () => {
    const deptOfB = await adminB.post('/api/departments').send({ name: 'B dept' }).expect(201);
    const empOfB = await adminB.post('/api/employees').send(employee('B-1')).expect(201);

    const res = await adminA.post('/api/employees').send(employee('A-2', { departmentId: deptOfB.body.id })).expect(400);
    expect(res.body.errorCode).toBe('invalid_reference');
    await adminA.post('/api/employees').send(employee('A-3', { managerId: empOfB.body.id })).expect(400);
  });

  it('refuses a duplicate employee number and a reporting loop', async () => {
    await adminA.post('/api/employees').send(employee('A-1')).expect(409);

    const boss = await adminA.post('/api/employees').send(employee('A-10')).expect(201);
    const report = await adminA.post('/api/employees').send(employee('A-11', { managerId: boss.body.id })).expect(201);
    const res = await adminA
      .patch(`/api/employees/${boss.body.id}`)
      .send({ version: boss.body.version, managerId: report.body.id })
      .expect(409);
    expect(res.body.errorCode).toBe('manager_cycle');
  });

  it('refuses deleting a department that has employees', async () => {
    const dept = await adminA.post('/api/departments').send({ name: 'Ops' }).expect(201);
    await adminA.post('/api/employees').send(employee('A-20', { departmentId: dept.body.id })).expect(201);
    const res = await adminA.delete(`/api/departments/${dept.body.id}`).expect(409);
    expect(res.body.errorCode).toBe('in_use');
  });

  it('opens a login with a generated password, with the Employee role only', async () => {
    const created = await adminA
      .post('/api/employees')
      .send(employee('A-30', { workEmail: `a30@ea-${run}.test`, account: {} }))
      .expect(201);
    expect(created.body.user.email).toBe(`a30@ea-${run}.test`);
    expect(created.body.login.email).toBe(`a30@ea-${run}.test`);
    expect(created.body.login.password).toHaveLength(12);
    const report = await adminA
      .post('/api/employees')
      .send(employee('A-31', { managerId: created.body.id }))
      .expect(201);

    const staff = await signIn(`ea-${run}`, `a30@ea-${run}.test`, created.body.login.password);
    const me = await staff.get('/api/me').expect(200);
    expect(me.body).toMatchObject({ hasEmployee: true, isManager: true, permissions: [] });
    await staff.get('/api/employees').expect(403);

    const again = await adminA.post(`/api/employees/${created.body.id}/account`).send({ email: `x@ea-${run}.test` }).expect(409);
    expect(again.body.errorCode).toBe('has_account');

    // An employee with no work email needs a login email.
    const missing = await adminA.post(`/api/employees/${report.body.id}/account`).send({}).expect(400);
    expect(missing.body.errorCode).toBe('email_required');
    const later = await adminA
      .post(`/api/employees/${report.body.id}/account`)
      .send({ email: `a31@ea-${run}.test` })
      .expect(201);
    const plain = await signIn(`ea-${run}`, `a31@ea-${run}.test`, later.body.login.password);
    expect((await plain.get('/api/me')).body).toMatchObject({ hasEmployee: true, isManager: false });
  });

  it('links a login and an employee file that share an email', async () => {
    // Login first, then the file with that work email.
    const user = await adminA
      .post('/api/users')
      .send({ name: 'Early Login', email: `early@ea-${run}.test`, password })
      .expect(201);
    expect(user.body.employee).toBeNull();
    const file = await adminA
      .post('/api/employees')
      .send(employee('A-40', { workEmail: `EARLY@ea-${run}.test` }))
      .expect(201);
    expect(file.body.user?.id).toBe(user.body.id);
    expect(file.body.login).toBeNull();

    // File first, then the login.
    const second = await adminA
      .post('/api/employees')
      .send(employee('A-41', { workEmail: `late@ea-${run}.test` }))
      .expect(201);
    expect(second.body.user).toBeNull();
    const late = await adminA
      .post('/api/users')
      .send({ name: 'Late Login', email: `late@ea-${run}.test`, password })
      .expect(201);
    expect(late.body.employee?.id).toBe(second.body.id);
  });
});
