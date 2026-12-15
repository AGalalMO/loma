import type { ModuleKey } from './modules.js';
import type { Permission } from './permissions.js';
import type { Locale } from './schemas.js';

/** What `GET /me` answers: everything the web app needs to build the shell. */
export interface Me {
  id: string;
  name: string;
  email: string;
  locale: Locale;
  isPlatformAdmin: boolean;
  /** Null for a platform admin. */
  company: {
    id: string;
    slug: string;
    name: string;
    modules: ModuleKey[];
  } | null;
  permissions: Permission[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface RoleDto {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  permissions: Permission[];
  isSystem: boolean;
  userCount: number;
  version: number;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  lastSignInAt: string | null;
  createdAt: string;
  roles: { id: string; name: string }[];
  version: number;
}

export interface CompanyDto {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  modules: ModuleKey[];
  defaultLocale: Locale;
  timezone: string;
  userCount: number;
  createdAt: string;
  version: number;
}

export interface AuditLogDto {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actor: { id: string; name: string } | null;
  changes: Record<string, unknown> | null;
  createdAt: string;
}
