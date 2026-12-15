/**
 * The product's modules. A company subscribes to modules; `core` is always on.
 * `available: false` marks a module on the roadmap that has no screens yet: it can't be enabled.
 */
export const MODULES = {
  core: { available: true, alwaysOn: true },
  recruitment: { available: false, alwaysOn: false },
  academy: { available: false, alwaysOn: false },
  leave: { available: false, alwaysOn: false },
  attendance: { available: false, alwaysOn: false },
  timesheet: { available: false, alwaysOn: false },
  performance: { available: false, alwaysOn: false },
  payroll: { available: false, alwaysOn: false },
  assets: { available: false, alwaysOn: false },
} as const satisfies Record<string, { available: boolean; alwaysOn: boolean }>;

export type ModuleKey = keyof typeof MODULES;

export const MODULE_KEYS = Object.keys(MODULES) as ModuleKey[];

export function isModuleKey(value: string): value is ModuleKey {
  return Object.hasOwn(MODULES, value);
}

/** The modules a company actually has: the ones it subscribed to, plus the always-on ones. */
export function effectiveModules(subscribed: readonly string[]): ModuleKey[] {
  return MODULE_KEYS.filter((key) => MODULES[key].alwaysOn || subscribed.includes(key));
}
