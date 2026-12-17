// Recruitment: the module gate, tenant isolation, the public careers page and apply form, and offers.
// Same setup as core.e2e-spec.ts: the local database, migrated and seeded. Email/SMS keys are unset,
// so candidate messages are logged as skipped.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { env } from '../src/config/env.js';

const run = Date.now().toString(36);
const password = 'test-pass-123';
const pdf = Buffer.from('%PDF-1.4\n% test cv\n');

let app: NestExpressApplication;
let adminA: request.Agent;
let adminB: request.Agent;
let adminC: request.Agent;
let visitor: request.Agent;

const signIn = async (workspace: string | undefined, email: string, secret: string) => {
  const agent = request.agent(app.getHttpServer());
  await agent.post('/api/auth/sign-in').send({ workspace, email, password: secret }).expect(200);
  return agent;
};

const job = (title: string, published: boolean) => ({ title, contractType: 'full_time', openings: 1, status: 'open', published });

const applyTo = (slug: string, jobId: string, email: string, source = 'linkedin') =>
  visitor
    .post(`/api/public/careers/${slug}/jobs/${jobId}/apply`)
    .field('firstName', 'Nada')
    .field('lastName', 'Fawzy')
    .field('email', email)
    .field('phone', '+201000000000')
    .field('source', source)
    .field('consent', 'true')
    .attach('cv', pdf, { filename: 'cv.pdf', contentType: 'application/pdf' });

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication<NestExpressApplication>(), env());
  await app.init();
  visitor = request.agent(app.getHttpServer());

  const platform = await signIn(undefined, process.env.SEED_PLATFORM_ADMIN_EMAIL!, process.env.SEED_PLATFORM_ADMIN_PASSWORD!);
  // rc has no recruitment module.
  for (const [slug, modules] of [
    [`ra-${run}`, ['recruitment']],
    [`rb-${run}`, ['recruitment']],
    [`rc-${run}`, []],
  ] as const) {
    await platform
      .post('/api/platform/companies')
      .send({ name: slug, slug, modules, admin: { name: 'Admin', email: `admin@${slug}.test`, password } })
      .expect(201);
  }
  adminA = await signIn(`ra-${run}`, `admin@ra-${run}.test`, password);
  adminB = await signIn(`rb-${run}`, `admin@rb-${run}.test`, password);
  adminC = await signIn(`rc-${run}`, `admin@rc-${run}.test`, password);
});

afterAll(() => app?.close());

