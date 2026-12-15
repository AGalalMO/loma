import { z } from 'zod';
import { MODULE_KEYS, type ModuleKey } from './modules.js';
import { ALL_PERMISSIONS, type Permission } from './permissions.js';

export const LOCALES = ['en', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

/** A company's workspace name: its subdomain, as in `acme.hrms.app`. */
export const workspaceSlug = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(40)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, 'Lowercase letters, digits and dashes only');

const email = z.email().trim().toLowerCase().max(254);
const password = z.string().min(10).max(128);
const name = z.string().trim().min(1).max(120);
const permission = z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]]);
const moduleKey = z.enum(MODULE_KEYS as [ModuleKey, ...ModuleKey[]]);
/** The version the client loaded. An update is refused with 409 when someone saved in between. */
const version = z.number().int().min(1);

// Auth

export const signInSchema = z.object({
  /** Omitted for a platform admin. */
  workspace: workspaceSlug.optional(),
  email,
  // Not length-checked: a password set under an older rule must still work.
  password: z.string().min(1).max(256),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: password,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const updatePreferencesSchema = z.object({
  locale: z.enum(LOCALES),
});
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

// Users (inside a company)

export const createUserSchema = z.object({
  name,
  email,
  password,
  roleIds: z.array(z.uuid()).max(20).default([]),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  version,
  name: name.optional(),
  isActive: z.boolean().optional(),
  roleIds: z.array(z.uuid()).max(20).optional(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// Roles

export const upsertRoleSchema = z.object({
  name,
  description: z.string().trim().max(500).optional(),
  permissions: z.array(permission).max(ALL_PERMISSIONS.length),
});
export type UpsertRoleInput = z.infer<typeof upsertRoleSchema>;

export const updateRoleSchema = upsertRoleSchema.extend({ version });
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

// Company settings (by the company's own admin)

export const updateCompanySchema = z.object({
  version,
  name: name.optional(),
  defaultLocale: z.enum(LOCALES).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
});
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

// Platform (by the product owner)

export const createCompanySchema = z.object({
  name,
  slug: workspaceSlug,
  modules: z.array(moduleKey).default([]),
  defaultLocale: z.enum(LOCALES).default('en'),
  admin: z.object({ name, email, password }),
});
export type CreateCompanyInput = z.infer<typeof createCompanySchema>;

export const updateCompanyPlatformSchema = z.object({
  version,
  name: name.optional(),
  status: z.enum(['active', 'suspended']).optional(),
  modules: z.array(moduleKey).optional(),
});
export type UpdateCompanyPlatformInput = z.infer<typeof updateCompanyPlatformSchema>;

// Lists

export const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

/** An admin setting another user's password (they are then signed out everywhere). */
export const setUserPasswordSchema = z.object({ password });
export type SetUserPasswordInput = z.infer<typeof setUserPasswordSchema>;

export const auditQuerySchema = listQuerySchema.extend({
  entityType: z.string().trim().max(60).optional(),
  actorUserId: z.uuid().optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

/** A route's `:id`. */
export const idParam = z.uuid();
