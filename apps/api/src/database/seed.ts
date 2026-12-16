// Creates a platform admin and a demo company for local development: `npm run db:seed`.
// Safe to run again: whatever already exists is left as it is.
import { createCompanySchema } from '@hrms/shared';
import { PasswordHasher } from '@nestjs/authentication';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { z } from 'zod';
import { provisionCompany } from '../platform/company-provisioner.js';
import * as schema from './schema/index.js';
import {
  companies,
  candidates,
  checklistTemplates,
  departments,
  employees,
  employeePayItems,
  employeeSalaries,
  jobTitles,
  jobApplications,
  jobOpenings,
  leaveTypes,
  payComponents,
  reviewCycles,
  projects,
  projectTypes,
  timesheetActivities,
  users,
  workShifts,
} from './schema/index.js';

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
  let companyId = existingCompany?.id;
  if (companyId) {
    console.log(`Company "${slug}" exists.`);
  } else {
    const input = createCompanySchema.parse({
      name: 'Demo Company',
      slug,
      modules: [],
      admin: { name: 'Demo Admin', email: seedEnv.SEED_DEMO_ADMIN_EMAIL, password: seedEnv.SEED_DEMO_ADMIN_PASSWORD },
    });
    ({ companyId } = await provisionCompany(tx, input, await hasher.hash(input.admin.password), null));
    console.log(`Company "${slug}" created; its admin is ${input.admin.email} (workspace "${slug}").`);
  }
  await seedPeople(tx, companyId);
  await linkSampleEmployee(tx, companyId);
});

/**
 * The dev table's sample employee account (sara@demo.local), when it exists, gets an employee file
 * under the engineering manager, so self-service and the employee-only menu can be tried. Once.
 */
async function linkSampleEmployee(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], companyId: string) {
  const [sara] = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.companyId, companyId), eq(users.email, 'sara@demo.local')));
  if (!sara) return;
  const [linked] = await tx.select({ id: employees.id }).from(employees).where(eq(employees.userId, sara.id));
  if (linked) return;
  const [manager] = await tx
    .select({ id: employees.id, departmentId: employees.departmentId })
    .from(employees)
    .where(and(eq(employees.companyId, companyId), eq(employees.employeeNo, 'E-003')));
  await tx.insert(employees).values({
    companyId,
    employeeNo: 'E-007',
    firstName: 'Sara',
    lastName: 'Ahmed',
    workEmail: 'sara@demo.local',
    departmentId: manager?.departmentId ?? null,
    managerId: manager?.id ?? null,
    userId: sara.id,
    hireDate: '2025-03-01',
    contractType: 'full_time',
  });
  console.log('sara@demo.local linked to a new employee file (E-007).');
}

