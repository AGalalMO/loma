import type { Locale, ModuleKey, Permission } from '@hrms/shared';
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { at, id, stamps, tenantIsolation } from './columns.js';

/** A customer company: one tenant. Not under row-level security: only system code reads it unscoped. */
export const companies = pgTable('companies', {
  id: id(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  status: text('status', { enum: ['active', 'suspended'] }).notNull().default('active'),
  modules: text('modules').array().$type<ModuleKey[]>().notNull().default([]),
  defaultLocale: text('default_locale').$type<Locale>().notNull().default('en'),
  timezone: text('timezone').notNull().default('Africa/Cairo'),
  /** 0 = Sunday … 6 = Saturday. Friday and Saturday by default. */
  weekendDays: integer('weekend_days').array().notNull().default([5, 6]),
  ...stamps(),
});

/** Everyone who signs in. A platform admin (the product owner's staff) has no company. */
export const users = pgTable(
  'users',
  {
    id: id(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    name: text('name').notNull(),
    passwordHash: text('password_hash'),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    locale: text('locale').$type<Locale>(),
    lastSignInAt: at('last_sign_in_at'),
    ...stamps(),
  },
  (t) => [
    // One account per email in each company; platform admins (no company) are unique among themselves.
    unique('users_company_email_key').on(t.companyId, t.email).nullsNotDistinct(),
    // Lets tables reference a user together with its company, so a row can't mix two companies.
    unique('users_id_company_key').on(t.id, t.companyId),
    tenantIsolation('users'),
  ],
).enableRLS();

/** A named set of permissions, per company. `key` marks the roles every company starts with. */
export const roles = pgTable(
  'roles',
  {
    id: id(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    key: text('key'),
    name: text('name').notNull(),
    description: text('description'),
    permissions: text('permissions').array().$type<Permission[]>().notNull().default([]),
    isSystem: boolean('is_system').notNull().default(false),
    ...stamps(),
  },
  (t) => [
    unique('roles_company_name_key').on(t.companyId, t.name),
    unique('roles_company_key_key').on(t.companyId, t.key),
    unique('roles_id_company_key').on(t.id, t.companyId),
    tenantIsolation('roles'),
  ],
).enableRLS();

export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id').notNull(),
    roleId: uuid('role_id').notNull(),
    companyId: uuid('company_id')
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.roleId] }),
    // The user and the role must both belong to the row's company.
    foreignKey({
      name: 'user_roles_user_fk',
      columns: [t.userId, t.companyId],
      foreignColumns: [users.id, users.companyId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'user_roles_role_fk',
      columns: [t.roleId, t.companyId],
      foreignColumns: [roles.id, roles.companyId],
    }).onDelete('cascade'),
    index('user_roles_role_id_idx').on(t.roleId),
    tenantIsolation('user_roles'),
  ],
).enableRLS();

/** Who changed what. Platform actions have no company. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id'),
    changes: jsonb('changes').$type<Record<string, unknown>>(),
    ip: text('ip'),
    createdAt: at('created_at').notNull().defaultNow(),
  },
  (t) => [
    index('audit_logs_company_created_idx').on(t.companyId, t.createdAt),
    index('audit_logs_entity_idx').on(t.entityType, t.entityId),
    tenantIsolation('audit_logs'),
  ],
).enableRLS();