describe('recruitment', () => {
  it('is closed to a company without the module, also publicly', async () => {
    await adminC.get('/api/recruitment/jobs').expect(403);
    await visitor.get(`/api/public/careers/rc-${run}`).expect(404);
  });

  it('lists only open, published jobs on the careers page and its feed', async () => {
    const shown = await adminA.post('/api/recruitment/jobs').send(job('Backend engineer', true)).expect(201);
    const hidden = await adminA.post('/api/recruitment/jobs').send(job('Secret role', false)).expect(201);
    const page = await visitor.get(`/api/public/careers/ra-${run}`).expect(200);
    const ids = page.body.jobs.map((j: { id: string }) => j.id);
    expect(ids).toContain(shown.body.id);
    expect(ids).not.toContain(hidden.body.id);
    await visitor.get(`/api/public/careers/ra-${run}/jobs/${hidden.body.id}`).expect(404);
    const feed = await visitor.get(`/api/public/careers/ra-${run}/feed.xml`).expect(200);
    expect(feed.text).toContain('Backend engineer');
    expect(feed.text).not.toContain('Secret role');
  });

  it('takes a public application once per email, keeps its source, and logs the message', async () => {
    const created = await adminA.post('/api/recruitment/jobs').send(job('Designer', true)).expect(201);
    const email = `nada-${run}@example.com`;
    await applyTo(`ra-${run}`, created.body.id, email).expect(201);
    const again = await applyTo(`ra-${run}`, created.body.id, email.toUpperCase()).expect(409);
    expect(again.body.errorCode).toBe('already_applied');

    const pipeline = await adminA.get(`/api/recruitment/jobs/${created.body.id}/applications`).expect(200);
    expect(pipeline.body).toHaveLength(1);
    expect(pipeline.body[0].source).toBe('linkedin');
    expect(pipeline.body[0].candidate.cv).not.toBeNull();
    expect(pipeline.body[0].messages.map((m: { key: string }) => m.key)).toContain('application_received');

    // Another company never sees it.
    await adminB.get(`/api/recruitment/applications/${pipeline.body[0].id}`).expect(404);
    await adminB.get(`/api/recruitment/jobs/${created.body.id}/applications`).expect(404);
    const candidatesOfB = await adminB.get('/api/recruitment/candidates?page=1&pageSize=50').expect(200);
    expect(candidatesOfB.body.items.map((c: { email: string }) => c.email)).not.toContain(email);
    // Applying to A's job through B's careers page finds nothing.
    await applyTo(`rb-${run}`, created.body.id, `x-${run}@example.com`).expect(404);
  });

  it('refuses an application without a valid CV or consent', async () => {
    const created = await adminA.post('/api/recruitment/jobs').send(job('Analyst', true)).expect(201);
    await visitor
      .post(`/api/public/careers/ra-${run}/jobs/${created.body.id}/apply`)
      .field('firstName', 'A')
      .field('lastName', 'B')
      .field('email', `nocv-${run}@example.com`)
      .field('consent', 'true')
      .expect(400);
    await visitor
      .post(`/api/public/careers/ra-${run}/jobs/${created.body.id}/apply`)
      .field('firstName', 'A')
      .field('lastName', 'B')
      .field('email', `noconsent-${run}@example.com`)
      .attach('cv', pdf, { filename: 'cv.pdf', contentType: 'application/pdf' })
      .expect(400);
  });

  it('sends an offer only from the offer stage with salary and start date', async () => {
    const created = await adminA.post('/api/recruitment/jobs').send(job('Accountant', true)).expect(201);
    await applyTo(`ra-${run}`, created.body.id, `offer-${run}@example.com`, 'careers').expect(201);
    const [app0] = (await adminA.get(`/api/recruitment/jobs/${created.body.id}/applications`).expect(200)).body;

    const early = await adminA.post(`/api/recruitment/applications/${app0.id}/offer`).send({ version: app0.version }).expect(409);
    expect(early.body.errorCode).toBe('not_offer');

    const atOffer = await adminA
      .patch(`/api/recruitment/applications/${app0.id}`)
      .send({ stage: 'offer', version: app0.version })
      .expect(200);
    const incomplete = await adminA
      .post(`/api/recruitment/applications/${app0.id}/offer`)
      .send({ version: atOffer.body.version })
      .expect(409);
    expect(incomplete.body.errorCode).toBe('offer_incomplete');

    const filled = await adminA
      .patch(`/api/recruitment/applications/${app0.id}`)
      .send({ offerSalary: 20000, offerStartDate: '2027-02-01', version: atOffer.body.version })
      .expect(200);
    const sent = await adminA
      .post(`/api/recruitment/applications/${app0.id}/offer`)
      .send({ version: filled.body.version })
      .expect(201);
    expect(sent.body.offerStatus).toBe('sent');
    expect(sent.body.messages.map((m: { key: string }) => m.key)).toContain('offer');

    await adminB.post(`/api/recruitment/applications/${app0.id}/offer`).send({ version: sent.body.version }).expect(404);
    await visitor.get('/api/public/offers/not-a-real-token-at-all-000000').expect(404);
  });

  it('merges a duplicate candidate, refusing when both applied to the same job', async () => {
    const created = await adminA.post('/api/recruitment/jobs').send(job('Tester', true)).expect(201);
    const one = await adminA
      .post('/api/recruitment/candidates')
      .send({ firstName: 'Omar', lastName: 'Dup', email: `omar1-${run}@example.com`, jobIds: [created.body.id] })
      .expect(201);
    const two = await adminA
      .post('/api/recruitment/candidates')
      .send({ firstName: 'Omar', lastName: 'Dup', email: `omar2-${run}@example.com`, phone: '+201234', jobIds: [created.body.id] })
      .expect(201);
    const clash = await adminA.post(`/api/recruitment/candidates/${two.body.id}/merge`).send({ intoId: one.body.id }).expect(409);
    expect(clash.body.errorCode).toBe('merge_conflict');

    const three = await adminA
      .post('/api/recruitment/candidates')
      .send({ firstName: 'Omar', lastName: 'Dup', email: `omar3-${run}@example.com`, phone: '+209999' })
      .expect(201);
    const merged = await adminA.post(`/api/recruitment/candidates/${three.body.id}/merge`).send({ intoId: one.body.id }).expect(201);
    expect(merged.body.phone).toBe('+209999');
    await adminB.post(`/api/recruitment/candidates/${two.body.id}/merge`).send({ intoId: one.body.id }).expect(404);
  });

  it('keeps email settings per company', async () => {
    const initial = await adminA.get('/api/company/email').expect(200);
    expect(initial.body).toMatchObject({ mode: 'platform', version: null });
    const saved = await adminA
      .put('/api/company/email')
      .send({ mode: 'platform', senderName: 'A Careers', replyTo: 'hr@a.example.com', version: null })
      .expect(200);
    expect(saved.body.sendsAs).toContain('A Careers');
    expect((await adminB.get('/api/company/email').expect(200)).body.senderName).toBeNull();
    await adminA
      .put('/api/company/email')
      .send({ mode: 'platform', senderName: 'Stale', version: null })
      .expect(409);
    // Domain mode without a domain is invalid.
    await adminA.put('/api/company/email').send({ mode: 'domain', version: saved.body.version }).expect(400);
  });

  it('keeps message templates per company', async () => {
    const list = await adminA.get('/api/recruitment/templates').expect(200);
    expect(list.body).toHaveLength(8);
    await adminA
      .put('/api/recruitment/templates/rejection/sms')
      .send({ subject: '', body: 'Sorry {{candidateName}}', enabled: true, version: null })
      .expect(200);
    const ofA = (await adminA.get('/api/recruitment/templates').expect(200)).body;
    const ofB = (await adminB.get('/api/recruitment/templates').expect(200)).body;
    const pick = (rows: { key: string; channel: string; body: string }[]) =>
      rows.find((r) => r.key === 'rejection' && r.channel === 'sms')!.body;
    expect(pick(ofA)).toBe('Sorry {{candidateName}}');
    expect(pick(ofB)).not.toBe('Sorry {{candidateName}}');
  });
});