/** Sample departments, job titles and a small reporting tree, once per company. */
async function seedPeople(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], companyId: string) {
  const [anyDepartment] = await tx
    .select({ id: departments.id })
    .from(departments)
    .where(eq(departments.companyId, companyId))
    .limit(1);
  if (anyDepartment) return;

  const depts = await tx
    .insert(departments)
    .values(['Management', 'Human Resources', 'Engineering', 'Sales'].map((name) => ({ companyId, name })))
    .returning();
  const titles = await tx
    .insert(jobTitles)
    .values(
      ['CEO', 'HR Manager', 'Engineering Manager', 'Software Engineer', 'Sales Representative'].map((name) => ({
        companyId,
        name,
      })),
    )
    .returning();
  const dept = (name: string) => depts.find((d) => d.name === name)!.id;
  const title = (name: string) => titles.find((t) => t.name === name)!.id;

  const add = async (no: string, first: string, last: string, d: string, ti: string, managerId: string | null) => {
    const [row] = await tx
      .insert(employees)
      .values({
        companyId,
        employeeNo: no,
        firstName: first,
        lastName: last,
        departmentId: dept(d),
        jobTitleId: title(ti),
        managerId,
        hireDate: '2024-01-15',
        contractType: 'full_time',
      })
      .returning({ id: employees.id });
    return row!.id;
  };
  const ceo = await add('E-001', 'Mona', 'Hassan', 'Management', 'CEO', null);
  await add('E-002', 'Karim', 'Adel', 'Human Resources', 'HR Manager', ceo);
  const em = await add('E-003', 'Youssef', 'Nabil', 'Engineering', 'Engineering Manager', ceo);
  await add('E-004', 'Laila', 'Samir', 'Engineering', 'Software Engineer', em);
  await add('E-005', 'Omar', 'Fathy', 'Engineering', 'Software Engineer', em);
  await add('E-006', 'Nour', 'Ali', 'Sales', 'Sales Representative', ceo);
  await tx.insert(leaveTypes).values([
    { companyId, name: 'Annual', daysPerYear: 21, paid: true },
    { companyId, name: 'Sick', daysPerYear: 15, paid: true, requiresDocument: true },
    { companyId, name: 'Unpaid', daysPerYear: 30, paid: false },
  ]);
  // The demo company gets the leave module, and its admin an employee file, so leave can be tried at once.
  await tx.insert(workShifts).values({ companyId, name: 'Day', startTime: '09:00', endTime: '17:00', isDefault: true });
  // Timesheet: the logging portal's activities, two project types and two projects open to everyone.
  await tx.insert(timesheetActivities).values(
    ['Planned work', 'Support', 'Internal support', 'External support', 'Team meetings', 'Daily standup',
      'Knowledge sharing', 'Learning', 'Collaboration'].map((name) => ({ companyId, name })),
  );
  const [client, internal] = await tx
    .insert(projectTypes)
    .values([
      { companyId, name: 'Client', color: '#4f46e5' },
      { companyId, name: 'Internal', color: '#16a34a' },
    ])
    .returning();
  await tx.insert(projects).values([
    { companyId, name: 'Website revamp', customer: 'Acme', typeId: client!.id, budgetHours: 400 },
    { companyId, name: 'Internal tools', typeId: internal!.id },
  ]);
  // Recruitment: one open engineering job with two candidates in its pipeline.
  const [job] = await tx
    .insert(jobOpenings)
    .values({
      companyId,
      title: 'Senior Software Engineer',
      departmentId: dept('Engineering'),
      jobTitleId: title('Software Engineer'),
      hiringManagerId: em,
      location: 'Cairo',
      contractType: 'full_time',
      openings: 2,
    })
    .returning();
  const people = await tx
    .insert(candidates)
    .values([
      { companyId, firstName: 'Hana', lastName: 'Mostafa', email: 'hana@example.com', source: 'LinkedIn' },
      { companyId, firstName: 'Tarek', lastName: 'Saleh', email: 'tarek@example.com', source: 'Referral' },
    ])
    .returning();
  await tx.insert(jobApplications).values([
    { companyId, jobId: job!.id, candidateId: people[0]!.id, stage: 'screening' },
    { companyId, jobId: job!.id, candidateId: people[1]!.id },
  ]);
  // Default onboarding and offboarding checklists.
  await tx.insert(checklistTemplates).values([
    {
      companyId,
      name: 'Standard onboarding',
      kind: 'onboarding',
      isDefault: true,
      tasks: [
        { title: 'Prepare laptop and accounts', assignee: 'hr', dueDays: -2 },
        { title: 'Sign contract and submit ID copy', assignee: 'employee', dueDays: 0 },
        { title: 'Welcome meeting with the team', assignee: 'manager', dueDays: 0 },
        { title: 'Read the employee handbook', assignee: 'employee', dueDays: 3 },
        { title: 'Set first-month goals', assignee: 'manager', dueDays: 7 },
        { title: 'Register in social insurance', assignee: 'hr', dueDays: 14 },
      ],
    },
    {
      companyId,
      name: 'Standard offboarding',
      kind: 'offboarding',
      isDefault: true,
      tasks: [
        { title: 'Hand over current work', assignee: 'employee', dueDays: -7 },
        { title: 'Exit interview', assignee: 'hr', dueDays: -2 },
        { title: 'Return laptop and badge', assignee: 'employee', dueDays: 0 },
        { title: 'Revoke system access', assignee: 'manager', dueDays: 0 },
        { title: 'Final settlement', assignee: 'hr', dueDays: 7 },
      ],
    },
  ]);
  // Payroll: three components and a salary for everyone (default Egypt-style settings apply).
  const [housing, transport, medical] = await tx
    .insert(payComponents)
    .values([
      { companyId, name: 'Housing allowance', kind: 'earning', taxable: true, insurable: false },
      { companyId, name: 'Transport allowance', kind: 'earning', taxable: true, insurable: false },
      { companyId, name: 'Medical insurance', kind: 'deduction', taxable: false, insurable: false },
    ])
    .returning();
  const staff = await tx
    .select({ id: employees.id, no: employees.employeeNo })
    .from(employees)
    .where(eq(employees.companyId, companyId));
  const basics: Record<string, number> = {
    'E-001': 60000,
    'E-002': 30000,
    'E-003': 40000,
    'E-004': 22000,
    'E-005': 18000,
    'E-006': 12000,
  };
  await tx.insert(employeeSalaries).values(
    staff.map((s) => ({
      companyId,
      employeeId: s.id,
      basicSalary: basics[s.no] ?? 10000,
      paymentMethod: 'bank' as const,
      bankName: 'National Bank',
      bankAccount: `EG00 0000 0000 ${s.no.slice(2)}`,
    })),
  );
  await tx.insert(employeePayItems).values(
    staff.flatMap((s) => [
      { companyId, employeeId: s.id, componentId: housing!.id, amount: 2000 },
      { companyId, employeeId: s.id, componentId: transport!.id, amount: 800 },
      { companyId, employeeId: s.id, componentId: medical!.id, amount: 350 },
    ]),
  );
  await tx
    .update(companies)
    .set({ modules: ['leave', 'attendance', 'timesheet', 'recruitment', 'payroll', 'performance'] })
    .where(eq(companies.id, companyId));
  const year = new Date().getUTCFullYear();
  await tx.insert(reviewCycles).values({
    companyId,
    name: `${year} annual review`,
    startDate: `${year}-01-01`,
    endDate: `${year}-12-31`,
    dueDate: `${year + 1}-01-31`,
  });
  const [admin] = await tx.select({ id: users.id }).from(users).where(eq(users.companyId, companyId)).limit(1);
  if (admin) await tx.update(employees).set({ userId: admin.id }).where(eq(employees.id, ceo));
  console.log('Sample departments, job titles, 6 employees and leave types added.');
}

await db.$client.end();
