import { Policy } from '@nestjs/authorization';
import type { AuthUser } from '../auth/auth-user.js';
import { hasPermission } from '../common/policies.js';

/** Payroll is a paid module: every ability needs the company to have it. */
@Policy()
export class PayrollPolicy {
  /** Employees: their own payslips. */
  use(user: AuthUser | null) {
    return !!user?.company?.modules.includes('payroll');
  }

  manageSettings(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'payroll.settings.manage');
  }

  /** Components are listed to whoever sets salaries. */
  viewComponents(user: AuthUser | null) {
    return this.manageSettings(user) || this.manageSalaries(user);
  }

  manageSalaries(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'payroll.salaries.manage');
  }

  manageRuns(user: AuthUser | null) {
    return this.use(user) && hasPermission(user, 'payroll.runs.manage');
  }
}
